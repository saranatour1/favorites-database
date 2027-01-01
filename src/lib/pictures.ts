import { drawn, hangs, type Spot } from "./layout";
import { Renderer } from "./render";

let shared: Renderer | null = null;
const waiting = new Set<() => boolean>();
let frame = 0;

/** A few directions of light per frame, one item after another, then nothing. */
function work() {
  const [refine] = waiting;
  if (!refine()) waiting.delete(refine);
  frame = waiting.size ? requestAnimationFrame(work) : 0;
}

/** Lets a zoom or a scroll have the graphics card to itself. */
export function rest(pause: boolean) {
  cancelAnimationFrame(frame);
  frame = !pause && waiting.size ? requestAnimationFrame(work) : 0;
}

/** One hidden WebGL canvas draws every item in the room: at once, then with its real light. */
export function picture({ item, pose, scale }: Spot, pixelsPerCm: number, target: HTMLCanvasElement) {
  shared ??= new Renderer(document.createElement("canvas"));
  const { size, refine } = shared.picture(item._id, drawn(item), pose, pixelsPerCm * scale, target, !hangs(item));
  waiting.add(refine);
  frame ||= requestAnimationFrame(work);
  return { size, stop: () => void waiting.delete(refine) };
}
