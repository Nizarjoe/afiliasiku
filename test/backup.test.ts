import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { buildDump, readBackup, restoreDump, runBackup, tableDigest } from "../src/backup";
import { backupAndAlert, runHourly } from "../src/cron";
import { R2_CLASS_A_FREE } from "../src/usage";
import { epochFromWib } from "../src/wib";
import { resetDb, seedAccount } from "./db";
import { createPlatform } from "./platform";

beforeEach(async () => {
  await resetDb();
  await resetDb(env.DEV_DB);
});

describe("backup and alerts", () => {
  it("restores a decrypted dump with the same counts and checksums", async () => {
    const seeded = await seedAccount({ platform: "instagram", withToken: true });
    await env.DB.prepare(
      `INSERT INTO schedules (
        id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
        text_hash, caption, status, revision, publish_phase, created_at
      ) VALUES (?1, ?2, ?3, ?4, 'instagram', ?5, '2026-11-28', 1, 3, 'hash', 'Kaos #iklan', 'queued', 0, 'start', ?5)`,
    )
      .bind(crypto.randomUUID(), seeded.accountId, seeded.productId, seeded.mediaId, epochFromWib(2026, 11, 28, 9, 0, 0))
      .run();
    const before = await tableDigest(env.DB);
    const sql = await buildDump(env.DB);
    const platform = createPlatform(sql);
    const stored = await runBackup(env, platform.handle, Date.UTC(2026, 10, 28, 17, 0, 0));
    const restoredSql = new TextDecoder().decode(await readBackup(env, stored.key));
    expect(restoredSql).toBe(sql);
    const applied = await restoreDump(env.DEV_DB, restoredSql);
    expect(applied).toBeGreaterThan(0);
    expect(await tableDigest(env.DEV_DB)).toEqual(before);
  });

  it("keeps 14 backups", async () => {
    const now = Date.UTC(2026, 10, 28, 17, 0, 0);
    for (let i = 0; i < 16; i += 1) {
      const key = `backups/${String(now + i).padStart(13, "0")}-old.akbk`;
      await env.MEDIA.put(key, new Uint8Array([i]));
    }
    const platform = createPlatform("INSERT INTO products (id, name, shopee_url, created_at) VALUES ('p', 'Kaos', 'https://shopee.example/p', 1);\n");
    await runBackup(env, platform.handle, now + 100);
    const listed = await env.MEDIA.list({ prefix: "backups/" });
    expect(listed.objects.length).toBe(14);
  });

  it("alerts when a backup fails and when quota is at 70 percent", async () => {
    const failed = createPlatform();
    const original = failed.handle;
    failed.handle = async (url, init) => {
      if (url.includes("/export")) return new Response("nope", { status: 500 });
      return original(url, init);
    };
    const previous = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return failed.handle(url, init);
    }) as typeof fetch;
    const result = await backupAndAlert(env, Date.now());
    globalThis.fetch = previous;
    expect(result.ok).toBe(false);
    const alert = failed.calls.find((call) => call.url.includes("/sendMessage"));
    expect(alert?.bodyText).toContain("backup failed");
    expect(alert?.bodyText).not.toContain("Kaos");
    await env.DB.prepare(
      "INSERT INTO r2_usage_month (month_key, stored_bytes, class_a, class_b, updated_at) VALUES ('2026-11', 0, ?1, 0, 1)",
    )
      .bind(R2_CLASS_A_FREE * 0.7)
      .run();
    const hourly = createPlatform();
    const hour = await runHourly(
      env,
      epochFromWib(2026, 11, 28, 1, 0, 0),
      hourly.handle,
      async () => {},
    );
    expect(hour.alerted).toBe(true);
    expect(hour.backup).toBe(false);
    const quota = hourly.calls.find((call) => call.url.includes("/sendMessage"));
    expect(quota?.bodyText).toContain("quota threshold reached");
  });
});
