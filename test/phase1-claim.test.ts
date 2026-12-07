import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { claimDue } from "../src/publish";
import { epochFromWib } from "../src/wib";
import { resetDb, seedAccount } from "./db";

beforeEach(async () => {
  await resetDb();
});

async function queue(input: {
  accountId: string;
  productId: string;
  mediaId: string;
  platform: string;
  runAt: number;
  day: string;
  slot: number;
}): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO schedules (
      id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
      text_hash, caption, status, revision, publish_phase, created_at
    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, 'Kaos #iklan', 'queued', 0, 'start', ?6)`,
  )
    .bind(id, input.accountId, input.productId, input.mediaId, input.platform, input.runAt, input.day, input.slot, id)
    .run();
  return id;
}

describe("phase 1 claim gate", () => {
  it("claims one post per platform per WIB day and rejects the second", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const now = epochFromWib(2026, 11, 28, 18, 0, 0);
    const first = await queue({ ...seeded, platform: "instagram", runAt: now - 60_000, day: "2026-11-28", slot: 1 });
    const second = await queue({ ...seeded, platform: "instagram", runAt: now - 30_000, day: "2026-11-28", slot: 2 });
    const claimed = await claimDue(env.DB, now);
    expect(claimed.rows.map((row) => row.id)).toEqual([first]);
    const rejected = await env.DB.prepare("SELECT reject_reason FROM schedules WHERE id = ?1").bind(second).first<{ reject_reason: string }>();
    expect(rejected?.reject_reason).toContain("1 posting");
  });

  it("rejects a post inside the 3 hour gap across midnight", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const evening = epochFromWib(2026, 11, 28, 23, 0, 0);
    const early = epochFromWib(2026, 11, 29, 1, 0, 0);
    await env.DB.prepare(
      `INSERT INTO schedules (
        id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
        text_hash, caption, status, revision, publish_phase, created_at
      ) VALUES (?1, ?2, ?3, ?4, 'instagram', ?5, '2026-11-28', 1, 1, 'a', 'Kaos #iklan', 'published', 1, 'published', ?5)`,
    )
      .bind(crypto.randomUUID(), seeded.accountId, seeded.productId, seeded.mediaId, evening)
      .run();
    const queued = await queue({
      ...seeded,
      platform: "instagram",
      runAt: early,
      day: "2026-11-29",
      slot: 1,
    });
    const claimed = await claimDue(env.DB, early + 1000);
    expect(claimed.rows).toHaveLength(0);
    const reason = await env.DB.prepare("SELECT reject_reason FROM schedules WHERE id = ?1").bind(queued).first<{ reject_reason: string }>();
    expect(reason?.reject_reason).toContain("3 jam");
  });

  it("rejects the same product inside 7 days on that platform", async () => {
    const seeded = await seedAccount({ platform: "threads" });
    const first = epochFromWib(2026, 11, 20, 9, 0, 0);
    const again = epochFromWib(2026, 11, 25, 9, 0, 0);
    await env.DB.prepare(
      `INSERT INTO schedules (
        id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
        text_hash, caption, status, revision, publish_phase, created_at
      ) VALUES (?1, ?2, ?3, ?4, 'threads', ?5, '2026-11-20', 1, 1, 'a', 'Kaos #iklan', 'published', 1, 'published', ?5)`,
    )
      .bind(crypto.randomUUID(), seeded.accountId, seeded.productId, seeded.mediaId, first)
      .run();
    const queued = await queue({ ...seeded, platform: "threads", runAt: again, day: "2026-11-25", slot: 1 });
    const claimed = await claimDue(env.DB, again + 1000);
    expect(claimed.rows).toHaveLength(0);
    const reason = await env.DB.prepare("SELECT status, reject_reason FROM schedules WHERE id = ?1")
      .bind(queued)
      .first<{ status: string; reject_reason: string }>();
    expect(reason?.status).toBe("rejected");
    expect(reason?.reject_reason).toContain("7 hari");
  });
});
