/**
 * Knob = the rounded (or lobed, or spiky) body at a junction.
 * Outline: a closed polygon with radius r(θ) around a centre, so it can be a circle, a lumpy blob, or a spiky star depending on the joint's style.
 * Shading: treat it as a sphere; draw concentric arcs that only appear on the side facing away from the light (so the hatching wraps around the form).
 */
import { COS_E, SIN_E, shadingThreshold } from "../core/constants.ts";
import type { Pt } from "../core/types";
import type { JointStyle } from "../core/jointArchetypes";
import { noise1 } from "./noise";

export interface Knob {
  center: Pt;
  radii: number[]; // rim radius at each of N evenly spaced angles
  outline: Pt[]; // the same rim as points
  seed: number;
}

const KNOB_POINTS = 64;

/**
 * @param pos          where the child attaches on the parent
 * @param childHeading heading of the child at its root (rim bumps are aligned to it)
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
  const phase = childHeading + noise1(seed * 0.13, seed) * 0.5; // bump #0 points roughly along the child

  const radii: number[] = [];
  const outline: Pt[] = [];
  for (let k = 0; k < KNOB_POINTS; k++) {
    const theta = (k / KNOB_POINTS) * Math.PI * 2;

    // Lobes: (0.5 + 0.5cos)^sharp has `lobes` peaks; a larger exponent makes them narrower (spikier)
    const bump =
      style.lobes > 0
        ? Math.pow(
            0.5 + 0.5 * Math.cos(style.lobes * (theta - phase)),
            style.lobeSharp,
          )
        : 0;

    // Hand wobble. Sampled on the unit circle (via cos/sin) so it joins up seamlessly at θ = 0 / 2π
    const wobble =
      0.5 * noise1(3 * Math.cos(theta) + 10, seed) +
      0.5 * noise1(3 * Math.sin(theta) + 50, seed + 1);

    const r = radius * (1 + style.lobeAmp * bump) * (1 + 0.05 * wobble);
    radii.push(r);
    outline.push({
      x: center.x + Math.cos(theta) * r,
      y: center.y + Math.sin(theta) * r,
    });
  }
  return { center, radii, outline, seed };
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
 * Darkness (0 lit … 1 dark) at distance rho (0 centre … 1 rim) and angle theta on a sphere.
 * Sphere normal = (rho·cosθ, rho·sinθ, √(1−rho²)); dot it with the 3D light (L·cosE, sinE).
 */
function sphereDarkness(rho: number, theta: number, light: number): number {
  const lit =
    rho * Math.cos(theta - light) * COS_E +
    Math.sqrt(Math.max(0, 1 - rho * rho)) * SIN_E;
  return 1 - Math.min(1, Math.max(0, lit));
}

/**
 * Ring hatching on a knob. Call with the knob rim set as the clip region.
 * Ring j is the rim scaled by rho_j. Each ring is drawn only where the sphere is dark there, so
 * outer rings make a long crescent on the shadow side and inner rings shrink away, leaving the
 * lit side (and the middle) blank, which reads as a highlight.
 */
export function hatchKnob(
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
  const n = k.radii.length;
  const meanR = k.radii.reduce((a, b) => a + b, 0) / n;
  const baseRings = Math.min(
    8,
    Math.max(2, Math.floor(meanR / (2.2 * o.unit))),
  );
  const rings = Math.min(
    12,
    Math.max(2, Math.round(baseRings * (2 - intensity))),
  ); // ≈ one ring per 2.2 units, denser as the light dims

  ctx.beginPath(); // all rings in ONE path, stroked once
  for (let j = 0; j < rings; j++) {
    const rho = 1.05 - (j + 0.5) * (0.95 / rings); // starts just outside the rim (clip trims it)
    let down = false;
    for (let step = 0; step <= n; step++) {
      const idx = step % n;
      const theta = (idx / n) * Math.PI * 2;
      const thresh = threshold + 0.1 * noise1(step * 0.35, o.seed + j * 17); // ragged arc ends
      if (sphereDarkness(Math.min(rho, 1), theta, o.light) < thresh) {
        down = false; // lit here: lift the pen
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
