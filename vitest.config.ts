import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { CONVEX_SITE_URL: "https://things.convex.site" },
    unstubGlobals: true,
    server: { deps: { inline: [/@convex-dev\//, "convex-test"] } },
  },
});
