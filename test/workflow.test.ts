import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it } from "vitest";
import { insertClaimedSchedule, resetDb, seedAccount } from "./db";
import { installJwks, requestUrl } from "./jwt";
import { createPlatform } from "./platform";

const previous = globalThis.fetch.bind(globalThis);

beforeEach(async () => {
  await resetDb();
  await installJwks();
});

afterEach(() => {
  globalThis.fetch = previous;
});

it("runs PublishWorkflow to a single published post", async () => {
  const seeded = await seedAccount({ platform: "instagram", mime: "image/jpeg", size: 128 });
  const scheduleId = await insertClaimedSchedule({
    accountId: seeded.accountId,
    productId: seeded.productId,
    mediaId: seeded.mediaId,
    platform: "instagram",
  });
  const platform = createPlatform();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    if (url.startsWith("https://test.cloudflareaccess.com/cdn-cgi/access/certs")) {
      return previous(input, init);
    }
    return platform.handle(url, init);
  }) as typeof fetch;
  const instanceId = `sch-${scheduleId}-r1-instagram`;
  const instance = await introspectWorkflowInstance(env.PUBLISH_WORKFLOW, instanceId);
  try {
    await instance.modify(async (modifier) => {
      await modifier.disableSleeps();
    });
    await env.PUBLISH_WORKFLOW.create({
      id: instanceId,
      params: { scheduleId, revision: 1, platform: "instagram", runAt: Date.now() - 1000 },
    });
    await instance.waitForStatus("complete");
  } finally {
    await instance.dispose();
  }
  const row = await env.DB.prepare("SELECT publish_phase FROM schedules WHERE id = ?1")
    .bind(scheduleId)
    .first<{ publish_phase: string }>();
  expect(row?.publish_phase).toBe("published");
  expect(platform.calls.filter((call) => call.url.endsWith("/media_publish"))).toHaveLength(1);
});
