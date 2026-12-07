import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { handleTelegramUpdate } from "../src/telegram-inbox";
import type { FetchLike } from "../src/telegram";
import { resetDb } from "./db";
import { api } from "./http";

beforeEach(async () => {
  await resetDb();
});

function recorder(): { fetchImpl: FetchLike; urls: string[] } {
  const urls: string[] = [];
  const fetchImpl: FetchLike = async (url) => {
    urls.push(url);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  return { fetchImpl, urls };
}

describe("telegram product inbox", () => {
  it("rejects a bad secret and ignores a chat outside the allowlist", async () => {
    const denied = await api("/api/hooks/telegram", {
      method: "POST",
      body: { update_id: 1 },
      headers: { "x-telegram-bot-api-secret-token": "nope" },
    });
    expect(denied.status).toBe(401);
    const { fetchImpl, urls } = recorder();
    const ignored = await handleTelegramUpdate({
      env,
      body: { update_id: 2, message: { message_id: 1, text: "https://shopee.co.id/kaos-i.1.2", chat: { id: 99 } } },
      secret: env.TELEGRAM_WEBHOOK_SECRET,
      fetchImpl,
      model: { run: async () => ({ ok: true, text: "Kaos." }) },
      now: Date.now(),
    });
    expect(ignored.body.ignored).toBe("chat");
    expect(urls).toHaveLength(0);
  });

  it("stores a long product link, replies with an_redir, and does not fetch Shopee", async () => {
    const { fetchImpl, urls } = recorder();
    const body = {
      update_id: 7,
      message: { message_id: 3, text: "lihat https://shopee.co.id/kaos-merah-i.1.2", chat: { id: 1 } },
    };
    const first = await handleTelegramUpdate({
      env,
      body,
      secret: env.TELEGRAM_WEBHOOK_SECRET,
      fetchImpl,
      model: { run: async () => ({ ok: false, reason: "quota" }) },
      now: Date.now(),
    });
    expect(first.status).toBe(200);
    expect(first.body.stored).toBe(true);
    expect(urls.some((url) => url.includes("shopee.co.id/kaos"))).toBe(false);
    expect(urls.some((url) => url.includes("/sendMessage"))).toBe(true);
    const product = await env.DB.prepare("SELECT id FROM products WHERE shopee_url = 'https://shopee.co.id/kaos-merah-i.1.2'").first();
    expect(product).toBeTruthy();
    const link = await env.DB.prepare("SELECT link FROM affiliate_links WHERE platform = 'telegram'").first<{ link: string }>();
    expect(link?.link).toContain("https://s.shopee.co.id/an_redir");
    const second = await handleTelegramUpdate({
      env,
      body,
      secret: env.TELEGRAM_WEBHOOK_SECRET,
      fetchImpl,
      model: { run: async () => ({ ok: true, text: "lain" }) },
      now: Date.now(),
    });
    expect(second.body.duplicate).toBe(true);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM products").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("asks for a long url when the message only has a short link", async () => {
    const { fetchImpl, urls } = recorder();
    await handleTelegramUpdate({
      env,
      body: { update_id: 8, message: { message_id: 1, text: "https://s.shopee.co.id/abc", chat: { id: 1 } } },
      secret: env.TELEGRAM_WEBHOOK_SECRET,
      fetchImpl,
      model: { run: async () => ({ ok: true, text: "x" }) },
      now: Date.now(),
    });
    expect(urls.some((url) => url.includes("shopee"))).toBe(false);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM products").first<{ n: number }>();
    expect(count?.n).toBe(0);
  });
});
