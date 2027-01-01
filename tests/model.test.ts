import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";
import { parseDraft } from "../convex/draft";
import { checkParts, checkText, LIMITS, type Part } from "../convex/model";
import { box, thing } from "./helpers";

const triangle = [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]];
const dome = [[-0.5, 0.2, 0.2, 0], [0, 1, 1, 0], [0.5, 0.2, 0.2, 0]];

describe("checkParts", () => {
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
    expect(() => checkParts(parts)).not.toThrow();
    expect(() => checkParts(Array(LIMITS.parts).fill(box))).not.toThrow();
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
    ["unknown shape", { shape: "cone" as never }, '"shape" must be one of: box'],
    ["unknown finish", { finish: "glossy" as never }, '"finish" must be one of: matte'],
    ["color in a list", { color: ["#a1b2c3"] as never }, '"color"'],
    ["shell that turns back", { shape: "shell", points: [...dome].reverse() }, "every point"],
    ["bend on a box", { bend: 3 }, "only for extrude"],
    ["bend that is too tight", { shape: "extrude", points: triangle, size: [20, 1, 1], bend: 2 }, "fit around it once"],
    ["holes in a box", { holes: [[0, 0, 1]] }, "only for shell"],
    ["points on a box", { points: triangle }, "only for extrude, lathe"],
    ["points that are text", { shape: "extrude", points: [["a", "b"], ...triangle] as never }, "every point"],
    ["points that aren't a list", { shape: "extrude", points: "abc" as never }, '"points" needs 3'],
    ["too many points", { shape: "lathe", points: Array(LIMITS.points + 1).fill([0, 0]) }, '"points" needs'],
  ];
  test.each(bad)("refuses %s and says which part", (_name, change, message) => {
    const run = () => checkParts([box, { ...box, ...change }]);
    expect(run).toThrow(ConvexError);
    expect(run).toThrow("parts[1]");
    expect(run).toThrow(message);
  });

  test("refuses an empty model and one with too many parts", () => {
    expect(() => checkParts([])).toThrow("got 0");
    expect(() => checkParts(Array(LIMITS.parts + 1).fill(box))).toThrow(`got ${LIMITS.parts + 1}`);
  });
});

test("checkText enforces the name and summary limits", () => {
  expect(() => checkText("x".repeat(LIMITS.name), "y".repeat(LIMITS.summary))).not.toThrow();
  expect(() => checkText("  ", "")).toThrow('"name"');
  expect(() => checkText("x".repeat(LIMITS.name + 1), "")).toThrow('"name"');
  expect(() => checkText("x", "y".repeat(LIMITS.summary + 1))).toThrow('"summary"');
});

describe("parseDraft", () => {
  const draft = { ...thing, leftOut: ["a shop name"] };

  test("reads the JSON out of the text around it", () => {
    expect(parseDraft(`Here it is:\n\`\`\`json\n${JSON.stringify(draft)}\n\`\`\`\nDone.`)).toEqual(draft);
  });

  test("keeps known fields only, and drops null options", () => {
    const part = { ...box, round: 0.5, rot: null, finish: null, label: "secret" };
    const out = parseDraft(JSON.stringify({ ...draft, serial: "secret", status: "public", parts: [part] }));
    expect(out).toEqual({ ...draft, parts: [{ ...box, round: 0.5 }] });
  });

  test("ignores points on a shape that has none", () => {
    const out = parseDraft(JSON.stringify({ ...draft, parts: [{ ...box, points: triangle }] }));
    expect(out.parts).toEqual([box]);
  });

  test("leftOut may be missing, and is capped at 20 strings", () => {
    expect(parseDraft(JSON.stringify(thing)).leftOut).toEqual([]);
    const many = parseDraft(JSON.stringify({ ...thing, leftOut: Array(30).fill(7) })).leftOut;
    expect(many).toEqual(Array(20).fill("7"));
  });

  test.each([
    ["nothing", "", "not valid JSON"],
    ["a refusal", "I can't see a photo.", "not valid JSON"],
    ["cut off JSON", JSON.stringify(draft).slice(0, -5), "not valid JSON"],
    ["no name", JSON.stringify({ ...draft, name: undefined }), "needs name"],
    ["parts that aren't a list", JSON.stringify({ ...draft, parts: {} }), "needs name"],
    ["an unknown category", JSON.stringify({ ...draft, category: "electronics" }), '"category" must be one of: tech'],
    ["an unknown spot", JSON.stringify({ ...draft, spot: "floor" }), '"spot" must be one of: desk, closet'],
    ["an empty model", JSON.stringify({ ...draft, parts: [] }), "got 0"],
    ["a long summary", JSON.stringify({ ...draft, summary: "x".repeat(281) }), '"summary"'],
  ])("refuses %s", (_name, reply, message) => {
    expect(() => parseDraft(reply)).toThrow(message);
  });
});
