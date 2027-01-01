import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { onHanger } from "./hanger";
import { rotation } from "./mesh";
import type { Thing, Vec } from "./scene";

export type Item = Omit<FunctionReturnType<typeof api.items.listPublic>[number], "_id"> & { _id: string };

/** What gets drawn: clothes in the closet keep their hanger. */
export const hangs = (item: Item) => item.category === "clothes" && item.spot === "closet";
export const drawn = (item: Item) => (hangs(item) ? onHanger(item.parts) : item.parts);

/** An item and its place in the room. */
export type Spot = { item: Item; thing: Thing };

/** Furniture in centimetres. `at` is its left back corner on the floor of the room. */
export const DESK = {
  at: [-157, 0, 2] as Vec,
  width: 160,
  depth: 80,
  height: 74,
  mat: { x: 12, z: 34, width: 102, depth: 42, height: 0.4 },
};
export const CLOSET = { at: [200, 0, 2] as Vec, width: 132, depth: 58, height: 206, railWidth: 80, railY: 168, topY: 176, floorY: 8 };
export const CUBBIES = [140, 104, 68, 32];

const DEGREE = Math.PI / 180;
/** In the closet, a little turned. Clothes hang nearly sideways. */
const [FRONT, HANGING] = [0.42, 0.95];

/** Puts an item at a spot on a piece of furniture. */
function put(item: Item, on: { at: Vec }, [x, y, z]: Vec, yaw: number, scale = 1): Spot {
  const seed = [...item.name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) / 100;
  const at: Vec = [on.at[0] + x, on.at[1] + y, on.at[2] + z];
  // The key changes with the parts, so an edited item is drawn anew.
  const id = `${item._id} ${item.parts.length} ${JSON.stringify(item.parts).length}`;
  return { item, thing: { id, parts: () => drawn(item), at, yaw, scale, seed } };
}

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
function size(item: Item, yaw: number) {
  const [wide, tall, deep] = spread(item);
  return { w: wide * Math.cos(yaw) + deep * Math.sin(yaw) * 0.7, h: tall };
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
    out.push(put(item, CLOSET, [x + apart / 2 + w / 2, space.y, space.z], FRONT, scale));
    x += w + apart + gap;
  }
  return rest;
}

/** How far the desk reaches at x. It's deeper on the right. */
const front = (x: number) => 80 + 30 * Math.min(Math.max((x - 84) / 40, 0), 1);

/** Puts things on the desk: first those with a place of their own, then the rest where there's room. */
function settle(items: Item[], out: Spot[]) {
  const taken: { x: number; z: number; w: number; d: number }[] = [];
  const { mat } = DESK;
  const settled = (item: Item, x: number, z: number, turn: number, w: number, d: number, scale = 1) => {
    taken.push({ x, z, w, d });
    const onMat = x > mat.x && x < mat.x + mat.width && z > mat.z && z < mat.z + mat.depth;
    out.push(put(item, DESK, [x, DESK.height + (onMat ? mat.height : 0), z], turn * DEGREE, scale));
  };
  for (const item of items.filter(({ stand }) => stand)) {
    const [x, z, turn] = item.stand!;
    const [wide, , deep] = spread(item);
    const [s, c] = [Math.abs(Math.sin(turn * DEGREE)), Math.abs(Math.cos(turn * DEGREE))];
    settled(item, x, z, turn, wide * c + deep * s, wide * s + deep * c);
  }
  const rest: Item[] = [];
  // Tall things first, as they belong at the back.
  const loose = items.filter(({ stand }) => !stand).map((item) => ({ item, size: spread(item) }));
  for (const { item, size } of loose.sort((a, b) => b.size[1] - a.size[1])) {
    const scale = Math.min(1, 62 / size[0], 66 / size[1], 60 / size[2]);
    const [w, d] = [size[0] * scale, size[2] * scale];
    const free = (x: number, z: number) =>
      z + d / 2 < Math.min(front(x - w / 2), front(x + w / 2)) - 1 &&
      taken.every((t) => Math.abs(t.x - x) > (t.w + w) / 2 + 1.5 || Math.abs(t.z - z) > (t.d + d) / 2 + 1.5);
    let found = false;
    for (let z = d / 2 + 2; z < 110 && !found; z += 3) {
      for (let x = w / 2 + 2; x < DESK.width - w / 2 - 1 && !found; x += 3) {
        if (!free(x, z)) continue;
        settled(item, x, z, 0, w, d, scale);
        found = true;
      }
    }
    if (!found) rest.push(item);
  }
  return rest;
}

export function arrange(items: Item[]): { desk: Spot[]; closet: Spot[][] } {
  const desk: Spot[] = [];
  // What doesn't fit on the desk goes in the closet.
  const left = settle(items.filter((item) => item.spot === "desk"), desk);

  let clothes = items.filter((item) => item.spot === "closet" && item.category === "clothes");
  let shoes = items.filter((item) => item.spot === "closet" && item.category === "shoes");
  let others = [...items.filter((item) => item.spot === "closet" && item.category !== "clothes" && item.category !== "shoes"), ...left];
  // What's too tall for a cubby stands on the floor, under the clothes.
  const big = (item: Item) => size(item, FRONT).h > 30;
  shoes = [...others.filter(big), ...shoes];
  others = others.filter((item) => !big(item));
  const closet: Spot[][] = [];
  do {
    const page: Spot[] = [];
    const hung = clothes.slice(0, 6);
    clothes = clothes.slice(6);
    hung.forEach((item, i) => {
      const top = spread(item)[1];
      const step = Math.min(13, (CLOSET.railWidth - 40) / Math.max(hung.length - 1, 1));
      const scale = Math.min(1.1, 104 / top);
      const x = CLOSET.railWidth / 2 + (i - (hung.length - 1) / 2) * step;
      page.push(put(item, CLOSET, [x, CLOSET.railY - (top + 5.2) * scale, 30], hung.length > 1 ? HANGING : FRONT, scale));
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
