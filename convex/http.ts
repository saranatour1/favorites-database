import { httpRouter } from "convex/server";
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { components, internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { stripMetadata } from "./image";
import { mcp, siteOrigin } from "./mcp";
import { hashToken } from "./token";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const http = httpRouter();

// Only the MCP endpoint itself is mounted. Leaving out the component's OAuth
// and sign-up routes means the API key is the only way in.
http.route({
  path: "/mcp",
  method: "POST",
  handler: httpAction((ctx, request) => mcp.handleMcp(ctx, request)),
});

// Without these, the site below would answer with its home page.
const notAllowed = httpAction(async () => new Response(null, { status: 405, headers: { Allow: "POST" } }));
http.route({ path: "/mcp", method: "GET", handler: notAllowed });
http.route({ path: "/mcp", method: "DELETE", handler: notAllowed });

const notFound = httpAction(async () => new Response("Not Found", { status: 404 }));
for (const path of [
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/mcp",
  "/.well-known/oauth-authorization-server",
]) {
  http.route({ path, method: "GET", handler: notFound });
}

const cors = () => ({
  "Access-Control-Allow-Origin": siteOrigin(),
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "POST",
  Vary: "Origin",
});

const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: cors() });

http.route({
  path: "/photo",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: cors() })),
});

http.route({
  path: "/photo",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // Browsers always send Origin here, so this turns other sites away. Other
    // programs can send any Origin they like, so the link is what protects it.
    const origin = request.headers.get("Origin");
    if (origin !== null && origin !== siteOrigin()) return reply(403, "Not allowed from this site.");

    const token = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
    const tokenHash = await hashToken(token);
    if (!(await ctx.runQuery(internal.photos.linkIsLive, { tokenHash }))) {
      return reply(401, "This link was already used or has expired. Ask for a new one.");
    }

    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_PHOTO_BYTES) {
      return reply(413, "The photo has to be under 8 MB.");
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_PHOTO_BYTES) return reply(413, "The photo has to be under 8 MB.");
    const clean = stripMetadata(bytes);
    if (!clean) return reply(415, "Send a JPEG or PNG photo.");

    const photo = await ctx.storage.store(
      new Blob([clean.bytes as Uint8Array<ArrayBuffer>], { type: clean.type }),
    );
    const spent = await ctx.runMutation(internal.photos.spendLink, { tokenHash, photo });
    if (!spent) return reply(401, "This link was already used or has expired. Ask for a new one.");
    return reply(200, "Got it. The 3D draft takes a minute or two.");
  }),
});

// Everything else is the site itself. Exact routes above win over this.
registerStaticRoutes(http, components.staticHosting);

export default http;
