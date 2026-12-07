export type SubIdSlots = {
  s1: string;
  s2: string;
  s3: string;
  s4: string;
  s5: string;
};

export type LinkBuildInput = {
  originLink: string;
  affiliateId: string;
  slots: SubIdSlots;
};

export type LinkBuildResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export interface AffiliateLinkBuilder {
  readonly id: string;
  build(input: LinkBuildInput): LinkBuildResult;
}

const SLOT = /^[A-Za-z0-9]{1,32}$/;
const AFFILIATE = /^[A-Za-z0-9]{1,64}$/;

const PLATFORM_CODE: Record<string, string> = {
  instagram: "ig",
  facebook: "fb",
  threads: "th",
  youtube: "yt",
  telegram: "tg",
  pinterest: "pin",
  x: "x",
  tiktok: "tt",
  whatsapp: "wa",
};

export function defaultSlots(platform: string, itemKey: string, campaign: string): SubIdSlots {
  const code = PLATFORM_CODE[platform] ?? "gen";
  const item = itemKey.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || "item";
  const camp = campaign.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || "camp";
  return { s1: code, s2: item, s3: camp, s4: "post", s5: "a" };
}

export class ShopeeAnRedirBuilder implements AffiliateLinkBuilder {
  readonly id = "shopee-an-redir";

  build(input: LinkBuildInput): LinkBuildResult {
    if (!AFFILIATE.test(input.affiliateId)) {
      return { ok: false, reason: "affiliate_id harus alfanumerik" };
    }
    const slots = [input.slots.s1, input.slots.s2, input.slots.s3, input.slots.s4, input.slots.s5];
    if (slots.some((slot) => !SLOT.test(slot))) {
      return { ok: false, reason: "setiap slot sub_id harus alfanumerik, tanpa tanda hubung" };
    }
    let origin: URL;
    try {
      origin = new URL(input.originLink);
    } catch {
      return { ok: false, reason: "origin_link bukan URL" };
    }
    if (origin.protocol !== "https:") {
      return { ok: false, reason: "origin_link harus https" };
    }
    const host = origin.hostname.toLowerCase();
    const shopee = host === "shopee.co.id" || host.endsWith(".shopee.co.id");
    if (!shopee) return { ok: false, reason: "origin_link harus host shopee.co.id" };
    const sub = slots.join("-");
    const url = new URL("https://s.shopee.co.id/an_redir");
    url.searchParams.set("origin_link", origin.toString());
    url.searchParams.set("affiliate_id", input.affiliateId);
    url.searchParams.set("sub_id", sub);
    return { ok: true, url: url.toString() };
  }
}

export function createAffiliateLinkBuilder(): AffiliateLinkBuilder {
  return new ShopeeAnRedirBuilder();
}
