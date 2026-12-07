import { z } from "zod";
import { decryptBytes, keysFromEnv } from "./crypto";
import { log } from "./log";
import { sendAlert } from "./monitor";
import { finishMedia, presignGetForKey } from "./media";
import {
  classifyTelegram,
  sendTelegramMultipart,
  sendTelegramUrl,
  TELEGRAM_MULTIPART_MAX,
} from "./telegram";
import { applyPhase1Gate } from "./phase1";
import { inboxInitBody, planTikTokChunks, TIKTOK_PRODUCT_MAX, tiktokContentRange } from "./platforms/tiktok";
import {
  initYouTubeSession,
  probeYouTube,
  putYouTubeChunk,
  parseYouTubeDone,
  refreshYouTubeToken,
  YT_CHUNK,
  YT_MAX,
} from "./youtube";
import type { FetchLike } from "./telegram";

export class Crash extends Error {
  readonly at: string;
  constructor(at: string) {
    super("crash");
    this.name = "Crash";
    this.at = at;
  }
}

export type Hook = (point: string) => void;

export type AdvanceResult =
  | { action: "continue" }
  | { action: "sleep"; ms: number; ack: boolean }
  | { action: "done"; phase: string };

type PlanOp =
  | { kind: "idempotent"; name: string; call: string }
  | { kind: "once"; name: string; call: string; save: "containerId" | "publishId" | "messageId" }
  | { kind: "sleep"; name: string; ms: number }
  | { kind: "poll"; name: string; call: string; max: number; sleepMs: number }
  | { kind: "terminal"; phase: "published" | "needs_verification" | "manual_kit" };

export const PLANS: Record<string, PlanOp[]> = {
  instagram: [
    { kind: "idempotent", name: "limit", call: "ig.limit" },
    { kind: "once", name: "container", call: "ig.container", save: "containerId" },
    { kind: "sleep", name: "wait_container", ms: 60_000 },
    { kind: "poll", name: "status", call: "ig.status", max: 5, sleepMs: 60_000 },
    { kind: "once", name: "publish", call: "ig.publish", save: "publishId" },
    { kind: "terminal", phase: "published" },
  ],
  threads: [
    { kind: "once", name: "container", call: "th.container", save: "containerId" },
    { kind: "sleep", name: "wait_container", ms: 30_000 },
    { kind: "poll", name: "status", call: "th.status", max: 5, sleepMs: 30_000 },
    { kind: "once", name: "publish", call: "th.publish", save: "publishId" },
    { kind: "terminal", phase: "published" },
  ],
  facebook_photo: [
    { kind: "once", name: "photo", call: "fb.photo", save: "publishId" },
    { kind: "terminal", phase: "published" },
  ],
  facebook_video: [
    { kind: "once", name: "video", call: "fb.video", save: "publishId" },
    { kind: "terminal", phase: "needs_verification" },
  ],
  telegram: [
    { kind: "once", name: "send", call: "tg.send", save: "messageId" },
    { kind: "terminal", phase: "needs_verification" },
  ],
};

const cursorSchema = z.object({
  containerId: z.string().optional(),
  publishId: z.string().optional(),
  messageId: z.string().optional(),
  sessionUri: z.string().optional(),
  uploadOffset: z.number().int().nonnegative().optional(),
  totalBytes: z.number().int().nonnegative().optional(),
  pollAttempts: z.number().int().nonnegative().optional(),
  uncertain: z.boolean().optional(),
  reason: z.string().optional(),
  videoId: z.string().optional(),
  uploadUrl: z.string().optional(),
  chunkSize: z.number().int().positive().optional(),
});

export type Cursor = z.infer<typeof cursorSchema>;

export type ScheduleRow = {
  id: string;
  revision: number;
  platform: string;
  publish_phase: string;
  publish_cursor: string | null;
  caption: string;
  media_id: string | null;
  external_id: string;
  token_ciphertext: string | null;
  token_key_id: string | null;
  r2_key: string | null;
  mime: string | null;
  size_bytes: number | null;
  status: string;
};

