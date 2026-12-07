import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { createSchedule, loadRules, rulesBodySchema } from "./anti-spam";
import { confirmTotp, requireAccess, requireOrigin, requireStepUp, setupTotp } from "./auth";
import { readBackup } from "./backup";
import { bytesToBase64, decryptBytes, encryptBytes, keysFromEnv } from "./crypto";
import type { AppEnv } from "./http";
import { log } from "./log";
import { completeMedia, createMediaSchema, createMediaUpload, presignGetForKey } from "./media";
import { healthReport } from "./monitor";
import { oauthCallback as platformOauthCallback, telegramHook, v2Handlers } from "./v2/handlers";
import { wibDay } from "./wib";

const bioSchema = z.object({
  title: z.string().min(1).max(80),
  links: z.array(z.object({
    id: z.string().min(1).max(64),
    label: z.string().min(1).max(80),
    url: z.url(),
  })).max(20),
});

const scheduleSchema = z.object({
  socialAccountId: z.uuid(),
  productId: z.uuid().nullable(),
  mediaId: z.uuid(),
  runAt: z.number().int().positive(),
  slot: z.number().int().min(1).max(12),
  stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  caption: z.string().max(2200),
});

const oauthStartSchema = z.object({
  platform: z.enum(["instagram", "facebook", "threads", "youtube"]),
});

const beaconSchema = z.object({ linkId: z.string().min(1).max(64) });
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
const ownerSchema = z.object({ email: z.email() });
const downloadSchema = z.object({ key: z.string().min(1) });
export const adminManifest = [
  { method: "GET", path: "/api/admin/health" },
  { method: "GET", path: "/api/admin/schedules" },
  { method: "POST", path: "/api/admin/schedules" },
  { method: "POST", path: "/api/admin/media" },
  { method: "POST", path: "/api/admin/media/:id/complete" },
  { method: "POST", path: "/api/admin/media/:id/presign-get" },
  { method: "POST", path: "/api/admin/oauth/start" },
  { method: "GET", path: "/api/admin/oauth/callback" },
  { method: "POST", path: "/api/admin/accounts/:id/disconnect" },
  { method: "POST", path: "/api/admin/rules" },
  { method: "POST", path: "/api/admin/backup/download" },
  { method: "POST", path: "/api/admin/keys/rotate" },
  { method: "POST", path: "/api/admin/owner-email" },
  { method: "POST", path: "/api/admin/totp/setup" },
  { method: "POST", path: "/api/admin/totp/confirm" },
  { method: "POST", path: "/api/admin/bio" },
  { method: "POST", path: "/api/admin/captions" },
  { method: "POST", path: "/api/admin/batches/week" },
  { method: "GET", path: "/api/admin/batches/:id" },
  { method: "POST", path: "/api/admin/batches/:id/approve" },
  { method: "POST", path: "/api/admin/feed" },
  { method: "POST", path: "/api/admin/links/build" },
  { method: "GET", path: "/api/admin/schedules/:id/kit" },
  { method: "POST", path: "/api/admin/oauth/tiktok" },
  { method: "POST", path: "/api/admin/oauth/pinterest" },
] as const;

