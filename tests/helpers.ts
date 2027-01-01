/// <reference types="vite/client" />
import mcpTest from "@convex-dev/mcp/test";
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import type { Part } from "../convex/model";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{js,ts}");

export function setup() {
  const t = convexTest(schema, modules);
  mcpTest.register(t);
  return t;
}
export type T = ReturnType<typeof setup>;

export const box: Part = { shape: "box", at: [0, 5, 0], size: [10, 10, 10], color: "#a1b2c3" };

export const thing = {
  name: "Small computer",
  summary: "A plain grey box.",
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

export async function makeKey(t: T, userId = "owner", scopes?: string[]): Promise<string> {
  const { apiKey } = await t.action(internal.mcp.createApiKeyForUser, { userId, scopes });
  return apiKey;
}

export async function rpc(t: T, key: string | null, method: string, params: unknown = {}) {
  const response = await t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "MCP-Protocol-Version": "2025-06-18",
      ...(key === null ? {} : { Authorization: `Bearer ${key}` }),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return { status: response.status, body: await response.json() };
}

export async function callTool(t: T, key: string | null, name: string, args: object = {}) {
  const { status, body } = await rpc(t, key, "tools/call", { name, arguments: args });
  return {
    status,
    isError: body.result?.isError === true,
    text: body.result?.content?.[0]?.text as string | undefined,
    data: body.result?.structuredContent,
  };
}
