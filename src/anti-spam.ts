import { z } from "zod";
import { textHash } from "./crypto";
import { wibDay } from "./wib";

export const GAP_MS = 3 * 60 * 60 * 1000;
export const PRODUCT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type Stage = 1 | 2 | 3;

export type Rules = {
  gapMs: number;
  productWindowMs: number;
  stageCaps: Record<Stage, number>;
};

export const defaultRules: Rules = {
  gapMs: GAP_MS,
  productWindowMs: PRODUCT_WINDOW_MS,
  stageCaps: { 1: 1, 2: 2, 3: 3 },
};

const rulesSchema = z.object({
  gapMs: z.number().int().min(0).max(86_400_000),
  productWindowMs: z.number().int().min(0).max(30 * 86_400_000),
  stageCaps: z.object({
    "1": z.number().int().min(0).max(10),
    "2": z.number().int().min(0).max(10),
    "3": z.number().int().min(0).max(10),
  }),
});

export const rulesBodySchema = rulesSchema;

const DISCLOSURE = /#iklan\b|#ad\b|tautan afiliasi/i;

export type SpamFacts = {
  caption: string;
  mediaId: string | null;
  stage: number;
  slotTaken: boolean;
  runAt: number;
  productId: string | null;
  textExists: boolean;
  stageCount: number;
  nearbyRunAt: number[];
  productRunAt: number[];
  rules: Rules;
};

export function evaluateSpam(facts: SpamFacts): { ok: true } | { ok: false; reason: string } {
  if (!facts.mediaId || facts.caption.trim().length === 0) {
    return { ok: false, reason: "rejected: schedule needs media and a caption" };
  }
  if (!DISCLOSURE.test(facts.caption)) {
    return {
      ok: false,
      reason: "rejected: caption must include an affiliate disclosure (#iklan, #ad, or tautan afiliasi)",
    };
  }
  if (facts.stage !== 1 && facts.stage !== 2 && facts.stage !== 3) {
    return { ok: false, reason: "rejected: stage must be 1, 2, or 3" };
  }
  if (facts.slotTaken) {
    return { ok: false, reason: "rejected: slot already used for this account on this WIB day" };
  }
  if (facts.nearbyRunAt.some((time) => Math.abs(time - facts.runAt) < facts.rules.gapMs)) {
    const hours = facts.rules.gapMs / 3_600_000;
    return { ok: false, reason: `rejected: posts for this account must be at least ${hours} hours apart` };
  }
  if (
    facts.productId &&
    facts.productRunAt.some((time) => Math.abs(time - facts.runAt) < facts.rules.productWindowMs)
  ) {
    const days = facts.rules.productWindowMs / 86_400_000;
    return { ok: false, reason: `rejected: this product was posted to this account within ${days} days` };
  }
  if (facts.textExists) {
    return { ok: false, reason: "rejected: identical caption text was already used for this account" };
  }
  const cap = facts.rules.stageCaps[facts.stage];
  if (facts.stageCount >= cap) {
    return { ok: false, reason: `rejected: stage ${facts.stage} cap is ${cap} per WIB day` };
  }
  return { ok: true };
}

export async function loadRules(db: D1Database): Promise<{ rules: Rules; rowsRead: number }> {
  const row = await db
    .prepare("SELECT value FROM settings WHERE key = 'publish_rules'")
    .first<{ value: string }>();
  if (!row) return { rules: defaultRules, rowsRead: 0 };
  const parsed = rulesSchema.safeParse(JSON.parse(row.value));
  if (!parsed.success) return { rules: defaultRules, rowsRead: 1 };
  return {
    rules: {
      gapMs: parsed.data.gapMs,
      productWindowMs: parsed.data.productWindowMs,
      stageCaps: {
        1: parsed.data.stageCaps["1"],
        2: parsed.data.stageCaps["2"],
        3: parsed.data.stageCaps["3"],
      },
    },
    rowsRead: 1,
  };
}

export type ScheduleDraft = {
  id: string;
  socialAccountId: string;
  productId: string | null;
  mediaId: string;
  platform: string;
  runAt: number;
  slot: number;
  stage: Stage;
  caption: string;
  now: number;
};

export type CreateScheduleResult = {
  ok: boolean;
  reason?: string;
  id?: string;
  rowsRead: number;
  rowsWritten: number;
};

export const INSERT_SCHEDULE_SQL = `INSERT INTO schedules (
  id, social_account_id, product_id, media_id, platform, run_at, wib_day, slot, stage,
  text_hash, caption, status, revision, publish_phase, created_at
)
SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'queued', 0, 'start', ?12
WHERE NOT EXISTS (
  SELECT 1 FROM schedules
  WHERE social_account_id = ?2 AND status != 'rejected' AND ABS(run_at - ?6) < ?13
)
AND NOT EXISTS (
  SELECT 1 FROM schedules
  WHERE social_account_id = ?2 AND ?3 IS NOT NULL AND product_id = ?3
    AND status != 'rejected' AND ABS(run_at - ?6) < ?14
)
AND NOT EXISTS (
  SELECT 1 FROM schedules
  WHERE social_account_id = ?2 AND text_hash = ?10 AND status != 'rejected'
)
AND NOT EXISTS (
  SELECT 1 FROM schedules
  WHERE social_account_id = ?2 AND wib_day = ?7 AND stage = ?9 AND status != 'rejected'
  GROUP BY social_account_id
  HAVING COUNT(*) >= CASE ?9 WHEN 1 THEN ?15 WHEN 2 THEN ?16 WHEN 3 THEN ?17 ELSE 0 END
)
AND NOT EXISTS (
  SELECT 1 FROM schedules
  WHERE social_account_id = ?2 AND wib_day = ?7 AND slot = ?8
)`;

