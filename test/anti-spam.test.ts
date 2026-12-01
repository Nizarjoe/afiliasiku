import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createSchedule, INSERT_SCHEDULE_SQL } from "../src/anti-spam";
import { epochFromWib, wibDay } from "../src/wib";
import { resetDb, seedAccount } from "./db";

beforeEach(async () => {
  await resetDb();
});

const day = epochFromWib(2026, 11, 28, 9, 0, 0);

async function post(opts: {
  accountId: string;
  productId: string | null;
  mediaId: string;
  runAt: number;
  slot: number;
  stage: 1 | 2 | 3;
  caption: string;
}) {
  return createSchedule(env.DB, {
    id: crypto.randomUUID(),
    socialAccountId: opts.accountId,
    productId: opts.productId,
    mediaId: opts.mediaId,
    platform: "instagram",
    runAt: opts.runAt,
    slot: opts.slot,
    stage: opts.stage,
    caption: opts.caption,
    now: opts.runAt,
  });
}

describe("wib day", () => {
  it("splits the day at midnight Asia/Jakarta", () => {
    const last = epochFromWib(2026, 11, 27, 23, 59, 59);
    const first = epochFromWib(2026, 11, 28, 0, 0, 0);
    expect(wibDay(last)).toBe("2026-11-27");
    expect(wibDay(first)).toBe("2026-11-28");
    expect(wibDay(last + 1000)).toBe("2026-11-28");
  });
});

