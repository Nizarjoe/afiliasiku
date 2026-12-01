import { utcMonthKey } from "./wib";

export const R2_STORAGE_FREE = 10 * 1024 * 1024 * 1024;
export const R2_STORAGE_BLOCK = 8 * 1024 * 1024 * 1024;
export const R2_CLASS_A_FREE = 1_000_000;
export const R2_CLASS_B_FREE = 10_000_000;
export const R2_CLASS_A_BLOCK = 700_000;
export const R2_CLASS_B_BLOCK = 7_000_000;
export const ALERT_RATIO = 0.7;
export const STORAGE_ALERT_RATIO = 0.5;

export type Usage = {
  monthKey: string;
  storedBytes: number;
  classA: number;
  classB: number;
};

export async function readUsage(db: D1Database, now: number): Promise<Usage> {
  const monthKey = utcMonthKey(now);
  const row = await db
    .prepare(
      "SELECT stored_bytes, class_a, class_b FROM r2_usage_month WHERE month_key = ?1",
    )
    .bind(monthKey)
    .first<{ stored_bytes: number; class_a: number; class_b: number }>();
  return {
    monthKey,
    storedBytes: row?.stored_bytes ?? 0,
    classA: row?.class_a ?? 0,
    classB: row?.class_b ?? 0,
  };
}

export async function addUsage(
  db: D1Database,
  now: number,
  delta: { storedBytes?: number; classA?: number; classB?: number },
): Promise<Usage> {
  const current = await readUsage(db, now);
  const next: Usage = {
    monthKey: current.monthKey,
    storedBytes: Math.max(0, current.storedBytes + (delta.storedBytes ?? 0)),
    classA: current.classA + (delta.classA ?? 0),
    classB: current.classB + (delta.classB ?? 0),
  };
  await db
    .prepare(
      `INSERT INTO r2_usage_month (month_key, stored_bytes, class_a, class_b, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(month_key) DO UPDATE SET
         stored_bytes = ?2, class_a = ?3, class_b = ?4, updated_at = ?5`,
    )
    .bind(next.monthKey, next.storedBytes, next.classA, next.classB, now)
    .run();
  return next;
}

export function uploadBlocked(usage: Usage, incomingBytes: number): string | null {
  if (usage.storedBytes + incomingBytes > R2_STORAGE_BLOCK) {
    return "rejected: stored bytes would pass the 8 GB upload block";
  }
  if (usage.classA >= R2_CLASS_A_BLOCK) {
    return "rejected: Class A operations are at the monthly block";
  }
  return null;
}

export function presignGetBlocked(usage: Usage): string | null {
  if (usage.classA >= R2_CLASS_A_BLOCK || usage.classB >= R2_CLASS_B_BLOCK) {
    return "rejected: presigned GET is blocked because Class A or Class B is at 70% of the free monthly quota";
  }
  return null;
}

export function quotaAlert(usage: Usage): boolean {
  return (
    usage.storedBytes / R2_STORAGE_FREE >= STORAGE_ALERT_RATIO ||
    usage.classA / R2_CLASS_A_FREE >= ALERT_RATIO ||
    usage.classB / R2_CLASS_B_FREE >= ALERT_RATIO
  );
}