async function factsFor(
  db: D1Database,
  draft: ScheduleDraft,
  rules: Rules,
  hash: string,
): Promise<{ facts: SpamFacts; rowsRead: number }> {
  const day = wibDay(draft.runAt);
  const nearby = await db
    .prepare(
      `SELECT run_at FROM schedules
       WHERE social_account_id = ?1 AND status != 'rejected' AND ABS(run_at - ?2) < ?3`,
    )
    .bind(draft.socialAccountId, draft.runAt, rules.gapMs)
    .all<{ run_at: number }>();
  const products = await db
    .prepare(
      `SELECT run_at FROM schedules
       WHERE social_account_id = ?1 AND product_id = ?2 AND status != 'rejected'
         AND ABS(run_at - ?3) < ?4`,
    )
    .bind(draft.socialAccountId, draft.productId, draft.runAt, rules.productWindowMs)
    .all<{ run_at: number }>();
  const text = await db
    .prepare(
      `SELECT id FROM schedules
       WHERE social_account_id = ?1 AND text_hash = ?2 AND status != 'rejected' LIMIT 1`,
    )
    .bind(draft.socialAccountId, hash)
    .all<{ id: string }>();
  const stage = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM schedules
       WHERE social_account_id = ?1 AND wib_day = ?2 AND stage = ?3 AND status != 'rejected'`,
    )
    .bind(draft.socialAccountId, day, draft.stage)
    .all<{ n: number }>();
  const slot = await db
    .prepare(
      `SELECT id FROM schedules
       WHERE social_account_id = ?1 AND wib_day = ?2 AND slot = ?3 LIMIT 1`,
    )
    .bind(draft.socialAccountId, day, draft.slot)
    .all<{ id: string }>();
  const rowsRead =
    (nearby.meta.rows_read ?? 0) +
    (products.meta.rows_read ?? 0) +
    (text.meta.rows_read ?? 0) +
    (stage.meta.rows_read ?? 0) +
    (slot.meta.rows_read ?? 0);
  return {
    rowsRead,
    facts: {
      caption: draft.caption,
      mediaId: draft.mediaId,
      stage: draft.stage,
      slotTaken: slot.results.length > 0,
      runAt: draft.runAt,
      productId: draft.productId,
      textExists: text.results.length > 0,
      stageCount: stage.results[0]?.n ?? 0,
      nearbyRunAt: nearby.results.map((row) => row.run_at),
      productRunAt: products.results.map((row) => row.run_at),
      rules,
    },
  };
}

export async function createSchedule(db: D1Database, draft: ScheduleDraft): Promise<CreateScheduleResult> {
  const loaded = await loadRules(db);
  const hash = await textHash(draft.caption);
  const found = await factsFor(db, draft, loaded.rules, hash);
  let rowsRead = loaded.rowsRead + found.rowsRead;
  const decision = evaluateSpam(found.facts);
  if (!decision.ok) {
    return { ok: false, reason: decision.reason, rowsRead, rowsWritten: 0 };
  }
  const day = wibDay(draft.runAt);
  const caps = loaded.rules.stageCaps;
  const inserted = await db.batch([
    db
      .prepare(INSERT_SCHEDULE_SQL)
      .bind(
        draft.id,
        draft.socialAccountId,
        draft.productId,
        draft.mediaId,
        draft.platform,
        draft.runAt,
        day,
        draft.slot,
        draft.stage,
        hash,
        draft.caption,
        draft.now,
        loaded.rules.gapMs,
        loaded.rules.productWindowMs,
        caps[1],
        caps[2],
        caps[3],
      ),
    db.prepare("SELECT id FROM schedules WHERE id = ?1").bind(draft.id),
  ]);
  const writeMeta = inserted[0];
  const readMeta = inserted[1];
  rowsRead += (writeMeta?.meta.rows_read ?? 0) + (readMeta?.meta.rows_read ?? 0);
  const rowsWritten = writeMeta?.meta.rows_written ?? 0;
  const selected = readMeta?.results as Array<{ id: string }> | undefined;
  if (!selected || selected.length === 0) {
    const again = await factsFor(db, draft, loaded.rules, hash);
    const race = evaluateSpam(again.facts);
    return {
      ok: false,
      reason: race.ok ? "rejected: lost a race with another schedule" : race.reason,
      rowsRead: rowsRead + again.rowsRead,
      rowsWritten,
    };
  }
  return { ok: true, id: draft.id, rowsRead, rowsWritten };
}
