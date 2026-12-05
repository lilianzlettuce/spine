import type { MembraneMode } from "./types";

export type Range = [number, number];

/**
 * Goal-directed branches: 2–4 arms from DIFFERENT parents, each a Hermite curve
 * (start point + tangent → end point + tangent) aimed at one shared node, with a joint there
 */
export interface ConvergeSpec {
  nodes: Range; // convergence nodes per scene
  arms: Range; // branches aimed at each node
  onCurveChance: number; // prob. the node is a point ON an existing branch/main (else free in space)
  reach: Range; // free node: distance off the main curve, × main length
  depart: Range; // start heading off the parent tangent, toward the node (rad)
  arrive: Range; // max deviation of the arrival heading from the straight chord (rad)
  tension: Range; // Hermite handle length, × chord (0.33 ≈ plain Bézier, higher bows more)
  wiggle: Range; // sideways S-wave, × chord (zero at both ends, so targets stay exact)
}

/**
 * Bundles of curves read as one surface:
 *  - wing:   lerp(A, B, u) between two κ boundary curves sharing a root (feathers)
 *  - bundle: parallel offsets of one curve, pinched to a joint at both ends (tendons)
 *  - stream: streamlines of a radial-plus-rotation field (sweeping fans)
 */
export type FanKind = "wing" | "bundle" | "stream";

export interface FanSpec {
  kind: FanKind;
  count: Range; // fans per scene
  lines: Range; // curves per fan
  atTipChance: number; // wing/stream root at the main tip (a "winged end"), else along the main
  len: Range; // longest line, × main length (bundle: span along the host, × host length)
  spread: Range; // wing/stream: angle between the outer lines (rad); bundle: max half-width, × chord
  bunch: Range; // spacing easing exponent: 1 = even, >1 = lines bunch toward one edge like feathers
  outline: Range; // length change across the fan: >0 rounds the outline, <0 notches the middle
  swing: Range; // wing: κ bend of the boundaries; stream: field rotation; bundle: bow of the base curve
  membrane: MembraneMode; // gaps between lines: empty, hatched, or faint fill + sparse hatch
}

export interface Archetype {
  mainLength: number;
  bends: Range; // number of S-bends on main flow
  swing: Range; // peak heading deviation per bend (rad)
  taper: number; // 0..1, later bends weaker (asymmetry)
  mainHook: number; // clothoid curl at main tip (rad), 0 = none
  branches: Range; // level-1 branch count
  branchLen: Range; // fraction of parent length
  branchSwing: Range; // peak heading angle deviation per bend (rad)
  angle: Range; // branch angle off parent tangent (rad)
  outerBias: number; // prob. branch leaves from outer side of a bend
  hookChance: number; // prob. a branch ends in a curl
  clusters: Range; // number of attachment clusters along parent
  converge?: ConvergeSpec; // target-based branches meeting at shared nodes
  fans?: FanSpec; // wings / tendon bundles / streamline fans
}

