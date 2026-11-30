import { defineConfig } from "vitest/config";

export default defineConfig({
  // Workspace packages resolve to their sources, so tests run without building them first. The published runner
  // names its sources by a condition of its own, so another tool's "source" condition never looks for them.
  ssr: { resolve: { conditions: ["source", "codual-runner-source"] } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "node", include: ["packages/*/tests/**/*.test.ts", "apps/cli/tests/**/*.test.ts"] },
      },
      "apps/web",
    ],
  },
});
