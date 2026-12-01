/**
 * Hatching for shading/contour
 *
 * !!! Call hatching functions while ribbon polygon is set as clip region to keep edges in !!!
 */
import { COS_E, SIN_E, shadingThreshold } from "../core/constants.ts";
import { normalOf, tangentOf } from "../core/utils";
import { hash01, noise1 } from "./noise";
import { type Ribbon } from "./ribbon";

// Shape of the shading ramp: 1 = linear increase of shading as light dims
// Above 1 = shading grows slowly at first and faster toward the dark end
const SHADING_RAMP_EXPONENT = 2.8;
const GROUP_FADE_END = 0.45; // intensity at which the hatching is no longer split into groups
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const RUN_STEPS = 16; // samples across one half of the ribbon when looking for dark stretches

// Curve half-width (in `unit`s) below which shading stops
const MIN_HALF_WIDTH = 0.3;

/**
 * Fake lighting for a tube seen from above
 * @param {number} v  - position across the ribbon: -1 (-normal edge), 0 (spine), +1 (+normal edge)
 * @param {number} nl - dot(normal light direction on the page) at this spot along the spine
 *
 * Cylinder's surface normal at v = (normal*v, sqrt(1-v^2))
 * 3D light vector =  (lightDir x cosE, sinE)
 * @return {number} - 0: lit, 1 - dark
 */
function darkness(v: number, nl: number): number {
  const lit = v * nl * COS_E + Math.sqrt(Math.max(0, 1 - v * v)) * SIN_E;
  return 1 - Math.min(1, Math.max(0, lit));
}

/**
 * Intensity -> darkness threshold, calibrated so the amount of shading follows the slider
 *
 * @returns darkness threshold (0 darkest - 1 lightest) above which a spot is considered dark enough to hatch
 */
let sortedDarkness: Float32Array | null = null;
function getSortedDarkness(): Float32Array {
  if (sortedDarkness) return sortedDarkness;
  const N = 96;
  const all = new Float32Array(N * N);
  for (let a = 0; a < N; a++) {
    const nl = Math.cos(((a + 0.5) / N) * Math.PI); // direction of the curve relative to the light
    for (let b = 0; b < N; b++) {
      all[a * N + b] = darkness(-1 + (2 * (b + 0.5)) / N, nl); // position across the width
    }
  }
  sortedDarkness = all.sort(); // typed-array sort is numeric, ascending
  return sortedDarkness;
}

/**
 * Portion (0-1) of the ribbon with darkness >= threshold
 * @param threshold darkness threshold
 * @returns fraction of the ribbon that is dark enough to hatch
 * */
function darkPortion(threshold: number): number {
  const d = getSortedDarkness();
  let lo = 0;
  let hi = d.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (d[mid] < threshold) lo = mid + 1;
    else hi = mid;
  }
  return (d.length - lo) / d.length;
}

/**
 * Calibrated threshold for a given intensity, so that the amount of shading follows the slider
 * @param intensity 0 = full light, 1 = full dark
 * @returns calibrated darkness threshold
 */
function calibratedThreshold(intensity: number): number {
  const t1 = shadingThreshold(1);
  const t0 = shadingThreshold(0);
  if (intensity >= 1) return t1;
  if (intensity <= 0) return t0;
  const s1 = darkPortion(t1);
  const s0 = darkPortion(t0);
  const target =
    s1 + (s0 - s1) * Math.pow(1 - intensity, SHADING_RAMP_EXPONENT); // dark portion grows as the light dims
  const d = getSortedDarkness();
  const idx = Math.min(
    d.length - 1,
    Math.max(0, Math.floor((1 - target) * d.length)),
  );
  return d[idx];
}

/**
 * Find all the stretches of a ribbon half that are dark enough to hatch
 * @param nl        dot(normal, light direction) at this spot on the spine
 * @param side      +1 for the +normal half, -1 for the -normal half
 * @param threshold darkness at or above this counts as dark
 * @return list of [u0, u1] with u = 0 at the ribbon edge and u = 1 at the spine
 */
