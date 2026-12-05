import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { getToolStore } from "../../../state/store";
import {
  ARCHETYPES,
  type Archetype,
  type ConvergeSpec,
  type FanKind,
  type FanSpec,
  type Range,
} from "../../../core/archetypes";
import type { JointArchetype } from "../../../core/jointArchetypes";
import type { MembraneMode } from "../../../core/types";

/** Keys of T whose values are a number or a [min, max] Range */
type NumKey<T> = {
  [K in keyof T]-?: T[K] extends number | Range | undefined ? K : never;
}[keyof T];

/** Slider bounds for each parameter (typed values can go beyond) */
interface Field<T> {
  key: NumKey<T>;
  min: number;
  max: number;
  step: number;
}

const PI = Math.PI;

const CURVE_FIELDS: Field<Archetype>[] = [
  { key: "mainLength", min: 100, max: 2000, step: 10 },
  { key: "bends", min: 0, max: 8, step: 0.1 },
  { key: "swing", min: 0, max: 4, step: 0.05 },
  { key: "taper", min: 0, max: 20, step: 0.1 },
  { key: "mainHook", min: 0, max: 10, step: 0.1 },
  { key: "branches", min: 0, max: 30, step: 1 },
  { key: "branchLen", min: 0, max: 1, step: 0.01 },
  { key: "branchSwing", min: 0, max: 4, step: 0.05 },
  { key: "angle", min: 0, max: PI, step: 0.01 },
  { key: "outerBias", min: 0, max: 1, step: 0.01 },
  { key: "hookChance", min: 0, max: 1, step: 0.01 },
  { key: "clusters", min: 1, max: 8, step: 1 },
];

const CONVERGE_FIELDS: Field<ConvergeSpec>[] = [
  { key: "nodes", min: 0, max: 5, step: 1 },
  { key: "arms", min: 1, max: 8, step: 1 },
  { key: "onCurveChance", min: 0, max: 1, step: 0.01 },
  { key: "reach", min: 0, max: 1, step: 0.01 },
  { key: "depart", min: 0, max: PI, step: 0.01 },
  { key: "arrive", min: 0, max: PI, step: 0.01 },
  { key: "tension", min: 0, max: 1.5, step: 0.01 },
  { key: "wiggle", min: -0.5, max: 0.5, step: 0.01 },
];

const FAN_FIELDS: Field<FanSpec>[] = [
  { key: "count", min: 0, max: 5, step: 1 },
  { key: "lines", min: 1, max: 30, step: 1 },
  { key: "atTipChance", min: 0, max: 1, step: 0.01 },
  { key: "len", min: 0, max: 1, step: 0.01 },
  { key: "spread", min: 0, max: PI, step: 0.005 },
  { key: "bunch", min: 0.5, max: 4, step: 0.05 },
  { key: "outline", min: -1, max: 1, step: 0.01 },
  { key: "swing", min: 0, max: 2, step: 0.01 },
];

const JOINT_FIELDS: Field<JointArchetype>[] = [
  { key: "tuckChance", min: 0, max: 1, step: 0.01 },
  { key: "flatChance", min: 0, max: 1, step: 0.01 },
  { key: "size", min: 1, max: 4, step: 0.05 },
  { key: "offset", min: 0, max: 2, step: 0.01 },
  { key: "lobes", min: 0, max: 10, step: 1 },
  { key: "lobeAmp", min: 0, max: 1, step: 0.01 },
  { key: "lobeSharp", min: 1, max: 10, step: 0.1 },
  { key: "swell", min: 0, max: 1, step: 0.01 },
  { key: "flare", min: 0, max: 1, step: 0.01 },
];

// Specs used when the user turns converge/fans on for an archetype that lacks them
const DEFAULT_CONVERGE = ARCHETYPES.converge.converge;
const DEFAULT_FANS = ARCHETYPES.winged.fans;

