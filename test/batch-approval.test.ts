import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { approveBatch, createWeekBatch } from "../src/batch/approve";
import { planWeek, weekStartDay } from "../src/batch/week";
import { textHash } from "../src/crypto";
import { epochFromWib } from "../src/wib";
import { resetDb, seedAccount } from "./db";

beforeEach(async () => {
  await resetDb();
});

describe("week plan", () => {
  it("starts the week on Monday in Asia/Jakarta", () => {
    expect(weekStartDay(epochFromWib(2026, 12, 7, 15, 0, 0))).toBe("2026-12-07");
    expect(weekStartDay(epochFromWib(2026, 12, 6, 23, 0, 0))).toBe("2026-11-30");
  });

  it("places one post per platform per day and skips a repeated product", async () => {
    const hashA = await textHash("Lampu untuk Instagram. Tautan afiliasi. #iklan");
    const hashB = await textHash("Botol untuk Instagram. Tautan afiliasi. #iklan");
    const plan = planWeek({
      weekStart: "2026-12-07",
      platforms: ["instagram"],
      products: [{ id: "p1" }, { id: "p2" }],
      captions: [
        { productId: "p1", platform: "instagram", caption: "Lampu untuk Instagram. Tautan afiliasi. #iklan", hash: hashA },
        { productId: "p2", platform: "instagram", caption: "Botol untuk Instagram. Tautan afiliasi. #iklan", hash: hashB },
      ],
      history: [],
    });
    expect(plan.items.map((item) => item.productId)).toEqual(["p1", "p2"]);
    expect(new Set(plan.items.map((item) => item.wibDay)).size).toBe(2);
    expect(plan.skipped.length).toBe(5);
  });

  it("does not queue a draft until the whole batch is approved", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    await env.DB.prepare("UPDATE products SET media_id = ?1 WHERE id = ?2").bind(seeded.mediaId, seeded.productId).run();
    const caption = "Kaos minggu ini. Tautan afiliasi. #iklan";
    const hash = await textHash(caption);
    await env.DB.prepare(
      `INSERT INTO caption_drafts (
         id, product_id, platform, caption, text_hash, source, needs_review, created_at
       ) VALUES (?1, ?2, 'instagram', ?3, ?4, 'template', 1, ?5)`,
    )
      .bind(crypto.randomUUID(), seeded.productId, caption, hash, Date.now())
      .run();
    const now = epochFromWib(2026, 12, 7, 10, 0, 0);
    const draft = await createWeekBatch(env.DB, now, "2026-12-07");
    expect(draft.status).toBe("draft");
    const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM schedules").first<{ n: number }>();
    expect(before?.n).toBe(0);
    const approved = await approveBatch(env.DB, draft.id, now);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.queued).toBe(1);
    const queued = await env.DB.prepare("SELECT status FROM schedules").all<{ status: string }>();
    expect(queued.results.map((row) => row.status)).toEqual(["queued"]);
    const again = await approveBatch(env.DB, draft.id, now);
    expect(again.ok).toBe(true);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM schedules").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });
});
