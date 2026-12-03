/**
 * Knob = the rounded body at a junction.
 * Outline: a closed polygon with radius r(θ) around a centre. It is a round blob, optionally with spikes (see makeSpikes)
 * Shading: treat it as a sphere. Two hatching styles:
 *   hatchKnobCircular  - concentric arcs that only appear on the side facing away from the light
 *   hatchKnobtoContour - parallel curved lines that run along the branch direction and bow around
 *                        the form (the knob equivalent of hatchToContour on the ribbons)
 */
import { COS_E, SIN_E, shadingThreshold } from "../core/constants.ts";
import type { Pt } from "../core/types";
import type { JointStyle } from "../core/jointArchetypes";
import { hash01, noise1 } from "./noise";

export interface Knob {
  center: Pt;
  radii: number[]; // rim radius at each of N evenly spaced angles
  outline: Pt[]; // the same rim as points
  spikes?: Spike[]; // optional spikes on the rim
  heading: number; // direction (radians) the child branch leaves in; the contour hatching follows it
  seed: number;
}

// Number of points around the rim of a knob. More points = smoother outline (and sharper spike
// tips), slower to draw
const KNOB_POINTS = 96;

// Adjusts spacing between contour lines - 1 = even spacing; larger = denser on shadow side, sparser toward light
// Doesn't work properly atm - increasing it just makes most of the joint become unshaded
const SPACING_EXPONENT = 1;

// ---------------------------------------------------------------------------------------------
// Spikes
// ---------------------------------------------------------------------------------------------

const SPIKE_GAIN = 0.7; // spike height (in knob radii) per unit of style.lobeAmp
const SPIKE_FLANK = 1; // flank steepness of a sharp spike (>1 so it flares smoothly into the circle)
const SPIKE_AWAY_SPREAD = 1.0; // main spike sits within +-half of this (rad) of the side opposite the child
const SPIKE_ANYWHERE_CHANCE = 0.15; // how often the main spike ignores "opposite the child"
const SPIKE_CHILD_CLEARANCE = 0.7; // spikes stay at least this far (rad) from the child's direction

interface Spike {
  angle: number; // direction of the tip (rad)
  height: number; // tip height above the round rim, in knob radii
  halfWidth: number; // angular half-width of the base (rad)
  sharp: number; // 0 = soft round bump, 1 = sharp spike
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)); // into (-PI, PI]
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Decide the spikes of one knob: 0, 1 or 2
 * style.lobes: 0 = none, 1 = one, 2 or more = one or two (decided by the seed)
 * Main spike usually points away from the child branch; second one sits to the side of it
 */
function makeSpikes(
  childHeading: number,
  style: JointStyle,
  seed: number,
): Spike[] {
  if (style.lobes <= 0 || style.lobeAmp <= 0) return [];

  const sharp = clamp01((style.lobeSharp - 1) / 6); // lobeSharp 1 (round) .. 7 (sharp)
  const base = {
    height: style.lobeAmp * SPIKE_GAIN,
    halfWidth: 1.2 - 0.8 * sharp, // sharp spikes are narrow
    sharp,
  };
  const farFromChild = (a: number) =>
    Math.abs(wrapAngle(a - childHeading)) >= SPIKE_CHILD_CLEARANCE;

  // Main spike: usually opposite the child, sometimes anywhere
  let angle =
    hash01(2, seed) < SPIKE_ANYWHERE_CHANCE
      ? hash01(3, seed) * Math.PI * 2
      : childHeading + Math.PI + (hash01(4, seed) - 0.5) * SPIKE_AWAY_SPREAD;
  if (!farFromChild(angle)) angle += Math.PI;
  const spikes: Spike[] = [{ ...base, angle }];

  // Optional second, smaller spike beside the first
  const wantTwo = style.lobes >= 2 && hash01(1, seed) >= 0.45;
  if (wantTwo) {
    const side = hash01(5, seed) < 0.5 ? 1 : -1;
    const gap = 1.1 + 0.8 * hash01(6, seed);
    let second = angle + side * gap;
    if (!farFromChild(second)) second = angle - side * gap;
    if (farFromChild(second)) {
      spikes.push({
        ...base,
        angle: second,
        height: base.height * (0.5 + 0.3 * hash01(7, seed)),
      });
    }
  }
  return spikes;
}

/**
 * Height profile of one spike, 1 at the tip and 0 at and beyond the edge of its base.
 * Zero slope at the base edge, so the spike joins the round knob smoothly.
 *   sharp = 0: a smooth dome (cosine)
 *   sharp = 1: a pointed tip (a corner at the top) with flared, concave flanks, like a horn
 */
