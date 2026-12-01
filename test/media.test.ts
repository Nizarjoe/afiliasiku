import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { completeMedia, createMediaUpload, presignGetForKey, verifyPresigned } from "../src/media";
import { R2_CLASS_B_BLOCK, R2_STORAGE_BLOCK } from "../src/usage";
import { resetDb } from "./db";
import { api } from "./http";
import { signToken } from "./jwt";

beforeEach(async () => {
  await resetDb();
});

const sha = "ab".repeat(32);

describe("r2 presign", () => {
  it("signs content type and length, then complete checks head", async () => {
    const now = Date.UTC(2026, 10, 28, 0, 0, 0);
    const created = await createMediaUpload(
      env,
      { sizeBytes: 4, mime: "image/jpeg", sha256: sha },
      now,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const url = new URL(created.url);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-type");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
    const headers = new Headers(created.headers);
    expect(await verifyPresigned({ env, method: "PUT", url: created.url, headers })).toBe(true);
    headers.set("content-length", "5");
    expect(await verifyPresigned({ env, method: "PUT", url: created.url, headers })).toBe(false);
    const row = await env.DB.prepare("SELECT r2_key FROM media WHERE id = ?1")
      .bind(created.id)
      .first<{ r2_key: string }>();
    await env.MEDIA.put(row?.r2_key ?? "", new Uint8Array([1, 2, 3, 4]), {
      httpMetadata: { contentType: "image/jpeg" },
      customMetadata: { sha256: sha },
    });
    const done = await completeMedia(env, created.id, now);
    expect(done).toEqual({ ok: true });
    const ready = await env.DB.prepare("SELECT status FROM media WHERE id = ?1")
      .bind(created.id)
      .first<{ status: string }>();
    expect(ready?.status).toBe("ready");
  });

  it("rejects uploads over 8 GB and presigned gets over the class B block", async () => {
    const now = Date.UTC(2026, 10, 28, 0, 0, 0);
    await env.DB.prepare(
      "INSERT INTO r2_usage_month (month_key, stored_bytes, class_a, class_b, updated_at) VALUES ('2026-11', ?1, 0, 0, ?2)",
    )
      .bind(R2_STORAGE_BLOCK, now)
      .run();
    const blocked = await createMediaUpload(env, { sizeBytes: 1, mime: "image/jpeg", sha256: sha }, now);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toContain("8 GB");
    await env.DB.prepare("UPDATE r2_usage_month SET stored_bytes = 0, class_b = ?1").bind(R2_CLASS_B_BLOCK).run();
    const created = await createMediaUpload(env, { sizeBytes: 4, mime: "image/jpeg", sha256: sha }, now);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const row = await env.DB.prepare("SELECT r2_key FROM media WHERE id = ?1")
      .bind(created.id)
      .first<{ r2_key: string }>();
    const signed = await presignGetForKey(env, row?.r2_key ?? "", now);
    expect(signed.ok).toBe(false);
    if (!signed.ok) expect(signed.reason).toContain("70%");
  });

  it("serves a ranged read from the local bucket", async () => {
    await env.MEDIA.put("media/range", new TextEncoder().encode("abcdefghijklmnopqrstuvwxyz"));
    const object = await env.MEDIA.get("media/range", { range: { offset: 4, length: 3 } });
    expect(object).not.toBeNull();
    const text = new TextDecoder().decode(await object?.arrayBuffer());
    expect(text).toBe("efg");
  });
});

describe("media route", () => {
  it("requires a jwt", async () => {
    const denied = await api("/api/admin/media", {
      method: "POST",
      origin: true,
      body: { sizeBytes: 4, mime: "image/jpeg", sha256: sha },
    });
    expect(denied.status).toBe(401);
    const token = await signToken();
    const allowed = await api("/api/admin/media", {
      method: "POST",
      origin: true,
      token,
      body: { sizeBytes: 4, mime: "image/jpeg", sha256: sha },
    });
    expect(allowed.status).toBe(201);
  });
});
