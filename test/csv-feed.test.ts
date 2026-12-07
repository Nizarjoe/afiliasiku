import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { imageHostAllowed, parseFeedChunk, parseIdr, type FeedCarry } from "../src/feed/csv";
import { runFeedStep } from "../src/feed/ingest";
import { resetDb } from "./db";

beforeEach(async () => {
  await resetDb();
});

const header = "product_name,price,product_link,image_link,item_id";

describe("product feed csv", () => {
  it("parses IDR prices, validates rows, and resumes a split line", () => {
    const empty: FeedCarry = { remainder: "", headers: null, line: 0 };
    const csv = `${header}\nKaos,12.500,https://shopee.co.id/kaos-i.1.2,https://cf.shopee.co.id/kaos.jpg,ITEM1\n`;
    const parsed = parseFeedChunk(csv, empty, 8, true);
    expect(parsed.accepted).toHaveLength(1);
    expect(parsed.accepted[0]?.priceIdr).toBe(12500);
    expect(parseIdr("Rp89.000")).toBe(89000);
    expect(imageHostAllowed("https://down-id.img.susercontent.com/a.jpg")).toBe(true);
    expect(imageHostAllowed("https://shopee.co.id/produk")).toBe(false);
    expect(imageHostAllowed("http://169.254.169.254/latest")).toBe(false);
    const splitAt = csv.indexOf("12.500") + 2;
    const first = parseFeedChunk(csv.slice(0, splitAt), empty, 8, false);
    expect(first.accepted).toHaveLength(0);
    const second = parseFeedChunk(csv.slice(splitAt), first.carry, 8, true);
    expect(second.accepted).toHaveLength(1);
    expect(second.accepted[0]?.title).toBe("Kaos");
    const started = performance.now();
    parseFeedChunk(csv.repeat(8), empty, 8, true);
    expect(performance.now() - started).toBeLessThan(15);
  });

  it("imports a csv from R2 in steps and stores an allowlisted image", async () => {
    const csv = `${header}\nLampu,89000,https://shopee.co.id/lampu-i.9.8,https://cf.shopee.co.id/lampu.jpg,LMP1\n`;
    const id = crypto.randomUUID();
    const key = `feeds/${id}.csv`;
    await env.MEDIA.put(key, new TextEncoder().encode(csv));
    await env.DB.prepare(
      `INSERT INTO feed_imports (id, r2_key, status, rows_ok, rows_bad, cursor_byte, remainder, created_at)
       VALUES (?1, ?2, 'stored', 0, 0, 0, '', ?3)`,
    )
      .bind(id, key, Date.now())
      .run();
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      expect(url).toBe("https://cf.shopee.co.id/lampu.jpg");
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    };
    const rows = await runFeedStep(env, id, fetchImpl, Date.now());
    expect(rows.kind).toBe("rows");
    const image = await runFeedStep(env, id, fetchImpl, Date.now());
    expect(image.kind).toBe("image");
    const done = await runFeedStep(env, id, fetchImpl, Date.now());
    expect(done.done).toBe(true);
    const product = await env.DB.prepare("SELECT name, price_idr, media_id FROM products WHERE external_item_id = 'LMP1'")
      .first<{ name: string; price_idr: number; media_id: string }>();
    expect(product?.name).toBe("Lampu");
    expect(product?.price_idr).toBe(89000);
    expect(product?.media_id).toBeTruthy();
    const link = await env.DB.prepare("SELECT link FROM affiliate_links WHERE platform = 'instagram'").first<{ link: string }>();
    expect(link?.link).toContain("an_redir");
    expect(calls).toEqual(["https://cf.shopee.co.id/lampu.jpg"]);
  });
});