/*function spikeProfile(delta: number, halfWidth: number, sharp: number): number {
  const d = Math.abs(delta) / halfWidth; // 0 at the tip, 1 at the edge of the base
  if (d >= 1) return 0;
  const dome = 0.5 + 0.5 * Math.cos(Math.PI * d);
  const horn = Math.pow(1 - d, SPIKE_FLANK);
  return dome + (horn - dome) * sharp;
}*/
function spikeProfile(delta: number, halfWidth: number, sharp: number): number {
  const sideWidth = halfWidth * (1 + 0.45 * -1 * Math.sign(delta)); // one flank wider than the other
  const d = Math.abs(delta) / sideWidth;
  if (d >= 1) return 0;
  const dSoft =
    (Math.hypot(d, TIP_ROUND) - TIP_ROUND) /
    (Math.hypot(1, TIP_ROUND) - TIP_ROUND); // slightly rounded tip
  const dome = 0.5 + 0.5 * Math.cos(Math.PI * dSoft);
  const horn = Math.pow(1 - dSoft, SPIKE_FLANK);
  return dome + (horn - dome) * sharp;
}
const TIP_ROUND = 0.04; // 0 = needle point, ~0.1 = blunt tip

/**
 * @param pos          where the child attaches on the parent
 * @param childHeading heading of the child at its root (the spikes are placed relative to it)
 * @param radius       base radius (world units)
 */
export function buildKnob(
  pos: Pt,
  childHeading: number,
  radius: number,
  style: JointStyle,
  seed: number,
): Knob {
  // Shift the knob toward where the child goes, so it reads as a protrusion in that direction
  const center = {
    x: pos.x + Math.cos(childHeading) * style.offset * radius,
    y: pos.y + Math.sin(childHeading) * style.offset * radius,
  };

  // Snap each spike to the rim sample grid so its tip lands exactly on a vertex (not between two)
  const step = (Math.PI * 2) / KNOB_POINTS;
  const spikes = makeSpikes(childHeading, style, seed);
  for (const sp of spikes) sp.angle = Math.round(sp.angle / step) * step;

  const radii: number[] = [];
  const outline: Pt[] = [];
  for (let k = 0; k < KNOB_POINTS; k++) {
    const theta = k * step;

    // Extra radius from the spikes (where two overlap, the taller one wins)
    let spike = 0;
    for (const sp of spikes) {
      spike = Math.max(
        spike,
        sp.height *
          spikeProfile(wrapAngle(theta - sp.angle), sp.halfWidth, sp.sharp),
      );
    }

    // Hand wobble. Sampled on the unit circle (via cos/sin) so it joins up seamlessly at θ = 0 / 2π
    const wobble =
      0.5 * noise1(3 * Math.cos(theta) + 10, seed) +
      0.5 * noise1(3 * Math.sin(theta) + 50, seed + 1);

    const r = radius * (1 + spike) * (1 + 0.05 * wobble);
    radii.push(r);
    outline.push({
      x: center.x + Math.cos(theta) * r,
      y: center.y + Math.sin(theta) * r,
    });
  }
  return { center, radii, outline, heading: childHeading, seed, spikes };
}

/** Set the knob rim as the current path (for fill / clip). */
export function traceKnob(ctx: CanvasRenderingContext2D, k: Knob) {
  ctx.beginPath();
  k.outline.forEach((p, i) =>
    i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
  );
  ctx.closePath();
}

/**
 * Darkness (0 lit, 1 dark) at distance rho (0 centre, 1 rim) and angle theta on a sphere
 * Sphere normal = (rho·cosθ, rho·sinθ, √(1−rho²)); dot it with the 3D light (L·cosE, sinE)
 */
function sphereDarkness(rho: number, theta: number, light: number): number {
  const lit =
    rho * Math.cos(theta - light) * COS_E +
    Math.sqrt(Math.max(0, 1 - rho * rho)) * SIN_E;
  return 1 - Math.min(1, Math.max(0, lit));
}

/**
 * Ring hatching on a knob. Call with the knob rim set as the clip region
 * Ring j is the rim scaled by rho_j
 * Each ring is drawn only where the sphere is dark there
 */
