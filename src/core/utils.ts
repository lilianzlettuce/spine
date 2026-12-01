/*
 * Utility functions for working with points and vectors in 2D space
 */

import type { Pt } from "./types";

// Unit vector pointing along the curve (heading th)
export const tangentOf = (p: { th: number }): Pt => ({
  x: Math.cos(p.th),
  y: Math.sin(p.th),
});

// Unit vector perpendicular to the curve (the tangent rotated 90deg)
export const normalOf = (p: { th: number }): Pt => ({
  x: -Math.sin(p.th),
  y: Math.cos(p.th),
});
