import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runMinute } from "../src/cron";
import { claimDue } from "../src/publish";
import { epochFromWib } from "../src/wib";
import { resetDb, seedAccount } from "./db";
import { api } from "./http";
import { signToken } from "./jwt";

beforeEach(async () => {
  await resetDb();
});

describe("claim and cron", () => {
  it("claims due rows once and treats an existing workflow id as success", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const now = epochFromWib(2026, 11, 28, 10, 0, 0);
    const insert = async (slot: number, platform: string) => {
      await env.DB.prepare(
        `INSERT INTO schedules (
          id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
          text_hash, caption, status, revision, publish_phase, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, '2026-11-28', ?7, 3, ?8, 'Kaos #iklan', 'queued', 0, 'start', ?6)`,
      )
        .bind(
          crypto.randomUUID(),
          seeded.accountId,
          seeded.productId,
          seeded.mediaId,
          platform,
          now - 60_000,
          slot,
          `h${slot}`,
        )
        .run();
    };
    await insert(1, "instagram");
    await insert(2, "threads");
    const started = performance.now();
    const first = await claimDue(env.DB, now);
    const claimMs = performance.now() - started;
    expect(first.rows).toHaveLength(2);
    expect(first.rows.every((row) => row.revision === 1)).toBe(true);
    const second = await claimDue(env.DB, now);
    expect(second.rows).toHaveLength(0);
    await env.DB.prepare("UPDATE schedules SET lease_until = ?1").bind(now - 1).run();
    const reclaimed = await claimDue(env.DB, now);
    expect(reclaimed.rows).toHaveLength(2);
    expect(reclaimed.rows.every((row) => row.revision === 2)).toBe(true);
    console.log(`MEASURE ${JSON.stringify({
      name: "claim_due",
      wallMs: Math.round(claimMs * 1000) / 1000,
      rowsRead: first.rowsRead,
      rowsWritten: first.rowsWritten,
      reclaimedRowsRead: reclaimed.rowsRead,
      reclaimedRowsWritten: reclaimed.rowsWritten,
    })}`);
    const minute = await runMinute(env, now + 1_000, async () => {
      throw new Error("workflow already exists");
    });
    expect(minute.claimed).toBe(0);
    await env.DB.prepare(
      "UPDATE schedules SET status = 'queued', lease_until = NULL, publish_phase = 'start' WHERE slot = 1",
    ).run();
    const dispatched = await runMinute(env, now + 1_000, async () => {
      throw new Error("workflow already exists");
    });
    expect(dispatched.claimed).toBe(1);
    expect(dispatched.started).toHaveLength(1);
    expect(dispatched.started[0]).toContain("-r");
  });
});

describe("health and public bio", () => {
  it("reports the last cron and keeps the public beacon off R2", async () => {
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO job_runs (id, job, started_at, finished_at, status) VALUES ('job-1', 'cron_minute', ?1, ?1, 'ok')",
    )
      .bind(now - 60_000)
      .run();
    const token = await signToken();
    const health = await api("/api/admin/health", { token });
    expect(health.status).toBe(200);
    const body = await health.json<{ lastCronAt: number; quota: { storedBytes: number } }>();
    expect(body.lastCronAt).toBe(now - 60_000);
    expect(body.quota.storedBytes).toBe(0);
    const before = await env.MEDIA.list();
    const beacon = await api("/api/public/beacon", { method: "POST", body: { linkId: "kaos" } });
    expect(beacon.status).toBe(200);
    const after = await env.MEDIA.list();
    expect(after.objects.length).toBe(before.objects.length);
    const bio = await api("/api/admin/bio", {
      method: "POST",
      token,
      origin: true,
      body: {
        title: "Tautan afiliasi",
        links: [{ id: "kaos", label: "Kaos merah", url: "https://shopee.example/kaos" }],
      },
    });
    expect(bio.status).toBe(200);
    const pub = await api("/api/public/bio");
    expect(await pub.json()).toEqual({
      title: "Tautan afiliasi",
      links: [{ id: "kaos", label: "Kaos merah", url: "https://shopee.example/kaos" }],
    });
  });
});
