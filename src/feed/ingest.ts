import { createAffiliateLinkBuilder, defaultSlots } from "../affiliate/link-builder";
import { FEED_CHUNK_BYTES, parseFeedChunk, type FeedCarry } from "./csv";
import { fetchFeedImage } from "./images";

type ImportRow = {
  id: string;
  r2_key: string;
  status: string;
  rows_ok: number;
  rows_bad: number;
  cursor_byte: number;
  remainder: string;
};

function campaignKey(now: number): string {
  const week = Math.floor(now / (7 * 86_400_000)).toString(36);
  return `w${week}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || "w0";
}

async function storeLinks(db: D1Database, env: Env, productId: string, origin: string, itemKey: string, now: number): Promise<void> {
  const builder = createAffiliateLinkBuilder();
  const platforms = ["instagram", "facebook", "threads", "youtube", "telegram", "tiktok", "pinterest", "x", "whatsapp"];
  const campaign = campaignKey(now);
  const statements: D1PreparedStatement[] = [];
  for (const platform of platforms) {
    const slots = defaultSlots(platform, itemKey, campaign);
    const built = builder.build({ originLink: origin, affiliateId: env.SHOPEE_AFFILIATE_ID, slots });
    if (!built.ok) continue;
    statements.push(
      db.prepare(
        `INSERT INTO affiliate_links (
           id, product_id, platform, sub_1, sub_2, sub_3, sub_4, sub_5, link, source, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'rule', ?10)
         ON CONFLICT(product_id, platform) DO UPDATE SET link = excluded.link`,
      ).bind(crypto.randomUUID(), productId, platform, slots.s1, slots.s2, slots.s3, slots.s4, slots.s5, built.url, now),
    );
  }
  if (statements.length > 0) await db.batch(statements);
}

async function upsertProduct(db: D1Database, env: Env, row: {
  title: string;
  priceIdr: number;
  originLink: string;
  imageUrl?: string;
  itemId?: string;
}, importId: string, now: number): Promise<void> {
  const saved = await db.prepare(
    `INSERT INTO products (
       id, name, shopee_url, created_at, price_idr, image_url, source, external_item_id
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'feed', ?7)
     ON CONFLICT(shopee_url) DO UPDATE SET
       name = excluded.name,
       price_idr = excluded.price_idr,
       image_url = excluded.image_url,
       source = 'feed',
       external_item_id = COALESCE(excluded.external_item_id, products.external_item_id)
     RETURNING id`,
  )
    .bind(crypto.randomUUID(), row.title, row.originLink, now, row.priceIdr, row.imageUrl ?? null, row.itemId ?? null)
    .first<{ id: string }>();
  if (!saved) return;
  await storeLinks(db, env, saved.id, row.originLink, row.itemId ?? saved.id, now);
  if (row.imageUrl) {
    await db.prepare(
      `INSERT INTO feed_images (id, import_id, product_id, source_url, status)
       VALUES (?1, ?2, ?3, ?4, 'pending')
       ON CONFLICT(product_id, source_url) DO NOTHING`,
    )
      .bind(crypto.randomUUID(), importId, saved.id, row.imageUrl)
      .run();
  }
}

async function storeImage(env: Env, db: D1Database, fetchImpl: typeof fetch, now: number): Promise<boolean> {
  const pending = await db.prepare(
    `SELECT id, product_id, source_url FROM feed_images WHERE status = 'pending' LIMIT 1`,
  ).first<{ id: string; product_id: string; source_url: string }>();
  if (!pending) return false;
  const fetched = await fetchFeedImage(pending.source_url, fetchImpl);
  if (!fetched.ok) {
    await db.prepare("UPDATE feed_images SET status = 'skipped' WHERE id = ?1").bind(pending.id).run();
    return true;
  }
  const key = `feed-images/${pending.product_id}`;
  await env.MEDIA.put(key, fetched.bytes, { httpMetadata: { contentType: fetched.mime } });
  const mediaId = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO media (id, r2_key, mime, size_bytes, sha256, status, created_at)
     VALUES (?1, ?2, ?3, ?4, 'feed-import', 'ready', ?5)`,
  )
    .bind(mediaId, key, fetched.mime, fetched.bytes.byteLength, now)
    .run();
  await db.prepare("UPDATE products SET image_r2_key = ?1, media_id = ?2 WHERE id = ?3")
    .bind(key, mediaId, pending.product_id)
    .run();
  await db.prepare("UPDATE feed_images SET status = 'stored', r2_key = ?1 WHERE id = ?2").bind(key, pending.id).run();
  return true;
}

export async function runFeedStep(
  env: Env,
  importId: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  now = Date.now(),
): Promise<{ done: boolean; kind: string }> {
  const row = await env.DB.prepare(
    `SELECT id, r2_key, status, rows_ok, rows_bad, cursor_byte, remainder FROM feed_imports WHERE id = ?1`,
  )
    .bind(importId)
    .first<ImportRow>();
  if (!row) return { done: true, kind: "missing" };
  if (row.status === "done") return { done: true, kind: "done" };
  await env.DB.prepare("UPDATE feed_imports SET status = 'running' WHERE id = ?1").bind(importId).run();
  const imaged = await storeImage(env, env.DB, fetchImpl, now);
  if (imaged) return { done: false, kind: "image" };
  const head = await env.MEDIA.head(row.r2_key);
  const size = head?.size ?? 0;
  const length = Math.min(FEED_CHUNK_BYTES, Math.max(0, size - row.cursor_byte));
  const object = length === 0
    ? null
    : await env.MEDIA.get(row.r2_key, { range: { offset: row.cursor_byte, length } });
  const chunk = object ? new TextDecoder().decode(await object.arrayBuffer()) : "";
  const carry: FeedCarry = { remainder: row.remainder, headers: null, line: 0 };
  if (row.cursor_byte > 0 || row.remainder.length > 0) {
    const headerLength = Math.min(1024, size);
    const headerObject = headerLength === 0
      ? null
      : await env.MEDIA.get(row.r2_key, { range: { offset: 0, length: headerLength } });
    const head = headerObject ? new TextDecoder().decode(await headerObject.arrayBuffer()) : "";
    const firstLine = head.split(/\r?\n/, 1)[0] ?? "";
    const parsedHead = parseFeedChunk(`${firstLine}\n`, { remainder: "", headers: null, line: 0 }, 1);
    carry.headers = parsedHead.carry.headers;
    carry.line = row.rows_ok + row.rows_bad;
    carry.remainder = row.remainder;
  }
  const atEnd = !object || chunk.length < FEED_CHUNK_BYTES;
  const parsed = parseFeedChunk(chunk, carry, 8, atEnd);
  for (const item of parsed.accepted) {
    await upsertProduct(env.DB, env, item, importId, now);
  }
  const consumed = chunk.length;
  const pending = await env.DB.prepare(
    "SELECT id FROM feed_images WHERE import_id = ?1 AND status = 'pending' LIMIT 1",
  )
    .bind(importId)
    .first<{ id: string }>();
  const done = atEnd && parsed.carry.remainder.length === 0 && !pending;
  await env.DB.prepare(
    `UPDATE feed_imports
     SET rows_ok = rows_ok + ?1, rows_bad = rows_bad + ?2, cursor_byte = cursor_byte + ?3,
         remainder = ?4, status = ?5
     WHERE id = ?6`,
  )
    .bind(parsed.accepted.length, parsed.rejected.length, consumed, done ? "" : parsed.carry.remainder, done ? "done" : "running", importId)
    .run();
  return { done, kind: done ? "done" : "rows" };
}
