import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { installJwks } from "./jwt";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await applyD1Migrations(env.DEV_DB, env.TEST_MIGRATIONS);
await installJwks();
