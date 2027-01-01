import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Convex suggests edge-runtime, which needs an extra package. Node has the
    // same web APIs that this backend uses.
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { CONVEX_SITE_URL: "https://things.convex.site" },
    unstubGlobals: true,
    // Its test helper uses import.meta.glob, which only Vite understands.
    server: { deps: { inline: [/@convex-dev\//, "convex-test"] } },
  },
});
