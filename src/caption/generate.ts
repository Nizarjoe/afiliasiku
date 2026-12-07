import { duplicateScope, findCaptionHits, type DuplicateScope } from "./dedupe";
import { textHash } from "../crypto";

const DISCLOSURE = /#iklan\b|#ad\b|tautan afiliasi/i;

const CAPTION_MAX: Record<string, number> = {
  instagram: 2200,
  facebook: 5000,
  threads: 500,
  youtube: 5000,
  telegram: 4096,
  pinterest: 500,
  x: 280,
  tiktok: 2200,
  whatsapp: 1000,
};

const PLATFORM_WORD: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  threads: "Threads",
  youtube: "YouTube",
  telegram: "Telegram",
  pinterest: "Pinterest",
  x: "X",
  tiktok: "TikTok",
  whatsapp: "WhatsApp",
};

export type CaptionModel = {
  run(prompt: string): Promise<{ ok: true; text: string } | { ok: false; reason: "quota" | "error" }>;
};

export type CaptionProduct = { id: string; title: string; priceIdr: number | null };

export type GenerateResult =
  | {
      ok: true;
      id: string;
      caption: string;
      hash: string;
      source: "ai" | "template";
      needsReview: boolean;
      reviewReason: string | null;
    }
  | { ok: false; reason: "duplicate_caption"; scope: DuplicateScope; needsReview: true };

export function formatIdr(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function fallbackCaption(product: CaptionProduct, platform: string): string {
  const price = product.priceIdr === null ? "" : ` Harga ${formatIdr(product.priceIdr)}.`;
  const where = PLATFORM_WORD[platform] ?? platform;
  return `${product.title}.${price} Untuk ${where}. Tautan afiliasi. #iklan`.replace(/\s+/g, " ").trim();
}

export function ensureDisclosure(text: string): string {
  const trimmed = text.trim();
  if (DISCLOSURE.test(trimmed)) return trimmed;
  return `${trimmed}\nTautan afiliasi. #iklan`;
}

export function fitCaption(text: string, platform: string): string {
  const max = CAPTION_MAX[platform] ?? 1000;
  const withDisclosure = ensureDisclosure(text);
  if (withDisclosure.length <= max) return withDisclosure;
  const tail = "\nTautan afiliasi. #iklan";
  const room = Math.max(0, max - tail.length);
  return `${withDisclosure.slice(0, room).trim()}${tail}`;
}

export function captionPrompt(product: CaptionProduct, platform: string): string {
  const price = product.priceIdr === null ? "harga tidak disebut" : formatIdr(product.priceIdr);
  return [
    `Tulis satu caption bahasa Indonesia untuk ${PLATFORM_WORD[platform] ?? platform}.`,
    `Produk: ${product.title}.`,
    `Harga: ${price}.`,
    "Jangan mengarang diskon, stok, atau klaim yang tidak ada di data.",
    "Sertakan kalimat tautan afiliasi dan tagar #iklan.",
    "Jangan pakai emoji.",
  ].join(" ");
}

const aiTextSchema = {
  read(raw: unknown): string | null {
    if (!raw || typeof raw !== "object") return null;
    const record = raw as Record<string, unknown>;
    if (typeof record.response === "string") return record.response;
    if (typeof record.result === "string") return record.result;
    return null;
  },
};

export function modelFromBinding(ai: { run(model: string, input: Record<string, unknown>): Promise<unknown> }, model: string): CaptionModel {
  return {
    async run(prompt: string) {
      try {
        const raw = await ai.run(model, {
          messages: [
            { role: "system", content: "Kamu menulis caption afiliasi yang singkat dan faktual. Tanpa emoji." },
            { role: "user", content: prompt },
          ],
          max_tokens: 280,
        });
        const text = aiTextSchema.read(raw);
        if (!text || text.trim().length === 0) return { ok: false, reason: "error" };
        return { ok: true, text };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/quota|neuron|billing|exceeded|limit/i.test(message)) return { ok: false, reason: "quota" };
        return { ok: false, reason: "error" };
      }
    },
  };
}

async function taken(db: D1Database, platform: string, caption: string): Promise<DuplicateScope | null> {
  const hash = await textHash(caption);
  const hits = await findCaptionHits(db, hash);
  return duplicateScope(hits, platform, hash);
}

export async function generateCaption(input: {
  db: D1Database;
  model: CaptionModel;
  product: CaptionProduct;
  platform: string;
  now: number;
}): Promise<GenerateResult> {
  const drafted = await input.model.run(captionPrompt(input.product, input.platform));
  const source: "ai" | "template" = drafted.ok ? "ai" : "template";
  const needsReview = !drafted.ok;
  const reviewReason: string | null = drafted.ok ? null : drafted.reason === "quota" ? "ai_quota" : "ai_error";
  const text = fitCaption(
    drafted.ok ? drafted.text : fallbackCaption(input.product, input.platform),
    input.platform,
  );
  const scope = await taken(input.db, input.platform, text);
  if (scope) return { ok: false, reason: "duplicate_caption", scope, needsReview: true };
  const hash = await textHash(text);
  const id = crypto.randomUUID();
  const inserted = await input.db
    .prepare(
      `INSERT INTO caption_drafts (
         id, product_id, platform, caption, text_hash, source, needs_review, review_reason, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
       ON CONFLICT(platform, text_hash) DO NOTHING`,
    )
    .bind(id, input.product.id, input.platform, text, hash, source, needsReview ? 1 : 0, reviewReason, input.now)
    .run();
  if ((inserted.meta.changes ?? 0) !== 1) {
    return { ok: false, reason: "duplicate_caption", scope: "same_platform", needsReview: true };
  }
  return { ok: true, id, caption: text, hash, source, needsReview, reviewReason };
}
