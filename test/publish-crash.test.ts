import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { Crash, acknowledgeSleep, advancePublish, type EngineDeps } from "../src/publish";
import { insertClaimedSchedule, resetDb, seedAccount } from "./db";
import { createPlatform } from "./platform";

beforeEach(async () => {
  await resetDb();
});

type Spec = {
  platform: string;
  mime: string;
  size?: number;
  once: string[];
  points: string[];
  happy: string;
};

const specs: Spec[] = [
  {
    platform: "instagram",
    mime: "image/jpeg",
    once: ["ig.container", "ig.publish"],
    points: ["response:limit", "saved:limit", "intent:container", "response:container", "saved:container", "response:status", "saved:status", "intent:publish", "response:publish", "saved:publish"],
    happy: "published",
  },
  {
    platform: "threads",
    mime: "image/jpeg",
    once: ["th.container", "th.publish"],
    points: ["intent:container", "response:container", "saved:container", "response:status", "saved:status", "intent:publish", "response:publish", "saved:publish"],
    happy: "published",
  },
  {
    platform: "facebook",
    mime: "image/jpeg",
    once: ["fb.photo"],
    points: ["intent:photo", "response:photo", "saved:photo"],
    happy: "published",
  },
  {
    platform: "facebook",
    mime: "video/mp4",
    once: ["fb.video"],
    points: ["intent:video", "response:video", "saved:video"],
    happy: "needs_verification",
  },
  {
    platform: "telegram",
    mime: "video/mp4",
    size: 1024,
    once: ["tg.send"],
    points: ["intent:send", "response:send", "saved:send"],
    happy: "needs_verification",
  },
];

async function drive(scheduleId: string, deps: EngineDeps, hook: (point: string) => void) {
  const names: string[] = [];
  const local: EngineDeps = {
    ...deps,
    onCall: (name) => {
      names.push(name);
    },
  };
  for (let i = 0; i < 40; i += 1) {
    try {
      const result = await advancePublish(env.DB, scheduleId, local, hook);
      if (result.action === "sleep" && result.ack) {
        await acknowledgeSleep(env.DB, scheduleId);
        continue;
      }
      if (result.action === "done") return { phase: result.phase, names, crashed: null as string | null };
    } catch (error) {
      if (error instanceof Crash) return { phase: "crashed", names, crashed: error.at };
      throw error;
    }
  }
  throw new Error("guard");
}

async function runSpec(spec: Spec, target: string | null) {
  const seeded = await seedAccount({ platform: spec.platform, mime: spec.mime, size: spec.size ?? 1024 });
  const scheduleId = await insertClaimedSchedule({
    accountId: seeded.accountId,
    productId: seeded.productId,
    mediaId: seeded.mediaId,
    platform: spec.platform,
    caption: "Kaos #iklan",
  });
  const platform = createPlatform();
  const deps: EngineDeps = { env, fetch: platform.handle, now: Date.now() };
  let thrown = false;
  const first = await drive(scheduleId, deps, (point) => {
    if (target && !thrown && point === target) {
      thrown = true;
      throw new Crash(point);
    }
  });
  if (target && first.crashed !== target) {
    throw new Error(`expected crash at ${target}, got ${first.crashed ?? first.phase}`);
  }
  const second = first.crashed ? await drive(scheduleId, deps, () => {}) : first;
  return { names: [...first.names, ...(first.crashed ? second.names : [])], phase: second.phase, platform };
}

describe("publish crash boundaries", () => {
  for (const spec of specs) {
    const label = `${spec.platform}:${spec.mime}`;
    it(`${label} happy path posts once`, async () => {
      const result = await runSpec(spec, null);
      expect(result.phase).toBe(spec.happy);
      for (const name of spec.once) {
        expect(result.names.filter((item) => item === name)).toEqual([name]);
      }
    });

    for (const point of spec.points) {
      it(`${label} crash at ${point} does not double-post`, async () => {
        const result = await runSpec(spec, point);
        expect(["published", "needs_verification", "manual_kit", "failed"]).toContain(result.phase);
        for (const name of spec.once) {
          const seen = result.names.filter((item) => item === name).length;
          expect(seen).toBeLessThanOrEqual(1);
        }
        if (result.phase === "published") {
          for (const name of spec.once) {
            expect(result.names.filter((item) => item === name)).toEqual([name]);
          }
        }
      });
    }
  }

  it("sends a telegram file over 50 MiB to the manual kit without a send", async () => {
    const result = await runSpec(
      {
        platform: "telegram",
        mime: "video/mp4",
        size: 50 * 1024 * 1024 + 1,
        once: ["tg.send"],
        points: [],
        happy: "manual_kit",
      },
      null,
    );
    expect(result.phase).toBe("manual_kit");
    expect(result.names.filter((name) => name === "tg.send")).toEqual([]);
  });

  it("stops after five unfinished container status checks", async () => {
    const seeded = await seedAccount({ platform: "instagram" });
    const scheduleId = await insertClaimedSchedule({
      accountId: seeded.accountId,
      productId: seeded.productId,
      mediaId: seeded.mediaId,
      platform: "instagram",
    });
    let statusCalls = 0;
    const platform = createPlatform();
    const deps: EngineDeps = {
      env,
      now: Date.now(),
      fetch: async (url, init) => {
        if (url.includes("fields=status_code")) {
          statusCalls += 1;
          return Response.json({ status_code: "IN_PROGRESS" });
        }
        return platform.handle(url, init);
      },
    };
    const result = await drive(scheduleId, deps, () => {});
    expect(result.phase).toBe("needs_verification");
    expect(statusCalls).toBe(5);
    expect(result.names.filter((name) => name === "ig.publish")).toEqual([]);
  });
});
