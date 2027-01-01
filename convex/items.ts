import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
} from "./_generated/server";
import { startDraft } from "./draft";
import { checkLink, checkParts, checkStand, checkText, vCategory, vParts, vSpot, vStatus } from "./model";

const MAX_ITEMS = 200;
const STILL_DRAFTING = "This item is still being drafted. Try again in a minute.";

/** The only public function. It lists its fields one by one on purpose. */
export const listPublic = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("items"),
      name: v.string(),
      summary: v.string(),
      category: vCategory,
      spot: vSpot,
      parts: vParts,
      link: v.optional(v.string()),
      stand: v.optional(v.array(v.number())),
    }),
  ),
  handler: async (ctx) => {
    const items = await ctx.db
      .query("items")
      .withIndex("by_status", (q) => q.eq("status", "public"))
      .take(MAX_ITEMS);
    return items.map(({ _id, name, summary, category, spot, parts, link, stand }) => ({
      _id,
      name,
      summary,
      category,
      spot,
      parts,
      ...(link ? { link } : {}),
      ...(stand ? { stand } : {}),
    }));
  },
});

export const vOwnerItem = v.object({
  id: v.string(),
  name: v.string(),
  summary: v.string(),
  category: vCategory,
  spot: vSpot,
  status: vStatus,
  partCount: v.number(),
  link: v.union(v.string(), v.null()),
  stand: v.union(v.array(v.number()), v.null()),
  leftOut: v.array(v.string()),
  error: v.union(v.string(), v.null()),
});

const forOwner = (item: Doc<"items">) => ({
  id: item._id as string,
  name: item.name,
  summary: item.summary,
  category: item.category,
  spot: item.spot,
  status: item.status,
  partCount: item.parts.length,
  link: item.link ?? null,
  stand: item.stand ?? null,
  leftOut: item.leftOut ?? [],
  error: item.error ?? null,
});

async function load(ctx: MutationCtx, rawId: string) {
  const id = ctx.db.normalizeId("items", rawId);
  const item = id && (await ctx.db.get("items", id));
  if (!item) throw new ConvexError(`No item with id ${rawId}. Call list_items to see the ids.`);
  return item;
}

async function afterChange(ctx: MutationCtx, id: Id<"items">) {
  return forOwner((await ctx.db.get("items", id))!);
}

export const listForOwner = internalQuery({
  args: { status: v.optional(vStatus) },
  returns: v.array(vOwnerItem),
  handler: async (ctx, { status }) => {
    const items = status
      ? await ctx.db
          .query("items")
          .withIndex("by_status", (q) => q.eq("status", status))
          .order("desc")
          .take(MAX_ITEMS)
      : await ctx.db.query("items").order("desc").take(MAX_ITEMS);
    return items.map(forOwner);
  },
});

export const add = internalMutation({
  args: {
    name: v.string(),
    summary: v.string(),
    category: vCategory,
    spot: vSpot,
    parts: vParts,
    link: v.optional(v.string()),
    stand: v.optional(v.array(v.number())),
  },
  returns: vOwnerItem,
  handler: async (ctx, args) => {
    checkText(args.name, args.summary);
    checkParts(args.parts);
    if (args.link !== undefined) checkLink(args.link);
    if (args.stand) checkStand(args.stand);
    return afterChange(ctx, await ctx.db.insert("items", { ...args, status: "draft" }));
  },
});

export const update = internalMutation({
  args: {
    id: v.string(),
    name: v.optional(v.string()),
    summary: v.optional(v.string()),
    category: v.optional(vCategory),
    spot: v.optional(vSpot),
    parts: v.optional(vParts),
    link: v.optional(v.string()),
    stand: v.optional(v.array(v.number())),
  },
  returns: vOwnerItem,
  handler: async (ctx, { id, ...changes }) => {
    const item = await load(ctx, id);
    if (item.status === "drafting") throw new ConvexError(STILL_DRAFTING);
    checkText(changes.name ?? item.name, changes.summary ?? item.summary);
    if (changes.parts) checkParts(changes.parts);
    if (changes.link) checkLink(changes.link);
    if (changes.stand?.length) checkStand(changes.stand);
    const rescued = item.status === "failed" && changes.parts;
    await ctx.db.patch("items", item._id, {
      ...changes,
      ...(changes.link === "" ? { link: undefined } : {}),
      ...(changes.stand?.length === 0 ? { stand: undefined } : {}),
      ...(changes.spot ? { chosenSpot: changes.spot } : {}),
      ...(rescued ? { status: "draft" as const, error: undefined } : {}),
    });
    return afterChange(ctx, item._id);
  },
});

export const setVisibility = internalMutation({
  args: { id: v.string(), public: v.boolean() },
  returns: vOwnerItem,
  handler: async (ctx, args) => {
    const item = await load(ctx, args.id);
    if (args.public === (item.status === "public")) return forOwner(item);
    if (!args.public) {
      await ctx.db.patch("items", item._id, { status: "draft" });
      return afterChange(ctx, item._id);
    }
    if (item.status === "drafting") throw new ConvexError(STILL_DRAFTING);
    checkText(item.name, item.summary);
    checkParts(item.parts);
    const live = await ctx.db
      .query("items")
      .withIndex("by_status", (q) => q.eq("status", "public"))
      .take(MAX_ITEMS);
    if (live.length >= MAX_ITEMS) {
      throw new ConvexError(`The site shows at most ${MAX_ITEMS} items. Take one off the site first.`);
    }
    await ctx.db.patch("items", item._id, { status: "public", error: undefined });
    return afterChange(ctx, item._id);
  },
});

export const redraft = internalMutation({
  args: { id: v.string(), note: v.optional(v.string()) },
  returns: vOwnerItem,
  handler: async (ctx, { id, note }) => {
    const item = await load(ctx, id);
    if (item.status === "public") {
      throw new ConvexError("This item is public. Take it off the site first with set_visibility.");
    }
    if (item.status === "drafting") throw new ConvexError("This item is already being drafted.");
    if (!item.photo) {
      throw new ConvexError("This item has no photo. Call add_photo, or update_item with new parts.");
    }
    await startDraft(ctx, item._id, note);
    return afterChange(ctx, item._id);
  },
});

export const remove = internalMutation({
  args: { id: v.string() },
  returns: v.object({ deleted: v.string() }),
  handler: async (ctx, { id }) => {
    const item = await load(ctx, id);
    if (item.photo) await ctx.storage.delete(item.photo);
    await ctx.db.delete("items", item._id);
    return { deleted: item.name };
  },
});
