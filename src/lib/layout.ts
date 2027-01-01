import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { onHanger } from "./hanger";
import { rotation } from "./mesh";
import type { Pose } from "./render";

export type Item = Omit<FunctionReturnType<typeof api.items.listPublic>[number], "_id"> & { _id: string };

/** What gets drawn: clothes in the closet keep their hanger. */
export const hangs = (item: Item) => item.category === "clothes" && item.spot === "closet";
export const drawn = (item: Item) => (hangs(item) ? onHanger(item.parts) : item.parts);

/** Where an item stands. Centimetres; x from the furniture's left, y up, z out from the back. */
export type Spot = { item: Item; x: number; y: number; z: number; scale: number; pose: Pose };
export type ClosetPage = Spot[];

export const DESK = { width: 160, depth: 80, height: 74, shelfY: 128, shelfWidth: 118, shelfDepth: 24 };
export const CLOSET = { width: 132, depth: 58, height: 206, railWidth: 80, railY: 168, topY: 176, floorY: 8 };
export const CUBBIES = [140, 104, 68, 32];

const FRONT = { yaw: 0.42, pitch: 0.14 };
/** Seen from a little above, and turned towards whoever sits at the desk. */
const atDesk = (x: number): Pose => ({ yaw: 0.5 - (x / DESK.width) * 0.95, pitch: 0.24 });
const HANGING = { yaw: 1.02, pitch: 0.1 };

/** How far an item reaches from its own middle, along each axis. */
function spread(item: Item) {
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const { at, size, rot = [0, 0, 0] } of item.parts) {
    const turn = rotation(rot);
    for (let corner = 0; corner < 8; corner++) {
      const [x, y, z] = size.map((side, axis) => ((corner >> axis) & 1 ? side : -side) / 2);
      turn(x, y, z).forEach((v, axis) => {
        min[axis] = Math.min(min[axis], at[axis] + v);
        max[axis] = Math.max(max[axis], at[axis] + v);
      });
    }
  }
  return max.map((v, axis) => v - min[axis]);
}

/** Rough width and height on screen, before the exact picture is drawn. */
function size(item: Item, pose: Pose) {
  const [wide, tall, deep] = spread(item);
  return { w: wide * Math.cos(pose.yaw) + deep * Math.sin(pose.yaw) * 0.7, h: tall };
}

/** Shrinks things that are too big, and enlarges tiny ones so they can be tapped. */
const fit = ({ w, h }: { w: number; h: number }, maxW: number, maxH: number) =>
  Math.min(maxW / w, maxH / h, Math.max(1, 11 / Math.max(w, h)));

/** Stands items side by side with even gaps. Returns what didn't fit. */
function row(items: Item[], space: { x: number; width: number; maxW: number; maxH: number; y: number; z: number; most: number; apart?: number }, out: Spot[]) {
  const { apart = 4 } = space;
  const taken: { item: Item; w: number; scale: number }[] = [];
  const rest: Item[] = [];
  let used = 0;
  for (const item of items) {
    const box = size(item, FRONT);
    const scale = fit(box, space.maxW, space.maxH);
    const w = box.w * scale;
    if (taken.length < space.most && used + w + apart <= space.width) {
      taken.push({ item, w, scale });
      used += w + apart;
    } else rest.push(item);
  }
  const gap = (space.width - used) / (taken.length + 1);
  let x = space.x + gap;
  for (const { item, w, scale } of taken) {
    out.push({ item, x: x + apart / 2 + w / 2, y: space.y, z: space.z, scale, pose: FRONT });
    x += w + apart + gap;
  }
  return rest;
}

/** The first in the middle, small things next to it and the rest outside. */
function middle(items: Item[]) {
  const [first, ...rest] = items;
  const [left, right]: Item[][] = [[], []];
  rest.reverse().forEach((item, i) => (i % 4 === 0 || i % 4 === 3 ? right.push(item) : left.unshift(item)));
  return first ? [...left, first, ...right] : [];
}

export function arrange(items: Item[]): { desk: Spot[]; closet: ClosetPage[] } {
  const desk: Spot[] = [];
  const onDesk = items.filter((item) => item.spot === "desk").map((item) => ({ item, ...size(item, FRONT) }));
  onDesk.sort((a, b) => b.h - a.h);
  const just = (list: typeof onDesk) => list.map(({ item }) => item);
  // Tall things stand at the back, then what stands up, then what lies flat on the mat.
  const back = onDesk.filter(({ w, h }) => h > 20 && w > 14);
  let left = row(just(back), { x: -3, width: DESK.width + 6, maxW: 62, maxH: 66, y: 0, z: 20, most: 4, apart: 1 }, desk);
  const upright = just(onDesk.filter((thing) => thing.h > 5.5 && !back.includes(thing)).sort((a, b) => a.w - b.w));
  left = [...left, ...row(upright, { x: 12, width: DESK.width - 20, maxW: 46, maxH: 32, y: 0, z: 45, most: 8 }, desk)];
  const flat = onDesk.filter(({ h }) => h <= 5.5).sort((a, b) => b.w * b.h - a.w * a.h);
  // The desk is deeper on the right, so the widest thing too many goes there.
  const aside = flat.length > 5 ? flat.reduce((a, b) => (b.w > a.w ? b : a)) : null;
  const near = just(flat.filter((thing) => thing !== aside));
  const more = row(middle(near.slice(0, 5)), { x: 6, width: DESK.width - 14, maxW: 46, maxH: 21, y: 0, z: 66, most: 5 }, desk);
  const corner = [...(aside ? [aside.item] : []), ...near.slice(5), ...more];
  left = [...left, ...row(corner, { x: 104, width: 54, maxW: 46, maxH: 21, y: 0, z: 93, most: 3, apart: 1 }, desk)];
  left = row(left, { x: 4, width: DESK.shelfWidth - 8, maxW: 30, maxH: 24, y: DESK.shelfY - DESK.height, z: 12, most: 5 }, desk);
  for (const spot of desk) spot.pose = { ...atDesk(spot.x), pitch: size(spot.item, FRONT).h > 5.5 ? 0.24 : 0.36 };

  let clothes = items.filter((item) => item.spot === "closet" && item.category === "clothes");
  let shoes = items.filter((item) => item.spot === "closet" && item.category === "shoes");
  let others = [...items.filter((item) => item.spot === "closet" && item.category !== "clothes" && item.category !== "shoes"), ...left];
  // What's too tall for a cubby stands on the floor, under the clothes.
  const big = (item: Item) => size(item, FRONT).h > 30;
  shoes = [...others.filter(big), ...shoes];
  others = others.filter((item) => !big(item));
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
    shoes = row(shoes, { x: 3, width: CLOSET.railWidth - 6, maxW: 40, maxH: 46, y: CLOSET.floorY, z: 40, most: 3, apart: 1 }, page);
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
