import type { Joint, Curve, Sample, Pt, Fan } from "./types";
import { mulberry32, type Rng } from "./rng";
import {
  addKappa,
  curveFromCurvature,
  hermiteCurve,
  hookTail,
  lerpCurves,
  resamplePolyline,
  sineBends,
} from "./curves";
import { curveLength, pointAtDistance, turnSign } from "./sampling";
import { normalOf } from "./utils";
import {
  ARCHETYPES,
  type Archetype,
  type ArchetypeName,
  type ConvergeSpec,
  type FanSpec,
} from "./archetypes";
import {
  JOINT_PRESETS,
  makeJointStyle,
  type JointArchetype,
  type JointStyle,
} from "./jointArchetypes";

/** User-tweaked parameters that override archetype's presets */
export interface GenParams {
  curve: Archetype;
  joint: JointArchetype;
}

const STEP = 3; // sample spacing of generated child curves

/** Closest sample of `c` to `q`, ignoring the outer `margin` fraction at both ends. */
function nearestOn(c: Curve, q: Pt, margin = 0.08) {
  const len = curveLength(c.pts);
  let best = { s: len / 2, d: Infinity };
  for (const p of c.pts) {
    if (p.s < len * margin || p.s > len * (1 - margin)) continue;
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d) best = { s: p.s, d };
  }
  return best;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Joint style that can sit at a child's END: tucks only work at a root, so they become flat. */
function endStyle(rng: Rng, ja: (typeof JOINT_PRESETS)[string]): JointStyle {
  const st = makeJointStyle(rng, ja);
  return st.kind === "tuck"
    ? { ...st, kind: "flat", size: 1.2, swell: 0.8, flare: 0.9 }
    : st;
}

/** Spacing easing: x^b bunches toward u = 0; flipped bunches toward u = 1. */
const ease = (x: number, b: number, flip: boolean) =>
  flip ? 1 - Math.pow(1 - x, b) : Math.pow(x, b);

/** Length fraction across a fan: outline > 0 shortens the edges (rounded), < 0 shortens the middle (notched). */
const outlineAt = (u: number, outline: number) =>
  Math.max(
    0.2,
    outline >= 0
      ? 1 - outline * (1 - Math.sin(Math.PI * u))
      : 1 + outline * Math.sin(Math.PI * u),
  );