export type EngineDeps = {
  env: Env;
  fetch: FetchLike;
  now: number;
  onCall?: (name: string) => void;
  chunkSize?: number;
  revision?: number;
  pinterestEnabled?: boolean;
  rangeGet?: (key: string, offset: number, length: number) => Promise<ReadableStream<Uint8Array> | null>;
  openObject?: (key: string) => Promise<ReadableStream<Uint8Array> | null>;
};

const limitSchema = z.object({
  data: z.array(z.object({
    quota_usage: z.number(),
    config: z.object({ quota_total: z.number() }),
  })).min(1),
});

const idSchema = z.object({ id: z.string().min(1) });
const statusSchema = z.object({ status_code: z.enum(["FINISHED", "IN_PROGRESS", "ERROR"]) });

function parseCursor(raw: string | null): Cursor {
  if (!raw) return {};
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function statusFor(phase: string): string {
  if (
    phase === "published" ||
    phase === "needs_verification" ||
    phase === "manual_kit" ||
    phase === "failed" ||
    phase === "rejected"
  ) {
    return phase;
  }
  return "claimed";
}

async function load(db: D1Database, id: string): Promise<ScheduleRow | null> {
  return db
    .prepare(
      `SELECT s.id, s.revision, s.platform, s.publish_phase, s.publish_cursor, s.caption, s.media_id, s.status,
              a.external_id, a.token_ciphertext, a.token_key_id, m.r2_key, m.mime, m.size_bytes
       FROM schedules s
       JOIN social_accounts a ON a.id = s.social_account_id
       LEFT JOIN media m ON m.id = s.media_id
       WHERE s.id = ?1`,
    )
    .bind(id)
    .first<ScheduleRow>();
}

async function cas(
  db: D1Database,
  row: ScheduleRow,
  phase: string,
  patch: Partial<Cursor>,
): Promise<boolean> {
  const cursor = { ...parseCursor(row.publish_cursor), ...patch };
  const json = JSON.stringify(cursor);
  const status = statusFor(phase);
  const result = await db
    .prepare(
      `UPDATE schedules
       SET publish_phase = ?1, publish_cursor = ?2, status = ?3
       WHERE id = ?4 AND revision = ?5 AND publish_phase = ?6`,
    )
    .bind(phase, json, status, row.id, row.revision, row.publish_phase)
    .run();
  if ((result.meta.changes ?? 0) !== 1) return false;
  row.publish_phase = phase;
  row.publish_cursor = json;
  row.status = status;
  return true;
}

export function planKey(platform: string, mime: string | null): string {
  if (platform === "facebook") return mime?.startsWith("video/") ? "facebook_video" : "facebook_photo";
  if (platform in PLANS) return platform;
  return "manual";
}

function graph(path: string): string {
  return `https://graph.facebook.com/v21.0/${path}`;
}

async function perform(
  call: string,
  row: ScheduleRow,
  deps: EngineDeps,
  cursor: Cursor,
): Promise<Record<string, string>> {
  deps.onCall?.(call);
  const fetchImpl = deps.fetch;
  if (call === "ig.limit") {
    const response = await fetchImpl(
      `${graph(`${row.external_id}/content_publishing_limit`)}`,
    );
    const body = limitSchema.parse(await response.json());
    const item = body.data[0];
    if (!item || item.quota_usage >= item.config.quota_total) return { blocked: "ig_quota" };
    return { ok: "1" };
  }
  if (call === "ig.container" || call === "th.container" || call === "fb.photo" || call === "fb.video") {
    if (!row.r2_key) return { blocked: "media_missing" };
    const signed = await presignGetForKey(deps.env, row.r2_key, deps.now);
    if (!signed.ok) return { blocked: "r2_quota" };
    const host = call.startsWith("th.") ? "https://graph.threads.net/v1.0" : "https://graph.facebook.com/v21.0";
    const isVideo = row.mime === "video/mp4";
    let path = `${row.external_id}/media`;
    let payload: Record<string, string> = { caption: row.caption };
    if (call === "ig.container") {
      payload = isVideo
        ? { video_url: signed.url, media_type: "REELS", caption: row.caption }
        : { image_url: signed.url, caption: row.caption };
    } else if (call === "th.container") {
      payload = isVideo
        ? { video_url: signed.url, media_type: "VIDEO", text: row.caption }
        : { image_url: signed.url, media_type: "IMAGE", text: row.caption };
    } else if (call === "fb.photo") {
      path = `${row.external_id}/photos`;
      payload = { url: signed.url, caption: row.caption };
    } else {
      path = `${row.external_id}/videos`;
      payload = { file_url: signed.url, description: row.caption };
    }
    const response = await fetchImpl(`${host}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = idSchema.parse(await response.json());
    if (call === "ig.container" || call === "th.container") return { containerId: body.id };
    return { publishId: body.id };
  }
  if (call === "ig.status" || call === "th.status") {
    const host = call.startsWith("th.") ? "https://graph.threads.net/v1.0" : "https://graph.facebook.com/v21.0";
    const response = await fetchImpl(`${host}/${cursor.containerId ?? ""}?fields=status_code`);
    const body = statusSchema.parse(await response.json());
    return { ready: body.status_code === "FINISHED" ? "1" : "0", code: body.status_code };
  }
  if (call === "ig.publish" || call === "th.publish") {
    const host = call.startsWith("th.") ? "https://graph.threads.net/v1.0" : "https://graph.facebook.com/v21.0";
    const response = await fetchImpl(`${host}/${row.external_id}/media_publish`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        call === "th.publish"
          ? { creation_id: cursor.containerId ?? "" }
          : { creation_id: cursor.containerId ?? "" },
      ),
    });
    const body = idSchema.parse(await response.json());
    return { publishId: body.id };
  }
  if (call === "tg.send") {
    return sendTelegram(row, deps);
  }
  throw new Error("unknown_call");
}

async function sendTelegram(row: ScheduleRow, deps: EngineDeps): Promise<Record<string, string>> {
  const size = row.size_bytes ?? 0;
  const mime = row.mime ?? "application/octet-stream";
  const kind = classifyTelegram(size);
  if (kind === "manual") return { blocked: "manual" };
  if (!row.r2_key) return { blocked: "media_missing" };
  if (kind === "url") {
    const signed = await presignGetForKey(deps.env, row.r2_key, deps.now);
    if (!signed.ok) return { blocked: "r2_quota" };
    const messageId = await sendTelegramUrl({
      token: deps.env.TELEGRAM_BOT_TOKEN,
      chatId: row.external_id,
      mime,
      fileUrl: signed.url,
      fetchImpl: deps.fetch,
    });
    return { messageId };
  }
  const stream = deps.openObject
    ? await deps.openObject(row.r2_key)
    : (await deps.env.MEDIA.get(row.r2_key))?.body ?? null;
  if (!stream) return { blocked: "media_missing" };
  const sent = await sendTelegramMultipart({
    token: deps.env.TELEGRAM_BOT_TOKEN,
    chatId: row.external_id,
    mime,
    filename: mime.startsWith("image/") ? "photo.jpg" : "video.mp4",
    size,
    stream,
    fetchImpl: deps.fetch,
  });
  return { messageId: sent.messageId };
}

async function closeMedia(row: ScheduleRow, deps: EngineDeps, phase: string): Promise<void> {
  const mode = phase === "published" ? "delete" : "retain";
  await finishMedia(deps.env, row.media_id, mode, deps.now);
  if (phase === "needs_verification" || phase === "manual_kit" || phase === "failed") {
    log("info", "publish_alert", { scheduleId: row.id, phase });
    try {
      await sendAlert(deps.env, deps.fetch, phase, `${phase} schedule ${row.id}`);
    } catch (error) {
      if (error instanceof Crash) throw error;
      log("error", "alert_failed", { scheduleId: row.id, phase });
    }
  }
}

export async function acknowledgeSleep(db: D1Database, scheduleId: string, revision?: number): Promise<void> {
  const row = await load(db, scheduleId);
  if (!row) return;
  if (revision !== undefined && row.revision !== revision) return;
  const plan = PLANS[planKey(row.platform, row.mime)];
  if (!plan) return;
  const index = nextIndex(plan, row.publish_phase);
  if (index === "ambiguous" || index === "done") return;
  const op = plan[index];
  if (!op || op.kind !== "sleep") return;
  await cas(db, row, `after:${op.name}`, {});
}

function nextIndex(plan: PlanOp[], phase: string): number | "ambiguous" | "done" {
  if (phase === "published" || phase === "needs_verification" || phase === "manual_kit" || phase === "failed") {
    return "done";
  }
  if (phase === "start") return 0;
  if (phase.startsWith("intent:")) return "ambiguous";
  if (phase.startsWith("after:")) {
    const name = phase.slice("after:".length);
    const index = plan.findIndex((op) => ("name" in op ? op.name === name : false));
    if (index < 0) return "done";
    return index + 1;
  }
  return 0;
}

async function failClosed(
  db: D1Database,
  row: ScheduleRow,
  deps: EngineDeps,
  phase: "needs_verification" | "manual_kit" | "failed",
  reason: string,
  hook: Hook,
): Promise<AdvanceResult> {
  await cas(db, row, phase, { reason });
  hook(`saved:${phase}`);
  await closeMedia(row, deps, phase);
  return { action: "done", phase };
}

export async function advancePublish(
  db: D1Database,
  scheduleId: string,
  deps: EngineDeps,
  hook: Hook = () => {},
): Promise<AdvanceResult> {
  const row = await load(db, scheduleId);
  if (!row) return { action: "done", phase: "failed" };
  if (deps.revision !== undefined && row.revision !== deps.revision) {
    return { action: "done", phase: "stale" };
  }
  if (statusFor(row.publish_phase) !== "claimed" && row.publish_phase !== "start") {
    return { action: "done", phase: row.publish_phase };
  }
  if (row.platform === "youtube") return advanceYouTube(db, row, deps, hook);
  if (row.platform === "tiktok") return advanceTikTok(db, row, deps, hook);
  if (row.platform === "pinterest") return advancePinterest(db, row, deps, hook);
  const key = planKey(row.platform, row.mime);
  if (key === "manual") return failClosed(db, row, deps, "manual_kit", "manual_platform", hook);
  if (key === "telegram" && (row.size_bytes ?? 0) > TELEGRAM_MULTIPART_MAX) {
    return failClosed(db, row, deps, "manual_kit", "telegram_over_50mib", hook);
  }
  const plan = PLANS[key];
  if (!plan) return failClosed(db, row, deps, "manual_kit", "no_plan", hook);
  return advancePlan(db, row, plan, deps, hook);
}

async function advancePlan(
  db: D1Database,
  row: ScheduleRow,
  plan: PlanOp[],
  deps: EngineDeps,
  hook: Hook,
): Promise<AdvanceResult> {
  const index = nextIndex(plan, row.publish_phase);
  if (index === "done") return { action: "done", phase: row.publish_phase };
  if (index === "ambiguous") {
    return failClosed(db, row, deps, "needs_verification", "outcome_unknown", hook);
  }
  const op = plan[index];
  if (!op) return { action: "done", phase: row.publish_phase };
  if (op.kind === "terminal") {
    await cas(db, row, op.phase, {});
    hook(`saved:${op.phase}`);
    await closeMedia(row, deps, op.phase);
    return { action: "done", phase: op.phase };
  }
  if (op.kind === "sleep") {
    return { action: "sleep", ms: op.ms, ack: true };
  }
  if (op.kind === "once") {
    const armed = await cas(db, row, `intent:${op.name}`, {});
    if (!armed) return { action: "done", phase: "stale" };
    hook(`intent:${op.name}`);
    let result: Record<string, string>;
    try {
      result = await perform(op.call, row, deps, parseCursor(row.publish_cursor));
    } catch (error) {
      if (error instanceof Crash) throw error;
      log("error", "platform_call_failed", { call: op.call, scheduleId: row.id });
      return failClosed(db, row, deps, "needs_verification", "call_failed", hook);
    }
    hook(`response:${op.name}`);
    if (result.blocked === "r2_quota" || result.blocked === "manual") {
      return failClosed(db, row, deps, "manual_kit", result.blocked, hook);
    }
    if (result.blocked) return failClosed(db, row, deps, "failed", result.blocked, hook);
    const savedValue = result[op.save];
    if (!savedValue) return failClosed(db, row, deps, "needs_verification", "missing_id", hook);
    await cas(db, row, `after:${op.name}`, { [op.save]: savedValue });
    hook(`saved:${op.name}`);
    return { action: "continue" };
  }
  let result: Record<string, string>;
  try {
    result = await perform(op.call, row, deps, parseCursor(row.publish_cursor));
  } catch (error) {
    if (error instanceof Crash) throw error;
    log("error", "platform_call_failed", { call: op.call, scheduleId: row.id });
    return failClosed(db, row, deps, "needs_verification", "call_failed", hook);
  }
  hook(`response:${op.name}`);
  if (result.blocked) return failClosed(db, row, deps, "failed", result.blocked, hook);
  if (op.kind === "poll") {
    if (result.ready === "1") {
      await cas(db, row, `after:${op.name}`, { pollAttempts: 0 });
      hook(`saved:${op.name}`);
      return { action: "continue" };
    }
    if (result.code === "ERROR") {
      return failClosed(db, row, deps, "needs_verification", "status_error", hook);
    }
    const attempts = (parseCursor(row.publish_cursor).pollAttempts ?? 0) + 1;
    if (attempts >= op.max) {
      return failClosed(db, row, deps, "needs_verification", "status_timeout", hook);
    }
    await cas(db, row, row.publish_phase, { pollAttempts: attempts });
    return { action: "sleep", ms: op.sleepMs, ack: false };
  }
  await cas(db, row, `after:${op.name}`, {});
  hook(`saved:${op.name}`);
  return { action: "continue" };
}

async function tokenPlain(row: ScheduleRow, env: Env): Promise<string> {
  if (!row.token_ciphertext || !row.token_key_id) throw new Error("token_missing");
  const plain = await decryptBytes(keysFromEnv(env), base64ToBytesSafe(row.token_ciphertext));
  return new TextDecoder().decode(plain);
}

function base64ToBytesSafe(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function advanceYouTube(
  db: D1Database,
  row: ScheduleRow,
  deps: EngineDeps,
  hook: Hook,
): Promise<AdvanceResult> {
  const total = row.size_bytes ?? 0;
  if (total > YT_MAX) return failClosed(db, row, deps, "manual_kit", "youtube_over_200mib", hook);
  const cursor = parseCursor(row.publish_cursor);
  if (row.publish_phase === "intent:init") {
    return failClosed(db, row, deps, "needs_verification", "init_ambiguous", hook);
  }
  if (row.publish_phase === "start") {
    const armed = await cas(db, row, "intent:init", { totalBytes: total, uploadOffset: 0 });
    if (!armed) return { action: "done", phase: "stale" };
    hook("intent:init");
    try {
      deps.onCall?.("yt.token");
      const refresh = await tokenPlain(row, deps.env);
      const access = await refreshYouTubeToken(deps.fetch, refresh);
      deps.onCall?.("yt.init");
      const sessionUri = await initYouTubeSession({
        fetchImpl: deps.fetch,
        accessToken: access,
        total,
        mime: row.mime ?? "video/mp4",
        title: row.caption.slice(0, 100),
      });
      hook("response:init");
      await cas(db, row, "after:init", { sessionUri, uploadOffset: 0, totalBytes: total, uncertain: false });
      hook("saved:init");
      return { action: "continue" };
    } catch (error) {
      if (error instanceof Crash) throw error;
      log("error", "youtube_init_failed", { scheduleId: row.id });
      return failClosed(db, row, deps, "needs_verification", "init_failed", hook);
    }
  }
  if (!cursor.sessionUri) {
    return failClosed(db, row, deps, "needs_verification", "session_missing", hook);
  }
  if (cursor.uncertain) {
    deps.onCall?.("yt.probe");
    let probed: { offset: number; videoId?: string };
    try {
      probed = await probeYouTube({
        fetchImpl: deps.fetch,
        sessionUri: cursor.sessionUri,
        total,
      });
    } catch (error) {
      if (error instanceof Crash) throw error;
      return failClosed(db, row, deps, "needs_verification", "probe_failed", hook);
    }
    hook("response:probe");
    if (probed.videoId || probed.offset >= total) {
      await cas(db, row, "published", {
        uncertain: false,
        uploadOffset: total,
        videoId: probed.videoId,
        sessionUri: cursor.sessionUri,
      });
      hook("saved:probe");
      await closeMedia(row, deps, "published");
      return { action: "done", phase: "published" };
    }
    await cas(db, row, "uploading", { uncertain: false, uploadOffset: probed.offset, sessionUri: cursor.sessionUri });
    hook("saved:probe");
    return { action: "continue" };
  }
  const offset = cursor.uploadOffset ?? 0;
  if (offset >= total) {
    await cas(db, row, "published", { videoId: cursor.videoId, uploadOffset: total });
    await closeMedia(row, deps, "published");
    return { action: "done", phase: "published" };
  }
  const chunkSize = Math.min(deps.chunkSize ?? YT_CHUNK, YT_CHUNK);
  const length = Math.min(chunkSize, total - offset);
  await cas(db, row, row.publish_phase === "start" ? "uploading" : row.publish_phase, {
    uncertain: true,
    uploadOffset: offset,
    sessionUri: cursor.sessionUri,
  });
  hook("intent:chunk");
  if (!row.r2_key) return failClosed(db, row, deps, "failed", "media_missing", hook);
  const stream = deps.rangeGet
    ? await deps.rangeGet(row.r2_key, offset, length)
    : (await deps.env.MEDIA.get(row.r2_key, { range: { offset, length } }))?.body ?? null;
  if (!stream) return failClosed(db, row, deps, "failed", "media_missing", hook);
  deps.onCall?.("yt.put");
  let response: Response;
  try {
    response = await putYouTubeChunk({
      fetchImpl: deps.fetch,
      sessionUri: cursor.sessionUri,
      stream,
      offset,
      length,
      total,
    });
  } catch (error) {
    if (error instanceof Crash) throw error;
    return failClosed(db, row, deps, "needs_verification", "put_failed", hook);
  }
  hook("response:chunk");
  if (response.status === 308) {
    await cas(db, row, "uploading", {
      uncertain: false,
      uploadOffset: offset + length,
      sessionUri: cursor.sessionUri,
    });
    hook("saved:chunk");
    return { action: "continue" };
  }
  if (response.status === 200 || response.status === 201) {
    const videoId = parseYouTubeDone(await response.json());
    await cas(db, row, "published", { uncertain: false, uploadOffset: total, videoId, sessionUri: cursor.sessionUri });
    hook("saved:chunk");
    await closeMedia(row, deps, "published");
    return { action: "done", phase: "published" };
  }
  return failClosed(db, row, deps, "needs_verification", "youtube_status", hook);
}

function accessFromStored(plain: string): string {
  if (!plain.startsWith("{")) return plain;
  const parsed = z.object({ accessToken: z.string().min(1) }).safeParse(JSON.parse(plain));
  if (!parsed.success) throw new Error("token_shape");
  return parsed.data.accessToken;
}

async function advanceTikTok(
  db: D1Database,
  row: ScheduleRow,
  deps: EngineDeps,
  hook: Hook,
): Promise<AdvanceResult> {
  const total = row.size_bytes ?? 0;
  if (!(row.mime ?? "").startsWith("video/")) return failClosed(db, row, deps, "manual_kit", "tiktok_needs_video", hook);
  if (total > TIKTOK_PRODUCT_MAX) return failClosed(db, row, deps, "manual_kit", "tiktok_over_200mib", hook);
  const planned = planTikTokChunks(total);
  if (!planned.ok) return failClosed(db, row, deps, "manual_kit", planned.reason, hook);
  const cursor = parseCursor(row.publish_cursor);
  if (row.publish_phase === "intent:init" || row.publish_phase === "intent:chunk") {
    return failClosed(db, row, deps, "needs_verification", "tiktok_ambiguous", hook);
  }
  if (row.publish_phase === "start") {
    const armed = await cas(db, row, "intent:init", { totalBytes: total, uploadOffset: 0, chunkSize: planned.chunkSize });
    if (!armed) return { action: "done", phase: "stale" };
    hook("intent:init");
    try {
      const access = accessFromStored(await tokenPlain(row, deps.env));
      deps.onCall?.("tt.init");
      const response = await deps.fetch("https://open.tiktokapis.com/v2/post/publish/inbox/video/init/", {
        method: "POST",
        headers: {
          authorization: `Bearer ${access}`,
          "content-type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify(inboxInitBody(planned, total)),
      });
      const body = z.object({
        data: z.object({ publish_id: z.string().min(1), upload_url: z.url() }),
        error: z.object({ code: z.string(), message: z.string() }).optional(),
      }).safeParse(await response.json());
      if (!response.ok || !body.success || (body.data.error && body.data.error.code !== "ok")) {
        return failClosed(db, row, deps, "needs_verification", "tiktok_init", hook);
      }
      await cas(db, row, "after:init", {
        uploadUrl: body.data.data.upload_url,
        publishId: body.data.data.publish_id,
        uploadOffset: 0,
        totalBytes: total,
        chunkSize: planned.chunkSize,
        uncertain: false,
      });
      hook("saved:init");
      return { action: "continue" };
    } catch (error) {
      if (error instanceof Crash) throw error;
      return failClosed(db, row, deps, "needs_verification", "tiktok_init", hook);
    }
  }
  const offset = cursor.uploadOffset ?? 0;
  if (!cursor.uploadUrl) return failClosed(db, row, deps, "needs_verification", "upload_missing", hook);
  if (offset >= total) {
    await cas(db, row, "needs_verification", { reason: "tiktok_inbox", uploadUrl: cursor.uploadUrl });
    await closeMedia(row, deps, "needs_verification");
    return { action: "done", phase: "needs_verification" };
  }
  const length = Math.min(cursor.chunkSize ?? planned.chunkSize, total - offset);
  const armed = await cas(db, row, "intent:chunk", { uncertain: true, uploadOffset: offset, uploadUrl: cursor.uploadUrl });
  if (!armed) return { action: "done", phase: "stale" };
  hook("intent:chunk");
  const stream = deps.rangeGet
    ? await deps.rangeGet(row.r2_key ?? "", offset, length)
    : (row.r2_key ? (await deps.env.MEDIA.get(row.r2_key, { range: { offset, length } }))?.body ?? null : null);
  if (!stream) return failClosed(db, row, deps, "failed", "media_missing", hook);
  deps.onCall?.("tt.put");
  let response: Response;
  try {
    response = await deps.fetch(cursor.uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": row.mime ?? "video/mp4",
        "content-length": String(length),
        "content-range": tiktokContentRange(offset, length, total),
      },
      body: stream,
    });
  } catch (error) {
    if (error instanceof Crash) throw error;
    return failClosed(db, row, deps, "needs_verification", "tiktok_put", hook);
  }
  if (response.status !== 200 && response.status !== 201 && response.status !== 206) {
    return failClosed(db, row, deps, "needs_verification", "tiktok_status", hook);
  }
  const next = offset + length;
  if (next >= total) {
    await cas(db, row, "needs_verification", {
      uncertain: false,
      uploadOffset: total,
      uploadUrl: cursor.uploadUrl,
      reason: "tiktok_inbox",
    });
    hook("saved:chunk");
    await closeMedia(row, deps, "needs_verification");
    return { action: "done", phase: "needs_verification" };
  }
  await cas(db, row, "uploading", { uncertain: false, uploadOffset: next, uploadUrl: cursor.uploadUrl, chunkSize: planned.chunkSize });
  hook("saved:chunk");
  return { action: "continue" };
}

async function advancePinterest(
  db: D1Database,
  row: ScheduleRow,
  deps: EngineDeps,
  hook: Hook,
): Promise<AdvanceResult> {
  const enabled = deps.pinterestEnabled ?? deps.env.PINTEREST_ENABLED === "true";
  if (!enabled) return failClosed(db, row, deps, "manual_kit", "pinterest_disabled", hook);
  if (row.publish_phase === "intent:pin") return failClosed(db, row, deps, "needs_verification", "pin_ambiguous", hook);
  if (row.publish_phase !== "start") return { action: "done", phase: row.publish_phase };
  if (!(row.mime ?? "").startsWith("image/")) return failClosed(db, row, deps, "manual_kit", "pinterest_needs_image", hook);
  const armed = await cas(db, row, "intent:pin", {});
  if (!armed) return { action: "done", phase: "stale" };
  hook("intent:pin");
  try {
    const link = await db.prepare(
      `SELECT l.link FROM schedules s
       LEFT JOIN affiliate_links l ON l.product_id = s.product_id AND l.platform = 'pinterest'
       WHERE s.id = ?1`,
    ).bind(row.id).first<{ link: string | null }>();
    if (!link?.link || !row.r2_key) return failClosed(db, row, deps, "manual_kit", "pin_incomplete", hook);
    const signed = await presignGetForKey(deps.env, row.r2_key, deps.now);
    if (!signed.ok) return failClosed(db, row, deps, "manual_kit", signed.reason, hook);
    const access = accessFromStored(await tokenPlain(row, deps.env));
    deps.onCall?.("pin.create");
    const response = await deps.fetch("https://api.pinterest.com/v5/pins", {
      method: "POST",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
      body: JSON.stringify({
        board_id: row.external_id,
        description: row.caption.slice(0, 500),
        link: link.link,
        media_source: { source_type: "image_url", url: signed.url },
      }),
    });
    const body = z.object({ id: z.string().min(1) }).safeParse(await response.json());
    if (!response.ok || !body.success) return failClosed(db, row, deps, "needs_verification", "pin_rejected", hook);
    await cas(db, row, "published", { publishId: body.data.id });
    hook("saved:pin");
    await closeMedia(row, deps, "published");
    return { action: "done", phase: "published" };
  } catch (error) {
    if (error instanceof Crash) throw error;
    return failClosed(db, row, deps, "needs_verification", "pin_failed", hook);
  }
}

export async function claimDue(
  db: D1Database,
  now: number,
): Promise<{ rows: Array<{ id: string; revision: number; run_at: number; platform: string }>; rowsRead: number; rowsWritten: number }> {
  const leaseUntil = now + 900_000;
  const runUntil = now + 600_000;
  const gated = await applyPhase1Gate(db, now);
  const result = await db
    .prepare(
      `UPDATE schedules
       SET status = 'claimed', lease_until = ?1, revision = revision + 1
       WHERE id IN (
         SELECT id FROM schedules
         WHERE run_at <= ?2
           AND publish_phase NOT IN ('published', 'needs_verification', 'manual_kit', 'failed', 'rejected')
           AND (
             status = 'queued'
             OR (status = 'claimed' AND lease_until IS NOT NULL AND lease_until < ?3)
           )
         ORDER BY run_at
         LIMIT 20
       )
       RETURNING id, revision, run_at, platform`,
    )
    .bind(leaseUntil, runUntil, now)
    .all<{ id: string; revision: number; run_at: number; platform: string }>();
  return {
    rows: result.results,
    rowsRead: gated.rowsRead + (result.meta.rows_read ?? 0),
    rowsWritten: gated.rowsWritten + (result.meta.rows_written ?? 0),
  };
}

export function workflowInstanceId(row: { id: string; revision: number; platform: string }): string {
  return `sch-${row.id}-r${row.revision}-${row.platform}`;
}

export function isAlreadyExists(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const text = `${error.name} ${error.message}`.toLowerCase();
  return text.includes("already") || text.includes("exist") || text.includes("duplicate");
}
