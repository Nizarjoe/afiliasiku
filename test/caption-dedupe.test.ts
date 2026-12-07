import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { duplicateScope } from "../src/caption/dedupe";
import { fallbackCaption, fitCaption, generateCaption, type CaptionModel } from "../src/caption/generate";
import { textHash } from "../src/crypto";
import { resetDb } from "./db";

beforeEach(async () => {
  await resetDb();
});

function model(text: string): CaptionModel {
  return { run: async () => ({ ok: true, text }) };
}

const quota: CaptionModel = { run: async () => ({ ok: false, reason: "quota" }) };

describe("caption dedupe", () => {
  it("folds case, space, and compatibility characters into one hash", async () => {
    const left = await textHash("Kaos  Merah");
    const right = await textHash("kaos merah");
    const ligature = await textHash("ﬁ");
    const plain = await textHash("fi");
    expect(left).toBe(right);
    expect(ligature).toBe(plain);
  });

  it("rejects the same hash on one platform and across platforms", () => {
    const hits = [{ platform: "instagram", hash: "a" }];
    expect(duplicateScope(hits, "instagram", "a")).toBe("same_platform");
    expect(duplicateScope(hits, "threads", "a")).toBe("cross_platform");
    expect(duplicateScope(hits, "threads", "b")).toBeNull();
  });

  it("stores an AI caption and rejects a second identical one", async () => {
    const productId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO products (id, name, shopee_url, created_at) VALUES (?1, 'Kaos', 'https://shopee.co.id/kaos', ?2)")
      .bind(productId, Date.now())
      .run();
    const product = { id: productId, title: "Kaos", priceIdr: 12000 };
    const first = await generateCaption({
      db: env.DB,
      model: model("Kaos katun merah."),
      product,
      platform: "instagram",
      now: Date.now(),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.source).toBe("ai");
    expect(first.caption.toLowerCase()).toContain("#iklan");
    const again = await generateCaption({
      db: env.DB,
      model: model(first.caption),
      product,
      platform: "threads",
      now: Date.now(),
    });
    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.reason).toBe("duplicate_caption");
    expect(again.scope).toBe("cross_platform");
  });

  it("falls back to a review template when the model quota is exhausted", async () => {
    const product = { id: crypto.randomUUID(), title: "Lampu", priceIdr: 89000 };
    await env.DB.prepare("INSERT INTO products (id, name, shopee_url, created_at) VALUES (?1, 'Lampu', 'https://shopee.co.id/lampu', ?2)")
      .bind(product.id, Date.now())
      .run();
    const ig = await generateCaption({ db: env.DB, model: quota, product, platform: "instagram", now: Date.now() });
    const tg = await generateCaption({ db: env.DB, model: quota, product, platform: "telegram", now: Date.now() });
    expect(ig.ok && tg.ok).toBe(true);
    if (!ig.ok || !tg.ok) return;
    expect(ig.source).toBe("template");
    expect(ig.needsReview).toBe(true);
    expect(ig.reviewReason).toBe("ai_quota");
    expect(ig.caption).toContain("Instagram");
    expect(tg.caption).toContain("Telegram");
    expect(ig.hash).not.toBe(tg.hash);
    expect(fallbackCaption(product, "x").length).toBeGreaterThan(0);
    expect(fitCaption("a".repeat(5000), "threads").length).toBeLessThanOrEqual(500);
  });
});
