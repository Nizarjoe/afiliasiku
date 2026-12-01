import { AwsClient } from "aws4fetch";
import { z } from "zod";
import { addUsage, presignGetBlocked, readUsage, uploadBlocked } from "./usage";

export const IMAGE_MAX = 8 * 1024 * 1024;
export const VIDEO_MAX = 200 * 1024 * 1024;
export const PUT_EXPIRES_SECONDS = 15 * 60;
export const GET_EXPIRES_SECONDS = 60 * 60;

const shaSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const createMediaSchema = z.object({
  sizeBytes: z.number().int().positive(),
  mime: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4"]),
  sha256: shaSchema,
  durationMs: z.number().int().nonnegative().optional(),
});

export type CreateMediaInput = z.infer<typeof createMediaSchema>;

function clientFor(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
}

function objectUrl(env: Env, key: string): URL {
  const encoded = key.split("/").map((part) => encodeURIComponent(part)).join("/");
  return new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${encoded}`);
}

export async function presign(opts: {
  env: Env;
  method: "PUT" | "GET";
  key: string;
  expiresSeconds: number;
  now?: Date;
  mime?: string;
  sizeBytes?: number;
  sha256?: string;
}): Promise<{ url: string; headers: Record<string, string> }> {
  const url = objectUrl(opts.env, opts.key);
  url.searchParams.set("X-Amz-Expires", String(opts.expiresSeconds));
  const headers: Record<string, string> = {};
  if (opts.mime) headers["content-type"] = opts.mime;
  if (opts.sizeBytes !== undefined) headers["content-length"] = String(opts.sizeBytes);
  if (opts.sha256) headers["x-amz-meta-sha256"] = opts.sha256;
  const datetime = (opts.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, "");
  const signed = await clientFor(opts.env).sign(url.toString(), {
    method: opts.method,
    headers,
    aws: { signQuery: true, allHeaders: true, datetime },
  });
  return { url: signed.url, headers };
}

export async function verifyPresigned(opts: {
  env: Env;
  method: "PUT" | "GET";
  url: string;
  headers: Headers;
}): Promise<boolean> {
  const parsed = new URL(opts.url);
  const given = parsed.searchParams.get("X-Amz-Signature");
  const datetime = parsed.searchParams.get("X-Amz-Date");
  const signedHeaderNames = parsed.searchParams.get("X-Amz-SignedHeaders");
  if (!given || !datetime || !signedHeaderNames) return false;
  const headers: Record<string, string> = {};
  for (const name of signedHeaderNames.split(";")) {
    if (name === "host") continue;
    const value = opts.headers.get(name);
    if (value === null) return false;
    headers[name] = value;
  }
  parsed.searchParams.delete("X-Amz-Signature");
  const resigned = await clientFor(opts.env).sign(parsed.toString(), {
    method: opts.method,
    headers,
    aws: { signQuery: true, allHeaders: true, datetime },
  });
  const again = new URL(resigned.url).searchParams.get("X-Amz-Signature");
  if (!again || again.length !== given.length) return false;
  return crypto.subtle.timingSafeEqual(
    new TextEncoder().encode(again),
    new TextEncoder().encode(given),
  );
}

export function validateMedia(input: CreateMediaInput): string | null {
  if (input.mime.startsWith("image/") && input.sizeBytes > IMAGE_MAX) {
    return "rejected: photos must be 8 MB or smaller";
  }
  if (input.mime === "video/mp4" && input.sizeBytes > VIDEO_MAX) {
    return "rejected: videos must be 200 MiB or smaller";
  }
  return null;
}

export async function createMediaUpload(
  env: Env,
  input: CreateMediaInput,
  now: number,
): Promise<{ ok: true; id: string; url: string; headers: Record<string, string> } | { ok: false; reason: string }> {
  const invalid = validateMedia(input);
  if (invalid) return { ok: false, reason: invalid };
  const usage = await readUsage(env.DB, now);
  const blocked = uploadBlocked(usage, input.sizeBytes);
  if (blocked) return { ok: false, reason: blocked };
  const id = crypto.randomUUID();
  const key = `media/${id}`;
  await env.DB.prepare(
    `INSERT INTO media (id, r2_key, mime, size_bytes, sha256, duration_ms, status, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'uploading', ?7)`,
  )
    .bind(id, key, input.mime, input.sizeBytes, input.sha256, input.durationMs ?? null, now)
    .run();
  const signed = await presign({
    env,
    method: "PUT",
    key,
    expiresSeconds: PUT_EXPIRES_SECONDS,
    mime: input.mime,
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
    now: new Date(now),
  });
  await addUsage(env.DB, now, { classA: 1 });
  return { ok: true, id, url: signed.url, headers: signed.headers };
}

export async function completeMedia(
  env: Env,
  id: string,
  now: number,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const row = await env.DB.prepare(
    "SELECT r2_key, size_bytes, sha256, status FROM media WHERE id = ?1",
  )
    .bind(id)
    .first<{ r2_key: string; size_bytes: number; sha256: string; status: string }>();
  if (!row) return { ok: false, reason: "media_missing" };
  if (row.status === "ready") return { ok: true };
  const head = await env.MEDIA.head(row.r2_key);
  await addUsage(env.DB, now, { classB: 1 });
  if (!head) return { ok: false, reason: "object_missing" };
  if (head.size !== row.size_bytes) return { ok: false, reason: "size_mismatch" };
  if ((head.customMetadata?.sha256 ?? "") !== row.sha256) return { ok: false, reason: "sha_mismatch" };
  await env.DB.prepare("UPDATE media SET status = 'ready' WHERE id = ?1 AND status = 'uploading'")
    .bind(id)
    .run();
  await addUsage(env.DB, now, { storedBytes: row.size_bytes });
  return { ok: true };
}

export async function presignGetForKey(
  env: Env,
  key: string,
  now: number,
): Promise<{ ok: true; url: string } | { ok: false; reason: string }> {
  const usage = await readUsage(env.DB, now);
  const blocked = presignGetBlocked(usage);
  if (blocked) return { ok: false, reason: blocked };
  const signed = await presign({
    env,
    method: "GET",
    key,
    expiresSeconds: GET_EXPIRES_SECONDS,
    now: new Date(now),
  });
  await addUsage(env.DB, now, { classB: 1 });
  return { ok: true, url: signed.url };
}

export async function finishMedia(
  env: Env,
  mediaId: string | null,
  mode: "delete" | "retain",
  now: number,
): Promise<void> {
  if (!mediaId) return;
  const pending = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM schedules
     WHERE media_id = ?1
       AND publish_phase NOT IN ('published', 'needs_verification', 'manual_kit', 'failed', 'rejected')`,
  )
    .bind(mediaId)
    .first<{ n: number }>();
  if ((pending?.n ?? 0) > 0) return;
  const row = await env.DB.prepare("SELECT r2_key, size_bytes, status FROM media WHERE id = ?1")
    .bind(mediaId)
    .first<{ r2_key: string; size_bytes: number; status: string }>();
  if (!row || row.status === "deleted") return;
  if (mode === "retain") {
    await env.DB.prepare(
      "UPDATE media SET status = 'retained', retain_until = ?2 WHERE id = ?1",
    )
      .bind(mediaId, now + 7 * 86_400_000)
      .run();
    return;
  }
  await env.MEDIA.delete(row.r2_key);
  await env.DB.prepare("UPDATE media SET status = 'deleted', retain_until = NULL WHERE id = ?1")
    .bind(mediaId)
    .run();
  await addUsage(env.DB, now, { storedBytes: -row.size_bytes });
}
