import { defineApp } from "convex/server";
import mcp from "@convex-dev/mcp/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config";

const app = defineApp();
app.use(mcp);
app.use(staticHosting);

export default app;
