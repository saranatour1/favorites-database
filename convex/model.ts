import { ConvexError, v, type Infer } from "convex/values";

export const vCategory = v.union(
  v.literal("tech"),
  v.literal("clothes"),
  v.literal("shoes"),
  v.literal("bag"),
  v.literal("book"),
  v.literal("home"),
  v.literal("other"),
);
export const vSpot = v.union(v.literal("desk"), v.literal("closet"));
export const vStatus = v.union(
  v.literal("drafting"),
  v.literal("draft"),
  v.literal("failed"),
  v.literal("public"),
);

const vFinish = v.union(
  v.literal("matte"),
  v.literal("leather"),
  v.literal("satin"),
  v.literal("metal"),
  v.literal("pearl"),
  v.literal("glow"),
);

/**
 * One solid in an item's 3D model. Units are centimetres, y is up, the item
 * stands on y = 0 and faces +z. src/lib/mesh.ts turns these into triangles.
 */
export const vPart = v.object({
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
  finish: v.optional(vFinish),
  round: v.optional(v.number()),
  taper: v.optional(v.number()),
  bend: v.optional(v.number()),
  points: v.optional(v.array(v.array(v.number()))),
  holes: v.optional(v.array(v.array(v.number()))),
});
export const vParts = v.array(vPart);

export type Part = Infer<typeof vPart>;

export const LIMITS = { parts: 160, points: 64, holes: 120, name: 60, summary: 280, cm: 250 };

const inRange = (n: unknown, min: number, max: number) =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
const isVector = (a: unknown, length: number, min: number, max: number) =>
  Array.isArray(a) && a.length === length && a.every((n) => inRange(n, min, max));

/** Throws a message that lists the choices when `value` isn't one of them. */
export function checkOneOf(choices: { members: { value: string }[] }, value: unknown, what: string) {
  const allowed = choices.members.map((m) => m.value);
  if (!allowed.includes(value as string)) {
    throw new ConvexError(`${what} must be one of: ${allowed.join(", ")}.`);
  }
}

/** Throws a message the agent can act on when a model can't be drawn. */
export function checkParts(parts: Part[]) {
  const fail = (message: string): never => {
    throw new ConvexError(message);
  };
  if (parts.length < 1 || parts.length > LIMITS.parts) {
    fail(`A model needs 1 to ${LIMITS.parts} parts, got ${parts.length}.`);
  }
  parts.forEach((part, i) => {
    const where = `parts[${i}] (${part.shape})`;
    checkOneOf(vPart.fields.shape, part.shape, `${where}: "shape"`);
    if (!isVector(part.at, 3, -LIMITS.cm, LIMITS.cm)) fail(`${where}: "at" must be [x, y, z] in cm.`);
    if (!isVector(part.size, 3, 0.05, LIMITS.cm)) {
      fail(`${where}: "size" must be [width, height, depth] from 0.05 to ${LIMITS.cm} cm.`);
    }
    if (part.rot !== undefined && !isVector(part.rot, 3, -360, 360)) fail(`${where}: "rot" must be [x, y, z] in degrees.`);
    if (typeof part.color !== "string" || !/^#[0-9a-f]{6}$/i.test(part.color)) fail(`${where}: "color" must look like #a1b2c3.`);
    if (part.finish !== undefined) checkOneOf(vFinish, part.finish, `${where}: "finish"`);
    if (part.round !== undefined && !inRange(part.round, 0, 1)) fail(`${where}: "round" must be 0 to 1.`);
    if (part.taper !== undefined && !inRange(part.taper, 0, 3)) fail(`${where}: "taper" must be 0 to 3.`);
    if (part.shape === "extrude" || part.shape === "lathe") {
      const [min, least] = part.shape === "extrude" ? [-0.5, 3] : [0, 2];
      const max = part.shape === "extrude" ? 0.5 : 1;
      const points = part.points ?? [];
      if (!Array.isArray(points) || points.length < least || points.length > LIMITS.points) {
        fail(`${where}: "points" needs ${least} to ${LIMITS.points} entries.`);
      }
      if (!points.every((p) => isVector(p, 2, min, max))) {
        fail(`${where}: every point must be [x, y] from ${min} to ${max}.`);
      }
    } else if (part.shape === "shell") {
      const points = part.points ?? [];
      if (!Array.isArray(points) || points.length < 3 || points.length > LIMITS.points) {
        fail(`${where}: "points" needs 3 to ${LIMITS.points} entries.`);
      }
      const forward = points.every((p, i) => i === 0 || p[0] > points[i - 1][0]);
      if (!forward || !points.every((p) => isVector(p, 4, -0.5, 1) && p[1] > 0 && p[2] > 0)) {
        fail(`${where}: every point must be [along, width, height, lean], from back to front.`);
      }
    } else if (part.points !== undefined) {
      fail(`${where}: "points" is only for extrude, lathe and shell.`);
    }
    if (part.bend !== undefined && (part.shape !== "extrude" || !inRange(part.bend, Math.max(0.5, part.size[0] / 6.2), LIMITS.cm))) {
      fail(`${where}: "bend" is a radius in cm, only for extrude, and the shape must fit around it once.`);
    }
    const holes = part.holes ?? [];
    if (part.holes !== undefined && part.shape !== "shell") fail(`${where}: "holes" is only for shell.`);
    if (!Array.isArray(holes) || holes.length > LIMITS.holes || !holes.every((h) => isVector(h, 3, -LIMITS.cm, LIMITS.cm) && h[2] >= 0.05)) {
      fail(`${where}: "holes" takes up to ${LIMITS.holes} entries of [x, z, width] in cm.`);
    }
  });
}

/** Throws unless the link is a plain page: no tracking or affiliate codes can hide in it. */
export function checkLink(link: string) {
  const plain = URL.canParse(link) && link.length <= 300 && /^https:\/\/[a-z0-9.-]+\.[a-z]+(\/[^?#\s]*)?$/i.test(link);
  if (!plain) throw new ConvexError('"link" must be a plain https address, with nothing after a ? or #.');
}

/** A place on the desk: cm from its left and back edges, then degrees turned. */
export function checkStand(stand: number[]) {
  const [x, z, turn] = stand;
  if (stand.length !== 3 || !inRange(x, 0, 160) || !inRange(z, 0, 110) || !inRange(turn, -180, 180)) {
    throw new ConvexError('"stand" must be [x, z, turn]: 0 to 160 cm from the left, 0 to 110 cm from the back, -180 to 180 degrees.');
  }
}

export function checkText(name: string, summary: string) {
  if (!name.trim() || name.length > LIMITS.name) {
    throw new ConvexError(`"name" must be 1 to ${LIMITS.name} characters.`);
  }
  if (summary.length > LIMITS.summary) {
    throw new ConvexError(`"summary" must be at most ${LIMITS.summary} characters.`);
  }
}
