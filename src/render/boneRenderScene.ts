import type { Scene, ShadeMode, RenderMode } from "../core/types";
import type { Pt } from "../core/types";
import { curveLength } from "../core/sampling";
import { PAPER, INK, VINE_COLOR } from "../core/constants.ts";
import { inkEdge, tracePolygon } from "./ribbon";
import { hatchAlongNormal, hatchToContour } from "./hatching";
import {
  hatchKnobCircular,
  hatchKnobtoContour,
  traceKnob,
} from "./jointShading";
import { getGeometry } from "./geometry";
import { paperGrain } from "./paper";
import { drawMembranes } from "./membrane";

export interface RenderOpts {
  w: number;
  h: number;
  light: number; // radians: direction on the page pointing TOWARD the light
  showJoints: boolean;
  padding?: number;
  view?: ViewTransform; // fixed view (draw mode). If omitted, fit the scene to the canvas
  style?: RenderMode;
  vineColor?: string;
  shadingIntensity?: number;
}

export interface ViewTransform {
  k: number;
  tx: number;
  ty: number;
}

// Fit scene bbox into canvas
export function fitTransform(
  scene: Scene,
  w: number,
  h: number,
  pad = 40,
): ViewTransform {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const c of scene.spines[0].curves)
    for (const p of c.pts) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  const bw = Math.max(1, x1 - x0),
    bh = Math.max(1, y1 - y0);
  const k = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
  return { k, tx: (w - bw * k) / 2 - x0 * k, ty: (h - bh * k) / 2 - y0 * k };
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  o: RenderOpts,
): ViewTransform {
  // Background
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, o.w, o.h);

  if (scene.spines.length === 0) return o.view ?? { k: 1, tx: 0, ty: 0 };

  const v = o.view ?? fitTransform(scene, o.w, o.h, o.padding);
  const px = 1 / v.k; // size of one screen pixel in world units
  // Scale ribbon widths to the main curve's length (800 = the default generator length)
  const unit = curveLength(scene.spines[0].curves[0].pts) / 800;

  ctx.save();
  ctx.translate(v.tx, v.ty);
  ctx.scale(v.k, v.k);
  ctx.lineJoin = "round";

  // Draw curves based on render mode
  if (o.style === "line")
    drawLines(ctx, scene, {
      light: o.light,
      unit,
      px,
      showJoints: o.showJoints,
    });
  else if (o.style === "vine")
    drawRibbonCord(ctx, scene, {
      light: o.light,
      shadeMode: "hatchNormal",
      unit,
      px,
      showJoints: o.showJoints,
      shadingIntensity: o.shadingIntensity ?? 1,
      vineColor: o.vineColor ?? VINE_COLOR,
    });
  else if (o.style === "bone") {
    drawRibbonCord(ctx, scene, {
      light: o.light,
      shadeMode: "hatchContour",
      unit,
      px,
      showJoints: o.showJoints,
      shadingIntensity: o.shadingIntensity ?? 1,
      vineColor: o.vineColor ?? VINE_COLOR,
      jointColor: o.vineColor,
    });
  }

  ctx.restore();

  // Add paper grain over everything
  if (o.style !== "line") paperGrain(ctx, o.w, o.h);
  return v;
}

/**
 * Outline stroke for one edge. Drawn at double weight - fills drawn afterwards cover inner half
 */
function inkOutline(
  ctx: CanvasRenderingContext2D,
  edge: Pt[],
  seed: number,
  o: { px: number; unit: number },
) {
  // Main stroke
  ctx.globalAlpha = 1;
  inkEdge(ctx, edge, { seed, px: o.px, wobble: 0.6 * o.unit, weight: 3.6 });

  // Secondary sketchy strokes
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 2; i++) {
    inkEdge(ctx, edge, {
      seed: seed + 500 * (i + 1),
      px: o.px,
      wobble: 1.4 * o.unit,
      weight: 2.0,
    });
  }
  ctx.globalAlpha = 1;
}

/** Fill current path, then draw shading clipped to it. */
function fillAndShade(
  ctx: CanvasRenderingContext2D,
  color: string,
  shade: () => void,
) {
  ctx.fillStyle = color;
  ctx.globalAlpha = 1;
  ctx.fill();

  ctx.save();
  ctx.clip(); // uses the same path
  ctx.strokeStyle = INK;
  ctx.globalAlpha = 0.85;
  shade();
  ctx.restore();
}

/**
 * Ribbons + knobs + hatching + hand-drawn edges, in two passes:
 *
 *  A. Stroke EVERY shape's outline (double width)
 *  B. Fill + shade every shape back to front. Each fill hides the outlines of shapes beneath it
 *
 * What's left is the outline of UNION of all shapes
 */
