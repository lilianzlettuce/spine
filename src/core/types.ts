import type { JointStyle } from "./jointArchetypes";

// Render settings
export type RenderMode = "line" | "vine" | "bone";
export type DrawMode = "auto" | "draw";
export type ShadeMode = "hatchNormal" | "hatchContour" | "flat" | "none";

// Point
export interface Pt {
  x: number;
  y: number;
}

// A point on a curve
export interface Sample extends Pt {
  th: number; // heading angle in radians (direction curve is pointing rn)
  s: number; // arc length (distance travelled along curve from start)
}

/** A junction between a parent curve and the child that grows from it. Extends Pt so j.x / j.y still work. */
export interface Joint extends Pt {
  parentId: string;
  childId: string;
  parentS: number; // arc length along the parent where the child attaches
  childS?: number; // arc length along the child at the junction (default 0 = its root; its length = it ENDS here)
  style: JointStyle;
}

// A curve
export interface Curve {
  id: string;
  parentId: string | null;
  level: number; // 0 = main flow, 1 = branch, 2 = twig
  attachS: number; // arc-length position on parent (0 for main)
  pts: Sample[];
}

/** How the gaps between neighbouring fan lines are drawn */
export type MembraneMode = "none" | "hatch" | "fill";

/** A bundle of curves read as one surface (wing, fan, tendon bundle). Lines are ordered across the fan. */
export interface Fan {
  curveIds: string[];
  membrane: MembraneMode;
}

// A group of curves (1 parent + however many children)
export interface Spine {
  curves: Curve[];
  joints: Joint[]; // attachment points (future: joint components)
  fans?: Fan[];
}

export interface SpineLike {
  curves: Curve[];
  joints: Joint[];
}

// Plain serializable data
// Renderers consume this, nothing else
export interface Scene {
  seed: number;
  archetype: string;
  spines: Spine[];
}
