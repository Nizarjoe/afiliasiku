import { z } from "zod";
import type { FetchLike } from "./telegram";

export const YT_CHUNK = 8 * 1024 * 1024;
export const YT_MAX = 200 * 1024 * 1024;

export type ChunkPlan = { offset: number; length: number };

export function planChunks(total: number, chunkSize = YT_CHUNK): ChunkPlan[] {
  if (total < 0) throw new Error("size");
  const chunks: ChunkPlan[] = [];
  for (let offset = 0; offset < total; offset += chunkSize) {
    chunks.push({ offset, length: Math.min(chunkSize, total - offset) });
  }
  if (total === 0) chunks.push({ offset: 0, length: 0 });
  return chunks;
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
});

const videoSchema = z.object({
  id: z.string().min(1),
});

export async function refreshYouTubeToken(fetchImpl: FetchLike, refreshToken: string): Promise<string> {
  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  const body = tokenSchema.parse(await response.json());
  return body.access_token;
}

export async function initYouTubeSession(opts: {
  fetchImpl: FetchLike;
  accessToken: string;
  total: number;
  mime: string;
  title: string;
}): Promise<string> {
  const response = await opts.fetchImpl(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${opts.accessToken}`,
        "content-type": "application/json",
        "x-upload-content-length": String(opts.total),
        "x-upload-content-type": opts.mime,
      },
      body: JSON.stringify({
        snippet: { title: opts.title },
        status: { privacyStatus: "private" },
      }),
    },
  );
  const location = response.headers.get("location");
  if (!location) throw new Error("youtube_session_missing");
  z.url().parse(location);
  return location;
}

export function contentRange(offset: number, length: number, total: number): string {
  if (length === 0) return `bytes */${total}`;
  return `bytes ${offset}-${offset + length - 1}/${total}`;
}

export function nextOffsetFromProbe(rangeHeader: string | null, total: number): number {
  if (!rangeHeader) return 0;
  const match = /bytes=(\d+)-(\d+)/.exec(rangeHeader);
  if (!match) return 0;
  const end = Number(match[2]);
  if (!Number.isFinite(end)) return 0;
  return Math.min(total, end + 1);
}

export async function probeYouTube(opts: {
  fetchImpl: FetchLike;
  sessionUri: string;
  total: number;
}): Promise<{ offset: number; videoId?: string }> {
  const response = await opts.fetchImpl(opts.sessionUri, {
    method: "PUT",
    headers: {
      "content-length": "0",
      "content-range": contentRange(0, 0, opts.total),
    },
  });
  if (response.status !== 308 && response.status !== 200 && response.status !== 201) {
    throw new Error("youtube_probe");
  }
  if (response.status === 200 || response.status === 201) {
    return { offset: opts.total, videoId: parseYouTubeDone(await response.json()) };
  }
  return { offset: nextOffsetFromProbe(response.headers.get("range"), opts.total) };
}

export async function putYouTubeChunk(opts: {
  fetchImpl: FetchLike;
  sessionUri: string;
  stream: ReadableStream<Uint8Array>;
  offset: number;
  length: number;
  total: number;
}): Promise<Response> {
  return opts.fetchImpl(opts.sessionUri, {
    method: "PUT",
    headers: {
      "content-length": String(opts.length),
      "content-range": contentRange(opts.offset, opts.length, opts.total),
    },
    body: opts.stream,
  });
}

export function parseYouTubeDone(body: unknown): string {
  return videoSchema.parse(body).id;
}
