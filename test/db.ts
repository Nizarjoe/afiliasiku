import { env } from "cloudflare:workers";
import { bytesToBase64, encryptBytes } from "../src/crypto";

export async function resetDb(db: D1Database = env.DB): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM feed_images"),
    db.prepare("DELETE FROM feed_imports"),
    db.prepare("DELETE FROM batch_items"),
    db.prepare("DELETE FROM week_batches"),
    db.prepare("DELETE FROM caption_drafts"),
    db.prepare("DELETE FROM affiliate_links"),
    db.prepare("DELETE FROM oauth_states"),
    db.prepare("DELETE FROM webhook_events"),
    db.prepare("DELETE FROM schedules"),
    db.prepare("DELETE FROM media"),
    db.prepare("DELETE FROM products"),
    db.prepare("DELETE FROM social_accounts"),
    db.prepare("DELETE FROM settings"),
    db.prepare("DELETE FROM r2_usage_month"),
    db.prepare("DELETE FROM job_runs"),
    db.prepare("DELETE FROM quota_usage"),
    db.prepare("DELETE FROM totp_secrets"),
    db.prepare("DELETE FROM rate_hits"),
  ]);
}

export async function seedAccount(opts: {
  platform: string;
  mime?: string;
  size?: number;
  withToken?: boolean;
  expiresAt?: number | null;
}): Promise<{ accountId: string; productId: string; mediaId: string; r2Key: string }> {
  const accountId = crypto.randomUUID();
  const productId = crypto.randomUUID();
  const mediaId = crypto.randomUUID();
  const r2Key = `media/${mediaId}`;
  const now = Date.now();
  let token: string | null = null;
  let keyId: string | null = null;
  if (opts.withToken) {
    const raw = Uint8Array.from(atob(env.MEDIA_ENC_KEY_B64), (char) => char.charCodeAt(0));
    const frame = await encryptBytes(
      { keyId: env.MEDIA_ENC_KEY_ID, raw },
      new TextEncoder().encode("refresh-token-test"),
    );
    token = bytesToBase64(frame);
    keyId = env.MEDIA_ENC_KEY_ID;
  }
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO social_accounts
       (id, platform, label, external_id, token_ciphertext, token_key_id, token_expires_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    ).bind(accountId, opts.platform, "akun", "ext-1", token, keyId, opts.expiresAt ?? null, now),
    env.DB.prepare(
      "INSERT INTO products (id, name, shopee_url, created_at) VALUES (?1, ?2, ?3, ?4)",
    ).bind(productId, "Kaos", "https://shopee.example/kaos", now),
    env.DB.prepare(
      `INSERT INTO media (id, r2_key, mime, size_bytes, sha256, status, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 'ready', ?6)`,
    ).bind(
      mediaId,
      r2Key,
      opts.mime ?? "image/jpeg",
      opts.size ?? 1024,
      "ab".repeat(32),
      now,
    ),
  ]);
  return { accountId, productId, mediaId, r2Key };
}

export async function insertClaimedSchedule(opts: {
  accountId: string;
  productId: string;
  mediaId: string;
  platform: string;
  runAt?: number;
  caption?: string;
}): Promise<string> {
  const id = crypto.randomUUID();
  const runAt = opts.runAt ?? Date.now() - 1000;
  await env.DB.prepare(
    `INSERT INTO schedules (
      id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
      text_hash, caption, status, lease_until, revision, publish_phase, created_at
    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, '2026-11-28', 1, 3, 'hash', ?7, 'claimed', ?8, 1, 'start', ?8)`,
  )
    .bind(id, opts.accountId, opts.productId, opts.mediaId, opts.platform, runAt, opts.caption ?? "Kaos #iklan", runAt)
    .run();
  return id;
}
