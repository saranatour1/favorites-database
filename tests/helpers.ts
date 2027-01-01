/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import type { Part } from "../convex/model";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{js,ts}");

export const setup = () => convexTest(schema, modules);
export type T = ReturnType<typeof setup>;

export const box: Part = { shape: "box", at: [0, 5, 0], size: [10, 10, 10], color: "#a1b2c3" };

export const thing = {
  name: "Small computer",
  category: "technology",
  spot: "desk" as const,
  parts: [box],
};

export async function insertItem(t: T, isPublic = false) {
  const { id } = await t.mutation(internal.items.add, thing);
  if (isPublic) await t.mutation(internal.items.setVisibility, { id, public: true });
  return id;
}

export const tables = (t: T) =>
  t.run(async (ctx) => ({
    items: await ctx.db.query("items").collect(),
    categories: await ctx.db.query("categories").collect(),
    models: await ctx.db.query("models").collect(),
  }));
