import { defineApp } from "convex/server";
import mcp from "@convex-dev/mcp/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config";

// No httpPrefix on either: /mcp has to stay at the root, so convex/http.ts
// owns the routes and serves the site as a catch-all.
const app = defineApp();
app.use(mcp);
app.use(staticHosting);

export default app;
