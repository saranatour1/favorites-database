import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import * as items from "../convex/items";
import { box, insertItem, setup, tables, thing } from "./helpers";

test("the site gets public items only, with exactly their public fields", async () => {
  const t = setup();
  await insertItem(t);
  const id = await insertItem(t, true);
  const list = await t.query(api.items.listPublic);
  expect(list).toEqual([{ _id: id, ...thing }]);
  await t.mutation(internal.items.setVisibility, { id, public: false });
  expect(await t.query(api.items.listPublic)).toEqual([]);
});

test("listPublic is the only function that clients can call", () => {
  const open = Object.entries(items)
    .filter(([, fn]) => (fn as { isPublic?: boolean } | undefined)?.isPublic)
    .map(([name]) => name);
  expect(open).toEqual(["listPublic"]);
});

test("an item starts as a draft, and the owner can list, publish, hide and delete it", async () => {
  const t = setup();
  const { parts, ...text } = thing;
  const { id, ...added } = await t.mutation(internal.items.add, thing);
  expect(added).toEqual({ ...text, status: "draft" });
  const live = await insertItem(t, true);
  const ids = async (args = {}) => (await t.query(internal.items.listForOwner, args)).map((item) => item.id);
  expect(await ids()).toEqual([live, id]);
  expect(await ids({ status: "draft" })).toEqual([id]);
  expect((await t.mutation(internal.items.setVisibility, { id, public: true })).status).toBe("public");
  expect((await t.mutation(internal.items.setVisibility, { id, public: false })).status).toBe("draft");
  expect(await t.mutation(internal.items.remove, { id })).toEqual({ deleted: thing.name });
  await expect(t.mutation(internal.items.remove, { id })).rejects.toThrow("No item with id");
});

test("items share one category row, and a new word makes a new one", async () => {
  const t = setup();
  for (const category of ["technology", " Technology ", "garden"]) await t.mutation(internal.items.add, { ...thing, category });
  const { items, categories } = await tables(t);
  expect(categories.map(({ name }) => name)).toEqual(["technology", "garden"]);
  expect(items.map(({ categoryId }) => categoryId)).toEqual([categories[0]._id, categories[0]._id, categories[1]._id]);
});

test("an item has one model, which changes and goes with it", async () => {
  const t = setup();
  const id = await insertItem(t);
  const keep = await insertItem(t);
  await t.mutation(internal.items.update, { id, name: "Lamp", parts: [box, box] });
  const { items, models } = await tables(t);
  expect(items[0].name).toBe("Lamp");
  expect(models.map(({ itemId, parts }) => [itemId, parts.length])).toEqual([[id, 2], [keep, 1]]);
  await t.mutation(internal.items.remove, { id });
  const left = await tables(t);
  expect(left.items.map(({ _id }) => _id)).toEqual([keep]);
  expect(left.models.map(({ itemId }) => itemId)).toEqual([keep]);
});

test("a refused change saves nothing", async () => {
  const t = setup();
  const id = await insertItem(t);
  const before = await tables(t);
  const bad = { name: "Lamp", category: "garden", parts: [{ ...box, color: "red" }] };
  await expect(t.mutation(internal.items.update, { id, ...bad })).rejects.toThrow('"color"');
  await expect(t.mutation(internal.items.add, { ...thing, ...bad })).rejects.toThrow('"color"');
  expect(await tables(t)).toEqual(before);
});

test("null clears the link and the place", async () => {
  const t = setup();
  const id = await insertItem(t);
  const extra = { link: "https://example.com/lamp", stand: { x: 10, z: 20, turn: 0 } };
  expect(await t.mutation(internal.items.update, { id, ...extra })).toMatchObject(extra);
  const cleared = await t.mutation(internal.items.update, { id, link: null, stand: null });
  expect(cleared).not.toHaveProperty("link");
  expect(cleared).not.toHaveProperty("stand");
});

test("the site shows at most 200 items", async () => {
  const t = setup();
  const ids = [];
  for (let i = 0; i < 201; i++) ids.push(await insertItem(t, i < 200));
  await expect(t.mutation(internal.items.setVisibility, { id: ids[200], public: true })).rejects.toThrow("at most 200");
  expect(await t.query(api.items.listPublic)).toHaveLength(200);
});
