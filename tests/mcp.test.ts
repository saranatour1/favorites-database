import { beforeEach, describe, expect, test } from "vitest";
import { internal } from "../convex/_generated/api";
import http from "../convex/http";
import { mcp } from "../convex/mcp";
import { box, callTool, insertItem, makeKey, rpc, setup, tables, thing, type T } from "./helpers";

let t: T;
beforeEach(() => {
  t = setup();
});

test("the tool setup has no risky gaps", () => {
  expect(mcp.lint()).toEqual([]);
});

describe("the owner's key", () => {
  let key: string;
  beforeEach(async () => {
    key = await makeKey(t);
  });

  test("lists the five tools", async () => {
    const { body } = await rpc(t, key, "tools/list");
    expect(body.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      "add_item", "delete_item", "list_items", "set_visibility", "update_item",
    ]);
  });

  test("adds a private draft, publishes, hides and deletes it", async () => {
    const { data } = await callTool(t, key, "add_item", thing);
    const { parts, ...text } = thing;
    expect(data).toEqual({ id: data.id, ...text, status: "draft" });
    const { id } = data;
    expect((await callTool(t, key, "set_visibility", { id, public: true })).data.status).toBe("public");
    expect((await callTool(t, key, "set_visibility", { id, public: false })).data.status).toBe("draft");
    expect((await callTool(t, key, "delete_item", { id })).data).toEqual({ deleted: thing.name });
    expect((await callTool(t, key, "delete_item", { id })).text).toContain("No item with id");
  });

  test("refuses a bad model with a reason", async () => {
    const bad = await callTool(t, key, "add_item", { ...thing, parts: [{ ...box, color: "red" }] });
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toContain('"color" must look like');
    expect((await tables(t)).items).toEqual([]);
  });

  test("lists drafts, newest first, and filters by status", async () => {
    const draft = await insertItem(t);
    const live = await insertItem(t, true);
    const ids = async (args?: object) => (await callTool(t, key, "list_items", args)).data.items.map((i: { id: string }) => i.id);
    expect(await ids()).toEqual([live, draft]);
    expect(await ids({ status: "draft" })).toEqual([draft]);
  });

  test("changes text and model in one call", async () => {
    const id = await insertItem(t);
    const { data } = await callTool(t, key, "update_item", { id, name: "Lamp", parts: [box, box] });
    expect(data).toMatchObject({ name: "Lamp", summary: thing.summary });
    expect((await tables(t)).models[0].parts).toHaveLength(2);
  });
});

describe("everyone else", () => {
  const argsFor = (id: string): Record<string, object> => ({
    add_item: thing,
    list_items: {},
    update_item: { id, name: "Hacked" },
    set_visibility: { id, public: true },
    delete_item: { id },
  });
  const tools = Object.keys(argsFor(""));

  let id: string;
  beforeEach(async () => {
    id = await insertItem(t);
  });

  test.each(tools)("%s refuses a wrong key and a missing key", async (name) => {
    const before = await tables(t);
    for (const key of ["wrong", null]) expect((await callTool(t, key, name, argsFor(id)[name])).status).toBe(401);
    expect(await tables(t)).toEqual(before);
  });

  test.each(tools)("%s refuses a key for another user", async (name) => {
    const key = await makeKey(t, "somebody");
    const before = await tables(t);
    const result = await callTool(t, key, name, argsFor(id)[name]);
    expect(result).toMatchObject({ isError: true, text: "This key can't manage the items." });
    expect(result.data).toBeUndefined();
    expect(await tables(t)).toEqual(before);
  });

  test.each(tools.filter((name) => name !== "list_items"))("%s refuses a read-only key", async (name) => {
    const key = await makeKey(t, "owner", ["items:read"]);
    const before = await tables(t);
    expect((await callTool(t, key, name, argsFor(id)[name])).status).toBe(403);
    expect(await tables(t)).toEqual(before);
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
    expect(http.lookup(path, "GET")?.[2]).toBe(path);
  }
});
