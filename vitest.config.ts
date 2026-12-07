import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

if (!existsSync("dist/client/index.html")) {
  mkdirSync("dist/client", { recursive: true });
  writeFileSync("dist/client/index.html", "<!doctype html><title>afiliasiku</title>\n");
}

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations(path.join(process.cwd(), "migrations"));
      return {
        remoteBindings: false,
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
        },
      };
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
