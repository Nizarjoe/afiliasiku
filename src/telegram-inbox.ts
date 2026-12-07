import { z } from "zod";
import { createAffiliateLinkBuilder, defaultSlots } from "./affiliate/link-builder";
import { fallbackCaption, generateCaption, type CaptionModel } from "./caption/generate";
import { timingSafeEqual } from "./crypto";
import { log } from "./log";
import type { FetchLike } from "./telegram";

const updateSchema = z.object({
  update_id: z.number().int(),
  message: z.object({
    message_id: z.number().int(),
    text: z.string().optional(),
    caption: z.string().optional(),
    chat: z.object({ id: z.number().int() }),
  }).optional(),
});

const URL_RE = /https:\/\/[^\s<>"']+/gi;

export type LinkClass = "product" | "short" | "other";

export function classifyShopeeUrl(raw: string): LinkClass {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return "other";
    const host = url.hostname.toLowerCase();
    if (host === "s.shopee.co.id" || host === "shp.ee" || host.endsWith(".shp.ee")) return "short";
    if (host === "shopee.co.id" || host === "www.shopee.co.id") return "product";
    return "other";
  } catch {
    return "other";
  }
}

export function extractShopeeUrls(text: string): { product: string[]; short: boolean } {
  const product: string[] = [];
  let short = false;
  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0] ?? "";
    const kind = classifyShopeeUrl(raw.replace(/[),.;]+$/, ""));
    if (kind === "short") short = true;
    if (kind === "product") product.push(raw.replace(/[),.;]+$/, ""));
  }
  return { product, short };
}

export function allowChat(allowlist: string, chatId: number): boolean {
  const allowed = allowlist.split(",").map((item) => item.trim()).filter((item) => item.length > 0);
  return allowed.includes(String(chatId));
}

function titleFromUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const last = decodeURIComponent(url.pathname.split("/").filter(Boolean).at(-1) ?? "");
    const cleaned = last.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned.length < 3) return "Produk Shopee";
    return cleaned.slice(0, 120);
  } catch {
    return "Produk Shopee";
  }
}

async function reply(fetchImpl: FetchLike, token: string, chatId: number, text: string): Promise<void> {
  await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
  });
}

export async function handleTelegramUpdate(input: {
  env: Env;
  body: unknown;
  secret: string;
  fetchImpl: FetchLike;
  model: CaptionModel;
  now: number;
}): Promise<{ status: 200 | 400 | 401; body: Record<string, string | boolean> }> {
  if (!timingSafeEqual(input.secret, input.env.TELEGRAM_WEBHOOK_SECRET)) {
    return { status: 401, body: { error: "unauthorized" } };
  }
  const parsed = updateSchema.safeParse(input.body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const updateId = String(parsed.data.update_id);
  const inserted = await input.env.DB.prepare(
    `INSERT INTO webhook_events (source, external_id, received_at)
     VALUES ('telegram', ?1, ?2)
     ON CONFLICT(source, external_id) DO NOTHING`,
  )
    .bind(updateId, input.now)
    .run();
  if ((inserted.meta.changes ?? 0) !== 1) {
    log("info", "telegram_hook", { updateId: parsed.data.update_id, outcome: "duplicate" });
    return { status: 200, body: { ok: true, duplicate: true } };
  }
  const message = parsed.data.message;
  if (!message) {
    log("info", "telegram_hook", { updateId: parsed.data.update_id, outcome: "empty" });
    return { status: 200, body: { ok: true, ignored: "empty" } };
  }
  if (!allowChat(input.env.TELEGRAM_ALLOW_CHAT_IDS, message.chat.id)) {
    log("info", "telegram_hook", { updateId: parsed.data.update_id, outcome: "chat" });
    return { status: 200, body: { ok: true, ignored: "chat" } };
  }
  const text = message.text ?? message.caption ?? "";
  const found = extractShopeeUrls(text);
  if (found.product.length === 0) {
    const note = found.short
      ? "Tautan pendek tidak diurai. Kirim tautan panjang shopee.co.id."
      : "Tidak ada tautan produk shopee.co.id pada pesan ini.";
    await reply(input.fetchImpl, input.env.TELEGRAM_BOT_TOKEN, message.chat.id, note);
    log("info", "telegram_hook", { updateId: parsed.data.update_id, outcome: found.short ? "short" : "nolink" });
    return { status: 200, body: { ok: true } };
  }
  const origin = found.product[0] ?? "";
  const existing = await input.env.DB.prepare("SELECT id, name, price_idr FROM products WHERE shopee_url = ?1")
    .bind(origin)
    .first<{ id: string; name: string; price_idr: number | null }>();
  const productId = existing?.id ?? crypto.randomUUID();
  const title = existing?.name ?? titleFromUrl(origin);
  if (!existing) {
    await input.env.DB.prepare(
      `INSERT INTO products (id, name, shopee_url, created_at, source) VALUES (?1, ?2, ?3, ?4, 'telegram')`,
    )
      .bind(productId, title, origin, input.now)
      .run();
  }
  const builder = createAffiliateLinkBuilder();
  const slots = defaultSlots("telegram", productId, "inbox");
  const built = builder.build({ originLink: origin, affiliateId: input.env.SHOPEE_AFFILIATE_ID, slots });
  if (built.ok) {
    await input.env.DB.prepare(
      `INSERT INTO affiliate_links (
         id, product_id, platform, sub_1, sub_2, sub_3, sub_4, sub_5, link, source, created_at
       ) VALUES (?1, ?2, 'telegram', ?3, ?4, ?5, ?6, ?7, ?8, 'rule', ?9)
       ON CONFLICT(product_id, platform) DO UPDATE SET link = excluded.link`,
    )
      .bind(crypto.randomUUID(), productId, slots.s1, slots.s2, slots.s3, slots.s4, slots.s5, built.url, input.now)
      .run();
  }
  const caption = await generateCaption({
    db: input.env.DB,
    model: input.model,
    product: { id: productId, title, priceIdr: existing?.price_idr ?? null },
    platform: "telegram",
    now: input.now,
  });
  const draft = caption.ok ? caption.caption : fallbackCaption({ id: productId, title, priceIdr: existing?.price_idr ?? null }, "telegram");
  const review = caption.ok ? caption.needsReview : true;
  const linkLine = built.ok ? built.url : "Tautan afiliasi belum tersusun. Cek affiliate id.";
  await reply(
    input.fetchImpl,
    input.env.TELEGRAM_BOT_TOKEN,
    message.chat.id,
    `Produk disimpan.\n${linkLine}\n\n${draft}\n\nPerlu ditinjau: ${review ? "ya" : "tidak"}`,
  );
  log("info", "telegram_hook", { updateId: parsed.data.update_id, outcome: "stored" });
  return { status: 200, body: { ok: true, stored: true } };
}