export function hatchKnobCircular(
  ctx: CanvasRenderingContext2D,
  k: Knob,
  o: {
    light: number;
    unit: number;
    px: number;
    seed: number;
    intensity?: number;
  },
) {
  const intensity = Math.min(1, Math.max(0, o.intensity ?? 1));
  const threshold = shadingThreshold(intensity);
  const n = k.radii.length; // number of samples around rim
  const meanR = k.radii.reduce((a, b) => a + b, 0) / n; // mean radius in world units
  const baseRings = Math.min(
    // base number of rings, more as light dims
    4,
    Math.max(2, Math.floor(meanR / (4 * o.unit))),
  );
  const rings = Math.min(
    12,
    Math.max(2, Math.round(baseRings + (12 - baseRings) * (1 - intensity))),
  ); // ~one ring per 2.2 units, denser as the light dims

  ctx.beginPath(); // all rings in one path, stroked once
  for (let j = 0; j < rings; j++) {
    const rho = 1.05 - (j + 0.5) * (0.95 / rings); // starts just outside the rim (clip trims it)
    let down = false;
    for (let step = 0; step <= n; step++) {
      const idx = step % n;
      const theta = (idx / n) * Math.PI * 2;
      const thresh =
        threshold + 0.1 * intensity * noise1(step * 0.35, o.seed + j * 17); // ragged arc ends
      if (sphereDarkness(Math.min(rho, 1), theta, o.light) < thresh) {
        down = false; // lit here, no shading
        continue;
      }
      const r =
        k.radii[idx] * rho + noise1(step * 0.4, o.seed + j * 13) * 0.3 * o.unit;
      const x = k.center.x + Math.cos(theta) * r;
      const y = k.center.y + Math.sin(theta) * r;
      if (down) ctx.lineTo(x, y);
      else {
        ctx.moveTo(x, y);
        down = true;
      }
    }
  }
  ctx.lineWidth = 0.8 * o.px;
  ctx.lineCap = "round";
  ctx.stroke();
}

// ---------------------------------------------------------------------------------------------
// Contour hatching
// ---------------------------------------------------------------------------------------------

const CONTOUR_TILT = 1; // how far (rad) the lines' "pole" tips toward the viewer: bigger = more bowed lines
const CONTOUR_SAMPLES = 40; // points along each line

/** Rim radius of the knob in direction theta, interpolated between the stored samples */
function rimRadiusAt(k: Knob, theta: number): number {
  const n = k.radii.length;
  const f = ((((theta / (Math.PI * 2)) % 1) + 1) % 1) * n;
  const i0 = Math.floor(f) % n;
  const u = f - Math.floor(f);
  return k.radii[i0] * (1 - u) + k.radii[(i0 + 1) % n] * u;
}

/**
 * Contour hatching on a knob: the knob equivalent of hatchToContour on the ribbons.
 *
 * Think of the knob as a ball whose "latitude lines" run ALONG the branch (so they carry on from
 * the contour lines of the ribbons next to it). Seen from slightly above, each latitude line is
 * a curved arc, and the arcs are stacked across the branch's width. Each arc is only drawn where
 * the ball is dark, so the pen lifts where the light hits and strokes end naturally.
 *
 * Call with the knob rim set as the clip region.
 */
