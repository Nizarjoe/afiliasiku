import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";
import { log } from "./log";
import { jobRuns } from "./schema";
import type { FetchLike } from "./telegram";
import {
  ALERT_RATIO,
  R2_CLASS_A_FREE,
  R2_CLASS_B_FREE,
  R2_STORAGE_FREE,
  readUsage,
  STORAGE_ALERT_RATIO,
} from "./usage";

export async function startJob(db: D1Database, id: string, job: string, now: number): Promise<void> {
  await db
    .prepare("INSERT INTO job_runs (id, job, started_at, status) VALUES (?1, ?2, ?3, 'running')")
    .bind(id, job, now)
    .run();
}

export async function finishJob(db: D1Database, id: string, status: string, now: number): Promise<void> {
  await db
    .prepare("UPDATE job_runs SET status = ?2, finished_at = ?3 WHERE id = ?1")
    .bind(id, status, now)
    .run();
}

export async function sendAlert(env: Env, fetchImpl: FetchLike, kind: string, text: string): Promise<void> {
  log("info", "telegram_alert", { kind });
  const response = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_ALERT_CHAT_ID, text }),
  });
  const body = z.object({ ok: z.literal(true) }).parse(await response.json());
  if (!body.ok) throw new Error("alert_failed");
}

const healthSchema = z.object({
  ok: z.literal(true),
  lastCronAt: z.number().nullable(),
  lastCronAgeMs: z.number().nullable(),
  lastBackupAt: z.number().nullable(),
  quota: z.object({
    storedBytes: z.number(),
    classA: z.number(),
    classB: z.number(),
    storageRatio: z.number(),
    classARatio: z.number(),
    classBRatio: z.number(),
    storageAlert: z.boolean(),
    classAlert: z.boolean(),
  }),
});

export async function healthReport(env: Env, now: number): Promise<z.infer<typeof healthSchema>> {
  const db = drizzle(env.DB);
  const cron = await db
    .select()
    .from(jobRuns)
    .where(eq(jobRuns.job, "cron_minute"))
    .orderBy(desc(jobRuns.startedAt))
    .limit(1);
  const backup = await db
    .select()
    .from(jobRuns)
    .where(eq(jobRuns.job, "backup"))
    .orderBy(desc(jobRuns.startedAt))
    .limit(1);
  const usage = await readUsage(env.DB, now);
  const lastCronAt = cron[0]?.startedAt ?? null;
  const lastBackupAt = backup[0]?.startedAt ?? null;
  return healthSchema.parse({
    ok: true,
    lastCronAt,
    lastCronAgeMs: lastCronAt === null ? null : Math.max(0, now - lastCronAt),
    lastBackupAt,
    quota: {
      storedBytes: usage.storedBytes,
      classA: usage.classA,
      classB: usage.classB,
      storageRatio: usage.storedBytes / R2_STORAGE_FREE,
      classARatio: usage.classA / R2_CLASS_A_FREE,
      classBRatio: usage.classB / R2_CLASS_B_FREE,
      storageAlert: usage.storedBytes / R2_STORAGE_FREE >= STORAGE_ALERT_RATIO,
      classAlert:
        usage.classA / R2_CLASS_A_FREE >= ALERT_RATIO || usage.classB / R2_CLASS_B_FREE >= ALERT_RATIO,
    },
  });
}
