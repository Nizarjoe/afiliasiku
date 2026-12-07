import { Hono } from "hono";
import type { AppEnv } from "./http";
import { mountAdmin, mountPublic } from "./routes";

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  mountAdmin(app);
  mountPublic(app);
  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}

export const app = createApp();
