import { renderScene } from "../../../render/boneRenderScene";
import { CanvasView as SharedCanvasView } from "../../CanvasView";

export function CanvasView() {
  return <SharedCanvasView toolId="bone" renderer={renderScene} />;
}
