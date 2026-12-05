import { create } from "zustand";
import { generate, type GenParams } from "../core/generate";
import { samplesFromStroke } from "../core/curves";
import {
  defaultCurveParams,
  type Archetype,
  type ArchetypeName,
} from "../core/archetypes";
import {
  defaultJointParams,
  type JointArchetype,
} from "../core/jointArchetypes";
import type { RenderMode, DrawMode, Scene, Pt } from "../core/types";
import type { StoreApi, UseBoundStore } from "zustand";

export type ToolId = "bone" | "flesh" | "ink" | "spine";

interface ToolState {
  archetype: ArchetypeName;
  seed: number;
  light: number;
  showJoints: boolean;
  scene: Scene; // derived from (archetype, seed); never mutated
  drawMode: DrawMode; // whether to autogenerate or take user drawing input
  renderMode: RenderMode; // how drawn lines are rendered
  vineColor: string; // color of base vines
  setArchetype: (a: ArchetypeName) => void;
  setSeed: (s: number) => void;
  regenerate: () => void;
  createStroke: (stroke: Pt[]) => void;
  setLight: (l: number) => void;
  setShowJoints: (v: boolean) => void;
  setDrawMode: (m: DrawMode) => void;
  setRenderMode: (m: RenderMode) => void;
  setVineColor: (c: string) => void;
}

export interface BoneToolState extends ToolState {
  shadingIntensity: number;
  curveParams: Archetype; // editable copy of the archetype's curve preset
  jointParams: JointArchetype; // editable copy of the archetype's joint preset
  setShadingIntensity: (intensity: number) => void;
  setCurveParams: (p: Archetype) => void;
  setJointParams: (p: JointArchetype) => void;
}

export interface SpineToolState extends ToolState {
  vertebraSpacing: number;
  vertebraScale: number;
  setVertebraSpacing: (spacing: number) => void;
  setVertebraScale: (scale: number) => void;
}

type ToolStore = UseBoundStore<StoreApi<ToolState>>;
type BoneToolStore = UseBoundStore<StoreApi<BoneToolState>>;
type SpineToolStore = UseBoundStore<StoreApi<SpineToolState>>;

const INITIAL_SEED = 69;

// Current user-edited generation params of the bone store
const boneParams = (s: BoneToolState): GenParams => ({
  curve: s.curveParams,
  joint: s.jointParams,
});

// Create a new store for a tool
function createToolStore() {
  return create<ToolState>()((set, get) => ({
    archetype: "simple",
    seed: INITIAL_SEED,
    light: -Math.PI / 4,
    showJoints: false,
    scene: {
      seed: INITIAL_SEED,
      archetype: "serpentine",
      spines: [generate("simple", INITIAL_SEED)],
    },
    drawMode: "auto",
    renderMode: "bone",
    vineColor: "#db5353",

    setArchetype: (archetype) =>
      set({
        archetype,
        scene: {
          seed: get().seed,
          archetype,
          spines: [generate(archetype, get().seed)],
        },
      }),
    setSeed: (seed) =>
      set({
        seed,
        scene: {
          seed,
          archetype: get().archetype,
          spines: [generate(get().archetype, seed)],
        },
      }),
    regenerate: () => {
      const seed = Math.floor(Math.random() * 1_000_000);
      set({
        seed,
        scene: {
          seed,
          archetype: get().archetype,
          spines: [generate(get().archetype, seed)],
        },
      });
    },
    createStroke: (stroke: Pt[]) => {
      // Create new spine from the user-drawn stroke and add it to the scene
      const newMainCurveSamples = samplesFromStroke(stroke);
      const newSeed = Math.floor(Math.random() * 1_000_000);
      set({
        scene: {
          seed: get().seed,
          archetype: get().archetype,
          spines: [
            ...get().scene.spines,
            generate(get().archetype, newSeed, newMainCurveSamples),
          ],
        },
      });
    },
    setLight: (light) => set({ light }),
    setShowJoints: (showJoints) => set({ showJoints }),
    setDrawMode: (mode) => {
      set({
        drawMode: mode,
        scene:
          mode === "auto"
            ? {
                seed: get().seed,
                archetype: get().archetype,
                spines: [generate(get().archetype, get().seed)],
              }
            : {
                seed: get().seed,
                archetype: get().archetype,
                spines: [],
              },
      });
    },
    setRenderMode: (mode) => set({ renderMode: mode }),
    setVineColor: (color) => set({ vineColor: color }),
  }));
}

