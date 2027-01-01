import type { Part } from "../../convex/model";
import { Renderer, type Pose } from "./render";

let shared: Renderer | null = null;

/** One hidden WebGL canvas draws every item in the room, once each. */
export function picture(parts: Part[], pose: Pose, pixelsPerCm: number, target: HTMLCanvasElement, stands: boolean) {
  shared ??= new Renderer(document.createElement("canvas"));
  return shared.picture(parts, pose, pixelsPerCm, target, stands);
}
