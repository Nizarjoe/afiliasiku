import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { advancePublish, type EngineDeps } from "../src/publish";
import { classifyTelegram, multipartPlan, sendTelegramMultipart } from "../src/telegram";
import { insertClaimedSchedule, resetDb, seedAccount } from "./db";
import { createPlatform, zeroStream } from "./platform";

beforeEach(async () => {
  await resetDb();
});

describe("telegram", () => {
  it("classifies the 20 MiB and 50 MiB boundaries", () => {
    expect(classifyTelegram(20 * 1024 * 1024)).toBe("url");
    expect(classifyTelegram(20 * 1024 * 1024 + 1)).toBe("multipart");
    expect(classifyTelegram(50 * 1024 * 1024)).toBe("multipart");
    expect(classifyTelegram(50 * 1024 * 1024 + 1)).toBe("manual");
  });

  it("posts a small video by presigned url", async () => {
    const seeded = await seedAccount({ platform: "telegram", mime: "video/mp4", size: 1000 });
    const scheduleId = await insertClaimedSchedule({
      accountId: seeded.accountId,
      productId: seeded.productId,
      mediaId: seeded.mediaId,
      platform: "telegram",
    });
    const platform = createPlatform();
    const deps: EngineDeps = { env, fetch: platform.handle, now: Date.now() };
    let phase = "";
    for (let i = 0; i < 5; i += 1) {
      const result = await advancePublish(env.DB, scheduleId, deps);
      if (result.action === "done") phase = result.phase;
    }
    expect(phase).toBe("needs_verification");
    const send = platform.calls.find((call) => call.url.includes("/sendVideo"));
    expect(send).toBeTruthy();
    const body = JSON.parse(send?.bodyText ?? "{}") as { video?: string };
    expect(body.video).toContain("X-Amz-Signature");
    expect(send?.contentType).toContain("application/json");
  });

  it("streams a multipart body with an exact content length", async () => {
    const size = 1024;
    let seenLength = "";
    let seenType = "";
    let seenBody = new Uint8Array();
    const result = await sendTelegramMultipart({
      token: "test:telegram-token",
      chatId: "1",
      mime: "video/mp4",
      filename: "video.mp4",
      size,
      stream: zeroStream(size),
      fetchImpl: async (_url, init) => {
        const headers = new Headers(init?.headers);
        seenLength = headers.get("content-length") ?? "";
        seenType = headers.get("content-type") ?? "";
        const reader = (init?.body as ReadableStream<Uint8Array>).getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          chunks.push(next.value);
          total += next.value.byteLength;
        }
        seenBody = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          seenBody.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return Response.json({ ok: true, result: { message_id: 9 } });
      },
    });
    const header = new TextDecoder().decode(seenBody.subarray(0, 80));
    const boundary = header.slice(2, header.indexOf("\r\n"));
    const plan = multipartPlan({
      boundary,
      chatId: "1",
      field: "video",
      filename: "video.mp4",
      mime: "video/mp4",
      size,
    });
    expect(result.messageId).toBe("9");
    expect(result.contentLength).toBe(plan.contentLength);
    expect(seenLength).toBe(String(plan.contentLength));
    expect(seenBody.byteLength).toBe(plan.contentLength);
    expect(seenType).toBe(plan.contentType);
    const text = new TextDecoder().decode(seenBody);
    expect(text.startsWith(`--${boundary}\r\n`)).toBe(true);
    expect(text.endsWith(`\r\n--${boundary}--\r\n`)).toBe(true);
    expect(text).toContain('name="video"; filename="video.mp4"');
    const fileAt = text.indexOf("\r\n\r\n", text.indexOf("filename=")) + 4;
    const file = seenBody.subarray(fileAt, fileAt + size);
    expect(file.byteLength).toBe(size);
    expect(file.every((byte) => byte === 0)).toBe(true);
  });
});
