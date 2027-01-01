import type { Part } from "../../convex/model";
import { ItemRenderer, type Pose } from "./render";

let shared: ItemRenderer | null = null;

/** One hidden WebGL canvas draws every item in the room, once each. */
export function picture(parts: Part[], pose: Pose, target: HTMLCanvasElement) {
  shared ??= new ItemRenderer(document.createElement("canvas"));
  return shared.picture(parts, pose, 9, target);
}