async function readJson(c: Context<AppEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

async function health(c: Context<AppEnv>): Promise<Response> {
  return c.json(await healthReport(c.env, Date.now()));
}

async function listSchedules(c: Context<AppEnv>): Promise<Response> {
  const rows = await c.env.DB.prepare(
    `SELECT id, platform, run_at, wib_day, slot, stage, status, publish_phase, revision
     FROM schedules ORDER BY run_at LIMIT 100`,
  ).all();
  return c.json({ schedules: rows.results });
}

async function postSchedule(c: Context<AppEnv>): Promise<Response> {
  const parsed = scheduleSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const account = await c.env.DB.prepare("SELECT id, platform FROM social_accounts WHERE id = ?1")
    .bind(parsed.data.socialAccountId)
    .first<{ id: string; platform: string }>();
  if (!account) return c.json({ error: "account_missing" }, 404);
  const media = await c.env.DB.prepare("SELECT id, status FROM media WHERE id = ?1")
    .bind(parsed.data.mediaId)
    .first<{ id: string; status: string }>();
  if (!media || (media.status !== "ready" && media.status !== "retained")) {
    return c.json({ error: "media_not_ready" }, 409);
  }
  const result = await createSchedule(c.env.DB, {
    id: crypto.randomUUID(),
    socialAccountId: account.id,
    productId: parsed.data.productId,
    mediaId: parsed.data.mediaId,
    platform: account.platform,
    runAt: parsed.data.runAt,
    slot: parsed.data.slot,
    stage: parsed.data.stage,
    caption: parsed.data.caption,
    now: Date.now(),
  });
  if (!result.ok) return c.json({ error: "rejected", reason: result.reason }, 409);
  return c.json({ id: result.id, wibDay: wibDay(parsed.data.runAt) }, 201);
}

async function postMedia(c: Context<AppEnv>): Promise<Response> {
  const parsed = createMediaSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const created = await createMediaUpload(c.env, parsed.data, Date.now());
  if (!created.ok) return c.json({ error: "rejected", reason: created.reason }, 409);
  return c.json({ id: created.id, uploadUrl: created.url, headers: created.headers, expiresSeconds: 900 }, 201);
}

function routeId(c: Context<AppEnv>): string | null {
  const id = c.req.param("id");
  if (!id || !z.uuid().safeParse(id).success) return null;
  return id;
}

async function complete(c: Context<AppEnv>): Promise<Response> {
  const id = routeId(c);
  if (!id) return c.json({ error: "invalid_id" }, 400);
  const result = await completeMedia(c.env, id, Date.now());
  if (!result.ok) return c.json({ error: result.reason }, 409);
  return c.json({ ok: true });
}

async function presignGet(c: Context<AppEnv>): Promise<Response> {
  const id = routeId(c);
  if (!id) return c.json({ error: "invalid_id" }, 400);
  const row = await c.env.DB.prepare("SELECT r2_key, status FROM media WHERE id = ?1")
    .bind(id)
    .first<{ r2_key: string; status: string }>();
  if (!row || row.status === "deleted") return c.json({ error: "media_missing" }, 404);
  const signed = await presignGetForKey(c.env, row.r2_key, Date.now());
  if (!signed.ok) return c.json({ error: "rejected", reason: signed.reason }, 409);
  return c.json({ url: signed.url, expiresSeconds: 3600 });
}

async function oauthStart(c: Context<AppEnv>): Promise<Response> {
  const parsed = oauthStartSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const state = crypto.randomUUID();
  const redirect = new URL(`https://example.invalid/oauth/${parsed.data.platform}`);
  redirect.searchParams.set("state", state);
  redirect.searchParams.set("redirect_uri", `${c.env.ALLOWED_ORIGIN}/admin/oauth/callback`);
  log("info", "oauth_start", { platform: parsed.data.platform });
  return c.json({ authorizeUrl: redirect.toString(), state });
}

async function oauthCallback(c: Context<AppEnv>): Promise<Response> {
  const query = z.object({ code: z.string().min(1), state: z.string().uuid() }).safeParse({
    code: c.req.query("code"),
    state: c.req.query("state"),
  });
  if (!query.success) return c.json({ error: "invalid_query" }, 400);
  log("info", "oauth_callback", { state: query.data.state });
  return c.json({ received: true });
}

async function disconnect(c: Context<AppEnv>): Promise<Response> {
  const id = routeId(c);
  if (!id) return c.json({ error: "invalid_id" }, 400);
  const result = await c.env.DB.prepare(
    `UPDATE social_accounts
     SET token_ciphertext = NULL, token_key_id = NULL, token_expires_at = NULL
     WHERE id = ?1`,
  )
    .bind(id)
    .run();
  if ((result.meta.changes ?? 0) !== 1) return c.json({ error: "account_missing" }, 404);
  return c.json({ ok: true });
}

async function postRules(c: Context<AppEnv>): Promise<Response> {
  const parsed = rulesBodySchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  await c.env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('publish_rules', ?1, ?2)
     ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2`,
  )
    .bind(JSON.stringify(parsed.data), Date.now())
    .run();
  const loaded = await loadRules(c.env.DB);
  return c.json({ ok: true, gapMs: loaded.rules.gapMs, stageCaps: loaded.rules.stageCaps });
}

async function downloadBackup(c: Context<AppEnv>): Promise<Response> {
  const parsed = downloadSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  try {
    const plain = await readBackup(c.env, parsed.data.key);
    log("info", "backup_download", { bytes: plain.byteLength });
    return new Response(plain, {
      headers: {
        "content-type": "application/sql",
        "content-disposition": "attachment; filename=\"afiliasiku.sql\"",
      },
    });
  } catch {
    return c.json({ error: "backup_unavailable" }, 404);
  }
}

async function rotateKeys(c: Context<AppEnv>): Promise<Response> {
  const row = await c.env.DB.prepare(
    "SELECT secret_ciphertext, key_id FROM totp_secrets WHERE id = 'owner'",
  ).first<{ secret_ciphertext: string; key_id: string }>();
  if (!row) return c.json({ error: "totp_missing" }, 404);
  const keys = keysFromEnv(c.env);
  const next = keys.find((key) => key.keyId === c.env.MEDIA_ENC_KEY_ID_NEXT);
  if (!next) return c.json({ error: "no_next_key" }, 409);
  const binary = atob(row.secret_ciphertext);
  const sealed = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const plain = await decryptBytes(keys, sealed);
  const resealed = await encryptBytes(next, plain);
  await c.env.DB.prepare("UPDATE totp_secrets SET secret_ciphertext = ?1, key_id = ?2 WHERE id = 'owner'")
    .bind(bytesToBase64(resealed), next.keyId)
    .run();
  return c.json({ ok: true, keyId: next.keyId });
}

async function ownerEmail(c: Context<AppEnv>): Promise<Response> {
  const parsed = ownerSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  await c.env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('owner_email', ?1, ?2)
     ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2`,
  )
    .bind(JSON.stringify({ email: parsed.data.email }), Date.now())
    .run();
  return c.json({ ok: true });
}

