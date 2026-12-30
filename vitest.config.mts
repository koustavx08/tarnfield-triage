import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)), "server-only": fileURLToPath(new URL("./tests/empty.ts", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], env: { TARNFIELD_LOCAL_DB: "memory://", SESSION_SECRET: "test-only", TARNFIELD_DATABASE_URL: "", TARNFIELD_POSTGRES_URL: "" }, testTimeout: 30_000 },
});