/** Pure: (archetype, seed) -> Scene data */
export function generate(
  name: ArchetypeName,
  seed: number,
  mainCurveSamples: Sample[] = [],
  params?: GenParams,
) {
  const A: Archetype = params?.curve ?? ARCHETYPES[name];
  const rng = mulberry32(seed);
  // Separate stream for joint looks: the branch layout stays identical to before
  const jointRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const jointArchetype =
    params?.joint ?? JOINT_PRESETS[name] ?? JOINT_PRESETS.simple;

  const curves: Curve[] = [];
  const joints: Joint[] = [];
  let counter = 0;
  const newId = () => `c${counter++}`;

  // ---- main flow curve ----
  const L = A.mainLength;
  const bends = rng.int(...A.bends);
  const swing = rng.range(...A.swing);
  const kappa = addKappa(
    sineBends(bends, swing, L, A.taper, rng.range(0, Math.PI)),
    A.mainHook
      ? hookTail(L, 0.3, A.mainHook * (rng.next() < 0.5 ? 1 : -1))
      : () => 0,
  );

  // Generate random main curve if not given
  if (mainCurveSamples.length === 0) {
    mainCurveSamples = curveFromCurvature(kappa, L, {
      x: 0,
      y: 0,
      th: rng.range(-0.3, 0.3),
    });
  }
  const main: Curve = {
    id: newId(),
    parentId: null,
    level: 0,
    attachS: 0,
    pts: mainCurveSamples,
  };
  curves.push(main);

  // ---- branches (recursive, depth-limited) ----
  function grow(parent: Curve, level: number) {
    const parentLen = curveLength(parent.pts);
    const count = level === 1 ? rng.int(...A.branches) : rng.int(0, 2);
    const nClusters = rng.int(...A.clusters);
    const centers = Array.from({ length: nClusters }, () =>
      rng.range(0.1, 0.9),
    );

    for (let i = 0; i < count; i++) {
      // clustered attachment position -> rhythm instead of even spacing
      const t = Math.min(
        0.97,
        Math.max(0.04, rng.pick(centers) + rng.gauss() * 0.08),
      );
      const d = t * parentLen;
      const p = pointAtDistance(parent.pts, d);

      // outer side of the local bend, with some rule-breakers
      const turn = turnSign(parent.pts, d) || 1;
      const outer = -turn;
      const side = rng.next() < A.outerBias ? outer : -outer;

      // length: strongest around a third along the parent, smaller on twigs
      const bumpFactor = 0.3 + 0.7 * Math.exp(-((t - 0.35) ** 2) / 0.08);
      const levelScale = level === 1 ? 1 : 0.4;
      const len =
        parentLen * rng.range(...A.branchLen) * bumpFactor * levelScale;
      if (len < 30) continue;

      // heading: leave at an angle off the parent tangent
      const th0 = p.th + side * rng.range(...A.angle);

      const n = rng.pick([0.5, 1, 1.5]);
      const curlSign = rng.next() < 0.6 ? side : -side;
      const bSwing = rng.range(...A.branchSwing);
      const k = addKappa(
        sineBends(n, curlSign * bSwing, len),
        rng.next() < A.hookChance
          ? hookTail(len, 0.35, curlSign * rng.range(2, 5))
          : () => 0,
      );

      const child: Curve = {
        id: newId(),
        parentId: parent.id,
        level,
        attachS: d,
        pts: curveFromCurvature(k, len, { x: p.x, y: p.y, th: th0 }, 3),
      };
      curves.push(child);
      joints.push({
        x: p.x,
        y: p.y,
        parentId: parent.id,
        childId: child.id,
        parentS: d,
        style: makeJointStyle(jointRng, jointArchetype),
      });
      if (level < 2) grow(child, level + 1);
    }
  }
  grow(main, 1);

  // Target-based features run AFTER free growth on their own rng streams, so archetypes
  // without them (and the free-grown layout of those with them) are unchanged.
  const fans: Fan[] = [];
  if (A.converge) converge(A.converge, mulberry32((seed ^ 0x85ebca6b) >>> 0));
  if (A.fans) makeFans(A.fans, mulberry32((seed ^ 0xc2b2ae35) >>> 0));

  return { curves, joints, fans };

  // ---- convergence: several arms aimed at one shared node ----
  function converge(C: ConvergeSpec, r: Rng) {
    const mainLen = curveLength(main.pts);
    // Sources are the free-grown main + branches (snapshot, so arms never sprout arms)
    const tree = curves.filter((c) => c.level <= 1);
    const nodes = r.int(...C.nodes);

    for (let n = 0; n < nodes; n++) {
      // 1. Where the arms meet: on an existing curve, or a free point off the main
      let node: Pt;
      let host: Curve | null = null;
      let hostS = 0;
      const branchHosts = tree.filter((c) => c.level === 1);
      if (r.next() < C.onCurveChance) {
        host = branchHosts.length ? r.pick(branchHosts) : main;
        hostS = r.range(0.35, 0.9) * curveLength(host.pts);
        node = pointAtDistance(host.pts, hostS);
      } else {
        const p = pointAtDistance(main.pts, r.range(0.2, 0.8) * mainLen);
        const nrm = normalOf(p);
        const off = (r.next() < 0.5 ? 1 : -1) * r.range(...C.reach) * mainLen;
        node = { x: p.x + nrm.x * off, y: p.y + nrm.y * off };
      }

      // 2. Sources: nearest DIFFERENT parents first (with some skipping for variety);
      //    when distinct parents run out, extra arms leave the main at other points
      const cands = tree
        .filter((c) => c !== host)
        .map((c) => ({ c, ...nearestOn(c, node) }))
        .filter((o) => o.d > 50 && o.d < mainLen * 0.8)
        .sort((a, b) => a.d - b.d);
      const nArms = r.int(...C.arms);
      const picks: { c: Curve; s: number }[] = [];
      for (const o of cands) {
        if (picks.length >= nArms) break;
        if (r.next() < 0.75) picks.push(o);
      }
      while (picks.length < nArms && host !== main) {
        const s = r.range(0.08, 0.92) * mainLen;
        const p = pointAtDistance(main.pts, s);
        if (Math.hypot(p.x - node.x, p.y - node.y) > 50)
          picks.push({ c: main, s });
        else break;
      }

      // 3. One Hermite arm per source: leave the parent at an angle, arrive at the node from its own direction
      const arms: Curve[] = [];
      for (const { c: src, s: s0 } of picks) {
        const srcLen = curveLength(src.pts);
        const s =
          Math.min(0.95, Math.max(0.05, s0 / srcLen + r.gauss() * 0.08)) *
          srcLen;
        const p = pointAtDistance(src.pts, s);
        const chordTh = Math.atan2(node.y - p.y, node.x - p.x);
        // leave along whichever way the parent faces closer to the node
        const base = Math.cos(chordTh - p.th) >= 0 ? p.th : p.th + Math.PI;
        const side = Math.sign(wrap(chordTh - base)) || 1;
        const th0 = base + side * r.range(...C.depart);
        const th1 = chordTh + r.range(-1, 1) * r.range(...C.arrive);
        const pts = hermiteCurve(
          p,
          th0,
          node,
          th1,
          STEP,
          r.range(...C.tension),
          r.range(...C.wiggle),
        );
        if (curveLength(pts) < 40) continue;
        const arm: Curve = {
          id: newId(),
          parentId: src.id,
          level: Math.min(2, Math.max(src.level, host?.level ?? 0) + 1),
          attachS: s,
          pts,
        };
        arms.push(arm);
        joints.push({
          x: p.x,
          y: p.y,
          parentId: src.id,
          childId: arm.id,
          parentS: s,
          style: makeJointStyle(r, jointArchetype),
        });
      }
      if (arms.length === 0 || (!host && arms.length < 2)) {
        // a lone arm toward a free node is just a branch; keep it
        curves.push(...arms);
        continue;
      }

      // 4. The node joint: ONE knob, the other arms blend into it
      const style = endStyle(r, jointArchetype);
      // Free node: the thickest arm hosts the knob and is drawn last of its level, so the knob covers the others' tips
      if (!host) {
        arms.sort((a, b) => b.level - a.level);
        host = arms[arms.length - 1];
        hostS = curveLength(host.pts);
      }
      curves.push(...arms);
      arms
        .filter((a) => a !== host)
        .forEach((arm, i) =>
          joints.push({
            x: node.x,
            y: node.y,
            parentId: host!.id,
            childId: arm.id,
            parentS: hostS,
            childS: curveLength(arm.pts),
            style: i === 0 ? style : { ...style, kind: "blend" },
          }),
        );
    }
  }

  // ---- fans: bundles of curves read as one surface ----
  function makeFans(F: FanSpec, r: Rng) {
    const mainLen = curveLength(main.pts);
    const count = r.int(...F.count);

    for (let f = 0; f < count; f++) {
      const nLines = Math.max(2, r.int(...F.lines));
      const bunch = r.range(...F.bunch);
      const flip = r.next() < 0.5;
      const outline = r.range(...F.outline);
      const us = Array.from({ length: nLines }, (_, i) =>
        ease(i / (nLines - 1), bunch, flip),
      );
      const ids: string[] = [];
      const push = (c: Curve) => {
        curves.push(c);
        ids.push(c.id);
      };

      if (F.kind === "bundle") {
        // Tendon: a base curve spanning two points of a host, offset into parallel strands pinched at both ends
        const hosts = curves.filter((c) => c.level <= 1);
        const host = r.next() < 0.6 ? main : r.pick(hosts);
        const hLen = curveLength(host.pts);
        const sA = r.range(0.08, 0.5) * hLen;
        const sB = Math.min(0.95 * hLen, sA + r.range(...F.len) * hLen);
        const pA = pointAtDistance(host.pts, sA);
        const pB = pointAtDistance(host.pts, sB);
        const side = r.next() < 0.5 ? 1 : -1;
        const bow = r.range(...F.swing);
        const base = hermiteCurve(
          pA,
          pA.th + side * bow,
          pB,
          pB.th - side * bow,
          STEP,
          r.range(0.3, 0.45),
        );
        const baseLen = curveLength(base);
        if (baseLen < 40) continue;
        const halfW = r.range(...F.spread) * baseLen;
        const mid = Math.floor(nLines / 2);
        us.forEach((u, i) => {
          const poly = base.map((p) => {
            const w =
              halfW *
              Math.pow(Math.max(0, Math.sin((Math.PI * p.s) / baseLen)), 0.8) *
              (2 * u - 1);
            const nrm = normalOf(p);
            return { x: p.x + nrm.x * w, y: p.y + nrm.y * w };
          });
          const c: Curve = {
            id: newId(),
            parentId: host.id,
            level: 2,
            attachS: sA,
            pts: resamplePolyline(poly, STEP, true),
          };
          push(c);
          if (i !== mid) return;
          // the middle strand carries the joints at both ends
          joints.push(
            {
              x: pA.x,
              y: pA.y,
              parentId: host.id,
              childId: c.id,
              parentS: sA,
              style: endStyle(r, jointArchetype),
            },
            {
              x: pB.x,
              y: pB.y,
              parentId: host.id,
              childId: c.id,
              parentS: sB,
              childS: curveLength(c.pts),
              style: endStyle(r, jointArchetype),
            },
          );
        });
        fans.push({ curveIds: ids, membrane: F.membrane });
        continue;
      }

      // Wing / stream: a shared root, at the main tip or along it
      const atTip = r.next() < F.atTipChance;
      const rootS = atTip ? mainLen : r.range(0.25, 0.8) * mainLen;
      const root = pointAtDistance(main.pts, rootS);
      const sideSign = r.next() < 0.5 ? 1 : -1;
      const th0 = atTip ? root.th : root.th + sideSign * r.range(0.5, 1.1);
      const len = r.range(...F.len) * mainLen;
      const spread = r.range(...F.spread);
      const swing = r.range(...F.swing);
      const lines: Sample[][] = [];

      if (F.kind === "wing") {
        // Two κ boundaries from the same root; every line is lerp(A, B, u)
        const curl = r.next() < 0.5 ? 1 : -1;
        const lenB = len * r.range(0.55, 0.85);
        const A = curveFromCurvature(
          addKappa(
            sineBends(r.pick([0.5, 1]), curl * swing, len),
            hookTail(len, 0.3, curl * r.range(0, 1.5)),
          ),
          len,
          { x: root.x, y: root.y, th: th0 + spread / 2 },
          STEP,
        );
        const B = curveFromCurvature(
          sineBends(r.pick([0.5, 1]), curl * swing * r.range(0.4, 1), lenB),
          lenB,
          { x: root.x, y: root.y, th: th0 - spread / 2 },
          STEP,
        );
        for (const u of us)
          lines.push(lerpCurves(A, B, u, outlineAt(u, outline), STEP));
      } else {
        // Streamlines of a radial-plus-rotation field centred on the root
        const rot = (r.next() < 0.5 ? 1 : -1) * swing;
        const lambda = len * r.range(0.2, 0.4);
        const phase = r.range(0, Math.PI * 2);
        const r0 = 6;
        for (const u of us) {
          const a = th0 + (u - 0.5) * spread;
          let q = {
            x: root.x + Math.cos(a) * r0,
            y: root.y + Math.sin(a) * r0,
          };
          const poly: Pt[] = [root, q];
          const lineLen = len * outlineAt(u, outline);
          for (let s = r0; s < lineLen; s += STEP) {
            const dx = q.x - root.x,
              dy = q.y - root.y;
            const d = Math.hypot(dx, dy) || 1;
            const w = rot * (1 + 0.5 * Math.sin(d / lambda + phase));
            const vx = dx / d - w * (dy / d),
              vy = dy / d + w * (dx / d);
            const vl = Math.hypot(vx, vy);
            q = { x: q.x + (vx / vl) * STEP, y: q.y + (vy / vl) * STEP };
            poly.push(q);
          }
          lines.push(resamplePolyline(poly, STEP, true));
        }
      }

      // The leading edge is a full branch with a knob over the shared root; the rest are thin vanes
      lines.forEach((pts, i) => {
        if (curveLength(pts) < 20) return;
        const c: Curve = {
          id: newId(),
          parentId: main.id,
          level: i === 0 ? 1 : 2,
          attachS: rootS,
          pts,
        };
        push(c);
        if (i === 0)
          joints.push({
            x: root.x,
            y: root.y,
            parentId: main.id,
            childId: c.id,
            parentS: rootS,
            style: endStyle(r, jointArchetype),
          });
      });
      if (ids.length >= 2) fans.push({ curveIds: ids, membrane: F.membrane });
    }
  }
}
