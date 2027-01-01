import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { checkLink, checkParts, checkStand, checkText, vCategory, vParts, vSpot } from "./model";

const SAMPLE = "Sample";

/** `npm run samples` fills an empty room. `npm run samples:remove` empties it. */
export const add = internalMutation({
  args: {
    items: v.array(
      v.object({ name: v.string(), summary: v.string(), category: vCategory, spot: vSpot, parts: vParts, link: v.optional(v.string()), stand: v.optional(v.array(v.number())) }),
    ),
  },
  returns: v.number(),
  handler: async (ctx, { items }) => {
    for (const item of items) {
      checkText(item.name, item.summary);
      checkParts(item.parts);
      if (item.link !== undefined) checkLink(item.link);
      if (item.stand) checkStand(item.stand);
      await ctx.db.insert("items", { ...item, status: "public", note: SAMPLE });
    }
    return items.length;
  },
});

export const remove = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const items = await ctx.db.query("items").take(500);
    const samples = items.filter((item) => item.note === SAMPLE && !item.photo);
    for (const item of samples) await ctx.db.delete("items", item._id);
    return samples.length;
  },
});
