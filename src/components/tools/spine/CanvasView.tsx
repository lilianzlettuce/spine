import { CanvasView as SharedCanvasView } from "../../CanvasView";
import { renderSpineScene } from "../../../render/spineRenderScene";

export function CanvasView() {
  return <SharedCanvasView toolId="spine" renderer={renderSpineScene} />;
}