export function hatchKnobtoContour(
  ctx: CanvasRenderingContext2D,
  k: Knob,
  o: {
    light: number;
    unit: number;
    px: number;
    seed: number;
    intensity?: number;
  },
) {
  const intensity = Math.min(1, Math.max(0, o.intensity ?? 1));
  const threshold = shadingThreshold(intensity);
  const n = k.radii.length; // number of samples around rim
  const meanR = k.radii.reduce((a, b) => a + b, 0) / n; // mean radius in world units

  // Number of lines across the knob: few when fully lit, many as the light dims
  const baseLines = Math.min(
    6,
    Math.max(3, Math.floor((2 * meanR) / (4 * o.unit))),
  );
  const maxLines = Math.min(
    30,
    Math.max(baseLines, Math.round((2 * meanR) / (0.9 * o.unit))),
  );
  const numLines = Math.round(
    baseLines + (maxLines - baseLines) * (1 - intensity),
  );

  // Direction toward the light on the page
  const Lx = Math.cos(o.light);
  const Ly = Math.sin(o.light);

  // The lines run along the branch direction b. They are stacked along a, which is perpendicular
  // to b and points toward the light, so the arcs always bow the same way relative to the light.
  const bx = Math.cos(k.heading);
  const by = Math.sin(k.heading);
  let ax = -by;
  let ay = bx;
  if (ax * Lx + ay * Ly < 0) {
    ax = -ax;
    ay = -ay;
  }

  const sinT = Math.sin(CONTOUR_TILT);
  const cosT = Math.cos(CONTOUR_TILT);
  const trimScale = intensity; // line ends are only trimmed while the light is strong

  // Draw all lines in one path, stroked once
  // j = 0 is the line on the side away from light source
  ctx.beginPath();
  for (let j = 0; j < numLines; j++) {
    // Latitude of this line
    const u = (j + 0.5) / numLines; // line's position along knob
    const sinLat = -1 + 2 * Math.pow(u, SPACING_EXPONENT); // -1 .. 1, denser on the shadow side
    //const sinLat = -1 + (2 * (j + 0.5)) / numLines;
    const cosLat = Math.sqrt(1 - sinLat * sinLat);
    const depth = (sinLat + 1) / 2; // 0 on the shadow side .. 1 on the lit side

    // How much of the line is on the visible half of the ball (z >= 0): |lon| <= lonMax
    const c0 = -(sinLat / cosLat) * Math.tan(CONTOUR_TILT);
    if (c0 >= 1) continue; // whole line is on the far side
    const lonMax = c0 <= -1 ? Math.PI : Math.acos(c0);

    // Trim the ends, more for lines on the lit side (like inner lines of a ribbon group)
    const trimA = (depth * 0.35 + hash01(j * 7, o.seed) * 0.12) * trimScale;
    const trimB = (depth * 0.35 + hash01(j * 7 + 1, o.seed) * 0.12) * trimScale;

    let down = false;
    for (let i = 0; i <= CONTOUR_SAMPLES; i++) {
      const s = -1 + (2 * i) / CONTOUR_SAMPLES; // position along the line, -1 .. 1
      if (s < -1 + 2 * trimA || s > 1 - 2 * trimB) {
        down = false;
        continue;
      }
      const lon = s * lonMax;
      const cosLon = Math.cos(lon);

      // Point on the unit ball: along a, along b, and toward the viewer (z)
      const A = sinLat * cosT - cosLat * cosLon * sinT;
      const B = cosLat * Math.sin(lon);
      const z = sinLat * sinT + cosLat * cosLon * cosT;
      const px = ax * A + bx * B;
      const py = ay * A + by * B;

      // Same lighting as sphereDarkness: normal (px, py, z) against the 3D light
      const lit = (px * Lx + py * Ly) * COS_E + z * SIN_E;
      const dark = 1 - Math.min(1, Math.max(0, lit));
      const thresh =
        threshold + 0.08 * intensity * noise1(i * 0.35, o.seed + j * 17); // ragged ends
      if (z < 0 || dark < thresh) {
        down = false; // lit (or hidden) here: lift the pen
        continue;
      }

      // Put the point on the knob: stretch it out to the knob's own rim (spikes included)
      const rho = Math.hypot(px, py);
      const theta = Math.atan2(py, px);
      const r =
        rimRadiusAt(k, theta) * rho +
        noise1(i * 0.4, o.seed + j * 13) * 0.3 * o.unit;
      const x = k.center.x + Math.cos(theta) * r;
      const y = k.center.y + Math.sin(theta) * r;
      if (down) ctx.lineTo(x, y);
      else {
        ctx.moveTo(x, y);
        down = true;
      }
    }
  }

  ctx.lineWidth = 0.8 * o.px;
  ctx.lineCap = "round";
  ctx.stroke();
}

/** Strokes that flow from the base toward a spike's tip, on its shadow side only. */
export function hatchSpike(
  ctx: CanvasRenderingContext2D,
  k: Knob,
  spike: Spike,
  meanR: number,
  o: { light: number; unit: number; seed: number; intensity: number },
) {
  const strokes = 2 + Math.round(4 * (1 - o.intensity));
  const shadowSign = Math.sign(Math.sin(o.light - spike.angle)) || 1; // which flank faces away from the light
  for (let i = 0; i < strokes; i++) {
    const t = -shadowSign * ((i + 0.5) / strokes); // 0 at the spike's axis, 1 at the outer edge of the shadow flank
    const startTheta = spike.angle + t * spike.halfWidth * 0.9;
    ctx.beginPath();
    for (let s = 0; s <= 1; s += 0.1) {
      const theta = startTheta + (spike.angle - startTheta) * s * s; // bends toward the tip
      const rim = rimRadiusAt(k, theta);
      const r = meanR * 0.85 + (rim * 0.92 - meanR * 0.85) * s; // from inside the knob out to just inside the outline
      const x = k.center.x + Math.cos(theta) * r,
        y = k.center.y + Math.sin(theta) * r;
      s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
