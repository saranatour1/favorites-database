import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { httpRouter } from "convex/server";
import { components } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { mcp } from "./mcp";

const http = httpRouter();

http.route({
  path: "/mcp",
  method: "POST",
  handler: httpAction((ctx, request) => mcp.handleMcp(ctx, request)),
});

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

registerStaticRoutes(http, components.staticHosting);

export default http;
