import { GAP_MS, PRODUCT_WINDOW_MS } from "./anti-spam";

export type Phase1Row = {
  id: string;
  platform: string;
  productId: string | null;
  runAt: number;
  wibDay: string;
  status: string;
};

export type Phase1Reject = { id: string; reason: string };

const DAILY = "Maksimal 1 posting per platform pada hari WIB yang sama.";
const GAP = "Jeda antar posting di platform yang sama minimal 3 jam.";
const PRODUCT = "Produk yang sama tidak diulang dalam 7 hari pada platform ini.";

export function phase1Reason(candidate: Phase1Row, others: Phase1Row[]): string | null {
  const active = others.filter(
    (row) => row.id !== candidate.id && row.status !== "rejected" && row.status !== "failed",
  );
  const samePlatform = active.filter((row) => row.platform === candidate.platform);
  if (samePlatform.some((row) => row.wibDay === candidate.wibDay)) return DAILY;
  if (samePlatform.some((row) => Math.abs(row.runAt - candidate.runAt) < GAP_MS)) return GAP;
  if (
    candidate.productId &&
    samePlatform.some(
      (row) => row.productId === candidate.productId && Math.abs(row.runAt - candidate.runAt) < PRODUCT_WINDOW_MS,
    )
  ) {
    return PRODUCT;
  }
  return null;
}

export function gatePhase1(rows: Phase1Row[], now: number, horizonMs = 600_000): Phase1Reject[] {
  const committed = rows.filter((row) => row.status !== "queued" && row.status !== "rejected" && row.status !== "failed");
  const due = rows
    .filter((row) => row.status === "queued" && row.runAt <= now + horizonMs)
    .sort((a, b) => a.runAt - b.runAt || a.id.localeCompare(b.id));
  const accepted = [...committed];
  const reject: Phase1Reject[] = [];
  for (const candidate of due) {
    const reason = phase1Reason(candidate, accepted);
    if (reason) reject.push({ id: candidate.id, reason });
    else accepted.push(candidate);
  }
  return reject;
}

export async function applyPhase1Gate(
  db: D1Database,
  now: number,
): Promise<{ rejected: number; rowsRead: number; rowsWritten: number }> {
  const loaded = await db
    .prepare(
      `SELECT id, platform, product_id, run_at, wib_day, status
       FROM schedules
       WHERE status != 'rejected'`,
    )
    .all<{ id: string; platform: string; product_id: string | null; run_at: number; wib_day: string; status: string }>();
  const rows: Phase1Row[] = loaded.results.map((row) => ({
    id: row.id,
    platform: row.platform,
    productId: row.product_id,
    runAt: row.run_at,
    wibDay: row.wib_day,
    status: row.status,
  }));
  const reject = gatePhase1(rows, now).slice(0, 20);
  if (reject.length === 0) {
    return { rejected: 0, rowsRead: loaded.meta.rows_read ?? 0, rowsWritten: 0 };
  }
  const written = await db.batch(
    reject.map((item) =>
      db
        .prepare(
          `UPDATE schedules
           SET status = 'rejected', publish_phase = 'rejected', reject_reason = ?1
           WHERE id = ?2 AND status = 'queued'`,
        )
        .bind(item.reason, item.id),
    ),
  );
  const rowsWritten = written.reduce((sum, item) => sum + (item.meta.rows_written ?? 0), 0);
  const rowsRead = (loaded.meta.rows_read ?? 0) + written.reduce((sum, item) => sum + (item.meta.rows_read ?? 0), 0);
  return { rejected: reject.length, rowsRead, rowsWritten };
}
