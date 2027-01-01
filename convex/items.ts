import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { checkItem, vChanges, vItem, vNewItem, vStatus } from "./model";

const MAX_ITEMS = 200;

export const vOwnerItem = vItem.extend({ id: v.string(), category: v.string(), status: vStatus });

const withStatus = (ctx: QueryCtx, status: Doc<"items">["status"]) =>
  ctx.db.query("items").withIndex("by_status", (q) => q.eq("status", status));

const modelOf = async (ctx: QueryCtx, itemId: Id<"items">) =>
  (await ctx.db
    .query("models")
    .withIndex("by_itemId", (q) => q.eq("itemId", itemId))
    .unique())!;

async function forOwner(ctx: QueryCtx, { _id, _creationTime, categoryId, ...item }: Doc<"items">) {
  return { ...item, id: _id as string, category: (await ctx.db.get("categories", categoryId))!.name };
}

async function load(ctx: QueryCtx, rawId: string) {
  const id = ctx.db.normalizeId("items", rawId);
  const item = id && (await ctx.db.get("items", id));
  if (!item) throw new ConvexError(`No item with id ${rawId}. Call list_items to see the ids.`);
  return item;
}

async function categoryId(ctx: MutationCtx, category: string) {
  const name = category.trim().toLowerCase();
  const known = await ctx.db
    .query("categories")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  return known?._id ?? (await ctx.db.insert("categories", { name }));
}

export const listPublic = query({
  args: {},
  returns: v.array(vNewItem.extend({ _id: v.id("items") })),
  handler: async (ctx) => {
    const items = await withStatus(ctx, "public").take(MAX_ITEMS);
    return await Promise.all(
      items.map(async ({ _id, name, summary, categoryId, spot, link, stand }) => {
        const [category, { parts }] = await Promise.all([ctx.db.get("categories", categoryId), modelOf(ctx, _id)]);
        return { _id, name, summary, category: category!.name, spot, link, stand, parts };
      }),
    );
  },
});

export const listForOwner = internalQuery({
  args: { status: v.optional(vStatus) },
  returns: v.array(vOwnerItem),
  handler: async (ctx, { status }) => {
    const items = status ? withStatus(ctx, status) : ctx.db.query("items");
    return await Promise.all((await items.order("desc").take(MAX_ITEMS)).map((item) => forOwner(ctx, item)));
  },
});

export const add = internalMutation({
  args: vNewItem,
  returns: vOwnerItem,
  handler: async (ctx, args) => {
    checkItem(args);
    const { category, parts, ...item } = args;
    const itemId = await ctx.db.insert("items", {
      ...item,
      categoryId: await categoryId(ctx, category),
      status: "draft",
    });
    await ctx.db.insert("models", { itemId, parts });
    return forOwner(ctx, await load(ctx, itemId));
  },
});

export const update = internalMutation({
  args: vChanges.extend({ id: v.string() }),
  returns: vOwnerItem,
  handler: async (ctx, { id, ...changes }) => {
    const { _id } = await load(ctx, id);
    checkItem(changes);
    const { category, parts, link, stand, ...rest } = changes;
    await ctx.db.patch("items", _id, {
      ...rest,
      ...(category !== undefined && { categoryId: await categoryId(ctx, category) }),
      ...(link !== undefined && { link: link ?? undefined }),
      ...(stand !== undefined && { stand: stand ?? undefined }),
    });
    if (parts) await ctx.db.patch("models", (await modelOf(ctx, _id))._id, { parts });
    return forOwner(ctx, await load(ctx, id));
  },
});

export const setVisibility = internalMutation({
  args: { id: v.string(), public: v.boolean() },
  returns: vOwnerItem,
  handler: async (ctx, args) => {
    const item = await load(ctx, args.id);
    const status = args.public ? "public" : "draft";
    if (item.status !== status) {
      if (args.public && (await withStatus(ctx, "public").take(MAX_ITEMS)).length === MAX_ITEMS) {
        throw new ConvexError(`The site shows at most ${MAX_ITEMS} items. Take one off the site first.`);
      }
      await ctx.db.patch("items", item._id, { status });
    }
    return forOwner(ctx, { ...item, status });
  },
});

export const remove = internalMutation({
  args: { id: v.string() },
  returns: v.object({ deleted: v.string() }),
  handler: async (ctx, { id }) => {
    const { _id, name } = await load(ctx, id);
    await ctx.db.delete("models", (await modelOf(ctx, _id))._id);
    await ctx.db.delete("items", _id);
    return { deleted: name };
  },
});
