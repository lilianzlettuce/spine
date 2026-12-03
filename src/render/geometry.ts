/**
 * Everything that depends only on the SCENE (not on light, colours or zoom): ribbons with their
 * knob blends, knob outlines, tucked-joint edges and draw order. Built once per scene and cached,
 * so a redraw caused by the light slider only redoes shading and strokes.
 */
import type { Joint, Curve, Spine } from "../core/types";
import { curveLength } from "../core/sampling";
import { baseWidth, buildRibbon, type Ribbon, type WidthBump } from "./ribbon";
import { buildKnob, type Knob } from "./jointShading";

/** A stretch of a parent's edge that should be drawn IN FRONT of its child (the old "tucked" look). */
export interface TuckEdge {
  ribbon: Ribbon;
  side: 1 | -1; // +1 = left (+normal) edge, -1 = right edge
  i0: number;
  i1: number;
}

export interface SpineGeometry {
  order: Curve[]; // back to front: twigs → branches → main
  ribbons: Map<Curve, Ribbon>;
  seeds: Map<Curve, number>;
  knobs: Map<Curve, Knob[]>; // keyed by the PARENT: a knob is drawn right after its parent
  tucks: Map<Curve, TuckEdge[]>; // keyed by the parent
}

const cache = new WeakMap<object, { unit: number; geo: SpineGeometry }>();

/** Cached by spine identity. If you mutate a spine in place (dragging), call invalidateGeometry(spine). */
export function getGeometry(
  spine: Spine,
  sceneSeed: number,
  unit: number,
): SpineGeometry {
  const hit = cache.get(spine);
  if (hit && hit.unit === unit) return hit.geo;
  const geo = buildGeometry(spine, sceneSeed, unit);
  cache.set(spine, { unit, geo });
  return geo;
}

export const invalidateGeometry = (spine: object) => cache.delete(spine);

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function buildGeometry(
  spine: Spine,
  sceneSeed: number,
  unit: number,
): SpineGeometry {
  const curves = spine.curves.filter((c) => c.pts.length >= 3);
  const byId = new Map(curves.map((c) => [c.id, c]));

  const seeds = new Map<Curve, number>();
  spine.curves.forEach((c, i) => seeds.set(c, (sceneSeed * 131 + i * 17) | 0)); // unique per curve, stable

  // ---- 1. Turn each joint into width bumps + a knob body (or a tuck record) ----
  const bumps = new Map<Curve, WidthBump[]>();
  const knobs = new Map<Curve, Knob[]>();
  const tuckJoints: { parent: Curve; child: Curve; joint: Joint }[] = [];

  spine.joints.forEach((joint, idx) => {
    const parent = byId.get(joint.parentId);
    const child = byId.get(joint.childId);
    if (!parent || !child) return;
    const style = joint.style;

    if (style.kind === "tuck") {
      tuckJoints.push({ parent, child, joint });
      return;
    }

    // Where on the child the junction is: its root (normal branch) or its END (a converging arm)
    const childLen = curveLength(child.pts);
    const childS = Math.min(joint.childS ?? 0, childLen);
    const atChildEnd = childS > 0;

    // Knob radius is relative to how thick the parent is HERE (minimum keeps twig knobs visible)
    const parentLen = curveLength(parent.pts);
    let half =
      baseWidth(parent, joint.parentS, parentLen, seeds.get(parent)!, unit) / 2;
    // At a tapered tip (converging arms, fans on the main's tip) the parent is ~0 wide: size by the child instead
    if (atChildEnd || joint.parentS >= parentLen * 0.98)
      half = Math.max(
        half,
        0.8 * (baseWidth(child, 0, childLen, seeds.get(child)!, unit) / 2),
      );
    const radius = Math.max(style.size * half, 3 * unit);

    // The parent swells toward the knob; the child flares into it at the junction-both fade out smoothly
    push(bumps, parent, {
      s: joint.parentS,
      half: radius,
      spread: radius * 2.4,
      strength: style.swell,
    });
    push(bumps, child, {
      s: childS,
      half: radius,
      spread: radius * 2.0,
      strength: style.flare,
    });

    // "blend": extra arms at a shared node merge their widths but don't stack another knob
    if (style.kind === "blend") return;

    // The knob leans toward the child's body: along it at its root, back along it at its end
    const childTh = atChildEnd
      ? (child.pts[child.pts.length - 1].th + Math.PI)
      : child.pts[0].th;
    push(
      knobs,
      parent,
      buildKnob(joint, childTh, radius, style, (sceneSeed * 977 + idx * 31) | 0),
    );
  });

  // ---- 2. Ribbons (now that every bump is known) ----
  const ribbons = new Map<Curve, Ribbon>();
  for (const c of curves)
    ribbons.set(c, buildRibbon(c, seeds.get(c)!, unit, bumps.get(c)));

  // ---- 3. Tucked joints: which stretch of which parent edge to redraw in front ----
  const tucks = new Map<Curve, TuckEdge[]>();
  for (const { parent, child, joint } of tuckJoints) {
    const ribbon = ribbons.get(parent)!;
    const n = parent.pts.length;
    const step = parent.pts[1].s - parent.pts[0].s;
    const i = Math.min(n - 1, Math.max(0, Math.round(joint.parentS / step)));
    // Child leaves toward the +normal side when sin(childHeading − parentHeading) > 0
    const side = Math.sin(child.pts[0].th - parent.pts[i].th) >= 0 ? 1 : -1;
    const reach = Math.ceil((Math.max(ribbon.width[i], 6 * unit) * 1.2) / step);
    push(tucks, parent, {
      ribbon,
      side,
      i0: Math.max(0, i - reach),
      i1: Math.min(n - 1, i + reach),
    } as TuckEdge);
  }

  // Painter's order: twigs first, main last (stable sort keeps generation order within a level)
  const order = [...curves].sort((a, b) => b.level - a.level);
  return { order, ribbons, seeds, knobs, tucks };
}