export const ARCHETYPES = {
  simple: {
    mainLength: 800,
    bends: [0.5, 2], // [0.5, 1.5],
    swing: [0.7, 2], // try 10
    taper: 1, // try 10, 100, 1000
    mainHook: 0,
    branches: [2, 6],
    branchLen: [0.18, 0.6],
    branchSwing: [0.5, 1.2],
    angle: [0.4, 0.9],
    outerBias: 0.75,
    hookChance: 0.15,
    clusters: [2, 3],
  },
  idk: {
    mainLength: 800,
    bends: [1, 3], // [0.5, 1.5],
    swing: [0.7, 2], // try 10
    taper: 1, // try 10, 100, 1000
    mainHook: 0,
    branches: [6, 10],
    branchLen: [0.18, 0.4],
    branchSwing: [0.5, 1.2],
    angle: [0.4, 0.9],
    outerBias: 0.75,
    hookChance: 0.15,
    clusters: [2, 3],
  },
  spiralHook: {
    mainLength: 800,
    bends: [1, 2],
    swing: [0.5, 0.9],
    taper: 0.2,
    mainHook: 5,
    branches: [5, 9],
    branchLen: [0.15, 0.35],
    branchSwing: [0.6, 1.3],
    angle: [0.3, 0.8],
    outerBias: 0.6,
    hookChance: 0.5,
    clusters: [2, 3],
  },
  snakes: {
    mainLength: 800,
    bends: [4, 5],
    swing: [1.1, 1.6],
    taper: 0.3,
    mainHook: 0,
    branches: [14, 24],
    branchLen: [0.1, 0.3],
    branchSwing: [1.0, 1.8],
    angle: [0.6, 1.4],
    outerBias: 0.5,
    hookChance: 0.3,
    clusters: [3, 4],
  },
  tangle: {
    mainLength: 800,
    bends: [1, 3], // [0.5, 1.5],
    swing: [0.7, 2], // try 10
    taper: 10, // try 10, 100, 1000
    mainHook: 0,
    branches: [6, 10],
    branchLen: [0.18, 0.4],
    branchSwing: [0.5, 1.2],
    angle: [0.4, 0.9],
    outerBias: 0.75,
    hookChance: 0.15,
    clusters: [2, 3],
  },
  converge: {
    mainLength: 800,
    bends: [1, 2],
    swing: [0.6, 1.4],
    taper: 0.6,
    mainHook: 0,
    branches: [3, 6],
    branchLen: [0.2, 0.45],
    branchSwing: [0.4, 1.0],
    angle: [0.5, 1.0],
    outerBias: 0.6,
    hookChance: 0.1,
    clusters: [2, 3],
    converge: {
      nodes: [1, 2],
      arms: [2, 4],
      onCurveChance: 0.4,
      reach: [0.12, 0.3],
      depart: [0.3, 0.9],
      arrive: [0.3, 0.9],
      tension: [0.3, 0.55],
      wiggle: [-0.08, 0.08],
    },
  },
  winged: {
    mainLength: 800,
    bends: [1, 2],
    swing: [0.5, 1.2],
    taper: 0.4,
    mainHook: 0,
    branches: [1, 3],
    branchLen: [0.15, 0.35],
    branchSwing: [0.4, 1.0],
    angle: [0.4, 0.9],
    outerBias: 0.75,
    hookChance: 0.15,
    clusters: [1, 2],
    fans: {
      kind: "wing",
      count: [1, 1],
      lines: [6, 11],
      atTipChance: 0.7,
      len: [0.3, 0.5],
      spread: [0.9, 1.6],
      bunch: [1.4, 2.4],
      outline: [-0.3, 0.4],
      swing: [0.3, 0.9],
      membrane: "hatch",
    },
  },
  tendon: {
    mainLength: 800,
    bends: [1, 2],
    swing: [0.6, 1.2],
    taper: 0.5,
    mainHook: 0,
    branches: [2, 4],
    branchLen: [0.2, 0.4],
    branchSwing: [0.4, 1.0],
    angle: [0.4, 0.9],
    outerBias: 0.75,
    hookChance: 0.1,
    clusters: [2, 3],
    fans: {
      kind: "bundle",
      count: [1, 2],
      lines: [3, 5],
      atTipChance: 0,
      len: [0.25, 0.45],
      spread: [0.025, 0.05],
      bunch: [1, 1.5],
      outline: [0, 0],
      swing: [0.15, 0.4],
      membrane: "none",
    },
  },
  sweep: {
    mainLength: 800,
    bends: [1, 2],
    swing: [0.6, 1.4],
    taper: 0.5,
    mainHook: 0,
    branches: [1, 3],
    branchLen: [0.15, 0.35],
    branchSwing: [0.4, 1.0],
    angle: [0.4, 0.9],
    outerBias: 0.75,
    hookChance: 0.2,
    clusters: [1, 2],
    fans: {
      kind: "stream",
      count: [1, 2],
      lines: [7, 12],
      atTipChance: 0.5,
      len: [0.25, 0.45],
      spread: [0.6, 1.4],
      bunch: [1, 1.8],
      outline: [-0.2, 0.3],
      swing: [0.3, 0.9],
      membrane: "fill",
    },
  },
} satisfies Record<string, Archetype>;

export type ArchetypeName = keyof typeof ARCHETYPES;
export const ARCHETYPE_NAMES = Object.keys(ARCHETYPES) as ArchetypeName[];

/** Editable deep copy of an archetype's preset (so UI edits don't mutate ARCHETYPES) */
export const defaultCurveParams = (name: ArchetypeName): Archetype =>
  structuredClone(ARCHETYPES[name]);

// TODO: antler (dichotomous forks)
