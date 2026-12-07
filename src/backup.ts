import { z } from "zod";
import { decryptBytes, encryptStream, keysFromEnv } from "./crypto";
import { log } from "./log";
import { addUsage } from "./usage";
import type { FetchLike } from "./telegram";

const exportSchema = z.object({
  success: z.literal(true),
  result: z.object({
    signed_url: z.url().optional(),
    status: z.string().optional(),
  }),
});

const TABLES = [
  "social_accounts",
  "products",
  "media",
  "schedules",
  "settings",
  "r2_usage_month",
  "job_runs",
  "quota_usage",
  "totp_secrets",
] as const;

type TableName = (typeof TABLES)[number];

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlValue(value: string | number | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  return sqlString(value);
}

export async function buildDump(db: D1Database): Promise<string> {
  const lines: string[] = [];
  const specs: Array<{ table: TableName; sql: string }> = [
    { table: "social_accounts", sql: "SELECT id, platform, label, external_id, token_ciphertext, token_key_id, token_expires_at, created_at FROM social_accounts ORDER BY id" },
    { table: "products", sql: "SELECT id, name, shopee_url, created_at FROM products ORDER BY id" },
    { table: "media", sql: "SELECT id, r2_key, mime, size_bytes, sha256, duration_ms, status, retain_until, created_at FROM media ORDER BY id" },
    { table: "schedules", sql: "SELECT id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage, text_hash, caption, status, lease_until, revision, publish_phase, publish_cursor, created_at FROM schedules ORDER BY id" },
    { table: "settings", sql: "SELECT key, value, updated_at FROM settings ORDER BY key" },
    { table: "r2_usage_month", sql: "SELECT month_key, stored_bytes, class_a, class_b, updated_at FROM r2_usage_month ORDER BY month_key" },
    { table: "job_runs", sql: "SELECT id, job, started_at, finished_at, status, detail FROM job_runs ORDER BY id" },
    { table: "quota_usage", sql: "SELECT metric, window_key, amount, updated_at FROM quota_usage ORDER BY metric, window_key" },
    { table: "totp_secrets", sql: "SELECT id, secret_ciphertext, key_id, last_step, confirm_jti, confirm_until, created_at FROM totp_secrets ORDER BY id" },
  ];
  for (const spec of specs) {
    const rows = await db.prepare(spec.sql).all<Record<string, string | number | null>>();
    for (const row of rows.results) {
      const columns = Object.keys(row);
      const values = columns.map((column) => sqlValue(row[column] ?? null));
      lines.push(`INSERT INTO ${spec.table} (${columns.join(", ")}) VALUES (${values.join(", ")});`);
    }
  }
  return lines.join("\n");
}

export function splitInserts(sql: string): string[] {
  return sql
    .split(/;\s*(?:\n|$)/)
    .map((part) => part.trim().replace(/;$/, ""))
    .filter((part) => part.startsWith("INSERT INTO "));
}

export async function restoreDump(db: D1Database, sql: string): Promise<number> {
  const inserts = splitInserts(sql);
  const statements = [
    "DELETE FROM schedules",
    "DELETE FROM media",
    "DELETE FROM products",
    "DELETE FROM social_accounts",
    "DELETE FROM settings",
    "DELETE FROM r2_usage_month",
    "DELETE FROM job_runs",
    "DELETE FROM quota_usage",
    "DELETE FROM totp_secrets",
    "DELETE FROM rate_hits",
    ...inserts,
  ];
  for (let i = 0; i < statements.length; i += 20) {
    const slice = statements.slice(i, i + 20).map((statement) => db.prepare(statement));
    await db.batch(slice);
  }
  return inserts.length;
}

export async function tableDigest(db: D1Database): Promise<Record<string, { count: number; checksum: string }>> {
  const digests: Record<string, { count: number; checksum: string }> = {};
  const queries: Record<TableName, string> = {
    social_accounts: "SELECT id FROM social_accounts ORDER BY id",
    products: "SELECT id FROM products ORDER BY id",
    media: "SELECT id FROM media ORDER BY id",
    schedules: "SELECT id FROM schedules ORDER BY id",
    settings: "SELECT key AS id FROM settings ORDER BY key",
    r2_usage_month: "SELECT month_key AS id FROM r2_usage_month ORDER BY month_key",
    job_runs: "SELECT id FROM job_runs ORDER BY id",
    quota_usage: "SELECT metric || ':' || window_key AS id FROM quota_usage ORDER BY metric, window_key",
    totp_secrets: "SELECT id FROM totp_secrets ORDER BY id",
  };
  for (const table of TABLES) {
    const rows = await db.prepare(queries[table]).all<{ id: string }>();
    const material = `${rows.results.length}|${rows.results.map((row) => row.id).join("|")}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
    const checksum = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    digests[table] = { count: rows.results.length, checksum };
  }
  return digests;
}

async function downloadDump(env: Env, fetchImpl: FetchLike): Promise<Uint8Array> {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/d1/database/${env.D1_DATABASE_ID}/export`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.CF_API_TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ output_format: "polling" }),
  });
  const body = exportSchema.parse(await response.json());
  const signed = body.result.signed_url;
  if (!signed) throw new Error("export_not_ready");
  const dump = await fetchImpl(signed);
  if (!dump.ok || !dump.body) throw new Error("export_download_failed");
  const reader = dump.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    chunks.push(next.value);
    size += next.value.byteLength;
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function runBackup(env: Env, fetchImpl: FetchLike, now: number): Promise<{ key: string; bytes: number }> {
  const plain = await downloadDump(env, fetchImpl);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(plain);
      controller.close();
    },
  });
  const active = keysFromEnv(env).find((key) => key.keyId === env.MEDIA_ENC_KEY_ID);
  if (!active) throw new Error("missing_key");
  const encrypted = await encryptStream(active, stream);
  const key = `backups/${String(now).padStart(13, "0")}-${crypto.randomUUID()}.akbk`;
  await env.MEDIA.put(key, encrypted);
  await addUsage(env.DB, now, { classA: 1, storedBytes: encrypted.byteLength });
  await pruneBackups(env, now);
  log("info", "backup_stored", { key, bytes: encrypted.byteLength });
  return { key, bytes: encrypted.byteLength };
}

export async function pruneBackups(env: Env, now: number): Promise<number> {
  const listed = await env.MEDIA.list({ prefix: "backups/" });
  await addUsage(env.DB, now, { classA: 1 });
  const keys = listed.objects.map((object) => object.key).sort();
  const extra = keys.length - 14;
  if (extra <= 0) return 0;
  const doomed = keys.slice(0, extra);
  for (const key of doomed) await env.MEDIA.delete(key);
  return doomed.length;
}

export async function readBackup(env: Env, key: string): Promise<Uint8Array> {
  if (!key.startsWith("backups/") || key.includes("..")) throw new Error("backup_key");
  const object = await env.MEDIA.get(key);
  if (!object) throw new Error("backup_missing");
  const encrypted = new Uint8Array(await object.arrayBuffer());
  return decryptBytes(keysFromEnv(env), encrypted);
}