describe("anti-spam", () => {
  it("rejects a caption without media or disclosure, and accepts a valid post", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const empty = await post({
      ...seeded,
      productId: seeded.productId,
      runAt: day,
      slot: 1,
      stage: 3,
      caption: "   ",
    });
    expect(empty.ok).toBe(false);
    expect(empty.reason).toBe("rejected: schedule needs media and a caption");
    const bare = await post({
      ...seeded,
      productId: seeded.productId,
      mediaId: "",
      runAt: day,
      slot: 1,
      stage: 3,
      caption: "Kaos #iklan",
    });
    expect(bare.reason).toBe("rejected: schedule needs media and a caption");
    const hidden = await post({
      ...seeded,
      productId: seeded.productId,
      runAt: day,
      slot: 1,
      stage: 3,
      caption: "Kaos merah tanpa penanda",
    });
    expect(hidden.reason).toContain("affiliate disclosure");
    const ok = await post({
      ...seeded,
      productId: seeded.productId,
      runAt: day,
      slot: 1,
      stage: 3,
      caption: "Kaos merah #iklan",
    });
    expect(ok.ok).toBe(true);
    console.log(`MEASURE ${JSON.stringify({ name: "create_schedule", rowsRead: ok.rowsRead, rowsWritten: ok.rowsWritten })}`);
  });

  it("rejects posts closer than 3 hours", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const first = await post({
      ...seeded,
      productId: null,
      runAt: day,
      slot: 1,
      stage: 3,
      caption: "Pagi #iklan",
    });
    expect(first.ok).toBe(true);
    const second = await post({
      ...seeded,
      productId: null,
      runAt: day + 2 * 60 * 60 * 1000,
      slot: 2,
      stage: 3,
      caption: "Siang #iklan",
    });
    expect(second.ok).toBe(false);
    expect(second.reason).toContain("3 hours");
  });

  it("rejects the same product inside 7 days", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    await post({ ...seeded, productId: seeded.productId, runAt: day, slot: 1, stage: 3, caption: "A #iklan" });
    const again = await post({
      ...seeded,
      productId: seeded.productId,
      runAt: day + 6 * 60 * 60 * 1000,
      slot: 2,
      stage: 3,
      caption: "B #iklan",
    });
    expect(again.ok).toBe(false);
    expect(again.reason).toContain("7 days");
  });

  it("rejects identical caption text after whitespace and case folding", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    await post({
      ...seeded,
      productId: null,
      runAt: day,
      slot: 1,
      stage: 3,
      caption: "Kaos Merah  #iklan",
    });
    const again = await post({
      ...seeded,
      productId: null,
      runAt: day + 4 * 60 * 60 * 1000,
      slot: 2,
      stage: 3,
      caption: "kaos merah #iklan",
    });
    expect(again.ok).toBe(false);
    expect(again.reason).toContain("identical caption");
  });

  it("enforces stage caps of 1, 2 and 3 per WIB day", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const first = await post({
      ...seeded,
      productId: null,
      runAt: day,
      slot: 1,
      stage: 1,
      caption: "Satu #iklan",
    });
    expect(first.ok).toBe(true);
    const second = await post({
      ...seeded,
      productId: null,
      runAt: day + 4 * 60 * 60 * 1000,
      slot: 2,
      stage: 1,
      caption: "Dua #iklan",
    });
    expect(second.reason).toContain("stage 1 cap is 1");
    const stage2a = await post({
      ...seeded,
      productId: null,
      runAt: day + 4 * 60 * 60 * 1000,
      slot: 3,
      stage: 2,
      caption: "Tiga #iklan",
    });
    const stage2b = await post({
      ...seeded,
      productId: null,
      runAt: day + 8 * 60 * 60 * 1000,
      slot: 4,
      stage: 2,
      caption: "Empat #iklan",
    });
    const stage2c = await post({
      ...seeded,
      productId: null,
      runAt: day + 12 * 60 * 60 * 1000,
      slot: 5,
      stage: 2,
      caption: "Lima #iklan",
    });
    expect(stage2a.ok).toBe(true);
    expect(stage2b.ok).toBe(true);
    expect(stage2c.reason).toContain("stage 2 cap is 2");
  });

  it("rejects a slot already used that day", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    await post({ ...seeded, productId: null, runAt: day, slot: 1, stage: 3, caption: "Slot #iklan" });
    const again = await post({
      ...seeded,
      productId: null,
      runAt: day + 4 * 60 * 60 * 1000,
      slot: 1,
      stage: 3,
      caption: "Slot lain #iklan",
    });
    expect(again.reason).toContain("slot already used");
  });

  it("resets the stage cap at WIB midnight", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const evening = epochFromWib(2026, 11, 28, 20, 0, 0);
    const late = epochFromWib(2026, 11, 28, 23, 30, 0);
    const next = epochFromWib(2026, 11, 29, 3, 0, 0);
    expect(wibDay(evening)).toBe("2026-11-28");
    expect(wibDay(next)).toBe("2026-11-29");
    const first = await post({
      ...seeded,
      productId: null,
      runAt: evening,
      slot: 1,
      stage: 1,
      caption: "Malam #iklan",
    });
    const sameDay = await post({
      ...seeded,
      productId: null,
      runAt: late,
      slot: 2,
      stage: 1,
      caption: "Larut #iklan",
    });
    const nextDay = await post({
      ...seeded,
      productId: null,
      runAt: next,
      slot: 1,
      stage: 1,
      caption: "Besok #iklan",
    });
    expect(first.ok).toBe(true);
    expect(sameDay.reason).toContain("stage 1 cap is 1");
    expect(nextDay.ok).toBe(true);
    expect(nextDay.rowsRead).toBeGreaterThan(0);
  });

  it("keeps the insert inside a batch whose WHERE NOT EXISTS is the backstop", async () => {
    expect(INSERT_SCHEDULE_SQL).toContain("INSERT INTO schedules");
    expect(INSERT_SCHEDULE_SQL).toContain("WHERE NOT EXISTS");
    expect(INSERT_SCHEDULE_SQL).toContain("text_hash");
    const seeded = await seedAccount({ platform: "instagram" });
    const id = crypto.randomUUID();
    const binds = [
      id,
      seeded.accountId,
      seeded.productId,
      seeded.mediaId,
      "instagram",
      day,
      "2026-11-28",
      1,
      3,
      "abc",
      "Kaos #iklan",
      day,
      10_800_000,
      604_800_000,
      1,
      2,
      3,
    ];
    const statement = () => env.DB.prepare(INSERT_SCHEDULE_SQL).bind(...binds);
    await env.DB.batch([statement(), env.DB.prepare("SELECT id FROM schedules WHERE id = ?1").bind(id)]);
    const second = await env.DB.batch([
      statement(),
      env.DB.prepare("SELECT changes() AS n"),
    ]);
    expect(second[0]?.meta.changes ?? 0).toBe(0);
  });
});
