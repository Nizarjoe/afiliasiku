import { describe, expect, it } from "vitest";
import { inboxInitBody, planTikTokChunks, tiktokContentRange } from "../src/platforms/tiktok";
import { manualKit } from "../src/platforms/manual-kit";
import { adapterFor } from "../src/platforms/registry";

describe("tiktok chunking", () => {
  it("uploads a small file as one chunk and splits larger files on the 5 to 64 MB rule", () => {
    const small = planTikTokChunks(1_000_000);
    expect(small.ok && small.totalChunkCount).toBe(1);
    if (!small.ok) return;
    expect(small.chunks).toEqual([{ offset: 0, length: 1_000_000 }]);
    const split = planTikTokChunks(12_000_000);
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    expect(split.chunkSize).toBe(10_000_000);
    expect(split.chunks.map((chunk) => chunk.length)).toEqual([10_000_000, 2_000_000]);
    expect(split.chunks.reduce((sum, chunk) => sum + chunk.length, 0)).toBe(12_000_000);
    expect(tiktokContentRange(0, 10_000_000, 12_000_000)).toBe("bytes 0-9999999/12000000");
    const body = inboxInitBody(split, 12_000_000);
    expect(body.source_info.source).toBe("FILE_UPLOAD");
    expect(body.source_info.total_chunk_count).toBe(2);
    expect(planTikTokChunks(0).ok).toBe(false);
    const started = performance.now();
    planTikTokChunks(200 * 1024 * 1024);
    expect(performance.now() - started).toBeLessThan(15);
  });
});

describe("manual copy kit", () => {
  it("returns copy-ready text for X and WhatsApp without an API url", () => {
    const kit = manualKit("x", "Kaos merah. #iklan", "https://s.shopee.co.id/an_redir?x=1");
    expect("copyText" in kit).toBe(true);
    if (!("copyText" in kit)) return;
    expect(kit.copyText).toBe("Kaos merah. #iklan\nhttps://s.shopee.co.id/an_redir?x=1");
    expect(kit.copyText).not.toContain("api.x.com");
    expect(kit.usesApi).toBe(false);
    expect(adapterFor("x", false).mode).toBe("manual");
    expect(adapterFor("tiktok", false).mode).toBe("auto");
    expect(adapterFor("pinterest", false).mode).toBe("conditional");
    expect(adapterFor("pinterest", true).mode).toBe("auto");
    expect(adapterFor("whatsapp", false).manualKit({ caption: "Halo", link: "https://shopee.co.id/a" })?.copyText).toContain("Halo");
  });
});