async function totpSetup(c: Context<AppEnv>): Promise<Response> {
  return setupTotp(c, Date.now());
}

async function totpConfirm(c: Context<AppEnv>): Promise<Response> {
  const parsed = codeSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  return confirmTotp(c, parsed.data.code, Date.now());
}

async function publishBio(c: Context<AppEnv>): Promise<Response> {
  const parsed = bioSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  await c.env.BIO.put("bio:snapshot", JSON.stringify(parsed.data));
  return c.json({ ok: true, links: parsed.data.links.length });
}

const handlers: Record<string, (c: Context<AppEnv>) => Promise<Response>> = {
  "GET /api/admin/health": health,
  "GET /api/admin/schedules": listSchedules,
  "POST /api/admin/schedules": postSchedule,
  "POST /api/admin/media": postMedia,
  "POST /api/admin/media/:id/complete": complete,
  "POST /api/admin/media/:id/presign-get": presignGet,
  "POST /api/admin/oauth/start": oauthStart,
  "GET /api/admin/oauth/callback": oauthCallback,
  "POST /api/admin/accounts/:id/disconnect": disconnect,
  "POST /api/admin/rules": postRules,
  "POST /api/admin/backup/download": downloadBackup,
  "POST /api/admin/keys/rotate": rotateKeys,
  "POST /api/admin/owner-email": ownerEmail,
  "POST /api/admin/totp/setup": totpSetup,
  "POST /api/admin/totp/confirm": totpConfirm,
  "POST /api/admin/bio": publishBio,
  ...v2Handlers,
};

export function mountAdmin(app: Hono<AppEnv>): void {
  app.use("/api/admin/*", requireAccess());
  app.use("/api/admin/*", requireOrigin());
  app.use("/api/admin/*", requireStepUp());
  for (const route of adminManifest) {
    const handler = handlers[`${route.method} ${route.path}`];
    if (!handler) throw new Error("route_missing");
    app.on([route.method], route.path, (c) => handler(c));
  }
}

export function mountPublic(app: Hono<AppEnv>): void {
  app.get("/api/public/bio", async (c) => {
    const raw = await c.env.BIO.get("bio:snapshot");
    if (!raw) return c.json({ title: "", links: [] });
    try {
      return c.json(bioSchema.parse(JSON.parse(raw)));
    } catch {
      log("error", "bio_invalid", {});
      return c.json({ title: "", links: [] });
    }
  });
  app.post("/api/public/beacon", async (c) => {
    const parsed = beaconSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
    const ip = c.req.header("cf-connecting-ip") ?? "local";
    const windowStart = Math.floor(Date.now() / 60_000) * 60_000;
    const hit = await c.env.DB.prepare(
      `INSERT INTO rate_hits (bucket, window_start, hits) VALUES (?1, ?2, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET hits = hits + 1
       RETURNING hits`,
    )
      .bind(`beacon:${ip}`, windowStart)
      .first<{ hits: number }>();
    if ((hit?.hits ?? 0) > 30) return c.json({ error: "rate_limited" }, 429);
    c.env.ANALYTICS.writeDataPoint({
      indexes: [parsed.data.linkId],
      blobs: [wibDay(Date.now())],
      doubles: [1],
    });
    return c.json({ ok: true });
  });
  app.post("/api/hooks/telegram", (c) => telegramHook(c));
  app.get("/auth/tiktok/callback", (c) => platformOauthCallback(c, "tiktok"));
  app.get("/auth/pinterest/callback", (c) => platformOauthCallback(c, "pinterest"));
}
