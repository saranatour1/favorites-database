import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { vItem, vParts, vStatus } from "./model";

export default defineSchema({
  items: defineTable(vItem.extend({ categoryId: v.id("categories"), status: vStatus })).index("by_status", ["status"]),
  categories: defineTable({ name: v.string() }).index("by_name", ["name"]),
  models: defineTable({ itemId: v.id("items"), parts: vParts }).index("by_itemId", ["itemId"]),
});
