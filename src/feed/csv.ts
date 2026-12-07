import { z } from "zod";

export const FEED_CHUNK_BYTES = 4096;
export const FEED_MAX_ROWS = 20;
export const FEED_MAX_LINE = 8000;

const HEADER_ALIAS: Record<"title" | "price" | "origin" | "image" | "item", string[]> = {
  title: ["title", "product_name", "nama_produk", "nama", "name"],
  price: ["price", "sale_price", "harga", "price_idr"],
  origin: ["product_link", "origin_link", "url", "tautan", "link"],
  image: ["image_url", "image_link", "gambar", "image"],
  item: ["item_id", "itemid", "product_id", "sku"],
};

export type FeedRow = {
  title: string;
  priceIdr: number;
  originLink: string;
  imageUrl?: string;
  itemId?: string;
};

export type FeedCarry = { remainder: string; headers: string[] | null; line: number };

export type ParsedFeed = {
  accepted: FeedRow[];
  rejected: { line: number; reason: string }[];
  carry: FeedCarry;
};

const rowSchema = z.object({
  title: z.string().trim().min(1).max(300),
  priceIdr: z.number().int().nonnegative().max(1_000_000_000),
  originLink: z.url(),
  imageUrl: z.url().optional(),
  itemId: z.string().trim().min(1).max(64).optional(),
});

export function parseIdr(raw: string): number | null {
  const cleaned = raw.replace(/rp/gi, "").replace(/\s/g, "").trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) return Number(cleaned.replaceAll(".", ""));
  if (/^\d+$/.test(cleaned)) return Number(cleaned);
  return null;
}

export function isShopeeHttps(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && (host === "shopee.co.id" || host.endsWith(".shopee.co.id"));
  } catch {
    return false;
  }
}

export function imageHostAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return host === "cf.shopee.co.id" || host.endsWith(".cf.shopee.co.id") || host.endsWith(".susercontent.com") || host === "susercontent.com";
  } catch {
    return false;
  }
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i] ?? "";
    if (quoted) {
      if (char === "\"") {
        if (line[i + 1] === "\"") {
          current += "\"";
          i += 1;
        } else quoted = false;
      } else current += char;
    } else if (char === "\"") quoted = true;
    else if (char === ",") {
      out.push(current);
      current = "";
    } else current += char;
  }
  out.push(current);
  return out.map((cell) => cell.trim());
}

function takeLines(buffer: string): { lines: string[]; remainder: string; lineTooLong: boolean } {
  if (buffer.length > FEED_MAX_LINE * 4 && !buffer.includes("\n")) {
    return { lines: [], remainder: "", lineTooLong: true };
  }
  const lines: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < buffer.length; i += 1) {
    const char = buffer[i];
    if (char === "\"") {
      if (quoted && buffer[i + 1] === "\"") {
        i += 1;
        continue;
      }
      quoted = !quoted;
    } else if (!quoted && (char === "\n" || char === "\r")) {
      const line = buffer.slice(start, i);
      if (char === "\r" && buffer[i + 1] === "\n") i += 1;
      if (line.length > 0) lines.push(line);
      start = i + 1;
    }
  }
  return { lines, remainder: buffer.slice(start), lineTooLong: false };
}

function headerIndex(headers: string[], names: string[]): number {
  const normalized = headers.map((header) => header.trim().toLowerCase());
  return normalized.findIndex((header) => names.includes(header));
}

function mapRow(headers: string[], cells: string[]): { ok: true; row: FeedRow } | { ok: false; reason: string } {
  const title = cells[headerIndex(headers, HEADER_ALIAS.title)] ?? "";
  const priceRaw = cells[headerIndex(headers, HEADER_ALIAS.price)] ?? "";
  const origin = cells[headerIndex(headers, HEADER_ALIAS.origin)] ?? "";
  const imageIndex = headerIndex(headers, HEADER_ALIAS.image);
  const itemIndex = headerIndex(headers, HEADER_ALIAS.item);
  const priceIdr = parseIdr(priceRaw);
  if (priceIdr === null) return { ok: false, reason: "harga tidak terbaca" };
  const image = imageIndex >= 0 ? cells[imageIndex] ?? "" : "";
  const item = itemIndex >= 0 ? cells[itemIndex] ?? "" : "";
  const parsed = rowSchema.safeParse({
    title,
    priceIdr,
    originLink: origin,
    imageUrl: image.length > 0 ? image : undefined,
    itemId: item.length > 0 ? item : undefined,
  });
  if (!parsed.success) return { ok: false, reason: "baris tidak valid" };
  if (!isShopeeHttps(parsed.data.originLink)) return { ok: false, reason: "tautan produk harus https shopee.co.id" };
  if (parsed.data.imageUrl && !imageHostAllowed(parsed.data.imageUrl)) {
    return { ok: false, reason: "gambar harus dari CDN Shopee" };
  }
  return { ok: true, row: parsed.data };
}

export function parseFeedChunk(input: string, carry: FeedCarry, maxRows = FEED_MAX_ROWS, flush = false): ParsedFeed {
  const buffer = `${carry.remainder}${input}`;
  const taken = takeLines(flush ? `${buffer}\n` : buffer);
  const accepted: FeedRow[] = [];
  const rejected: { line: number; reason: string }[] = [];
  let headers = carry.headers;
  let line = carry.line;
  const unused: string[] = [];
  if (taken.lineTooLong) {
    rejected.push({ line: line + 1, reason: "baris terlalu panjang" });
    return { accepted, rejected, carry: { remainder: "", headers, line: line + 1 } };
  }
  for (const raw of taken.lines) {
    line += 1;
    if (!headers) {
      headers = splitCsvLine(raw);
      const hasTitle = headerIndex(headers, HEADER_ALIAS.title) >= 0;
      const hasPrice = headerIndex(headers, HEADER_ALIAS.price) >= 0;
      const hasOrigin = headerIndex(headers, HEADER_ALIAS.origin) >= 0;
      if (!hasTitle || !hasPrice || !hasOrigin) {
        rejected.push({ line, reason: "judul kolom tidak dikenali" });
        headers = null;
      }
      continue;
    }
    if (accepted.length + rejected.length >= maxRows) {
      unused.push(raw);
      line -= 1;
      continue;
    }
    const mapped = mapRow(headers, splitCsvLine(raw));
    if (!mapped.ok) rejected.push({ line, reason: mapped.reason });
    else accepted.push(mapped.row);
  }
  const remainder = unused.length > 0 ? `${unused.join("\n")}\n${taken.remainder}` : taken.remainder;
  return { accepted, rejected, carry: { remainder, headers, line } };
}
