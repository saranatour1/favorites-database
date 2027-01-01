/// <reference types="vite/client" />
import mcpTest from "@convex-dev/mcp/test";
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import type { Part } from "../convex/model";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{js,ts}");

export const SITE = "https://things.convex.site";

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
  category: "tech" as const,
  spot: "desk" as const,
  parts: [box],
};

export const insertItem = (t: T, fields: Partial<Doc<"items">> = {}) =>
  t.run((ctx) => ctx.db.insert("items", { ...thing, status: "draft", ...fields }));

export const getItem = (t: T, id: Doc<"items">["_id"]) => t.run((ctx) => ctx.db.get("items", id));

export const storePhoto = (t: T) =>
  t.run((ctx) => ctx.storage.store(new Blob([jpeg()], { type: "image/jpeg" })));

export const countPhotos = (t: T) =>
  t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);

export async function makeKey(t: T, userId = "owner", scopes?: string[]): Promise<string> {
  const { apiKey } = await t.action(internal.mcp.createApiKeyForUser, { userId, scopes });
  return apiKey;
}

/** Sends one MCP request the way an agent does. */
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

// Small hand-made pictures. They have the right structure, not real pixels.

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

export const segment = (marker: number, payload: number[]) => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];

export const SOI = [0xff, 0xd8];
export const EOI = [0xff, 0xd9];
export const APP0 = segment(0xe0, ascii("JFIF\0"));
export const APP1 = segment(0xe1, ascii("Exif\0\0GPS 52.37N 4.89E"));
export const APP14 = segment(0xee, ascii("Adobe"));
export const COM = segment(0xfe, ascii("my home"));
export const DQT = segment(0xdb, [0, 1, 2, 3]);
export const DHT = segment(0xc4, [4, 5, 6]);
// A stuffed ff 00, a restart marker and a padding ff are all part of a scan.
export const SCAN = [...segment(0xda, [1, 1, 0]), 0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33, 0xff, 0xff, 0x00, 0x44];

export const bytes = (...chunks: number[][]) => new Uint8Array(chunks.flat());
export const jpeg = () => bytes(SOI, APP0, APP1, DQT, SCAN, EOI);

export const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const chunk = (type: string, data: number[] = []) => [
  0, 0, data.length >> 8, data.length & 0xff, ...ascii(type), ...data, 9, 9, 9, 9,
];
export const textBytes = ascii;
