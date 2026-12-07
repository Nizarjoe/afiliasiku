import { createSchedule } from "../anti-spam";
import { textHash } from "../crypto";
import { planWeek, weekStartDay, type PlannedItem } from "./week";

type BatchRow = { id: string; week_start: string; status: string };

export async function createWeekBatch(
  db: D1Database,
  now: number,
  weekStart = weekStartDay(now),
): Promise<{ id: string; weekStart: string; status: string; created: boolean }> {
  const existing = await db
    .prepare("SELECT id, week_start, status FROM week_batches WHERE week_start = ?1")
    .bind(weekStart)
    .first<BatchRow>();
  if (existing) return { id: existing.id, weekStart: existing.week_start, status: existing.status, created: false };
  const products = await db
    .prepare("SELECT id FROM products WHERE archived = 0 ORDER BY created_at LIMIT 40")
    .all<{ id: string }>();
  const captions = await db
    .prepare("SELECT product_id, platform, caption, text_hash FROM caption_drafts")
    .all<{ product_id: string; platform: string; caption: string; text_hash: string }>();
  const history = await db
    .prepare(
      `SELECT platform, product_id, run_at FROM schedules
       WHERE status NOT IN ('rejected', 'failed')`,
    )
    .all<{ platform: string; product_id: string | null; run_at: number }>();
  const plan = planWeek({
    weekStart,
    products: products.results.map((row) => ({ id: row.id })),
    captions: captions.results.map((row) => ({
      productId: row.product_id,
      platform: row.platform,
      caption: row.caption,
      hash: row.text_hash,
    })),
    history: history.results.map((row) => ({
      platform: row.platform,
      productId: row.product_id,
      runAt: row.run_at,
    })),
  });
  const id = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO week_batches (id, week_start, status, created_at) VALUES (?1, ?2, 'draft', ?3)`,
  )
    .bind(id, weekStart, now)
    .run();
  if (plan.items.length > 0) {
    await db.batch(
      plan.items.map((item) =>
        db.prepare(
          `INSERT INTO batch_items (
             id, batch_id, product_id, platform, run_at, wib_day, caption, text_hash, status
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'draft')`,
        ).bind(crypto.randomUUID(), id, item.productId, item.platform, item.runAt, item.wibDay, item.caption, item.textHash),
      ),
    );
  }
  return { id, weekStart, status: "draft", created: true };
}

type ItemRow = PlannedItem & { id: string; status: string; scheduleId: string | null; rejectReason: string | null };

async function loadItems(db: D1Database, batchId: string): Promise<ItemRow[]> {
  const rows = await db
    .prepare(
      `SELECT id, product_id, platform, run_at, wib_day, caption, text_hash, status, schedule_id, reject_reason
       FROM batch_items WHERE batch_id = ?1 ORDER BY run_at, platform`,
    )
    .bind(batchId)
    .all<{
      id: string;
      product_id: string;
      platform: string;
      run_at: number;
      wib_day: string;
      caption: string;
      text_hash: string;
      status: string;
      schedule_id: string | null;
      reject_reason: string | null;
    }>();
  return rows.results.map((row) => ({
    id: row.id,
    productId: row.product_id,
    platform: row.platform,
    runAt: row.run_at,
    wibDay: row.wib_day,
    caption: row.caption,
    textHash: row.text_hash,
    status: row.status,
    scheduleId: row.schedule_id,
    rejectReason: row.reject_reason,
  }));
}

export async function readBatch(db: D1Database, batchId: string): Promise<{
  id: string;
  weekStart: string;
  status: string;
  items: ItemRow[];
} | null> {
  const batch = await db
    .prepare("SELECT id, week_start, status FROM week_batches WHERE id = ?1")
    .bind(batchId)
    .first<BatchRow>();
  if (!batch) return null;
  return { id: batch.id, weekStart: batch.week_start, status: batch.status, items: await loadItems(db, batchId) };
}

export async function approveBatch(
  db: D1Database,
  batchId: string,
  now: number,
): Promise<{ ok: true; queued: number; held: number } | { ok: false; reason: string }> {
  const batch = await db
    .prepare("SELECT id, status FROM week_batches WHERE id = ?1")
    .bind(batchId)
    .first<{ id: string; status: string }>();
  if (!batch) return { ok: false, reason: "batch_missing" };
  const items = await loadItems(db, batchId);
  if (batch.status === "draft") {
    await db.prepare("UPDATE week_batches SET status = 'approved', approved_at = ?1 WHERE id = ?2 AND status = 'draft'")
      .bind(now, batchId)
      .run();
  }
  let queued = 0;
  let held = 0;
  for (const item of items) {
    if (item.scheduleId) {
      queued += 1;
      continue;
    }
    if (item.status === "rejected") {
      held += 1;
      continue;
    }
    const account = await db
      .prepare("SELECT id FROM social_accounts WHERE platform = ?1 LIMIT 1")
      .bind(item.platform)
      .first<{ id: string }>();
    const product = await db
      .prepare("SELECT media_id FROM products WHERE id = ?1")
      .bind(item.productId)
      .first<{ media_id: string | null }>();
    if (!account || !product?.media_id) {
      await db.prepare("UPDATE batch_items SET status = 'rejected', reject_reason = ?1 WHERE id = ?2 AND schedule_id IS NULL")
        .bind(account ? "Media produk belum siap." : "Akun platform belum terhubung.", item.id)
        .run();
      held += 1;
      continue;
    }
    const hash = await textHash(item.caption);
    const created = await createSchedule(db, {
      id: crypto.randomUUID(),
      socialAccountId: account.id,
      productId: item.productId,
      mediaId: product.media_id,
      platform: item.platform,
      runAt: item.runAt,
      slot: 1,
      stage: 1,
      caption: item.caption,
      now,
    });
    if (!created.ok || !created.id) {
      await db.prepare("UPDATE batch_items SET status = 'rejected', reject_reason = ?1 WHERE id = ?2 AND schedule_id IS NULL")
        .bind(created.reason ?? "ditolak", item.id)
        .run();
      held += 1;
      continue;
    }
    await db.prepare("UPDATE batch_items SET status = 'queued', schedule_id = ?1, text_hash = ?2 WHERE id = ?3 AND schedule_id IS NULL")
      .bind(created.id, hash, item.id)
      .run();
    queued += 1;
  }
  return { ok: true, queued, held };
}
