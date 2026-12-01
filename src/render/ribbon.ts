/**
 * Layer 1: ribbons
 * A spine (list of Samples) becomes a tapered closed shape by pushing points left and right of the spine along its normal.
 *
 * Ribbon can take WidthBumps (smooth local thickenings).
 * Parent ribbon swells into the knob where a child attaches.
 * Child gets one at its root, flares out of it.
 */

import { normalOf } from "../core/utils";
import type { Curve, Pt, Sample } from "../core/types";
import { noise1 } from "./noise";

// Full width of the ribbon at its base, by level: main, branch, twig
const BASE_WIDTH = [22, 11, 5];

export interface Ribbon {
  spine: Sample[];
  width: number[]; // full width at each spine sample
  left: Pt[]; // edge on the +normal side
  right: Pt[]; // edge on the −normal side
}

/** Smooth local thickening of a ribbon connection */
export interface WidthBump {
  s: number; // arc length of bump's centre (0 for a child's root)
  half: number; // half-width the ribbon grows toward at the centre
  spread: number; // arc length over which bump fades to nothing
  strength: number; // 0–1: how far toward `half` it gets
}

// Ribbon width at a given distance along the curve
// TODO: consolidate with function below
export function ribbonWidthAt(
  c: Curve,
  distance: number,
  seed: number,
  unit: number,
): number {
  const length = c.pts[c.pts.length - 1].s || 1;
  const base = (BASE_WIDTH[c.level] ?? 3) * unit;
  const midpoint = length / 2;
  const u =
    c.level === 0
      ? Math.abs(distance - midpoint) / midpoint
      : distance / length;
  const taper = Math.pow(1 - u, 0.8);
  const swell = 1 + 0.18 * noise1(distance / (40 * unit), seed);
  return Math.max(0, base * taper * swell);
}

/** Width profile WITHOUT bumps: base × taper × slow swell */
export function baseWidth(
  c: Curve,
  s: number,
  length: number,
  seed: number,
  unit: number,
): number {
  const u = s / length; // 0 at the root → 1 at the tip
  const taper = Math.pow(1 - u, 0.8); // thins to a point at the tip
  const swell = 1 + 0.18 * noise1(s / (40 * unit), seed); // slow organic thick/thin
  return Math.max(0, (BASE_WIDTH[c.level] ?? 3) * unit * taper * swell);
}

/**
 * @param seed  makes the swelling/jitter unique per curve but repeatable
 * @param unit  scale factor (1 = the default 800-unit-long main curve)
 * @param bumps local thickenings (knob blends); empty for a plain ribbon
 */
export function buildRibbon(
  c: Curve,
  seed: number,
  unit: number,
  bumps: WidthBump[] = [],
): Ribbon {
  const spine = c.pts;
  const length = spine[spine.length - 1].s || 1;

  const width: number[] = [];
  const left: Pt[] = [];
  const right: Pt[] = [];

  for (const p of spine) {
    let w = ribbonWidthAt(c, p.s, seed, unit);
    //let w = baseWidth(c, p.s, length, seed, unit);

    // Blend toward each bump's target width with a cosine window (1 at center, 0 at edge, zero slope at both ends) so thickening is smooth
    for (const b of bumps) {
      const d = Math.abs(p.s - b.s) / b.spread;
      if (d >= 1) continue;
      const k = 0.5 + 0.5 * Math.cos(Math.PI * d);
      const target = 2 * b.half;
      if (target > w) w += (target - w) * b.strength * k;
    }

    // Fast, small edge tremble (independent per side), faded near the thin tip
    const fade = Math.min(1, w / (3 * unit));
    const jl = noise1(p.s / (6 * unit), seed + 1) * 0.4 * unit * fade;
    const jr = noise1(p.s / (6 * unit), seed + 2) * 0.4 * unit * fade;

    const n = normalOf(p);
    width.push(w);
    left.push({ x: p.x + n.x * (w / 2 + jl), y: p.y + n.y * (w / 2 + jl) });
    right.push({ x: p.x - n.x * (w / 2 + jr), y: p.y - n.y * (w / 2 + jr) });
  }
  return { spine, width, left, right };
}

// Trace the closed outline as the current path (left edge forward, right edge back)
export function tracePolygon(ctx: CanvasRenderingContext2D, r: Ribbon) {
  ctx.beginPath();
  r.left.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  for (let i = r.right.length - 1; i >= 0; i--)
    ctx.lineTo(r.right[i].x, r.right[i].y);
  ctx.closePath();
}

const PRESSURE_BUCKETS = 4;

/**
 * Draw many short segments to simulate pen pressure
 *
 * @param px      size of one screen pixel in world units
 * @param wobble  how far points are pushed off the true edge
 * @param weight  nominal line thickness in screen pixels
 */
export function inkEdge(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  o: { seed: number; px: number; wobble: number; weight: number },
) {
  // Displace each point by smooth noise so line drifts like real pen
  const d = pts.map((p, i) => ({
    x: p.x + noise1(i * 0.3, o.seed) * o.wobble,
    y: p.y + noise1(i * 0.3, o.seed + 99) * o.wobble,
  }));

  // Sort segments into pressure buckets (segment i runs from d[i-1] to d[i])
  const buckets: number[][] = Array.from(
    { length: PRESSURE_BUCKETS },
    () => [],
  );
  for (let i = 1; i < d.length; i++) {
    const t = (noise1(i * 0.1, o.seed + 7) + 1) / 2; // 0–1
    buckets[
      Math.min(PRESSURE_BUCKETS - 1, Math.floor(t * PRESSURE_BUCKETS))
    ].push(i);
  }

  ctx.lineCap = "round";
  buckets.forEach((segs, b) => {
    if (!segs.length) return;
    ctx.lineWidth =
      o.weight * o.px * (0.7 + (0.45 * (b + 0.5)) / PRESSURE_BUCKETS);
    ctx.beginPath();
    for (const i of segs) {
      ctx.moveTo(d[i - 1].x, d[i - 1].y);
      ctx.lineTo(d[i].x, d[i].y);
    }
    ctx.stroke();
  });

  /*ctx.lineCap = "round";
  for (let i = 1; i < d.length; i++) {
    const pressure = 0.7 + (0.45 * (noise1(i * 0.1, o.seed + 7) + 1)) / 2; // 0.7-1.15
    ctx.lineWidth = o.weight * o.px * pressure;
    ctx.beginPath();
    ctx.moveTo(d[i - 1].x, d[i - 1].y);
    ctx.lineTo(d[i].x, d[i].y);
    ctx.stroke();
  }*/
}
