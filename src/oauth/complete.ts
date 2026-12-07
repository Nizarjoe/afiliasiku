import { z } from "zod";
import { bytesToBase64, encryptBytes, keysFromEnv } from "../crypto";
import type { FetchLike } from "../telegram";
import { log } from "../log";

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().int().positive(),
  open_id: z.string().min(1).optional(),
});

export type OauthPlatform = "tiktok" | "pinterest";

export async function saveOauthState(db: D1Database, platform: OauthPlatform, verifier: string, now: number): Promise<string> {
  const state = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO oauth_states (state, platform, verifier, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  )
    .bind(state, platform, verifier, now, now + 10 * 60 * 1000)
    .run();
  return state;
}

export async function completeOauth(input: {
  db: D1Database;
  env: Env;
  fetchImpl: FetchLike;
  platform: OauthPlatform;
  code: string;
  state: string;
  redirectUri: string;
  now: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const row = await input.db.prepare(
    `DELETE FROM oauth_states
     WHERE state = ?1 AND platform = ?2 AND expires_at >= ?3
     RETURNING verifier`,
  )
    .bind(input.state, input.platform, input.now)
    .first<{ verifier: string }>();
  if (!row) return { ok: false, reason: "state_tidak_valid" };
  const body = new URLSearchParams();
  body.set("code", input.code);
  body.set("redirect_uri", input.redirectUri);
  body.set("code_verifier", row.verifier);
  let response: Response;
  if (input.platform === "tiktok") {
    body.set("client_key", input.env.TIKTOK_CLIENT_KEY);
    body.set("client_secret", input.env.TIKTOK_CLIENT_SECRET);
    body.set("grant_type", "authorization_code");
    response = await input.fetchImpl("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
  } else {
    body.set("grant_type", "authorization_code");
    const basic = btoa(`${input.env.PINTEREST_CLIENT_ID}:${input.env.PINTEREST_CLIENT_SECRET}`);
    response = await input.fetchImpl("https://api.pinterest.com/v5/oauth/token", {
      method: "POST",
      headers: {
        authorization: `Basic ${basic}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
    });
  }
  const parsed = tokenSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) {
    log("error", "oauth_token_rejected", { platform: input.platform });
    return { ok: false, reason: "token_ditolak" };
  }
  const keys = keysFromEnv(input.env);
  const active = keys[0];
  if (!active) return { ok: false, reason: "kunci_hilang" };
  const sealed = await encryptBytes(
    active,
    new TextEncoder().encode(JSON.stringify({
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token ?? "",
    })),
  );
  const expiresAt = input.now + parsed.data.expires_in * 1000;
  const externalId = parsed.data.open_id ?? input.platform;
  const existing = await input.db.prepare("SELECT id FROM social_accounts WHERE platform = ?1 LIMIT 1")
    .bind(input.platform)
    .first<{ id: string }>();
  if (existing) {
    await input.db.prepare(
      `UPDATE social_accounts
       SET token_ciphertext = ?1, token_key_id = ?2, token_expires_at = ?3, external_id = ?4
       WHERE id = ?5`,
    )
      .bind(bytesToBase64(sealed), active.keyId, expiresAt, externalId, existing.id)
      .run();
  } else {
    await input.db.prepare(
      `INSERT INTO social_accounts (
         id, platform, label, external_id, token_ciphertext, token_key_id, token_expires_at, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
      .bind(crypto.randomUUID(), input.platform, input.platform, externalId, bytesToBase64(sealed), active.keyId, expiresAt, input.now)
      .run();
  }
  log("info", "oauth_connected", { platform: input.platform });
  return { ok: true };
}
