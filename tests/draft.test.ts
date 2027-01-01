import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { box, getItem, insertItem, setup, storePhoto, thing, type T } from "./helpers";

vi.mock("convex/server", async (original) => ({
  ...(await original<typeof import("convex/server")>()),
  getServiceToken: async () => "service-token",
}));

const RUN = 1;
let t: T;
let id: Id<"items">;
beforeEach(async () => {
  t = setup();
  id = await insertItem(t, { name: "New item", parts: [], status: "drafting", draftingSince: RUN, note: "my lamp", photo: await storePhoto(t) });
});

afterEach(() => vi.useRealTimers());

const good = JSON.stringify({ ...thing, leftOut: ["a shop name"] });
const says = (content: string) => Response.json({ choices: [{ message: { content } }] });

function stubGateway(...replies: (Response | Error)[]) {
  const gateway = vi.fn(async (_url: string, _init: RequestInit) => {
    const next = replies.shift();
    if (!next) throw new Error("The test ran out of replies.");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", gateway);
  return { gateway, sent: (n: number) => JSON.parse(gateway.mock.calls[n][1].body as string) };
}

test("success: saves a private draft from the photo and the note", async () => {
  const { gateway, sent } = stubGateway(says(good));
  await t.action(internal.draft.run, { id, run: RUN });
  expect(await getItem(t, id)).toMatchObject({ ...thing, leftOut: ["a shop name"], status: "draft" });
  expect(await t.query(api.items.listPublic)).toEqual([]);

  expect(gateway).toHaveBeenCalledTimes(1);
  expect(gateway.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer service-token" });
  expect(sent(0).provider).toEqual({ data_collection: "deny" });
  const [image, text] = sent(0).messages[1].content;
  expect(image.image_url.url).toMatch(/^data:image\/jpeg;base64,\/9j/);
  expect(text.text).toContain("my lamp");
});

test("the owner's spot wins over the model's, also in a redraft", async () => {
  vi.useFakeTimers(); // The scheduled jobs wait, so the run is started by hand.
  await t.run((ctx) => ctx.db.patch("items", id, { status: "draft", chosenSpot: "closet" }));
  stubGateway(says(good));
  await t.mutation(internal.items.redraft, { id });
  const run = (await getItem(t, id))!.draftingSince!;
  await t.action(internal.draft.run, { id, run });
  expect(await getItem(t, id)).toMatchObject({ spot: "closet", status: "draft", name: thing.name });
});

test.each([
  ["a bad color", { parts: [{ ...box, color: "red" }] }, '"color" must look like'],
  ["an unknown category", { category: "electronics" }, '"category" must be one of: tech, clothes'],
])("repair: %s is sent back with the reason", async (_name, change, reason) => {
  const bad = JSON.stringify({ ...thing, ...change });
  const { gateway, sent } = stubGateway(says(bad), says(good));
  await t.action(internal.draft.run, { id, run: RUN });
  expect(gateway).toHaveBeenCalledTimes(2);
  expect(sent(1).messages.at(-2)).toEqual({ role: "assistant", content: bad });
  expect(sent(1).messages.at(-1).content).toContain(reason);
  expect(await getItem(t, id)).toMatchObject({ status: "draft", name: thing.name });
});

test.each([
  ["two bad replies", [says("no"), says("still no")], "not valid JSON"],
  ["a gateway error", [new Response("out of credits", { status: 402 })], "402: out of credits"],
  ["a network error", [new Error("connection lost")], "connection lost"],
])("failure: %s marks the item failed and keeps the photo", async (_name, replies, message) => {
  stubGateway(...replies);
  await t.action(internal.draft.run, { id, run: RUN });
  const item = await getItem(t, id);
  expect(item).toMatchObject({ status: "failed", error: expect.stringContaining(message) });
  expect(item?.photo).toBeDefined();
});

test("failure: a missing photo never reaches the gateway", async () => {
  const { gateway } = stubGateway();
  const bare = await insertItem(t, { status: "drafting", draftingSince: RUN });
  await t.action(internal.draft.run, { id: bare, run: RUN });
  expect(gateway).not.toHaveBeenCalled();
  expect(await getItem(t, bare)).toMatchObject({ status: "failed", error: "The photo is missing." });
});

test("a late draft can't touch an item that moved on or was deleted", async () => {
  const live = await insertItem(t, { status: "public", draftingSince: RUN, name: "Lamp" });
  const draft = { ...thing, leftOut: [] };
  await t.mutation(internal.draft.finish, { id: live, run: RUN, draft });
  await t.mutation(internal.draft.fail, { id: live, run: RUN, error: "late" });
  expect(await getItem(t, live)).toMatchObject({ status: "public", name: "Lamp" });
  await t.run((ctx) => ctx.db.delete("items", id));
  expect(await t.mutation(internal.draft.finish, { id, run: RUN, draft })).toBeNull();
});

test("an older run can't end a newer one", async () => {
  await t.mutation(internal.draft.finish, { id, run: RUN - 1, draft: { ...thing, leftOut: [] } });
  await t.mutation(internal.draft.fail, { id, run: RUN - 1, error: "late" });
  expect(await getItem(t, id)).toMatchObject({ status: "drafting", name: "New item" });
});

test("a run that dies is failed after ten minutes, and can be redrafted", async () => {
  vi.useFakeTimers();
  await t.run((ctx) => ctx.db.patch("items", id, { status: "draft" }));
  await t.mutation(internal.items.redraft, { id });
  const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  const watchdog = jobs.find((job) => job.name.includes("fail"))!;
  const item = await getItem(t, id);
  expect(Math.abs(watchdog.scheduledTime - item!.draftingSince! - 10 * 60_000)).toBeLessThan(1000);
  // The run itself never gets to answer; only the watchdog does.
  await t.mutation(internal.draft.fail, watchdog.args[0] as { id: Id<"items">; run: number; error: string });
  expect(await getItem(t, id)).toMatchObject({ status: "failed", error: expect.stringContaining("redraft_item") });
  await t.mutation(internal.items.redraft, { id });
  expect(await getItem(t, id)).toMatchObject({ status: "drafting" });
});

test("the prompt covers photos that are sideways", async () => {
  const { sent } = stubGateway(says(good));
  await t.action(internal.draft.run, { id, run: RUN });
  expect(sent(0).messages[0].content).toMatch(/sideways.*right way up/);
});