export const boneStore = create<BoneToolState>()((set, get) => ({
  archetype: "simple",
  seed: INITIAL_SEED,
  light: -Math.PI / 4,
  showJoints: false,
  scene: {
    seed: INITIAL_SEED,
    archetype: "serpentine",
    spines: [generate("simple", INITIAL_SEED)],
  },
  drawMode: "auto",
  renderMode: "bone",
  vineColor: "#db5353",
  shadingIntensity: 0.7,
  curveParams: defaultCurveParams("simple"),
  jointParams: defaultJointParams("simple"),

  setArchetype: (archetype) => {
    // a new archetype resets all params to its defaults
    const params: GenParams = {
      curve: defaultCurveParams(archetype),
      joint: defaultJointParams(archetype),
    };
    set({
      archetype,
      curveParams: params.curve,
      jointParams: params.joint,
      scene: {
        seed: get().seed,
        archetype,
        spines: [generate(archetype, get().seed, [], params)],
      },
    });
  },
  setSeed: (seed) =>
    set({
      seed,
      scene: {
        seed,
        archetype: get().archetype,
        spines: [generate(get().archetype, seed, [], boneParams(get()))],
      },
    }),
  regenerate: () => {
    const seed = Math.floor(Math.random() * 1_000_000);
    set({
      seed,
      scene: {
        seed,
        archetype: get().archetype,
        spines: [generate(get().archetype, seed, [], boneParams(get()))],
      },
    });
  },
  createStroke: (stroke) => {
    const newMainCurveSamples = samplesFromStroke(stroke);
    const newSeed = Math.floor(Math.random() * 1_000_000);
    set({
      scene: {
        seed: get().seed,
        archetype: get().archetype,
        spines: [
          ...get().scene.spines,
          generate(
            get().archetype,
            newSeed,
            newMainCurveSamples,
            boneParams(get()),
          ),
        ],
      },
    });
  },
  setLight: (light) => set({ light }),
  setShowJoints: (showJoints) => set({ showJoints }),
  setDrawMode: (drawMode) =>
    set({
      drawMode,
      scene:
        drawMode === "auto"
          ? {
              seed: get().seed,
              archetype: get().archetype,
              spines: [
                generate(get().archetype, get().seed, [], boneParams(get())),
              ],
            }
          : {
              seed: get().seed,
              archetype: get().archetype,
              spines: [],
            },
    }),
  setRenderMode: (renderMode) => set({ renderMode }),
  setVineColor: (vineColor) => set({ vineColor }),
  setShadingIntensity: (shadingIntensity) => set({ shadingIntensity }),
  // param edits regenerate the auto scene; in draw mode they apply to the next stroke
  setCurveParams: (curveParams) => {
    set({ curveParams });
    if (get().drawMode === "auto") get().setSeed(get().seed);
  },
  setJointParams: (jointParams) => {
    set({ jointParams });
    if (get().drawMode === "auto") get().setSeed(get().seed);
  },
}));

export const spineStore = create<SpineToolState>()((set, get) => ({
  archetype: "simple",
  seed: INITIAL_SEED,
  light: -Math.PI / 4,
  showJoints: false,
  scene: {
    seed: INITIAL_SEED,
    archetype: "serpentine",
    spines: [generate("simple", INITIAL_SEED)],
  },
  drawMode: "auto",
  renderMode: "bone",
  vineColor: "#db5353",
  vertebraSpacing: 10,
  vertebraScale: 1,

  setArchetype: (archetype) =>
    set({
      archetype,
      scene: {
        seed: get().seed,
        archetype,
        spines: [generate(archetype, get().seed)],
      },
    }),
  setSeed: (seed) =>
    set({
      seed,
      scene: {
        seed,
        archetype: get().archetype,
        spines: [generate(get().archetype, seed)],
      },
    }),
  regenerate: () => {
    const seed = Math.floor(Math.random() * 1_000_000);
    set({
      seed,
      scene: {
        seed,
        archetype: get().archetype,
        spines: [generate(get().archetype, seed)],
      },
    });
  },
  createStroke: (stroke) => {
    const newMainCurveSamples = samplesFromStroke(stroke);
    const newSeed = Math.floor(Math.random() * 1_000_000);
    set({
      scene: {
        seed: get().seed,
        archetype: get().archetype,
        spines: [
          ...get().scene.spines,
          generate(get().archetype, newSeed, newMainCurveSamples),
        ],
      },
    });
  },
  setLight: (light) => set({ light }),
  setShowJoints: (showJoints) => set({ showJoints }),
  setDrawMode: (drawMode) =>
    set({
      drawMode,
      scene:
        drawMode === "auto"
          ? {
              seed: get().seed,
              archetype: get().archetype,
              spines: [generate(get().archetype, get().seed)],
            }
          : {
              seed: get().seed,
              archetype: get().archetype,
              spines: [],
            },
    }),
  setRenderMode: (renderMode) => set({ renderMode }),
  setVineColor: (vineColor) => set({ vineColor }),
  setVertebraSpacing: (vertebraSpacing) => set({ vertebraSpacing }),
  setVertebraScale: (vertebraScale) => set({ vertebraScale }),
}));

const toolStores: Partial<
  Record<"flesh" | "ink", ReturnType<typeof createToolStore>>
> = {};

export function getToolStore(toolId: "bone"): BoneToolStore;
export function getToolStore(toolId: "spine"): SpineToolStore;
export function getToolStore(toolId: "flesh" | "ink"): ToolStore;
export function getToolStore(
  toolId: ToolId,
): BoneToolStore | SpineToolStore | ToolStore;
export function getToolStore(
  toolId: ToolId,
): BoneToolStore | SpineToolStore | ToolStore {
  if (toolId === "bone") return boneStore;
  if (toolId === "spine") return spineStore;
  return (toolStores[toolId] ??= createToolStore());
}