/** One number as a slider and typeable number input */
function NumInput({
  label,
  value,
  field,
  onChange,
}: {
  label: string;
  value: number;
  field: Omit<Field<never>, "key">;
  onChange: (v: number) => void;
}) {
  // ignore the empty / partial input states that parse to NaN
  const set = (v: number) => !Number.isNaN(v) && onChange(v);
  return (
    <div className="flex flex-row items-center gap-1 text-xs">
      <span className="w-14 truncate">{label}</span>
      <input
        className="w-20"
        type="range"
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
      <input
        className="w-16"
        type="number"
        step={field.step}
        value={value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </div>
  );
}

/** Every numeric field of a spec object */
function ParamGroup<T extends object>({
  value,
  fields,
  onChange,
}: {
  value: T;
  fields: Field<T>[];
  onChange: (next: T) => void;
}) {
  return (
    <>
      {fields.map((f) => {
        const v = value[f.key] as number | Range;
        const key = String(f.key);
        const update = (next: number | Range) =>
          onChange({ ...value, [f.key]: next });

        if (!Array.isArray(v))
          return (
            <NumInput
              key={key}
              label={key}
              value={v}
              field={f}
              onChange={update}
            />
          );

        // keep min <= max by dragging the other end along
        return (
          <div key={key} className="flex flex-col">
            <span className="text-xs font-semibold">{key}</span>
            <NumInput
              label="min"
              value={v[0]}
              field={f}
              onChange={(lo) => update([lo, Math.max(lo, v[1])])}
            />
            <NumInput
              label="max"
              value={v[1]}
              field={f}
              onChange={(hi) => update([Math.min(v[0], hi), hi])}
            />
          </div>
        );
      })}
    </>
  );
}

/** Collapsible editor for the current archetype's curve, converge, fan and joint params */
export function ArchetypeParams() {
  const store = getToolStore("bone");
  const { curveParams, jointParams, setCurveParams, setJointParams } = useStore(
    store,
    useShallow((state) => ({
      curveParams: state.curveParams,
      jointParams: state.jointParams,
      setCurveParams: state.setCurveParams,
      setJointParams: state.setJointParams,
    })),
  );
  const { converge, fans } = curveParams;

  return (
    <details className="w-full">
      <summary className="cursor-pointer">Archetype params</summary>
      <div className="flex flex-col gap-2 pt-2">
        <h2 className="font-semibold">Curves</h2>
        <ParamGroup
          value={curveParams}
          fields={CURVE_FIELDS}
          onChange={setCurveParams}
        />

        <label className="flex flex-row items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={!!converge}
            onChange={(e) =>
              setCurveParams({
                ...curveParams,
                converge: e.target.checked
                  ? { ...DEFAULT_CONVERGE }
                  : undefined,
              })
            }
          />
          Converge
        </label>
        {converge && (
          <ParamGroup
            value={converge}
            fields={CONVERGE_FIELDS}
            onChange={(c) => setCurveParams({ ...curveParams, converge: c })}
          />
        )}

        <label className="flex flex-row items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={!!fans}
            onChange={(e) =>
              setCurveParams({
                ...curveParams,
                fans: e.target.checked ? { ...DEFAULT_FANS } : undefined,
              })
            }
          />
          Fans
        </label>
        {fans && (
          <>
            <label className="text-xs">
              kind{" "}
              <select
                value={fans.kind}
                onChange={(e) =>
                  setCurveParams({
                    ...curveParams,
                    fans: { ...fans, kind: e.target.value as FanKind },
                  })
                }
              >
                <option value="wing">wing</option>
                <option value="bundle">bundle</option>
                <option value="stream">stream</option>
              </select>
            </label>
            <label className="text-xs">
              membrane{" "}
              <select
                value={fans.membrane}
                onChange={(e) =>
                  setCurveParams({
                    ...curveParams,
                    fans: { ...fans, membrane: e.target.value as MembraneMode },
                  })
                }
              >
                <option value="none">none</option>
                <option value="hatch">hatch</option>
                <option value="fill">fill</option>
              </select>
            </label>
            <ParamGroup
              value={fans}
              fields={FAN_FIELDS}
              onChange={(f) => setCurveParams({ ...curveParams, fans: f })}
            />
          </>
        )}

        <h2 className="font-semibold">Joints</h2>
        <ParamGroup
          value={jointParams}
          fields={JOINT_FIELDS}
          onChange={setJointParams}
        />
      </div>
    </details>
  );
}
