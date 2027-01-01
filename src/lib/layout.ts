import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { onHanger } from "./hanger";
import type { Pose } from "./render";

export type Item = Omit<FunctionReturnType<typeof api.items.listPublic>[number], "_id"> & { _id: string };

/** What gets drawn: clothes in the closet keep their hanger. */
export const hangs = (item: Item) => item.category === "clothes" && item.spot === "closet";
export const drawn = (item: Item) => (hangs(item) ? onHanger(item.parts) : item.parts);

/** Where an item stands. Centimetres; x from the furniture's left, y up, z out from the back. */
export type Spot = { item: Item; x: number; y: number; z: number; scale: number; pose: Pose };
export type ClosetPage = Spot[];

export const DESK = { width: 150, depth: 66, height: 74, shelfY: 128, shelfWidth: 118, shelfDepth: 24 };
export const CLOSET = { width: 132, depth: 58, height: 206, railWidth: 80, railY: 168, topY: 176, floorY: 8 };
export const CUBBIES = [140, 104, 68, 32];

const FRONT = { yaw: 0.42, pitch: 0.14 };
/** Seen from a little above, and turned towards whoever sits at the desk. */
const atDesk = (x: number): Pose => ({ yaw: 0.5 - (x / DESK.width) * 0.95, pitch: 0.24 });
const HANGING = { yaw: 1.02, pitch: 0.1 };

const spread = (item: Item, axis: 0 | 1 | 2) =>
  Math.max(...item.parts.map((p) => p.at[axis] + p.size[axis] / 2)) -
  Math.min(...item.parts.map((p) => p.at[axis] - p.size[axis] / 2));

/** Rough width and height on screen, before the exact picture is drawn. */
const size = (item: Item, pose: Pose) => ({
  w: spread(item, 0) * Math.cos(pose.yaw) + spread(item, 2) * Math.sin(pose.yaw),
  h: spread(item, 1),
});

/** Shrinks things that are too big, and enlarges tiny ones so they can be tapped. */
const fit = ({ w, h }: { w: number; h: number }, maxW: number, maxH: number) =>
  Math.min(maxW / w, maxH / h, Math.max(1, 11 / Math.max(w, h)));

/** Stands items side by side with even gaps. Returns what didn't fit. */
function row(items: Item[], space: { x: number; width: number; maxW: number; maxH: number; y: number; z: number; most: number }, out: Spot[]) {
  const taken: { item: Item; w: number; scale: number }[] = [];
  const rest: Item[] = [];
  let used = 0;
  for (const item of items) {
    const box = size(item, FRONT);
    const scale = fit(box, space.maxW, space.maxH);
    const w = box.w * scale;
    if (taken.length < space.most && used + w + 4 <= space.width) {
      taken.push({ item, w, scale });
      used += w + 4;
    } else rest.push(item);
  }
  const gap = (space.width - used) / (taken.length + 1);
  let x = space.x + gap;
  for (const { item, w, scale } of taken) {
    out.push({ item, x: x + 2 + w / 2, y: space.y, z: space.z, scale, pose: FRONT });
    x += w + 4 + gap;
  }
  return rest;
}

export function arrange(items: Item[]): { desk: Spot[]; closet: ClosetPage[] } {
  const desk: Spot[] = [];
  const byHeight = items
    .filter((item) => item.spot === "desk")
    .sort((a, b) => size(b, FRONT).h - size(a, FRONT).h);
  // Tall things stand at the back, low ones in front, small ones on the shelf.
  const tall = byHeight.filter((item) => size(item, FRONT).h > 16);
  const low = byHeight.filter((item) => size(item, FRONT).h <= 16);
  let left = row(tall, { x: 6, width: DESK.width - 12, maxW: 64, maxH: 46, y: 0, z: 22, most: 3 }, desk);
  left = [...left, ...row(low, { x: 10, width: DESK.width - 20, maxW: 46, maxH: 16, y: 0, z: 52, most: 4 }, desk)];
  left = row(left, { x: 4, width: DESK.shelfWidth - 8, maxW: 30, maxH: 24, y: DESK.shelfY - DESK.height, z: 12, most: 5 }, desk);
  for (const spot of desk) spot.pose = atDesk(spot.x);

  let clothes = items.filter((item) => item.spot === "closet" && item.category === "clothes");
  let shoes = items.filter((item) => item.spot === "closet" && item.category === "shoes");
  let others = [...items.filter((item) => item.spot === "closet" && item.category !== "clothes" && item.category !== "shoes"), ...left];
  const closet: ClosetPage[] = [];
  do {
    const page: Spot[] = [];
    const hung = clothes.slice(0, 6);
    clothes = clothes.slice(6);
    hung.forEach((item, i) => {
      const box = size(item, HANGING);
      const step = Math.min(13, (CLOSET.railWidth - 40) / Math.max(hung.length - 1, 1));
      page.push({
        item,
        x: CLOSET.railWidth / 2 + (i - (hung.length - 1) / 2) * step,
        y: CLOSET.railY - 5,
        z: 30 + i * 0.5,
        scale: Math.min(1.25, 104 / box.h, 62 / box.w),
        pose: HANGING,
      });
    });
    shoes = row(shoes, { x: 3, width: CLOSET.railWidth - 6, maxW: 34, maxH: 24, y: CLOSET.floorY, z: 40, most: 3 }, page);
    for (const y of CUBBIES) {
      const queue = others.length ? others : shoes;
      const rest = row(queue, { x: CLOSET.railWidth + 2, width: CLOSET.width - CLOSET.railWidth - 4, maxW: 38, maxH: 27, y, z: 34, most: 2 }, page);
      if (others.length) others = rest;
      else shoes = rest;
    }
    others = row(others, { x: 4, width: CLOSET.width - 8, maxW: 36, maxH: 22, y: CLOSET.topY, z: 34, most: 4 }, page);
    closet.push(page);
  } while (clothes.length + shoes.length + others.length > 0);
  return { desk, closet };
}
