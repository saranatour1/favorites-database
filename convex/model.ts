import { ConvexError, v, type Infer } from "convex/values";

const vSpot = v.union(v.literal("desk"), v.literal("closet"));
export const vStatus = v.union(v.literal("draft"), v.literal("public"));
const vStand = v.object({ x: v.number(), z: v.number(), turn: v.number() });

export const vItem = v.object({
  name: v.string(),
  summary: v.string(),
  spot: vSpot,
  link: v.optional(v.string()),
  stand: v.optional(vStand),
});

const vPart = v.object({
  shape: v.union(
    v.literal("box"),
    v.literal("cylinder"),
    v.literal("sphere"),
    v.literal("torus"),
    v.literal("extrude"),
    v.literal("lathe"),
    v.literal("shell"),
  ),
  at: v.array(v.number()),
  size: v.array(v.number()),
  rot: v.optional(v.array(v.number())),
  color: v.string(),
  finish: v.optional(
    v.union(
      v.literal("matte"),
      v.literal("leather"),
      v.literal("satin"),
      v.literal("metal"),
      v.literal("pearl"),
      v.literal("glow"),
    ),
  ),
  round: v.optional(v.number()),
  taper: v.optional(v.number()),
  bend: v.optional(v.number()),
  points: v.optional(v.array(v.array(v.number()))),
  holes: v.optional(v.array(v.array(v.number()))),
});
export const vParts = v.array(vPart);

export const vNewItem = vItem.extend({ category: v.string(), parts: vParts });
export const vChanges = vNewItem.partial().omit("link", "stand").extend({
  link: v.optional(v.union(v.string(), v.null())),
  stand: v.optional(v.union(vStand, v.null())),
});

export type Part = Infer<typeof vPart>;
type Changes = Infer<typeof vChanges>;

export const LIMITS = { parts: 160, points: 64, holes: 120, name: 60, summary: 280, category: 30, cm: 250 };

const inRange = (n: number, min: number, max: number) => n >= min && n <= max;
const isVector = (a: number[], length: number, min: number, max: number) =>
  a.length === length && a.every((n) => inRange(n, min, max));

function ensure(valid: boolean, message: string) {
  if (!valid) throw new ConvexError(message);
}

const OUTLINES = {
  extrude: { least: 3, entry: "[x, y] from -0.5 to 0.5", fits: (p: number[]) => isVector(p, 2, -0.5, 0.5) },
  lathe: { least: 2, entry: "[radius, height] from 0 to 1", fits: (p: number[]) => isVector(p, 2, 0, 1) },
  shell: {
    least: 3,
    entry: "[along, width, height, lean], from back to front",
    fits: (p: number[], i: number, all: number[][]) =>
      isVector(p, 4, -0.5, 1) && p[1] > 0 && p[2] > 0 && (i === 0 || p[0] > all[i - 1][0]),
  },
};

function checkPart(part: Part, where: string) {
  const { shape, at, size, rot, color, round, taper, bend, points, holes } = part;
  const check = (valid: boolean, message: string) => ensure(valid, `${where}: ${message}`);
  check(isVector(at, 3, -LIMITS.cm, LIMITS.cm), '"at" must be [x, y, z] in cm.');
  check(isVector(size, 3, 0.05, LIMITS.cm), `"size" must be [width, height, depth] from 0.05 to ${LIMITS.cm} cm.`);
  check(!rot || isVector(rot, 3, -360, 360), '"rot" must be [x, y, z] in degrees.');
  check(/^#[0-9a-f]{6}$/i.test(color), '"color" must look like #a1b2c3.');
  check(round === undefined || inRange(round, 0, 1), '"round" must be 0 to 1.');
  check(taper === undefined || inRange(taper, 0, 3), '"taper" must be 0 to 3.');

  const outline = shape in OUTLINES ? OUTLINES[shape as keyof typeof OUTLINES] : null;
  if (outline) {
    const count = points?.length ?? 0;
    check(inRange(count, outline.least, LIMITS.points), `"points" needs ${outline.least} to ${LIMITS.points} entries.`);
    check(points!.every(outline.fits), `every point must be ${outline.entry}.`);
  } else check(!points, '"points" is only for extrude, lathe and shell.');

  check(
    bend === undefined || (shape === "extrude" && inRange(bend, Math.max(0.5, size[0] / 6.2), LIMITS.cm)),
    '"bend" is a radius in cm, only for extrude, and the shape must fit around it once.',
  );
  check(!holes || shape === "shell", '"holes" is only for shell.');
  check(
    !holes || (holes.length <= LIMITS.holes && holes.every((h) => isVector(h, 3, -LIMITS.cm, LIMITS.cm) && h[2] >= 0.05)),
    `"holes" takes up to ${LIMITS.holes} entries of [x, z, width] in cm.`,
  );
}

export function checkItem({ name, summary, category, link, stand, parts }: Changes) {
  const text = (value: string | undefined, max: number) =>
    value === undefined || (value.trim() !== "" && value.length <= max);
  ensure(text(name, LIMITS.name), `"name" must be 1 to ${LIMITS.name} characters.`);
  ensure(text(category, LIMITS.category), `"category" must be 1 to ${LIMITS.category} characters.`);
  ensure(!summary || summary.length <= LIMITS.summary, `"summary" must be at most ${LIMITS.summary} characters.`);
  ensure(
    link == null || (URL.canParse(link) && link.length <= 300 && /^https:\/\/[a-z0-9.-]+\.[a-z]+(\/[^?#\s]*)?$/i.test(link)),
    '"link" must be a plain https address, with nothing after a ? or #.',
  );
  ensure(
    !stand || (inRange(stand.x, 0, 160) && inRange(stand.z, 0, 110) && inRange(stand.turn, -180, 180)),
    '"stand" needs x from 0 to 160 cm, z from 0 to 110 cm and turn from -180 to 180 degrees.',
  );
  if (!parts) return;
  ensure(inRange(parts.length, 1, LIMITS.parts), `A model needs 1 to ${LIMITS.parts} parts, got ${parts.length}.`);
  parts.forEach((part, i) => checkPart(part, `parts[${i}] (${part.shape})`));
}