function darkRuns(
  nl: number,
  side: number,
  threshold: number,
): [number, number][] {
  const runs: [number, number][] = [];
  let prevU = 0;
  let prevD = darkness(side, nl) - threshold; // >= 0 means dark
  let start = 0;
  let inRun = prevD >= 0;

  for (let m = 1; m <= RUN_STEPS; m++) {
    const u = m / RUN_STEPS;
    const d = darkness(side * (1 - u), nl) - threshold;
    if (inRun && d < 0) {
      // dark -> lit: the boundary is where the line from prevD to d crosses 0
      runs.push([start, prevU + ((u - prevU) * prevD) / (prevD - d)]);
      inRun = false;
    } else if (!inRun && d >= 0) {
      // lit -> dark
      start = prevU + ((u - prevU) * -prevD) / (d - prevD);
      inRun = true;
    }
    prevU = u;
    prevD = d;
  }
  if (inRun) runs.push([start, 1]);
  return runs;
}

/**
 * Draw regular short strokes ACROSS the ribbon (along the normal)
 * Each stroke covers every dark stretch of its half of the ribbon, starting at the edge when it's dark
 */
export function hatchAlongNormal(
  ctx: CanvasRenderingContext2D,
  r: Ribbon,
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
  // Direction TOWARD the light angle on the page
  const Lx = Math.cos(o.light);
  const Ly = Math.sin(o.light);

  const { spine, width } = r;
  const hatchSpacing = (1 + 5 * intensity) * o.unit;

  ctx.beginPath(); // all hatches go into ONE path, stroked once

  let nextHatchAt = spine[0]?.s ?? 0;
  for (let i = 0; i < spine.length; i++) {
    const p = spine[i];
    if (p.s < nextHatchAt) continue;
    nextHatchAt = p.s + hatchSpacing * (0.85 + 0.3 * hash01(i, o.seed));

    const half = width[i] / 2;
    if (half < MIN_HALF_WIDTH * o.unit) continue; // thinner than the pen line itself

    const n = normalOf(p);
    const t = tangentOf(p);
    const nl = n.x * Lx + n.y * Ly; // >0: +normal side faces the light

    // Walk along each half of the ribbon
    for (const side of [1, -1]) {
      // Draw strokes wherever surface is dark enough
      for (const [u0, u1] of darkRuns(nl, side, threshold)) {
        const len = u1 - u0;
        if (len < 0.04) continue; // sliver, not worth a stroke

        const jitter = noise1(i * 0.9, o.seed + side); // -1..1, smooth along the spine

        // Start of the stroke. Touching the ribbon edge: begin just outside it (clip trims it).
        // Otherwise it is a shadow boundary, so make that end ragged.
        const a = u0 <= 0 ? -0.15 : Math.max(0, u0 + 0.25 * len * jitter);
        // End of the stroke. Touching the spine: stop a little short, like the old strokes did.
        // Otherwise it is a shadow boundary, so make that end ragged too.
        const b =
          u1 >= 0.999
            ? u1 - 0.25 * len * (jitter + 1) * 0.5
            : Math.min(1, Math.max(a + 0.02, u1 + 0.25 * len * jitter));

        const slant = 0.5 * half * (b - a); // lean strokes along the curve, like a right-handed hand
        const ox = p.x + n.x * side * half * (1 - a);
        const oy = p.y + n.y * side * half * (1 - a);
        const ix = p.x + n.x * side * half * (1 - b) + t.x * slant;
        const iy = p.y + n.y * side * half * (1 - b) + t.y * slant;
        ctx.moveTo(ox, oy);
        ctx.lineTo(ix, iy);
      }
    }
  }

  ctx.lineWidth = 0.9 * o.px;
  ctx.lineCap = "round";
  ctx.stroke();
}

/**
 * Contour hatching - groups of longer parallel strokes that run ALONG the ribbon
 *
 * Each stroke follows the curve at a fixed position v across the width - bends and tapers with the ribbon
 *
 * Strokes are bundled into groups spaced along the spine:
 * - outer line: longest; inner lines: shorter and staggered.
 */
