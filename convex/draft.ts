import { getServiceToken } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { checkOneOf, checkParts, checkText, vCategory, vParts, vSpot, type Part } from "./model";
import { DRAFT_PROMPT } from "./prompt";

const GATEWAY = "https://ai-gateway.convex.dev/v1/chat/completions";
const MODEL = "anthropic/claude-opus-5.6";

const TIMEOUT_MS = 10 * 60_000;

const vDraft = v.object({
  name: v.string(),
  summary: v.string(),
  category: vCategory,
  spot: vSpot,
  leftOut: v.array(v.string()),
  parts: vParts,
});
type Draft = Infer<typeof vDraft>;

/**
 * Starts a draft from the item's photo. Actions can die without a trace, so a
 * second job ends the draft if it takes too long. The start time tells runs
 * apart, so that one can't end another.
 */
export async function startDraft(ctx: MutationCtx, id: Id<"items">, note?: string): Promise<void> {
  const run = Date.now();
  await ctx.db.patch("items", id, {
    status: "drafting",
    draftingSince: run,
    error: undefined,
    ...(note ? { note } : {}),
  });
  await ctx.scheduler.runAfter(0, internal.draft.run, { id, run });
  await ctx.scheduler.runAfter(TIMEOUT_MS, internal.draft.fail, {
    id,
    run,
    error: "The draft timed out. Call redraft_item to try again.",
  });
}

/** Picks the known fields out of the model's reply, and checks them. */
export function parseDraft(reply: string): Draft {
  const json = reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1);
  let raw: Draft;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new ConvexError("The reply was not valid JSON.");
  }
  if (typeof raw.name !== "string" || typeof raw.summary !== "string" || !Array.isArray(raw.parts)) {
    throw new ConvexError("The reply needs name, summary and parts.");
  }
  const parts = raw.parts.map((p: Part) => {
    const part = { shape: p.shape, at: p.at, size: p.size, color: p.color } as Part;
    if (p.rot != null) part.rot = p.rot;
    if (p.finish != null) part.finish = p.finish;
    if (p.round != null) part.round = p.round;
    if (p.taper != null) part.taper = p.taper;
    if (p.points != null && (p.shape === "extrude" || p.shape === "lathe")) part.points = p.points;
    return part;
  });
  checkText(raw.name, raw.summary);
  checkOneOf(vCategory, raw.category, '"category"');
  checkOneOf(vSpot, raw.spot, '"spot"');
  checkParts(parts);
  return {
    name: raw.name,
    summary: raw.summary,
    category: raw.category,
    spot: raw.spot,
    leftOut: Array.isArray(raw.leftOut) ? raw.leftOut.slice(0, 20).map(String) : [],
    parts,
  };
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

const messageOf = (error: unknown) =>
  error instanceof ConvexError ? String(error.data) : error instanceof Error ? error.message : String(error);

type Message = { role: "system" | "user" | "assistant"; content: unknown };

async function ask(messages: Message[]) {
  const response = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${await getServiceToken("ai-gateway")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: 32_000,
      provider: { data_collection: "deny" },
    }),
    signal: AbortSignal.timeout(4 * 60_000),
  });
  if (!response.ok) {
    throw new Error(`The AI gateway answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  const body = await response.json();
  return String(body.choices?.[0]?.message?.content ?? "");
}

export const run = internalAction({
  args: { id: v.id("items"), run: v.number() },
  returns: v.null(),
  handler: async (ctx, { id, run }) => {
    try {
      const source = await ctx.runQuery(internal.draft.source, { id });
      const blob = source && (await ctx.storage.get(source.photo));
      if (!source || !blob) throw new Error("The photo is missing.");
      const image = `data:${blob.type};base64,${toBase64(new Uint8Array(await blob.arrayBuffer()))}`;
      const messages: Message[] = [
        { role: "system", content: DRAFT_PROMPT },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: image } },
            { type: "text", text: source.note ? `The owner's note: ${source.note}` : "Model this." },
          ],
        },
      ];

      const reply = await ask(messages);
      let draft: Draft;
      try {
        draft = parseDraft(reply);
      } catch (error) {
        // One chance to repair it, with the reason.
        messages.push(
          { role: "assistant", content: reply || "(empty)" },
          { role: "user", content: `That can't be used: ${messageOf(error)} Send the whole JSON object again, fixed.` },
        );
        draft = parseDraft(await ask(messages));
      }
      await ctx.runMutation(internal.draft.finish, { id, run, draft });
    } catch (error) {
      await ctx.runMutation(internal.draft.fail, { id, run, error: messageOf(error).slice(0, 500) });
    }
    return null;
  },
});

export const source = internalQuery({
  args: { id: v.id("items") },
  returns: v.union(v.null(), v.object({ photo: v.id("_storage"), note: v.optional(v.string()) })),
  handler: async (ctx, { id }) => {
    const item = await ctx.db.get("items", id);
    return item?.photo ? { photo: item.photo, note: item.note } : null;
  },
});

export const finish = internalMutation({
  args: { id: v.id("items"), run: v.number(), draft: vDraft },
  returns: v.null(),
  handler: async (ctx, { id, run, draft }) => {
    const item = await ctx.db.get("items", id);
    if (item?.status === "drafting" && item.draftingSince === run) {
      await ctx.db.patch("items", id, { ...draft, spot: item.chosenSpot ?? draft.spot, status: "draft" });
    }
    return null;
  },
});

export const fail = internalMutation({
  args: { id: v.id("items"), run: v.number(), error: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, run, error }) => {
    const item = await ctx.db.get("items", id);
    if (item?.status === "drafting" && item.draftingSince === run) {
      await ctx.db.patch("items", id, { status: "failed", error });
    }
    return null;
  },
});
