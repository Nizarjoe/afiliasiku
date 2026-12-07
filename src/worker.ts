import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { app } from "./app";
import { backupAndAlert, createPublish, runHourly, runMinute, startBackupWorkflow } from "./cron";
import { makeDeps } from "./deps";
import { readVars } from "./env";
import { log } from "./log";
import { runFeedStep } from "./feed/ingest";
import { acknowledgeSleep, advancePublish } from "./publish";

export class PublishWorkflow extends WorkflowEntrypoint<Env, PublishParams> {
  async run(event: Readonly<WorkflowEvent<PublishParams>>, step: WorkflowStep): Promise<{ phase: string }> {
    const params = event.payload;
    if (params.runAt > Date.now()) await step.sleepUntil("wait-run", params.runAt);
    for (let i = 0; i < 80; i += 1) {
      const result = await step.do(`advance-${i}`, async () =>
        advancePublish(this.env.DB, params.scheduleId, makeDeps(this.env, params.revision)),
      );
      if (result.action === "sleep") {
        await step.sleep(`sleep-${i}`, result.ms);
        if (result.ack) {
          await step.do(`ack-${i}`, async () => {
            await acknowledgeSleep(this.env.DB, params.scheduleId, params.revision);
            return { ok: true };
          });
        }
        continue;
      }
      if (result.action === "done") return { phase: result.phase };
    }
    return { phase: "failed" };
  }
}

export class FeedWorkflow extends WorkflowEntrypoint<Env, FeedParams> {
  async run(event: Readonly<WorkflowEvent<FeedParams>>, step: WorkflowStep): Promise<{ done: boolean }> {
    for (let i = 0; i < 200; i += 1) {
      const result = await step.do(`feed-${i}`, async () => runFeedStep(this.env, event.payload.importId));
      if (result.done) return { done: true };
    }
    return { done: false };
  }
}

export class BackupWorkflow extends WorkflowEntrypoint<Env, BackupParams> {
  async run(_event: Readonly<WorkflowEvent<BackupParams>>, step: WorkflowStep): Promise<{ ok: boolean }> {
    const result = await step.do("backup", async () => backupAndAlert(this.env, Date.now()));
    return { ok: result.ok };
  }
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      readVars(env);
    } catch {
      return Response.json({ error: "env_invalid" }, { status: 500 });
    }
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return app.fetch(request, env, ctx);
    const legal: Record<string, string> = {
      "/privacy": "/privacy.html",
      "/privacy/": "/privacy.html",
      "/data-deletion": "/data-deletion.html",
      "/data-deletion/": "/data-deletion.html",
    };
    const page = legal[url.pathname];
    if (page) return env.ASSETS.fetch(new Request(new URL(page, request.url), request));
    return env.ASSETS.fetch(request);
  },
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    readVars(env);
    const now = controller.scheduledTime;
    ctx.waitUntil(
      (async () => {
        if (controller.cron === "* * * * *") {
          await runMinute(env, now, (id, params) => createPublish(env, id, params));
          return;
        }
        if (controller.cron === "0 * * * *") {
          await runHourly(env, now, (url, init) => fetch(url, init), () => startBackupWorkflow(env));
        }
      })().catch(() => {
        log("error", "cron_failed", { cron: controller.cron });
      }),
    );
  },
} satisfies ExportedHandler<Env>;

export default worker;
