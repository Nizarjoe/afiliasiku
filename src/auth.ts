import type { Context, MiddlewareHandler } from "hono";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { base32Encode, decryptBytes, encryptBytes, keysFromEnv, timingSafeEqual, totpCode, totpStep } from "./crypto";
import { log } from "./log";
import type { AppEnv } from "./http";

const claimsSchema = z.object({
  email: z.email(),
  sub: z.string().min(1),
  jti: z.string().min(1),
});

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
let jwksUrl = "";

function remoteJwks(url: string): ReturnType<typeof createRemoteJWKSet> {
  if (!jwks || jwksUrl !== url) {
    jwks = createRemoteJWKSet(new URL(url));
    jwksUrl = url;
  }
  return jwks;
}

export async function allowedEmail(env: Env): Promise<string> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'owner_email'").first<{ value: string }>();
  if (!row) return env.OWNER_EMAIL;
  try {
    const parsed = z.object({ email: z.email() }).safeParse(JSON.parse(row.value));
    return parsed.success ? parsed.data.email : env.OWNER_EMAIL;
  } catch {
    return env.OWNER_EMAIL;
  }
}

export function requireAccess(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = c.req.header("cf-access-jwt-assertion");
    if (!token) return c.json({ error: "unauthorized" }, 401);
    try {
      const verified = await jwtVerify(token, remoteJwks(c.env.ACCESS_JWKS_URL), {
        issuer: c.env.TEAM_DOMAIN,
        audience: c.env.POLICY_AUD,
        clockTolerance: 0,
      });
      const claims = claimsSchema.parse(verified.payload);
      const owner = await allowedEmail(c.env);
      if (!timingSafeEqual(claims.email, owner)) return c.json({ error: "unauthorized" }, 401);
      c.set("access", { email: claims.email, sub: claims.sub, jti: claims.jti });
    } catch {
      log("info", "access_rejected", { path: new URL(c.req.url).pathname });
      return c.json({ error: "unauthorized" }, 401);
    }
    await next();
  };
}

export function requireOrigin(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (c.req.method === "GET" || c.req.method === "HEAD") {
      await next();
      return;
    }
    const origin = c.req.header("origin");
    if (!origin || !timingSafeEqual(origin, c.env.ALLOWED_ORIGIN)) {
      return c.json({ error: "origin_rejected" }, 403);
    }
    await next();
  };
}

export function isSensitive(method: string, path: string): boolean {
  if (method === "GET" || method === "HEAD") return false;
  return [
    /^\/api\/admin\/accounts\/[^/]+\/disconnect$/,
    /^\/api\/admin\/rules$/,
    /^\/api\/admin\/backup\/download$/,
    /^\/api\/admin\/keys\/rotate$/,
    /^\/api\/admin\/owner-email$/,
  ].some((pattern) => pattern.test(path));
}

export function requireStepUp(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const path = new URL(c.req.url).pathname;
    if (!isSensitive(c.req.method, path)) {
      await next();
      return;
    }
    const access = c.get("access");
    const row = await c.env.DB.prepare(
      "SELECT confirm_jti, confirm_until FROM totp_secrets WHERE id = 'owner'",
    ).first<{ confirm_jti: string | null; confirm_until: number | null }>();
    if (!row?.confirm_jti || !row.confirm_until || row.confirm_jti !== access.jti || row.confirm_until < Date.now()) {
      return c.json({ error: "step_up_required" }, 403);
    }
    await next();
  };
}

export async function setupTotp(c: Context<AppEnv>, now: number): Promise<Response> {
  const provided = c.req.header("x-setup-token") ?? "";
  if (!timingSafeEqual(provided, c.env.SETUP_TOKEN)) return c.json({ error: "setup_token_rejected" }, 403);
  const existing = await c.env.DB.prepare("SELECT id FROM totp_secrets WHERE id = 'owner'").first();
  if (existing) return c.json({ error: "totp_exists" }, 409);
  const secret = crypto.getRandomValues(new Uint8Array(20));
  const encoded = base32Encode(secret);
  const keys = keysFromEnv(c.env);
  const active = keys[0];
  if (!active) return c.json({ error: "env_invalid" }, 500);
  const sealed = await encryptBytes(active, secret);
  let binary = "";
  for (const byte of sealed) binary += String.fromCharCode(byte);
  await c.env.DB.prepare(
    `INSERT INTO totp_secrets (id, secret_ciphertext, key_id, created_at)
     VALUES ('owner', ?1, ?2, ?3)`,
  )
    .bind(btoa(binary), active.keyId, now)
    .run();
  return c.json({
    secret: encoded,
    otpauth: `otpauth://totp/AfiliasiKu:${c.env.OWNER_EMAIL}?secret=${encoded}&issuer=AfiliasiKu&algorithm=SHA1&digits=6&period=30`,
  });
}

export async function confirmTotp(c: Context<AppEnv>, code: string, now: number): Promise<Response> {
  const access = c.get("access");
  const row = await c.env.DB.prepare(
    "SELECT secret_ciphertext, key_id, last_step FROM totp_secrets WHERE id = 'owner'",
  ).first<{ secret_ciphertext: string; key_id: string; last_step: number | null }>();
  if (!row) return c.json({ error: "totp_missing" }, 404);
  const binary = atob(row.secret_ciphertext);
  const sealed = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) sealed[i] = binary.charCodeAt(i);
  const secret = await decryptBytes(keysFromEnv(c.env), sealed);
  const step = totpStep(now);
  const current = await totpCode(secret, step);
  const previous = await totpCode(secret, step - 1);
  const matchesCurrent = timingSafeEqual(code, current);
  const matchesPrevious = timingSafeEqual(code, previous);
  if (!matchesCurrent && !matchesPrevious) return c.json({ error: "totp_invalid" }, 401);
  const used = matchesCurrent ? step : step - 1;
  if (row.last_step !== null && used <= row.last_step) return c.json({ error: "totp_replay" }, 401);
  const until = now + 5 * 60 * 1000;
  await c.env.DB.prepare(
    "UPDATE totp_secrets SET last_step = ?1, confirm_jti = ?2, confirm_until = ?3 WHERE id = 'owner'",
  )
    .bind(used, access.jti, until)
    .run();
  return c.json({ ok: true, until });
}
