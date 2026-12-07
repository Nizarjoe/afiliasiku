import { describe, expect, it } from "vitest";
import {
  createAffiliateLinkBuilder,
  defaultSlots,
  ShopeeAnRedirBuilder,
  type AffiliateLinkBuilder,
} from "../src/affiliate/link-builder";
import { ShopeeOpenApiError, ShopeeOpenApiUnavailable } from "../src/shopee/open-api";

const origin = "https://shopee.co.id/kaos-i.1.2";

describe("affiliate link builder", () => {
  const builder = createAffiliateLinkBuilder();

  it("builds the an_redir pattern and keeps slots alphanumeric", () => {
    const slots = defaultSlots("instagram", "prod-12", "2026w49");
    expect(slots).toEqual({ s1: "ig", s2: "prod12", s3: "2026w49", s4: "post", s5: "a" });
    const built = builder.build({ originLink: origin, affiliateId: "aff123", slots });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const url = new URL(built.url);
    expect(url.origin + url.pathname).toBe("https://s.shopee.co.id/an_redir");
    expect(url.searchParams.get("origin_link")).toBe(origin);
    expect(url.searchParams.get("affiliate_id")).toBe("aff123");
    expect(url.searchParams.get("sub_id")).toBe("ig-prod12-2026w49-post-a");
  });

  it("rejects a hyphen inside a slot and a non-shopee origin", () => {
    const badSlot = builder.build({
      originLink: origin,
      affiliateId: "aff123",
      slots: { s1: "ig", s2: "pro-d", s3: "w1", s4: "post", s5: "a" },
    });
    expect(badSlot.ok).toBe(false);
    const badHost = builder.build({
      originLink: "https://example.com/item",
      affiliateId: "aff123",
      slots: defaultSlots("x", "item", "w1"),
    });
    expect(badHost.ok).toBe(false);
  });

  it("is swappable behind the interface", () => {
    const fake: AffiliateLinkBuilder = {
      id: "fake",
      build: () => ({ ok: true, url: "https://example.test/link" }),
    };
    expect(new ShopeeAnRedirBuilder().id).toBe("shopee-an-redir");
    expect(fake.build({ originLink: origin, affiliateId: "a", slots: defaultSlots("x", "i", "c") })).toEqual({
      ok: true,
      url: "https://example.test/link",
    });
  });
});

describe("shopee open api stub", () => {
  it("does not call the network", async () => {
    const api = new ShopeeOpenApiUnavailable();
    await expect(api.generateShortLink({ originLink: origin })).rejects.toBeInstanceOf(ShopeeOpenApiError);
  });
});
