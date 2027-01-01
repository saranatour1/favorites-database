import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import * as draft from "../convex/draft";
import * as items from "../convex/items";
import * as mcp from "../convex/mcp";
import * as photos from "../convex/photos";
import { countPhotos, getItem, insertItem, setup, storePhoto, thing } from "./helpers";

test("listPublic returns published items only, with exactly its public fields", async () => {
  const t = setup();
  const secrets = { note: "secret note", leftOut: ["secret detail"], error: "secret error", photo: await storePhoto(t) };
  for (const status of ["draft", "drafting", "failed"] as const) await insertItem(t, { ...secrets, status });
  // Even a published row that still holds private fields must not show them.
  const id = await insertItem(t, { ...secrets, status: "public" });

  const list = await t.query(api.items.listPublic);
  expect(list).toEqual([{ _id: id, ...thing }]);
  expect(Object.keys(list[0]).sort()).toEqual(["_id", "category", "name", "parts", "spot", "summary"]);
});

test("listPublic is the only function that clients can call", () => {
  const open = Object.entries({ ...items, ...photos, ...draft, ...mcp })
    .filter(([, fn]) => (fn as { isPublic?: boolean } | undefined)?.isPublic)
    .map(([name]) => name);
  expect(open).toEqual(["listPublic"]);
});

test("publishing keeps the photo private, and unpublishing hides the item", async () => {
  const t = setup();
  const photo = await storePhoto(t);
  const id = await insertItem(t, { photo, error: "old" });
  await t.mutation(internal.items.setVisibility, { id, public: true });
  const item = await getItem(t, id);
  expect(item).toMatchObject({ status: "public", photo });
  expect(item).not.toHaveProperty("error");
  expect(await countPhotos(t)).toBe(1);
  expect(await t.query(api.items.listPublic)).toEqual([{ _id: id, ...thing }]);

  // Doing it twice is fine.
  await t.mutation(internal.items.setVisibility, { id, public: true });
  await t.mutation(internal.items.setVisibility, { id, public: false });
  expect(await t.query(api.items.listPublic)).toEqual([]);
  expect(await countPhotos(t)).toBe(1);
});

test("taking an item off the site changes public items only", async () => {
  const t = setup();
  for (const status of ["drafting", "draft", "failed"] as const) {
    const id = await insertItem(t, { status, error: "old" });
    const before = await getItem(t, id);
    await t.mutation(internal.items.setVisibility, { id, public: false });
    expect(await getItem(t, id)).toEqual(before);
  }
});

test("publishing stops at 200 items", async () => {
  const t = setup();
  for (let i = 0; i < 199; i++) await insertItem(t, { status: "public" });
  const last = await insertItem(t);
  const extra = await insertItem(t);
  await t.mutation(internal.items.setVisibility, { id: last, public: true });
  await expect(t.mutation(internal.items.setVisibility, { id: extra, public: true })).rejects.toThrow("at most 200");
  expect(await t.query(api.items.listPublic)).toHaveLength(200);
});

test("a refused publish keeps the photo and stays private", async () => {
  const t = setup();
  const photo = await storePhoto(t);
  const drafting = await insertItem(t, { photo, status: "drafting" });
  const empty = await insertItem(t, { photo, status: "failed", parts: [] });
  await expect(t.mutation(internal.items.setVisibility, { id: drafting, public: true })).rejects.toThrow("still being drafted");
  await expect(t.mutation(internal.items.setVisibility, { id: empty, public: true })).rejects.toThrow("got 0");
  expect(await countPhotos(t)).toBe(1);
  expect(await t.query(api.items.listPublic)).toEqual([]);
});
