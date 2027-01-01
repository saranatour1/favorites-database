import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { vCategory, vParts, vSpot, vStatus } from "./model";

export default defineSchema({
  items: defineTable({
    // Public once status is "public".
    name: v.string(),
    summary: v.string(),
    category: vCategory,
    spot: vSpot,
    parts: vParts,
    link: v.optional(v.string()), // The maker's page.
    stand: v.optional(v.array(v.number())), // Where it stands on the desk.

    // Private. `listPublic` in items.ts must never return anything below.
    status: vStatus,
    note: v.optional(v.string()),
    leftOut: v.optional(v.array(v.string())),
    photo: v.optional(v.id("_storage")),
    error: v.optional(v.string()),
    draftingSince: v.optional(v.number()),
    chosenSpot: v.optional(vSpot), // Set by the owner, so a new draft keeps it.
  }).index("by_status", ["status"]),

  // One-time links for sending a photo without handing out the MCP key.
  photoLinks: defineTable({
    tokenHash: v.string(),
    expiresAt: v.number(),
    note: v.optional(v.string()),
    spot: v.optional(vSpot),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_expiresAt", ["expiresAt"]),
});
