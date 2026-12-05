import { ARCHETYPE_NAMES, type ArchetypeName } from "../../../core/archetypes";
import { getToolStore } from "../../../state/store";
import type { RenderMode, DrawMode } from "../../../core/types";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { ArchetypeParams } from "./ArchetypeParams";

export function Controls({ title = "Bone Tool" }: { title?: string }) {
  const store = getToolStore("bone");
  const {
    archetype,
    seed,
    light,
    shadingIntensity,
    showJoints,
    scene,
    drawMode,
    renderMode,
    vineColor,
    setArchetype,
    setSeed,
    regenerate,
    setLight,
    setShadingIntensity,
    setShowJoints,
    setDrawMode,
    setRenderMode,
    setVineColor,
  } = useStore(
    store,
    useShallow((state) => ({
      archetype: state.archetype,
      seed: state.seed,
      light: state.light,
      shadingIntensity: state.shadingIntensity,
      showJoints: state.showJoints,
      scene: state.scene,
      drawMode: state.drawMode,
      renderMode: state.renderMode,
      vineColor: state.vineColor,
      setArchetype: state.setArchetype,
      setSeed: state.setSeed,
      regenerate: state.regenerate,
      setLight: state.setLight,
      setShadingIntensity: state.setShadingIntensity,
      setShowJoints: state.setShowJoints,
      setDrawMode: state.setDrawMode,
      setRenderMode: state.setRenderMode,
      setVineColor: state.setVineColor,
    })),
  );

  return (
    <aside className="w-full sm:w-75 overflow-y-scroll p-4 flex flex-col gap-3 border-r border-gray-200 bg-gray-50">
      <h1>{title}</h1>

      <div className="flex flex-row flex-wrap items-center gap-2 sm:flex-col">
        <label>
          Render Mode
          <select
            value={renderMode}
            onChange={(e) => setRenderMode(e.target.value as RenderMode)}
          >
            <option value="line">Line</option>
            <option value="vine">Vine</option>
            <option value="bone">Bone</option>
          </select>
        </label>

        <label>
          Draw Mode
          <select
            value={drawMode}
            onChange={(e) => setDrawMode(e.target.value as DrawMode)}
          >
            <option value="auto">Auto</option>
            <option value="draw">Draw</option>
          </select>
        </label>

        {drawMode === "auto" && <button onClick={regenerate}>New curve</button>}

        <label>
          Seed
          <input
            className="w-18"
            type="number"
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value) || 0)}
          />
        </label>

        <label>
          Light angle
          <input
            className="w-18"
            type="range"
            min={-Math.PI}
            max={Math.PI}
            step={0.01}
            value={light}
            onChange={(e) => setLight(Number(e.target.value))}
          />
        </label>

        <label>
          Light intensity: {shadingIntensity.toFixed(2)}
          <input
            className="w-24"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={shadingIntensity}
            onChange={(e) => setShadingIntensity(Number(e.target.value))}
          />
        </label>

        <label className="flex flex-row items-center gap-2">
          <input
            type="checkbox"
            checked={showJoints}
            onChange={(e) => setShowJoints(e.target.checked)}
          />
          Show joints
        </label>

        {/*<button onClick={() => exportPng(scene, light)}>Export PNG</button>*/}

        <p className="text-xs text-gray-600">
          {scene.spines[0]?.curves.length} curves · seed {scene.seed}
        </p>

        <div className="flex flex-row items-center gap-2">
          <label>Color:</label>
          <input
            type="color"
            id="theme-color"
            name="theme-color"
            value={vineColor}
            onChange={(e) => setVineColor(e.target.value)}
          />
        </div>

        <label>
          Archetype
          <select
            value={archetype}
            onChange={(e) => setArchetype(e.target.value as ArchetypeName)}
          >
            {ARCHETYPE_NAMES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>

        {/* per-variable overrides; reset whenever the archetype changes */}
        <ArchetypeParams />
      </div>
    </aside>
  );
}
