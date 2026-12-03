/**
 * Membranes: soft surface between neighbouring lines of a fan (wing, tendon bundle, streamline)
 * Drawn BEFORE ribbons, so the lines themselves sit on top of it
 *
 *  - "hatch": rungs connecting line i to line i+1 at matching fractions of their length (ruled surface)
 *  - "fill":  faint ink wash between the lines plus sparse, lighter rungs
 */
import type { Spine } from "../core/types";
import { curveLength, pointAtDistance } from "../core/sampling";
import { INK, VINE_COLOR } from "../core/constants";
import { hash01 } from "./noise";

export function drawMembranes(
  ctx: CanvasRenderingContext2D,
  spine: Spine,
  o: { unit: number; px: number; seed: number; color?: string },
) {
  if (!spine.fans?.length) return;
  const byId = new Map(spine.curves.map((c) => [c.id, c]));

  ctx.save();
  ctx.strokeStyle = INK;
  ctx.fillStyle = o.color || VINE_COLOR;
  ctx.lineCap = "round";

  spine.fans.forEach((fan, f) => {
    if (fan.membrane === "none") return;
    const lines = fan.curveIds
      .map((id) => byId.get(id))
      .filter((c) => c && c.pts.length >= 2);

    for (let i = 0; i + 1 < lines.length; i++) {
      const a = lines[i]!.pts,
        b = lines[i + 1]!.pts;
      const la = curveLength(a),
        lb = curveLength(b);
      const seed = (o.seed * 613 + f * 97 + i * 13) | 0;

      // Faint wash: a's edge forward, b's edge back
      if (fan.membrane === "fill") {
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        a.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        for (let k = b.length - 1; k >= 0; k--) ctx.lineTo(b[k].x, b[k].y);
        ctx.closePath();
        ctx.fill();
      }

      // Rungs at matching length fractions, jittered so they read hand-drawn
      const spacing = (fan.membrane === "fill" ? 9 : 4.5) * o.unit;
      const n = Math.max(2, Math.floor(Math.min(la, lb) / spacing));
      ctx.globalAlpha = fan.membrane === "fill" ? 0.3 : 0.55;
      ctx.lineWidth = 0.8 * o.px;
      ctx.beginPath();
      for (let k = 1; k < n; k++) {
        const t = (k + (hash01(k, seed) - 0.5) * 0.6) / n;
        // stop a little short of each line so rungs read as shading, not a ladder
        const inset = 0.1 + 0.12 * hash01(k, seed + 1);
        const p = pointAtDistance(a, t * la),
          q = pointAtDistance(b, t * lb);
        ctx.moveTo(p.x + (q.x - p.x) * inset, p.y + (q.y - p.y) * inset);
        ctx.lineTo(q.x + (p.x - q.x) * inset, q.y + (p.y - q.y) * inset);
      }
      ctx.stroke();
    }
  });

  ctx.restore();
}