export function hatchToContour(
  ctx: CanvasRenderingContext2D,
  r: Ribbon,
  o: {
    light: number;
    unit: number;
    px: number;
    seed: number;
    intensity?: number;
  },
) {
  const intensity = Math.min(1, Math.max(0, o.intensity ?? 1));
  const threshold = calibratedThreshold(intensity);
  const Lx = Math.cos(o.light);
  const Ly = Math.sin(o.light);
  const { spine, width } = r;
  if (spine.length < 4) return;
  const last = spine.length - 1;

  const step = spine[1].s - spine[0].s;

  // Func to convert a length in world units into a number of spine samples
  const toSamples = (len: number) =>
    Math.max(2, Math.round((len * o.unit) / step));

  // Light-facing amount at each sample, computed once (dot of normal and light direction)
  const nl = spine.map((p) => {
    const n = normalOf(p);
    return n.x * Lx + n.y * Ly;
  });

  const lines = Math.round(4 + 20 * (1 - intensity)); // lines per side of each group, denser as light dims
  // How "grouped" the hatching looks: 1 = separate fanned groups with gaps (full intensity), 0 = continuous lines
  // fade out by GROUP_FADE_END to avoid square patterns
  const groupiness = smoothstep(GROUP_FADE_END, 1, intensity);
  const trimScale = groupiness;
  const END_TRIM = 0.35; // fraction of the trim kept where a group touches the end of the curve
  const minGroup = toSamples(40);

  // Per-line constants (position across the half-width, the sqrt term of the darkness formula)
  const lineV: number[] = [];
  const lineSqrt: number[] = [];
  for (let j = 0; j < lines; j++) {
    const v = 1 - (j + 0.5) / lines; // j=0 hugs the edge, higher j sits closer to the spine
    lineV.push(v);
    lineSqrt.push(Math.sqrt(Math.max(0, 1 - v * v)) * SIN_E);
  }

  ctx.beginPath(); // everything goes into one path, stroked once

  let g = 0; // group counter, used to seed variation
  let i = 0;
  while (i < last) {
    const len = toSamples(80 + 80 * hash01(g, o.seed + 1)); // group length in samples
    const gap = Math.round(
      ((12 + 30 * hash01(g, o.seed + 2)) * groupiness * o.unit) / step,
    );
    const i0 = i; // start of the group
    let i1 = Math.min(last, i + len); // end of the group
    if (last - (i1 + gap) < minGroup) i1 = last; // no space left after this group, stretch this one to the end
    const startTrim = i0 === 0 ? END_TRIM : 1;
    const endTrim = i1 === last ? END_TRIM : 1;
    const glen = i1 - i0;

    // Shade group with multiple lines on each side of spine
    for (const side of [1, -1]) {
      for (let j = 0; j < lines; j++) {
        const depth = j / lines; // 0 at the edge, approaching 1 at the spine
        const v = side * lineV[j];

        // Inner lines start later and end earlier (up to ~72% of the group at full intensity),
        // plus a little random trimming
        const a =
          i0 +
          Math.round(
            (depth * 0.72 + hash01(g * 7 + j, o.seed + side) * 0.1) *
              glen *
              trimScale *
              startTrim,
          );
        const b =
          i1 -
          Math.round(
            (depth * 0.72 + hash01(g * 11 + j, o.seed + side + 5) * 0.1) *
              glen *
              trimScale *
              endTrim,
          );
        if (b - a < 2) continue; // line too short to draw

        // Walk along the spine. The pen lifts wherever the surface is lit or too thin,
        // so strokes end naturally where the light is.
        let down = false;
        for (let k = a; k <= b; k++) {
          const hw = width[k] / 2;
          // Ragged shadow boundary, different for each line (fades out with intensity so that
          // intensity 0 shades everything)
          const thr =
            threshold +
            0.06 * intensity * noise1(k * 0.12, o.seed + j * 13 + side * 7);
          const lit = v * nl[k] * COS_E + lineSqrt[j];
          const dark = 1 - Math.min(1, Math.max(0, lit));
          if (hw < MIN_HALF_WIDTH * o.unit || dark < thr) {
            down = false;
            continue;
          }
          const n = normalOf(spine[k]);
          // Calculate distance from the spine (v × half-width) and add hand wobble
          const off =
            v * hw +
            noise1(k * 0.2, o.seed + j * 13 + side * 7) * 0.35 * o.unit;
          const x = spine[k].x + n.x * off;
          const y = spine[k].y + n.y * off;
          if (down) ctx.lineTo(x, y);
          else {
            ctx.moveTo(x, y);
            down = true;
          }
        }
      }
    }

    i = i1 + gap;
    g++;
  }

  ctx.lineWidth = 0.8 * o.px;
  ctx.lineCap = "round";
  ctx.stroke();
}
