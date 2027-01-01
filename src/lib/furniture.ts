import type { Part } from "../../convex/model";
import { CLOSET, CUBBIES, DESK } from "./layout";
import type { Thing, Vec } from "./scene";

const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, more: Partial<Part> = {}): Part => ({
  shape: "box",
  at: [x + w / 2, y + h / 2, z + d / 2],
  size: [w, h, d],
  color,
  finish: "satin",
  ...more,
});

/** A corner desk from above, in centimetres: deeper on the right. */
function desktop() {
  const points: number[][] = [];
  const corner = (x: number, z: number, from: number, r = 4) => {
    for (let i = 0; i <= 5; i++) {
      const a = ((from + i * 18) * Math.PI) / 180;
      points.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
    }
  };
  corner(4, 4, 180);
  corner(DESK.width - 4, 4, 270);
  corner(DESK.width - 6, 104, 0, 6);
  for (let i = 0; i <= 16; i++) {
    const [t, u] = [i / 16, 1 - i / 16];
    const at = (a: number, b: number, c: number, d: number) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
    points.push([at(128, 104, 106, 74), at(110, 110, 81, 80)]);
  }
  corner(4, 76, 90);
  return points.reverse().map(([x, z]) => [x / DESK.width - 0.5, 0.5 - z / 110]);
}

const LEG = "#8d8378";
const desk: Part[] = [
  { shape: "extrude", at: [80, DESK.height - 1.3, 55], size: [DESK.width, 110, 2.6], rot: [-90, 0, 0], points: desktop(), color: "#c9bca9", finish: "satin" },
  box(12, 0, 6, 8, 3, 68, LEG),
  box(140, 0, 6, 8, 3, 98, LEG),
  box(16, 65, 34, 128, 5, 4, LEG),
  box(12, 3, 36, 8, 68, 8, LEG),
  box(140, 3, 48, 8, 68, 8, LEG),
];
/** The black leather mat under the keyboard. */
const mat = [box(DESK.mat.x, DESK.height, DESK.mat.z, DESK.mat.width, DESK.mat.height, DESK.mat.depth, "#1f1d1e", { finish: "leather", round: 0.06 })];

const [TEAL, DEEP, INSIDE] = ["#2b5158", "#274a51", "#2c4d52"];
const { width, height, depth, railWidth, railY, topY, floorY } = CLOSET;
const closet: Part[] = [
  box(0, 0, 0, 3, height, depth, TEAL),
  box(width - 3, 0, 0, 3, height, depth, TEAL),
  box(0, height - 4, 0, width, 4, depth, TEAL),
  box(0, 0, 0, width, floorY, depth, TEAL),
  box(3, floorY, 0, width - 6, height - floorY - 4, 1, INSIDE, { finish: "matte" }),
  box(3, topY - 2.5, 1, width - 6, 2.5, depth - 6, DEEP),
  box(railWidth, floorY, 1, 2.5, topY - floorY - 2.5, depth - 6, DEEP),
  ...CUBBIES.map((y) => box(railWidth, y - 2.5, 1, width - railWidth - 3, 2.5, depth - 7, DEEP)),
  { shape: "cylinder", at: [3 + (railWidth - 3) / 2, railY, 30], size: [2, railWidth - 3, 2], rot: [0, 0, 90], color: "#c9973a", finish: "metal" },
];
/** A door, from its hinge. `way` is 1 for the left one and -1 for the right. */
const door = (way: 1 | -1): Part[] => {
  const wide = width / 2 - 0.3;
  const flip = (x: number, w: number) => (way === 1 ? x : -x - w);
  return [
    box(flip(0, wide), 1, 0, wide, height - 2, 2, TEAL),
    box(flip(8, wide - 16), 78, 1.9, wide - 16, 116, 0.9, "#315b63", { round: 0 }),
    box(flip(8, wide - 16), 12, 1.9, wide - 16, 56, 0.9, "#315b63", { round: 0 }),
    { shape: "sphere", at: [way * (wide - 4), 98, 4], size: [3.4, 3.4, 3.4], color: "#d6a041", finish: "metal" },
  ];
};

/** Everything in the room that isn't one of the things. `open` goes from 0 to 1. */
export function furniture(open: number): Thing[] {
  const hinge = open * 2.05;
  const from = ([x, y, z]: Vec): Vec => [CLOSET.at[0] + x, CLOSET.at[1] + y, CLOSET.at[2] + z];
  return [
    { id: "furniture desk", parts: () => desk, at: DESK.at },
    { id: "furniture mat", parts: () => mat, at: DESK.at },
    { id: "furniture closet", parts: () => closet, at: CLOSET.at },
    { id: "furniture left door", parts: () => door(1), at: from([0, 0, depth]), yaw: -hinge },
    { id: "furniture right door", parts: () => door(-1), at: from([width, 0, depth]), yaw: hinge },
  ];
}
