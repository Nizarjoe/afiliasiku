import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { Crash, advancePublish, type EngineDeps } from "../src/publish";
import { YT_CHUNK, planChunks } from "../src/youtube";
import { insertClaimedSchedule, resetDb, seedAccount } from "./db";
import { createPlatform, zeroStream } from "./platform";

beforeEach(async () => {
  await resetDb();
});

async function runYouTube(opts: {
  total: number;
  chunkSize?: number;
  killAfterPuts?: number;
  rangeGet?: EngineDeps["rangeGet"];
}) {
  const seeded = await seedAccount({
    platform: "youtube",
    mime: "video/mp4",
    size: opts.total,
    withToken: true,
  });
  if (!opts.rangeGet && opts.total <= 64) {
    await env.MEDIA.put(seeded.r2Key, new Uint8Array(opts.total).fill(7));
  }
  const scheduleId = await insertClaimedSchedule({
    accountId: seeded.accountId,
    productId: seeded.productId,
    mediaId: seeded.mediaId,
    platform: "youtube",
    caption: "Video #iklan",
  });
  const platform = createPlatform();
  const ranges: Array<{ offset: number; length: number }> = [];
  const deps: EngineDeps = {
    env,
    fetch: platform.handle,
    now: Date.now(),
    chunkSize: opts.chunkSize,
    rangeGet: opts.rangeGet
      ? (key, offset, length) => {
          ranges.push({ offset, length });
          return opts.rangeGet?.(key, offset, length) ?? Promise.resolve(null);
        }
      : undefined,
  };
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < 80; i += 1) {
      const result = await advancePublish(env.DB, scheduleId, deps, (point) => {
        if (pass === 0 && opts.killAfterPuts && point === "saved:chunk" && platform.yt.puts >= opts.killAfterPuts) {
          throw new Crash(point);
        }
      }).catch((error: unknown) => {
        if (error instanceof Crash) return { action: "crashed" as const };
        throw error;
      });
      if (result.action === "crashed") break;
      if (result.action === "done") {
        return { phase: result.phase, platform, ranges, scheduleId };
      }
    }
    if (pass === 0 && opts.killAfterPuts) continue;
    break;
  }
  const row = await env.DB.prepare("SELECT publish_phase FROM schedules WHERE id = ?1")
    .bind(scheduleId)
    .first<{ publish_phase: string }>();
  return { phase: row?.publish_phase ?? "unknown", platform, ranges, scheduleId };
}

describe("youtube resumable", () => {
  it("plans a 200 MiB upload as 25 chunks of 8 MiB", () => {
    const total = 200 * 1024 * 1024;
    const chunks = planChunks(total);
    expect(chunks).toHaveLength(25);
    expect(YT_CHUNK).toBe(8 * 1024 * 1024);
    expect(chunks.every((chunk) => chunk.length <= YT_CHUNK)).toBe(true);
    expect(chunks.reduce((sum, chunk) => sum + chunk.length, 0)).toBe(total);
  });

  it("resumes a killed upload from the right offsets", async () => {
    const total = 20;
    const result = await runYouTube({ total, chunkSize: 8, killAfterPuts: 1 });
    expect(result.phase).toBe("published");
    expect(result.platform.yt.inits).toBe(1);
    expect(result.platform.yt.videos).toBe(1);
    expect(result.platform.yt.ranges.filter((range) => range.startsWith("bytes ") && !range.startsWith("bytes */"))).toEqual([
      "bytes 0-7/20",
      "bytes 8-15/20",
      "bytes 16-19/20",
    ]);
  });

  it("counts external calls for a simulated 200 MiB upload", async () => {
    const total = 200 * 1024 * 1024;
    const started = performance.now();
    const names: string[] = [];
    const seeded = await seedAccount({ platform: "youtube", mime: "video/mp4", size: total, withToken: true });
    const scheduleId = await insertClaimedSchedule({
      accountId: seeded.accountId,
      productId: seeded.productId,
      mediaId: seeded.mediaId,
      platform: "youtube",
    });
    const platform = createPlatform();
    const ranges: number[] = [];
    const deps: EngineDeps = {
      env,
      fetch: platform.handle,
      now: Date.now(),
      onCall: (name) => names.push(name),
      rangeGet: (_key, offset, length) => {
        ranges.push(length);
        expect(offset % YT_CHUNK === 0 || offset + length === total).toBe(true);
        expect(length).toBeLessThanOrEqual(YT_CHUNK);
        return Promise.resolve(zeroStream(length));
      },
    };
    let phase = "start";
    for (let i = 0; i < 80; i += 1) {
      const result = await advancePublish(env.DB, scheduleId, deps);
      if (result.action === "done") {
        phase = result.phase;
        break;
      }
    }
    const wallMs = performance.now() - started;
    const puts = names.filter((name) => name === "yt.put").length;
    const external = names.length;
    console.log(`MEASURE ${JSON.stringify({
      name: "youtube_200mib_external_subrequests",
      value: external,
      puts,
      inits: names.filter((name) => name === "yt.init").length,
      tokens: names.filter((name) => name === "yt.token").length,
      probes: names.filter((name) => name === "yt.probe").length,
      videos: platform.yt.videos,
      maxRange: Math.max(...ranges),
      wallMs: Math.round(wallMs),
      phase,
    })}`);
    expect(phase).toBe("published");
    expect(platform.yt.videos).toBe(1);
    expect(puts).toBe(25);
    expect(ranges.every((length) => length <= YT_CHUNK)).toBe(true);
    expect(external).toBe(27);
  });
});
