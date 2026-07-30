import { defineConfig } from "vitest/config";

// Integration tests need live databases; they skip themselves when the
// SERD_IT_PG_URL / SERD_IT_MYSQL_URL env vars are absent (see ci.yml for
// the service-container setup that provides them).
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
