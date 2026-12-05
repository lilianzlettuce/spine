/* Joint Archetypes */

import type { Rng } from "./rng";

export type Range = [number, number];

/**
 * Define the rendering of one individual joint junction
 */
export interface JointStyle {
  kind: "knob" | "flat" | "tuck" | "blend"; // blend: widths merge but no knob body (extra arms at a shared node)
  size: number; // knob radius ÷ the parent's half-width at the junction (1 = no bulge)
  offset: number; // knob centre shifted toward the child, in knob radii
  lobes: number; // bumps around the rim that make the knob lopsided (0 = plain circle)
  lobeAmp: number; // bump height (scaled by LOBE_GAIN in jointShading.ts)
  lobeSharp: number; // 1 = broad soft swells … 7+ = narrow, defined ridges
  swell: number; // 0–1: how strongly the PARENT thickens toward the knob
  flare: number; // 0–1: how strongly the CHILD's root flares into the knob
}

/** Per-archetype odds and ranges, the joint equivalent of the curve archetypes. */
export interface JointArchetype {
  tuckChance: number; // child tucked behind the parent (the old look)
  flatChance: number; // thick, smooth, non-protruding connection
  // the rest of the probability is a protruding knob drawn from these ranges:
  size: Range;
  offset: Range;
  lobes: Range; // integer bump count
  lobeAmp: Range;
  lobeSharp: Range;
  swell: Range;
  flare: Range;
}

export const JOINT_PRESETS: Record<string, JointArchetype> = {
  // mostly round, bony knuckles with an occasional flat or tucked joint
  simple: {
    tuckChance: 0,
    flatChance: 0.25,
    size: [1.5, 2.1],
    offset: [0, 0.3],
    lobes: [0, 1],
    lobeAmp: [0.4, 0.6],
    lobeSharp: [1, 3],
    swell: [0.2, 1],
    flare: [0, 1],
  },
  // more lobes
  moreLobes: {
    tuckChance: 0,
    flatChance: 0.25,
    size: [1.5, 2.1],
    offset: [0, 0.3],
    lobes: [0, 7],
    lobeAmp: [0.4, 0.6],
    lobeSharp: [1, 3],
    swell: [0.2, 1],
    flare: [0, 1],
  },
  // big smooth round balls
  idk: {
    tuckChance: 0.1,
    flatChance: 0.2,
    size: [1.6, 2.4],
    offset: [0.1, 0.4],
    lobes: [1, 2],
    lobeAmp: [0.01, 0.5],
    lobeSharp: [1, 1],
    swell: [0.2, 0.8],
    flare: [0.4, 0.8],
  },
  // all
  weird: {
    tuckChance: 0,
    flatChance: 0.25,
    size: [1.5, 2],
    offset: [0, 1],
    lobes: [1, 2],
    lobeAmp: [0.05, 0.5],
    lobeSharp: [1, 3],
    swell: [0.2, 1],
    flare: [0, 1],
  },
  // lumpy knuckles with many narrow, ridgy lobes
  spiky: {
    tuckChance: 0.1,
    flatChance: 0.1,
    size: [1.4, 2.2],
    offset: [0, 0.5],
    lobes: [3, 6],
    lobeAmp: [0.2, 0.5],
    lobeSharp: [3, 7],
    swell: [0, 0.3],
    flare: [0.1, 0.5],
  },
};

/** Editable deep copy of joint preset matching an archetype name (same fallback as generate) */
export const defaultJointParams = (name: string): JointArchetype =>
  structuredClone(JOINT_PRESETS[name] ?? JOINT_PRESETS.simple);

/** Pure: roll one joint style. Use dedicated rng so adding joints doesn't change branch layout */
export function makeJointStyle(
  rng: Rng,
  archetype: JointArchetype,
): JointStyle {
  const roll = rng.next();

  if (roll < archetype.tuckChance) {
    // numeric fields are unused for tucked joints
    return {
      kind: "tuck",
      size: 1,
      offset: 0,
      lobes: 0,
      lobeAmp: 0,
      lobeSharp: 1,
      swell: 0,
      flare: 0,
    };
  }
  if (roll < archetype.tuckChance + archetype.flatChance) {
    // barely bigger than the parent, but the parent and child both blend into it
    return {
      kind: "flat",
      size: rng.range(1.05, 1.25),
      offset: 0,
      lobes: 0,
      lobeAmp: 0,
      lobeSharp: 1,
      swell: rng.range(0.7, 1),
      flare: rng.range(0.8, 1),
    };
  }
  return {
    kind: "knob",
    size: rng.range(...archetype.size),
    offset: rng.range(...archetype.offset),
    lobes: rng.int(...archetype.lobes),
    lobeAmp: rng.range(...archetype.lobeAmp),
    lobeSharp: rng.range(...archetype.lobeSharp),
    swell: rng.range(...archetype.swell),
    flare: rng.range(...archetype.flare),
  };
}
