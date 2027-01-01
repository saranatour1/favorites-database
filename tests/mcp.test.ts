import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import http from "../convex/http";
import { mcp } from "../convex/mcp";
import { box, callTool, countPhotos, getItem, insertItem, makeKey, rpc, setup, SITE, storePhoto, thing, type T } from "./helpers";

let t: T;
beforeEach(() => {
  vi.useFakeTimers(); // Keeps scheduled drafts from starting.
  t = setup();
});
afterEach(() => vi.useRealTimers());

test("the tool setup has no risky gaps", () => {
  expect(mcp.lint()).toEqual([]);
});

describe("the owner's key", () => {
  let key: string;
  beforeEach(async () => {
    key = await makeKey(t);
  });

  test("lists the seven tools", async () => {
    const { body } = await rpc(t, key, "tools/list");
    expect(body.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      "add_item", "add_photo", "delete_item", "list_items", "redraft_item", "set_visibility", "update_item",
    ]);
  });

  test("add_photo makes a link and stores only its hash", async () => {
    const { data } = await callTool(t, key, "add_photo", { note: "my lamp", spot: "desk" });
    const token = data.phoneUrl.split("#add=")[1];
    expect(data.phoneUrl).toBe(`${SITE}/#add=${token}`);
    expect(data.curl).toContain(`${SITE}/photo`);
    expect(data.curl).toContain(token);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const links = await t.run((ctx) => ctx.db.query("photoLinks").collect());
    expect(links).toMatchObject([{ note: "my lamp", spot: "desk" }]);
    expect(Math.abs(links[0].expiresAt - Date.now() - 15 * 60_000)).toBeLessThan(1000);
    expect(JSON.stringify(links)).not.toContain(token);
  });

  test("add_item saves a private draft, and refuses a bad model with a reason", async () => {
    const { data } = await callTool(t, key, "add_item", thing);
    expect(data).toMatchObject({ name: thing.name, status: "draft", partCount: 1, leftOut: [], error: null });
    const bad = await callTool(t, key, "add_item", { ...thing, parts: [{ ...box, color: "red" }] });
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toContain('"color" must look like');
    expect(await t.run((ctx) => ctx.db.query("items").collect())).toHaveLength(1);
  });

  test("list_items shows drafts, newest first, and filters by status", async () => {
    const draft = await insertItem(t, { leftOut: ["a street name"] });
    const live = await insertItem(t, { status: "public" });
    const all = await callTool(t, key, "list_items");
    expect(all.data.items.map((i: { id: string }) => i.id)).toEqual([live, draft]);
    const drafts = await callTool(t, key, "list_items", { status: "draft" });
    expect(drafts.data.items).toMatchObject([{ id: draft, leftOut: ["a street name"] }]);
  });

  test("update_item changes only what was sent, and rescues a failed draft", async () => {
    const id = await insertItem(t, { status: "failed", parts: [], error: "No." });
    await callTool(t, key, "update_item", { id, name: "Lamp" });
    expect(await getItem(t, id)).toMatchObject({ name: "Lamp", summary: thing.summary, status: "failed" });
    const { data } = await callTool(t, key, "update_item", { id, parts: [box] });
    expect(data).toMatchObject({ status: "draft", error: null, partCount: 1 });
  });

  test("update_item is refused while drafting, and remembers a chosen spot", async () => {
    const drafting = await insertItem(t, { status: "drafting" });
    const before = await getItem(t, drafting);
    expect((await callTool(t, key, "update_item", { id: drafting, name: "Lamp" })).text).toContain("still being drafted");
    expect(await getItem(t, drafting)).toEqual(before);
    const id = await insertItem(t);
    await callTool(t, key, "update_item", { id, spot: "closet" });
    expect(await getItem(t, id)).toMatchObject({ spot: "closet", chosenSpot: "closet" });
  });

  test("set_visibility publishes and keeps the photo", async () => {
    const id = await insertItem(t, { photo: await storePhoto(t) });
    expect((await callTool(t, key, "set_visibility", { id, public: true })).data.status).toBe("public");
    expect(await countPhotos(t)).toBe(1);
    expect((await callTool(t, key, "set_visibility", { id, public: false })).data.status).toBe("draft");
  });

  test("redraft_item needs the photo, and runs once at a time", async () => {
    const bare = await insertItem(t);
    expect((await callTool(t, key, "redraft_item", { id: bare })).text).toContain("has no photo");
    const live = await insertItem(t, { photo: await storePhoto(t), status: "public" });
    expect((await callTool(t, key, "redraft_item", { id: live })).text).toContain("off the site first");
    const id = await insertItem(t, { photo: await storePhoto(t), status: "failed", error: "No." });
    const { data } = await callTool(t, key, "redraft_item", { id, note: "it is taller" });
    expect(data).toMatchObject({ status: "drafting", error: null });
    expect(await getItem(t, id)).toMatchObject({ note: "it is taller" });
    expect((await callTool(t, key, "redraft_item", { id })).text).toContain("already being drafted");
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(2); // The draft and its time limit.
  });

  test("delete_item deletes the item and its photo", async () => {
    const id = await insertItem(t, { photo: await storePhoto(t) });
    expect((await callTool(t, key, "delete_item", { id })).data).toEqual({ deleted: thing.name });
    expect(await getItem(t, id)).toBeNull();
    expect(await countPhotos(t)).toBe(0);
    expect((await callTool(t, key, "delete_item", { id })).text).toContain("No item with id");
  });
});

