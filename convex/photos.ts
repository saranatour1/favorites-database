import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { startDraft } from "./draft";
import { vSpot } from "./model";

export const LINK_MINUTES = 15;

export const createLink = internalMutation({
  args: { tokenHash: v.string(), note: v.optional(v.string()), spot: v.optional(vSpot) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const expired = await ctx.db
      .query("photoLinks")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", now))
      .take(50);
    for (const link of expired) await ctx.db.delete("photoLinks", link._id);
    await ctx.db.insert("photoLinks", { ...args, expiresAt: now + LINK_MINUTES * 60_000 });
    return null;
  },
});

/**
 * Spends the link and starts the draft in one transaction, so a link can
 * never add two items. Returns false, and drops the photo, for a bad link.
 */
export const spendLink = internalMutation({
  args: { tokenHash: v.string(), photo: v.id("_storage") },
  returns: v.boolean(),
  handler: async (ctx, { tokenHash, photo }) => {
    const link = await ctx.db
      .query("photoLinks")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (link) await ctx.db.delete("photoLinks", link._id);
    if (!link || link.expiresAt < Date.now()) {
      await ctx.storage.delete(photo);
      return false;
    }
    const id = await ctx.db.insert("items", {
      name: "New item",
      summary: "",
      category: "other",
      spot: link.spot ?? "closet",
      chosenSpot: link.spot,
      parts: [],
      status: "drafting",
      note: link.note,
      photo,
    });
    await startDraft(ctx, id);
    return true;
  },
});

export const linkIsLive = internalQuery({
  args: { tokenHash: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { tokenHash }) => {
    const link = await ctx.db
      .query("photoLinks")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    return link !== null && link.expiresAt > Date.now();
  },
});
