import type { Sample, Pt } from "./types";
import { pointAtDistance } from "./sampling";

/** Function defining curvature (how sharply curve turns) as a function of arc length
 * It's the derivative of a curve function
 * @return {number} turn rate in radians per unit of distance
 */
export type Kappa = (s: number) => number;

/**
 * Integrate curvature into a curve:  theta' = kappa,  (x,y)' = (cos, sin)(theta).
 * Smooth by construction (no kinks), so offset ribbons behave later.
 * @param {Kappa} kappa - curvature
 * @param {number} length - length of ??
 * @param origin - origin point (x,y,theta)
 * @param step - size of step between samples (higher means lower res)
 * @return {Sample[]} - array of Sample points defining the curve
 */
export function curveFromCurvature(
  kappa: Kappa,
  length: number,
  origin: { x: number; y: number; th: number },
  step = 4,
): Sample[] {
  const pts: Sample[] = [];
  let { x, y, th } = origin;
  for (let s = 0; s <= length; s += step) {
    pts.push({ x, y, th, s }); // record where we are, which way we face, how far we've come
    th += kappa(s) * step; // turn by (turn rate) × (distance covered)
    x += Math.cos(th) * step; // move `step` units in the new heading
    y += Math.sin(th) * step;
  }
  return pts;
}

/**
 * Sine curve
 * @param {number} n - number of alternating bends
 * @param {number} swing - the peak heading deviation in radians (~1 = a clear S)
 * @param {number} length -
 * @param taper - set in [0,2] shrinks later bends for asymmetry
 * @param phase - phase of wave
 * @return {Kappa} -
 */
export function sineBends(
  n: number,
  swing: number,
  length: number,
  taper = 0,
  phase = 0,
): Kappa {
  const w = (2 * Math.PI * n) / length;
  return (s) =>
    swing * w * Math.cos(w * s + phase) * (1 - taper * (s / length));
}

/** Clothoid tail: curvature ramps up linearly over the last `frac` of the curve. */
export function hookTail(length: number, frac: number, turn: number): Kappa {
  const len = length * frac;
  const start = length - len;
  const rate = (2 * turn) / (len * len); // total turning = rate * len^2 / 2
  return (s) => (s > start ? (s - start) * rate : 0);
}

/** Gaussian bump of curvature: a deliberate, localized turn. */
export function bump(center: number, width: number, amount: number): Kappa {
  return (s) => amount * Math.exp(-((s - center) ** 2) / (2 * width * width));
}

export const addKappa =
  (...ks: Kappa[]): Kappa =>
  (s) =>
    ks.reduce((sum, k) => sum + k(s), 0);

// Get curve samples from any array of points (for user-drawn input)
export function samplesFromStroke(raw: Pt[], step = 2): Sample[] {
  // Smooth: a few passes of a 3-point moving average (keep the endpoints)
  let p = raw;
  for (let pass = 0; pass < 3; pass++) {
    p = p.map((q, i) => {
      if (i === 0 || i === p.length - 1) return q;
      return {
        x: (p[i - 1].x + q.x + p[i + 1].x) / 3,
        y: (p[i - 1].y + q.y + p[i + 1].y) / 3,
      };
    });
  }

  return resamplePolyline(p, step);
}

/**
 * Resample a polyline at even arc-length spacing, with headings from central differences.
 * `keepEnd` snaps/appends the exact last input point (target-based curves must land on their target).
 */
export function resamplePolyline(p: Pt[], step = 3, keepEnd = false): Sample[] {
  if (p.length === 0) return [];
  // Walk along the polyline, dropping a point every `step` units
  const out: Pt[] = [p[0]];
  let carry = 0; // distance since the last output point
  for (let i = 1; i < p.length; i++) {
    let a = p[i - 1];
    const b = p[i];
    let segLen = Math.hypot(b.x - a.x, b.y - a.y);
    while (carry + segLen >= step) {
      const u = (step - carry) / segLen;
      a = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      out.push(a);
      segLen = Math.hypot(b.x - a.x, b.y - a.y);
      carry = 0;
    }
    carry += segLen;
  }
  if (keepEnd) {
    const last = p[p.length - 1];
    const tail = out[out.length - 1];
    if (out.length > 1 && Math.hypot(last.x - tail.x, last.y - tail.y) < step * 0.5)
      out[out.length - 1] = last;
    else if (tail !== last) out.push(last);
  }

  // Compute heading and arc length for each point
  return out.map((q, i) => {
    const next = out[Math.min(i + 1, out.length - 1)];
    const prev = out[Math.max(i - 1, 0)];
    return {
      x: q.x,
      y: q.y,
      th: Math.atan2(next.y - prev.y, next.x - prev.x),
      // the snapped last point may sit off the even grid
      s: keepEnd && i === out.length - 1 && i > 0
        ? (i - 1) * step + Math.hypot(q.x - prev.x, q.y - prev.y)
        : i * step,
    };
  });
}

/**
 * Goal-directed curve: cubic Hermite from (p0, heading th0) to (p1, heading th1).
 * The handles are `tension × chord` long (≈0.33 is a plain Bézier, higher bows more).
 * Optional `wiggle` adds a sideways S-wave that is zero at both ends, so the end
 * point and tangents stay exact while the middle still looks grown, not ruled.
 */
export function hermiteCurve(
  p0: Pt,
  th0: number,
  p1: Pt,
  th1: number,
  step = 3,
  tension = 0.4,
  wiggle = 0,
): Sample[] {
  const chord = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const h = chord * tension;
  // Bézier control points from the Hermite tangents
  const c1 = { x: p0.x + Math.cos(th0) * h, y: p0.y + Math.sin(th0) * h };
  const c2 = { x: p1.x - Math.cos(th1) * h, y: p1.y - Math.sin(th1) * h };
  const nx = -(p1.y - p0.y) / (chord || 1);
  const ny = (p1.x - p0.x) / (chord || 1);
  const N = Math.max(8, Math.ceil(chord / 2));
  const poly: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = (1 - t) ** 3,
      b = 3 * (1 - t) ** 2 * t,
      c = 3 * (1 - t) * t * t,
      d = t ** 3;
    // sin²(πt) envelope has zero value AND zero slope at both ends: tangents are untouched
    const off = wiggle * chord * Math.sin(Math.PI * t) ** 2 * Math.sin(2 * Math.PI * t);
    poly.push({
      x: a * p0.x + b * c1.x + c * c2.x + d * p1.x + nx * off,
      y: a * p0.y + b * c1.y + c * c2.y + d * p1.y + ny * off,
    });
  }
  return resamplePolyline(poly, step, true);
}

/**
 * Ruled-surface interpolation between two curves that share a root:
 * point t (0..tEnd, as a FRACTION of each curve's own length) of lerp(A, B, u).
 */
export function lerpCurves(
  A: Sample[],
  B: Sample[],
  u: number,
  tEnd = 1,
  step = 3,
): Sample[] {
  const la = A[A.length - 1].s,
    lb = B[B.length - 1].s;
  const N = Math.max(8, Math.ceil(((1 - u) * la + u * lb) * tEnd / 2));
  const poly: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * tEnd;
    const a = pointAtDistance(A, t * la),
      b = pointAtDistance(B, t * lb);
    poly.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  }
  return resamplePolyline(poly, step, true);
}
