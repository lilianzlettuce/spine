export const PAPER = "#f1ebdd";
export const INK = "#1b1a17";
export const VINE_COLOR = "#db5353";

// Variables for shading and hatching
export const THRESH = 0.55; // darkness above this gets hatched
export const ELEV = 0.55; // light elevation above the page (rad). Higher = flatter, brighter
export const SIN_E = Math.sin(ELEV);
export const COS_E = Math.cos(ELEV);

export function shadingThreshold(intensity: number): number {
  const normalized = Math.min(1, Math.max(0, intensity));
  return THRESH * (0.25 + 0.75 * normalized);
}
