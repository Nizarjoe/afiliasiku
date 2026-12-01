import { runBackup } from "./backup";
import { claimDue, isAlreadyExists, workflowInstanceId } from "./publish";
import { log } from "./log";
import { finishJob, sendAlert, startJob } from "./monitor";
import { quotaAlert, readUsage } from "./usage";
import { wibParts } from "./wib";

export type PublishCreate = (
  id: string,
  params: PublishParams,
) => Promise<void>;

export async function runMinute(
  env: Env,
  now: number,
  create: PublishCreate,
): Promise<{ claimed: number; started: string[]; rowsRead: number; rowsWritten: number }> {
  const jobId = crypto.randomUUID();
  await startJob(env.DB, jobId, "cron_minute", now);
  const claimed = await claimDue(env.DB, now);
  const started: string[] = [];
  for (const row of claimed.rows) {
    const id = workflowInstanceId(row);
    try {
      await create(id, {
        scheduleId: row.id,
        revision: row.revision,
        platform: row.platform,
        runAt: row.run_at,
      });
      started.push(id);
    } catch (error) {
      if (isAlreadyExists(error)) {
        started.push(id);
        continue;
      }
      log("error", "workflow_create_failed", { scheduleId: row.id });
    }
  }
  await finishJob(env.DB, jobId, "ok", now);
  return {
    claimed: claimed.rows.length,
    started,
    rowsRead: claimed.rowsRead,
    rowsWritten: claimed.rowsWritten,
  };
}

export async function runHourly(
  env: Env,
  now: number,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  startBackup: () => Promise<void>,
): Promise<{ backup: boolean; alerted: boolean }> {
  const jobId = crypto.randomUUID();
  await startJob(env.DB, jobId, "cron_hourly", now);
  const usage = await readUsage(env.DB, now);
  let alerted = false;
  if (quotaAlert(usage)) {
    await sendAlert(env, fetchImpl, "quota", "quota threshold reached");
    alerted = true;
    await env.DB.prepare(
      `INSERT INTO quota_usage (metric, window_key, amount, updated_at)
       VALUES ('r2_alert', ?1, 1, ?2)
       ON CONFLICT(metric, window_key) DO UPDATE SET amount = amount + 1, updated_at = ?2`,
    )
      .bind(usage.monthKey, now)
      .run();
  }
  const expiring = await env.DB.prepare(
    "SELECT id FROM social_accounts WHERE token_expires_at IS NOT NULL AND token_expires_at <= ?1",
  )
    .bind(now + 7 * 86_400_000)
    .all<{ id: string }>();
  for (const row of expiring.results) {
    await sendAlert(env, fetchImpl, "token_expiring", `token expiring account ${row.id}`);
    alerted = true;
  }
  const backup = wibParts(now).hour === 0;
  if (backup) await startBackup();
  await finishJob(env.DB, jobId, "ok", now);
  return { backup, alerted };
}

export async function createPublish(env: Env, id: string, params: PublishParams): Promise<void> {
  await env.PUBLISH_WORKFLOW.create({ id, params });
}

export async function startBackupWorkflow(env: Env): Promise<void> {
  await env.BACKUP_WORKFLOW.create({ params: { reason: "hourly" } });
}

export async function backupAndAlert(env: Env, now: number): Promise<{ ok: true; key: string } | { ok: false }> {
  const jobId = crypto.randomUUID();
  await startJob(env.DB, jobId, "backup", now);
  try {
    const stored = await runBackup(env, (url, init) => globalThis.fetch(url, init), now);
    await finishJob(env.DB, jobId, "ok", now);
    return { ok: true, key: stored.key };
  } catch {
    await finishJob(env.DB, jobId, "failed", now);
    try {
      await sendAlert(env, (url, init) => globalThis.fetch(url, init), "backup_failed", "backup failed");
    } catch {
      log("error", "backup_alert_failed", {});
    }
    return { ok: false };
  }
}