function drawRibbonCord(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  o: {
    light: number;
    shadeMode: ShadeMode;
    unit: number;
    px: number;
    showJoints: boolean;
    shadingIntensity: number;
    vineColor: string;
    jointColor?: string;
  },
) {
  for (const spine of scene.spines) {
    // Ribbons, knobs and draw order: built once per scene, cached
    const geo = getGeometry(spine, scene.seed, o.unit);
    const knobColor = o.jointColor || o.vineColor;

    // Fan membranes sit underneath everything
    drawMembranes(ctx, spine, {
      unit: o.unit,
      px: o.px,
      seed: scene.seed,
      color: o.vineColor,
    });

    // ---- Pass A: draw all outlines ----
    ctx.strokeStyle = INK;
    for (const curve of geo.order) {
      // Ribbon outlines
      const ribbon = geo.ribbons.get(curve)!;
      const seed = geo.seeds.get(curve)!;
      inkOutline(ctx, ribbon.left, seed, o);
      inkOutline(ctx, ribbon.right, seed, o);

      // Close the open root end of the main curve (branch roots are inside their parent's knob)
      if (curve.level === 0)
        inkOutline(ctx, [ribbon.right[0], ribbon.left[0]], seed, o);

      // Knob outlines
      for (const knob of geo.knobs.get(curve) ?? []) {
        inkOutline(ctx, [...knob.outline, knob.outline[0]], knob.seed, o);
      }
    }

    // ---- Pass B: fills + shading, one curve at a time, back to front ----
    for (const curve of geo.order) {
      const ribbon = geo.ribbons.get(curve)!;
      const seed = geo.seeds.get(curve)!;

      // Branch's ribbon body
      tracePolygon(ctx, ribbon);
      fillAndShade(ctx, o.vineColor, () => {
        const shadeOpts = {
          light: o.light,
          unit: o.unit,
          px: o.px,
          seed,
          intensity: o.shadingIntensity,
        };
        if (o.shadeMode === "hatchNormal")
          hatchAlongNormal(ctx, ribbon, shadeOpts);
        else if (o.shadeMode === "hatchContour")
          hatchToContour(ctx, ribbon, shadeOpts);
      });

      // Tucked joints: redraw parent's edge in front, so child looks like it comes from behind
      ctx.strokeStyle = INK;
      ctx.globalAlpha = 1;
      for (const t of geo.tucks.get(curve) ?? []) {
        const edge = (t.side > 0 ? t.ribbon.left : t.ribbon.right).slice(
          t.i0,
          t.i1 + 1,
        );
        inkEdge(ctx, edge, {
          seed,
          px: o.px,
          wobble: 0.6 * o.unit,
          weight: 1.8,
        });
      }

      // Knobs - sit on top of parent AND hide the roots of the children
      for (const knob of geo.knobs.get(curve) ?? []) {
        traceKnob(ctx, knob);
        fillAndShade(ctx, knobColor, () => {
          if (o.shadeMode === "hatchNormal") {
            hatchKnobCircular(ctx, knob, {
              light: o.light,
              unit: o.unit,
              px: o.px,
              seed: knob.seed,
              intensity: o.shadingIntensity,
            });
          } else {
            hatchKnobtoContour(ctx, knob, {
              light: o.light,
              unit: o.unit,
              px: o.px,
              seed: knob.seed,
              intensity: o.shadingIntensity,
            });
          }
        });
      }
    }

    // Debug dots at each junction centre
    if (o.showJoints) {
      ctx.fillStyle = INK;
      ctx.globalAlpha = 1;
      for (const j of spine.joints) {
        ctx.beginPath();
        ctx.arc(j.x, j.y, 3 * o.px, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// Minimal line view, good for tuning silhouettes
function drawLines(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  o: { light: number; unit: number; px: number; showJoints: boolean },
) {
  const WIDTH = [2.4, 1.5, 0.9];
  ctx.strokeStyle = INK;
  ctx.lineCap = "round";
  for (const spine of scene.spines) {
    drawMembranes(ctx, spine, { unit: o.unit, px: o.px, seed: scene.seed });
    for (const c of [...spine.curves].sort((a, b) => b.level - a.level)) {
      ctx.lineWidth = (WIDTH[c.level] ?? 0.7) * o.px;
      ctx.beginPath();
      c.pts.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();
    }

    // Show joints as dots
    if (o.showJoints) {
      ctx.fillStyle = PAPER;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6 * o.px;
      for (const j of spine.joints) {
        ctx.beginPath();
        ctx.arc(j.x, j.y, 4.5 * o.unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}
