import { McpServer, tool } from "@convex-dev/mcp";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { vOwnerItem } from "./items";
import { vCategory, vParts, vSpot, vStatus } from "./model";
import { MODEL_GUIDE, PLACE_GUIDE, PRIVACY_GUIDE } from "./prompt";
import { hashToken, newToken } from "./token";
import { LINK_MINUTES } from "./photos";

/** Where the site is served. Set SITE_URL only when that isn't Convex itself. */
export const siteOrigin = () => new URL(process.env.SITE_URL ?? process.env.CONVEX_SITE_URL!).origin;

// There is one owner and no sign-up. Keys are made with
// `npx convex run mcp:createApiKeyForUser '{"userId":"owner"}'`, which needs
// access to the Convex project.
const OWNER = "owner";
const ownerOnly = (user: { userId: string }) => {
  if (user.userId !== OWNER) throw new ConvexError("This key can't manage the items.");
};

const READ = "items:read";
const WRITE = "items:write";

export const mcp: McpServer = new McpServer(components.mcp, {
  name: "favorites-database",
  title: "Favorites database",
  version: "1.0.0",
  consentUrl: `${process.env.CONVEX_SITE_URL}/connect`, // Required by the type. No sign-in flow is mounted.
  deviceFlow: false,
  instructions: [
    "Manage the owner's showcase of things they own.",
    "To add something from a photo, call add_photo and either upload the file yourself or give the owner the phone link. Then call list_items until the item's status is draft.",
    "If you can already see the photo, you can write the 3D model yourself with add_item.",
    "New items are private drafts. Show the owner the name, summary and leftOut list, and call set_visibility only after they agree.",
    PRIVACY_GUIDE,
  ].join("\n"),
  scopes: {
    [READ]: "See all items, drafts included",
    [WRITE]: "Add, change, publish and delete items",
  },
  tools: {
    add_photo: tool({
      description: `Start adding an item from a photo. Returns a one-time link that works for ${LINK_MINUTES} minutes: phoneUrl opens a camera page for the owner, and curl shows how to upload a local JPEG or PNG yourself. The photo's metadata is removed, and a 3D draft is made from it.`,
      args: {
        note: v.optional(v.string()),
        spot: v.optional(vSpot),
      },
      returns: v.object({ phoneUrl: v.string(), curl: v.string(), expiresInMinutes: v.number() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        const token = newToken();
        await ctx.runMutation(internal.photos.createLink, { ...args, tokenHash: await hashToken(token) });
        return {
          phoneUrl: `${siteOrigin()}/#add=${token}`,
          curl: `curl -X POST ${process.env.CONVEX_SITE_URL}/photo -H "Authorization: Bearer ${token}" --data-binary @photo.jpg`,
          expiresInMinutes: LINK_MINUTES,
        };
      },
    }),
    add_item: tool({
      description: `Add an item by writing its 3D model yourself. It is saved as a private draft. ${PLACE_GUIDE}\n${MODEL_GUIDE}`,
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
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.add, args);
      },
    }),
    list_items: tool({
      description:
        "List items, newest first, with ids. leftOut names private details seen in the photo that were kept out of the public text. Filter by status: drafting, draft, failed or public.",
      args: { status: v.optional(vStatus) },
      returns: v.object({ items: v.array(vOwnerItem) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      scope: READ,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return { items: await ctx.runQuery(internal.items.listForOwner, args) };
      },
    }),
    update_item: tool({
      description:
        "Change an item's name, summary, category, spot, 3D parts, link or place. Only the fields you send change. On a public item the change is live at once. Doesn't work while the item is drafting. Parts follow the format in add_item. " +
        PLACE_GUIDE +
        " Send an empty link or stand to clear it.",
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
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.update, args);
      },
    }),
    set_visibility: tool({
      description:
        "Publish an item to the site, or take it off. Its photo stays private. Ask the owner before you publish.",
      args: { id: v.string(), public: v.boolean() },
      returns: vOwnerItem,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.setVisibility, args);
      },
    }),
    redraft_item: tool({
      description:
        "Make the 3D draft again from the same photo, for a failed draft or with a note on what to change. Needs an item that has a photo and isn't public.",
      args: { id: v.string(), note: v.optional(v.string()) },
      returns: vOwnerItem,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.redraft, args);
      },
    }),
    delete_item: tool({
      description: "Delete an item and its photo for good.",
      args: { id: v.string() },
      returns: v.object({ deleted: v.string() }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.remove, args);
      },
    }),
  },
});

export const { createApiKeyForUser } = mcp.internalApi();
