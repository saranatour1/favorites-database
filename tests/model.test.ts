import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";
import { checkItem, LIMITS, type Part } from "../convex/model";
import { box } from "./helpers";

const triangle = [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]];
const dome = [[-0.5, 0.2, 0.2, 0], [0, 1, 1, 0], [0.5, 0.2, 0.2, 0]];

describe("the 3D model", () => {
  test("accepts every shape, at the limits", () => {
    const parts: Part[] = [
      { ...box, at: [-LIMITS.cm, 0, LIMITS.cm], size: [0.05, LIMITS.cm, 1], round: 1, rot: [-360, 0, 360] },
      { ...box, shape: "cylinder", taper: 3 },
      { ...box, shape: "sphere", finish: "glow" },
      { ...box, shape: "torus", color: "#ABCDEF" },
      { ...box, shape: "extrude", points: triangle },
      { ...box, shape: "extrude", points: triangle, bend: 3 },
      { ...box, shape: "lathe", points: [[0, 0], [1, 1]] },
      { ...box, shape: "shell", points: dome, holes: [[0, 0, 0.5]] },
    ];
    expect(() => checkItem({ parts: parts })).not.toThrow();
    expect(() => checkItem({ parts: Array(LIMITS.parts).fill(box) })).not.toThrow();
  });

  const bad: [string, Partial<Part>, string][] = [
    ["at with two numbers", { at: [0, 0] }, '"at"'],
    ["at too far", { at: [0, 251, 0] }, '"at"'],
    ["at NaN", { at: [0, NaN, 0] }, '"at"'],
    ["size zero", { size: [0, 1, 1] }, '"size"'],
    ["size infinite", { size: [1, Infinity, 1] }, '"size"'],
    ["rot too big", { rot: [0, 361, 0] }, '"rot"'],
    ["rot too short", { rot: [] }, '"rot"'],
    ["named color", { color: "red" }, '"color"'],
    ["short color", { color: "#abc" }, '"color"'],
    ["round above 1", { round: 1.1 }, '"round"'],
    ["negative taper", { taper: -1 }, '"taper"'],
    ["extrude without points", { shape: "extrude" }, '"points" needs 3'],
    ["extrude with two points", { shape: "extrude", points: triangle.slice(1) }, '"points" needs 3'],
    ["extrude outside the outline", { shape: "extrude", points: [...triangle, [0.6, 0]] }, "every point"],
    ["lathe with one point", { shape: "lathe", points: [[0, 0]] }, '"points" needs 2'],
    ["lathe with a negative radius", { shape: "lathe", points: [[-0.1, 0], [1, 1]] }, "every point"],
    ["shell that turns back", { shape: "shell", points: [...dome].reverse() }, "every point"],
    ["bend on a box", { bend: 3 }, "only for extrude"],
    ["bend that is too tight", { shape: "extrude", points: triangle, size: [20, 1, 1], bend: 2 }, "fit around it once"],
    ["holes in a box", { holes: [[0, 0, 1]] }, "only for shell"],
    ["points on a box", { points: triangle }, "only for extrude, lathe"],
    ["too many points", { shape: "lathe", points: Array(LIMITS.points + 1).fill([0, 0]) }, '"points" needs'],
  ];
  test.each(bad)("refuses %s and says which part", (_name, change, message) => {
    const run = () => checkItem({ parts: [box, { ...box, ...change }] });
    expect(run).toThrow(ConvexError);
    expect(run).toThrow("parts[1]");
    expect(run).toThrow(message);
  });

  test("refuses an empty model and one with too many parts", () => {
    expect(() => checkItem({ parts: [] })).toThrow("got 0");
    expect(() => checkItem({ parts: Array(LIMITS.parts + 1).fill(box) })).toThrow(`got ${LIMITS.parts + 1}`);
  });
});

test("names, summaries and categories have limits", () => {
  const long = (length: number) => "x".repeat(length);
  expect(() => checkItem({ name: long(LIMITS.name), summary: long(LIMITS.summary), category: long(LIMITS.category) })).not.toThrow();
  expect(() => checkItem({ name: "  " })).toThrow('"name"');
  expect(() => checkItem({ name: long(LIMITS.name + 1) })).toThrow('"name"');
  expect(() => checkItem({ summary: long(LIMITS.summary + 1) })).toThrow('"summary"');
  expect(() => checkItem({ category: " " })).toThrow('"category"');
  expect(() => checkItem({ category: long(LIMITS.category + 1) })).toThrow('"category"');
});

test("a link is a plain https page, and null clears it", () => {
  for (const link of ["https://example.com", "https://example.com/a/b.html", null]) {
    expect(() => checkItem({ link })).not.toThrow();
  }
  for (const link of ["", "http://example.com", "https://example.com/?ref=me", "https://example.com/#tag", "https://me@example.com", "javascript:alert(1)"]) {
    expect(() => checkItem({ link })).toThrow('"link"');
  }
});

test("a place has to be on the desk, and null clears it", () => {
  for (const stand of [{ x: 0, z: 110, turn: -180 }, null]) expect(() => checkItem({ stand })).not.toThrow();
  for (const stand of [{ x: 161, z: 0, turn: 0 }, { x: 0, z: -1, turn: 0 }, { x: 0, z: 0, turn: 181 }, { x: NaN, z: 0, turn: 0 }]) {
    expect(() => checkItem({ stand })).toThrow('"stand"');
  }
});
