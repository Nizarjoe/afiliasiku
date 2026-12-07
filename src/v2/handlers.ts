import type { Context } from "hono";
import { z } from "zod";
import { approveBatch, createWeekBatch, readBatch } from "../batch/approve";
import { generateCaption, modelFromBinding } from "../caption/generate";
import { createAffiliateLinkBuilder, defaultSlots } from "../affiliate/link-builder";
import type { AppEnv } from "../http";
import { isAlreadyExists } from "../publish";
import { log } from "../log";
import { manualKit } from "../platforms/manual-kit";
import { codeChallenge, createVerifier, pinterestAuthorizeUrl, tiktokAuthorizeUrl } from "../oauth/pkce";
import { completeOauth, saveOauthState, type OauthPlatform } from "../oauth/complete";
import type { FetchLike } from "../telegram";
import { handleTelegramUpdate } from "../telegram-inbox";
import { wibDay } from "../wib";

const captionBody = z.object({
  productId: z.uuid(),
  platform: z.enum(["instagram", "facebook", "threads", "youtube", "telegram", "pinterest", "x", "tiktok", "whatsapp"]),
});

const linkBody = z.object({
  originLink: z.url(),
  platform: captionBody.shape.platform,
  itemKey: z.string().min(1).max(64),
  campaign: z.string().min(1).max(32),
});

const weekBody = z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

