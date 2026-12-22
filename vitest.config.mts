import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// DB/API integration tests read NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": here("./src"),
      "server-only": here("./tests/support/server-only.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // The DB suites share one hosted project: run files one at a time so the
    // concurrency suite's bursts don't delay the Realtime suite's events.
    fileParallelism: false,
  },
});
