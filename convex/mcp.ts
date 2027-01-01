import { McpServer, tool } from "@convex-dev/mcp";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { vOwnerItem } from "./items";
import { vChanges, vNewItem, vStatus } from "./model";
import { MODEL_GUIDE, PLACE_GUIDE, PRIVACY_GUIDE } from "./prompt";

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
  consentUrl: `${process.env.CONVEX_SITE_URL}/connect`,
  deviceFlow: false,
  instructions: [
    "Manage the owner's showcase of things they own.",
    "To add something from a photo, look at the photo yourself, write the 3D model and send only the model and the text with add_item. Never send the photo, or any part of it, anywhere.",
    "New items are private drafts. The name is the only text shown, so use the owner's own words and add nothing. Tell the owner the name, and what you left out to keep it private. Call set_visibility only after they agree.",
    PRIVACY_GUIDE,
  ].join("\n"),
  scopes: {
    [READ]: "See all items, drafts included",
    [WRITE]: "Add, change, publish and delete items",
  },
  tools: {
    add_item: tool({
      description: `Add an item with the 3D model you wrote. It is saved as a private draft. ${PLACE_GUIDE}\n${MODEL_GUIDE}`,
      args: vNewItem.fields,
      returns: vOwnerItem,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.add, args);
      },
    }),
    list_items: tool({
      description: "List items, newest first, with their ids and without their models. Filter by status: draft or public.",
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
      description: `Change an item. Only the fields you send change, and text and model change together. On a public item the change is live at once. Send null to clear link or stand. Parts follow the format in add_item. ${PLACE_GUIDE}`,
      args: { id: v.string(), ...vChanges.fields },
      returns: vOwnerItem,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.update, args);
      },
    }),
    set_visibility: tool({
      description: "Publish an item to the site, or take it off. Ask the owner before you publish.",
      args: { id: v.string(), public: v.boolean() },
      returns: vOwnerItem,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      scope: WRITE,
      handler: async (ctx, args, user) => {
        ownerOnly(user);
        return await ctx.runMutation(internal.items.setVisibility, args);
      },
    }),
    delete_item: tool({
      description: "Delete an item and its model for good.",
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