async function readJson(c: Context<AppEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

function originOf(c: Context<AppEnv>): string | null {
  const origin = new URL(c.req.url).origin;
  if (origin !== c.env.ALLOWED_ORIGIN) return null;
  return origin;
}

export async function postCaption(c: Context<AppEnv>): Promise<Response> {
  const parsed = captionBody.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const product = await c.env.DB.prepare("SELECT id, name, price_idr FROM products WHERE id = ?1")
    .bind(parsed.data.productId)
    .first<{ id: string; name: string; price_idr: number | null }>();
  if (!product) return c.json({ error: "product_missing" }, 404);
  const result = await generateCaption({
    db: c.env.DB,
    model: modelFromBinding(c.env.AI, c.env.AI_MODEL),
    product: { id: product.id, title: product.name, priceIdr: product.price_idr },
    platform: parsed.data.platform,
    now: Date.now(),
  });
  if (!result.ok) return c.json({ error: result.reason, scope: result.scope, needsReview: true }, 409);
  return c.json({
    id: result.id,
    source: result.source,
    needsReview: result.needsReview,
    reviewReason: result.reviewReason,
    caption: result.caption,
  }, 201);
}

export async function postWeek(c: Context<AppEnv>): Promise<Response> {
  const parsed = weekBody.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const now = Date.now();
  const created = await createWeekBatch(c.env.DB, now, parsed.data.weekStart);
  const batch = await readBatch(c.env.DB, created.id);
  return c.json({ ...created, items: batch?.items ?? [] }, created.created ? 201 : 200);
}

export async function getBatch(c: Context<AppEnv>): Promise<Response> {
  const id = c.req.param("id");
  if (!id || !z.uuid().safeParse(id).success) return c.json({ error: "invalid_id" }, 400);
  const batch = await readBatch(c.env.DB, id);
  if (!batch) return c.json({ error: "batch_missing" }, 404);
  return c.json(batch);
}

export async function postApprove(c: Context<AppEnv>): Promise<Response> {
  const id = c.req.param("id");
  if (!id || !z.uuid().safeParse(id).success) return c.json({ error: "invalid_id" }, 400);
  const result = await approveBatch(c.env.DB, id, Date.now());
  if (!result.ok) return c.json({ error: result.reason }, 404);
  return c.json(result);
}

export async function postFeed(c: Context<AppEnv>): Promise<Response> {
  const type = c.req.header("content-type") ?? "";
  if (!type.includes("text/csv") && !type.includes("text/plain")) return c.json({ error: "invalid_body" }, 400);
  const length = Number(c.req.header("content-length") ?? "0");
  if (!Number.isFinite(length) || length <= 0 || length > 2_000_000) return c.json({ error: "ukuran_csv" }, 413);
  const id = crypto.randomUUID();
  const key = `feeds/${id}.csv`;
  await c.env.MEDIA.put(key, c.req.raw.body ?? new Uint8Array(), { httpMetadata: { contentType: "text/csv" } });
  await c.env.DB.prepare(
    `INSERT INTO feed_imports (id, r2_key, status, rows_ok, rows_bad, cursor_byte, remainder, created_at)
     VALUES (?1, ?2, 'stored', 0, 0, 0, '', ?3)`,
  )
    .bind(id, key, Date.now())
    .run();
  try {
    await c.env.FEED_WORKFLOW.create({ id: `feed-${id}`, params: { importId: id } });
  } catch (error) {
    if (!isAlreadyExists(error)) log("error", "feed_workflow_failed", { importId: id });
  }
  return c.json({ id, status: "stored" }, 202);
}

export async function postLink(c: Context<AppEnv>): Promise<Response> {
  const parsed = linkBody.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const built = createAffiliateLinkBuilder().build({
    originLink: parsed.data.originLink,
    affiliateId: c.env.SHOPEE_AFFILIATE_ID,
    slots: defaultSlots(parsed.data.platform, parsed.data.itemKey, parsed.data.campaign),
  });
  if (!built.ok) return c.json({ error: built.reason }, 400);
  return c.json({
    url: built.url,
    unverified: true,
    pattern: "shopee-an-redir",
    day: wibDay(Date.now()),
  });
}

export async function getKit(c: Context<AppEnv>): Promise<Response> {
  const id = c.req.param("id");
  if (!id || !z.uuid().safeParse(id).success) return c.json({ error: "invalid_id" }, 400);
  const row = await c.env.DB.prepare(
    `SELECT s.platform, s.caption, s.product_id, l.link
     FROM schedules s
     LEFT JOIN affiliate_links l ON l.product_id = s.product_id AND l.platform = s.platform
     WHERE s.id = ?1`,
  )
    .bind(id)
    .first<{ platform: string; caption: string; product_id: string | null; link: string | null }>();
  if (!row) return c.json({ error: "schedule_missing" }, 404);
  const link = row.link ?? "";
  const kit = manualKit(row.platform, row.caption, link);
  if ("ok" in kit) return c.json({ error: kit.reason }, 409);
  return c.json({ platform: row.platform, copyText: kit.copyText, usesApi: false });
}

export async function oauthStart(c: Context<AppEnv>, platform: OauthPlatform): Promise<Response> {
  if (platform === "pinterest" && c.env.PINTEREST_ENABLED !== "true") {
    return c.json({ error: "pinterest_disabled" }, 403);
  }
  const origin = originOf(c);
  if (!origin) return c.json({ error: "origin_rejected" }, 403);
  const verifier = createVerifier();
  const challenge = await codeChallenge(verifier);
  const state = await saveOauthState(c.env.DB, platform, verifier, Date.now());
  const redirectUri = `${origin}/auth/${platform}/callback`;
  const authorizeUrl = platform === "tiktok"
    ? tiktokAuthorizeUrl({ clientKey: c.env.TIKTOK_CLIENT_KEY, redirectUri, state, challenge })
    : pinterestAuthorizeUrl({ clientId: c.env.PINTEREST_CLIENT_ID, redirectUri, state, challenge });
  log("info", "oauth_start", { platform });
  return c.json({ authorizeUrl, state });
}

export async function oauthCallback(c: Context<AppEnv>, platform: OauthPlatform): Promise<Response> {
  if (platform === "pinterest" && c.env.PINTEREST_ENABLED !== "true") {
    return c.json({ error: "pinterest_disabled" }, 403);
  }
  const origin = originOf(c);
  if (!origin) return c.json({ error: "origin_rejected" }, 403);
  const query = z.object({ code: z.string().min(1), state: z.uuid() }).safeParse({
    code: c.req.query("code"),
    state: c.req.query("state"),
  });
  const back = new URL("/akun", origin);
  if (!query.success) {
    back.searchParams.set("oauth", "invalid");
    return c.redirect(back.toString(), 302);
  }
  const result = await completeOauth({
    db: c.env.DB,
    env: c.env,
    fetchImpl: ((url, init) => fetch(url, init)) satisfies FetchLike,
    platform,
    code: query.data.code,
    state: query.data.state,
    redirectUri: `${origin}/auth/${platform}/callback`,
    now: Date.now(),
  });
  back.searchParams.set("oauth", result.ok ? platform : "error");
  return c.redirect(back.toString(), 302);
}

export async function telegramHook(c: Context<AppEnv>): Promise<Response> {
  const secret = c.req.header("x-telegram-bot-api-secret-token") ?? "";
  const result = await handleTelegramUpdate({
    env: c.env,
    body: await c.req.json().catch(() => null),
    secret,
    fetchImpl: ((url, init) => fetch(url, init)) satisfies FetchLike,
    model: modelFromBinding(c.env.AI, c.env.AI_MODEL),
    now: Date.now(),
  });
  return c.json(result.body, result.status);
}

export const v2Handlers: Record<string, (c: Context<AppEnv>) => Promise<Response>> = {
  "POST /api/admin/captions": postCaption,
  "POST /api/admin/batches/week": postWeek,
  "GET /api/admin/batches/:id": getBatch,
  "POST /api/admin/batches/:id/approve": postApprove,
  "POST /api/admin/feed": postFeed,
  "POST /api/admin/links/build": postLink,
  "GET /api/admin/schedules/:id/kit": getKit,
  "POST /api/admin/oauth/tiktok": (c) => oauthStart(c, "tiktok"),
  "POST /api/admin/oauth/pinterest": (c) => oauthStart(c, "pinterest"),
};