describe("everyone else", () => {
  const argsFor = (id: string): Record<string, object> => ({
    add_photo: {},
    add_item: thing,
    list_items: {},
    update_item: { id, name: "Hacked" },
    set_visibility: { id, public: true },
    redraft_item: { id },
    delete_item: { id },
  });
  const tools = Object.keys(argsFor(""));

  /** Everything a refused call could have changed. */
  const snapshot = () =>
    t.run(async (ctx) => ({
      items: await ctx.db.query("items").collect(),
      links: await ctx.db.query("photoLinks").collect(),
      photos: await ctx.db.system.query("_storage").collect(),
      jobs: await ctx.db.system.query("_scheduled_functions").collect(),
    }));

  let id: string;
  beforeEach(async () => {
    id = await insertItem(t, { photo: await storePhoto(t), leftOut: ["secret detail"] });
  });

  test.each(tools)("%s refuses a wrong key and a missing key", async (name) => {
    const before = await snapshot();
    for (const key of ["wrong", null]) expect((await callTool(t, key, name, argsFor(id)[name])).status).toBe(401);
    expect(await snapshot()).toEqual(before);
  });

  test.each(tools)("%s refuses a key for another user", async (name) => {
    const key = await makeKey(t, "somebody");
    const before = await snapshot();
    const result = await callTool(t, key, name, argsFor(id)[name]);
    expect(result).toMatchObject({ isError: true, text: "This key can't manage the items." });
    expect(result.data).toBeUndefined();
    expect(await snapshot()).toEqual(before);
  });

  test.each(tools.filter((name) => name !== "list_items"))("%s refuses a read-only key", async (name) => {
    const key = await makeKey(t, "owner", ["items:read"]);
    const before = await snapshot();
    expect((await callTool(t, key, name, argsFor(id)[name])).status).toBe(403);
    expect(await snapshot()).toEqual(before);
  });

  test("a read-only key can list", async () => {
    const key = await makeKey(t, "owner", ["items:read"]);
    expect((await callTool(t, key, "list_items")).data.items).toHaveLength(1);
  });

  test("a key has to match exactly", async () => {
    const { apiKey } = await t.action(internal.mcp.createApiKeyForUser, { userId: "owner" });
    expect((await rpc(t, apiKey, "ping")).status).toBe(200);
    expect((await rpc(t, `${apiKey}x`, "ping")).status).toBe(401);
  });
});

test("only POST reaches /mcp, and sign-in discovery finds nothing", async () => {
  for (const method of ["GET", "DELETE"]) {
    const response = await t.fetch("/mcp", { method });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  }
  for (const name of ["oauth-protected-resource", "oauth-protected-resource/mcp", "oauth-authorization-server"]) {
    const path = `/.well-known/${name}`;
    expect((await t.fetch(path)).status).toBe(404);
    // An exact route, so the site's catch-all can't answer.
    expect(http.lookup(path, "GET")?.[2]).toBe(path);
  }
});
