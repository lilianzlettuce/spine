import vertebraImageUrl from "../assets/img/vertebrae/alligator_alligator_mississippiensis_vertebral_arch_cofc_osteological_collection.png";
import { PAPER } from "../core/constants";
//import vertebraImageUrl from "../assets/img/vertebrae/Wild-boar-Sus-scrofa-L3-FLMNH-8137.png";
import { curveLength, pointAtDistance } from "../core/sampling";
import type { Scene } from "../core/types";
import {
  fitTransform,
  type RenderOpts,
  type ViewTransform,
} from "./renderScene";
import { ribbonWidthAt } from "./ribbon";

// World-space distance between vertebrae
export const VERTEBRA_SPACING = 10;

let vertebraImage: HTMLImageElement | undefined;
const redrawAfterLoad = new Set<() => void>();

// Reuse one decoded image across redraws
function getVertebraImage(requestRedraw: () => void): HTMLImageElement {
  if (!vertebraImage) {
    vertebraImage = new Image();
    // Redraw any canvases that tried to render before asset finished loading
    vertebraImage.addEventListener("load", () => {
      for (const redraw of redrawAfterLoad) redraw();
      redrawAfterLoad.clear();
    });
    // Handle missing-asset errors
    vertebraImage.addEventListener("error", (event) => {
      console.error("Failed to load the vertebra image.", event);
      redrawAfterLoad.clear();
    });
    vertebraImage.src = vertebraImageUrl;
  }
  if (!vertebraImage.complete) redrawAfterLoad.add(requestRedraw);
  return vertebraImage;
}

export function renderSpineScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  options: RenderOpts,
  requestRedraw: () => void,
): ViewTransform {
  // Start redraw from clean paper background
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, options.w, options.h);
  ctx.restore();

  // Fit scene to canvas if no fixed view provided
  const view =
    options.view ??
    (scene.spines.length > 0
      ? fitTransform(scene, options.w, options.h, options.padding)
      : { k: 1, tx: 0, ty: 0 });
  if (options.style !== "bone" || scene.spines.length === 0) return view;

  // Skip vertebra drawing until shared image cache is ready
  const image = getVertebraImage(requestRedraw);
  if (!image.complete || image.naturalWidth === 0) return view;

  // Match ribbon sizing to the main curve length
  const firstCurve = scene.spines[0].curves[0];
  if (!firstCurve) return view;
  const unit = curveLength(firstCurve.pts) / 800;
  if (unit <= 0) return view;
  const spacing = Math.max(1, options.vertebraSpacing ?? VERTEBRA_SPACING);
  const scale = Math.max(0.1, options.vertebraScale ?? 1);

  // Draw all vertebrae in world coordinates using scene's view transform
  ctx.save();
  ctx.translate(view.tx, view.ty);
  ctx.scale(view.k, view.k);

  for (const spine of scene.spines) {
    // Painter order: render child curves first, then parent
    const orderedCurves = spine.curves
      .map((curve, curveIndex) => ({ curve, curveIndex }))
      .sort((a, b) => b.curve.level - a.curve.level);

    for (const { curve, curveIndex } of orderedCurves) {
      if (curve.pts.length < 2) continue;

      const seed = (scene.seed * 131 + curveIndex * 17) | 0;
      const length = curveLength(curve.pts);
      const referenceWidth = ribbonWidthAt(curve, length / 2, seed, unit);
      if (referenceWidth <= 0) continue;

      // Center sequence and keep a half-spacing margin at both ends
      const firstDistance = Math.min(spacing / 2, length / 2);
      const lastDistance = Math.max(
        firstDistance,
        length - spacing / 2,
      );
      for (
        let distance = firstDistance;
        distance <= lastDistance;
        distance += spacing
      ) {
        const point = pointAtDistance(curve.pts, distance);
        const localWidth = ribbonWidthAt(curve, distance, seed, unit);
        // Follow ribbon's width profile - floor to keep end vertebrae visible
        const height = Math.max(referenceWidth * 0.12, localWidth) * scale;
        const width = height * (image.naturalWidth / image.naturalHeight);

        // Rotate and center image's long axis onto curve tangent
        ctx.save();
        ctx.translate(point.x, point.y);
        ctx.rotate(point.th + Math.PI / 2);
        ctx.drawImage(image, -width / 2, -height / 2, width, height);
        ctx.restore();
      }
    }
  }

  // Restore the canvas transform before returning it for callers
  ctx.restore();
  return view;
}
