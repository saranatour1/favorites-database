import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { callTool, countPhotos, jpeg, makeKey, setup, SITE, type T } from "./helpers";

vi.mock("convex/server", async (original) => ({
  ...(await original<typeof import("convex/server")>()),
  getServiceToken: async () => "service-token",
}));

let t: T;
beforeEach(() => {
  vi.useFakeTimers();
  t = setup();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function link(args: object = {}) {
  const { data } = await callTool(t, await makeKey(t), "add_photo", args);
  return data.phoneUrl.split("#add=")[1] as string;
}

const send = (token: string, { origin = SITE as string | null, body = jpeg() as BodyInit, headers = {} } = {}) =>
  t.fetch("/photo", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, ...(origin === null ? {} : { Origin: origin }), ...headers },
    body,
  });
const items = () => t.run((ctx) => ctx.db.query("items").collect());

test("a good link stores the cleaned photo and starts a private draft", async () => {
  const response = await send(await link({ note: "my lamp", spot: "desk" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
  const [item] = await items();
  expect(item).toMatchObject({ status: "drafting", note: "my lamp", spot: "desk", chosenSpot: "desk" });
  const stored = await t.run(async (ctx) => {
    const blob = await ctx.storage.get(item.photo!);
    return blob!.arrayBuffer();
  });
  expect(String.fromCharCode(...new Uint8Array(stored))).not.toContain("GPS");
  expect(await t.query(api.items.listPublic)).toEqual([]);
});

test("a link works once, and a bad file doesn't use it up", async () => {
  const token = await link();
  expect((await send(token, { body: "not a photo" })).status).toBe(415);
  expect((await send(token)).status).toBe(200);
  expect((await send(token)).status).toBe(401);
  expect(await items()).toHaveLength(1);
  expect(await countPhotos(t)).toBe(1);
});

test("two uploads at the same moment add one item and keep one photo", async () => {
  const token = await link();
  const statuses = (await Promise.all([send(token), send(token)])).map((r) => r.status);
  expect(statuses.sort()).toEqual([200, 401]);
  expect(await items()).toHaveLength(1);
  expect(await countPhotos(t)).toBe(1);
});

test("another site is turned away, and its attempt doesn't use the link", async () => {
  const token = await link();
  expect((await send(token, { origin: "https://evil.example" })).status).toBe(403);
  expect((await send(token, { origin: "null" })).status).toBe(403);
  expect((await send(token, { origin: null })).status).toBe(200); // curl
});

test("a wrong, empty or missing link stores nothing", async () => {
  await link();
  for (const token of ["", "0".repeat(64)]) expect((await send(token)).status).toBe(401);
  expect((await t.fetch("/photo", { method: "POST", body: jpeg() })).status).toBe(401);
  expect(await countPhotos(t)).toBe(0);
  expect(await items()).toEqual([]);
});

test("an expired link is refused, also when it expires during the upload", async () => {
  const token = await link();
  vi.setSystemTime(Date.now() + 15 * 60_000 + 1);
  expect((await send(token)).status).toBe(401);
  const [{ tokenHash }] = await t.run((ctx) => ctx.db.query("photoLinks").collect());
  const photo = await t.run((ctx) => ctx.storage.store(new Blob([jpeg()])));
  expect(await t.mutation(internal.photos.spendLink, { tokenHash, photo })).toBe(false);
  expect(await countPhotos(t)).toBe(0);
  expect(await items()).toEqual([]);
});

test("a photo over 8 MB is refused", async () => {
  const token = await link();
  expect((await send(token, { body: new Uint8Array(8 * 1024 * 1024 + 1) })).status).toBe(413);
  expect((await send(token, { headers: { "Content-Length": "9000000" } })).status).toBe(413);
});

test("the preflight allows only the site itself", async () => {
  const response = await t.fetch("/photo", { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
  expect(response.status).toBe(204);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
});

test("a slash at the end of SITE_URL does no harm", async () => {
  vi.stubEnv("SITE_URL", "https://site.example/");
  const { data } = await callTool(t, await makeKey(t), "add_photo");
  expect(data.phoneUrl).toMatch(/^https:\/\/site\.example\/#add=/);
  const response = await send(data.phoneUrl.split("#add=")[1], { origin: "https://site.example" });
  expect(response.status).toBe(200);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://site.example");
});
