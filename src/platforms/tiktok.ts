export const TIKTOK_MIN_CHUNK = 5_000_000;
export const TIKTOK_MAX_CHUNK = 64_000_000;
export const TIKTOK_MAX_BYTES = 4_000_000_000;
export const TIKTOK_PRODUCT_MAX = 200 * 1024 * 1024;
export const TIKTOK_PREFERRED_CHUNK = 10_000_000;

export type TikTokChunk = { offset: number; length: number };

export type TikTokPlan = {
  ok: true;
  chunkSize: number;
  totalChunkCount: number;
  chunks: TikTokChunk[];
};

export function planTikTokChunks(videoSize: number, preferred = TIKTOK_PREFERRED_CHUNK): TikTokPlan | { ok: false; reason: string } {
  if (!Number.isInteger(videoSize) || videoSize <= 0) return { ok: false, reason: "size" };
  if (videoSize > TIKTOK_MAX_BYTES) return { ok: false, reason: "too_large" };
  if (videoSize <= TIKTOK_MAX_CHUNK && (videoSize < TIKTOK_MIN_CHUNK || videoSize <= preferred)) {
    return { ok: true, chunkSize: videoSize, totalChunkCount: 1, chunks: [{ offset: 0, length: videoSize }] };
  }
  let chunkSize = Math.min(TIKTOK_MAX_CHUNK, Math.max(TIKTOK_MIN_CHUNK, preferred));
  let count = Math.ceil(videoSize / chunkSize);
  if (count > 1000) {
    chunkSize = Math.ceil(videoSize / 1000);
    if (chunkSize > TIKTOK_MAX_CHUNK) return { ok: false, reason: "too_many_chunks" };
    count = Math.ceil(videoSize / chunkSize);
  }
  const chunks: TikTokChunk[] = [];
  for (let index = 0; index < count; index += 1) {
    const offset = index * chunkSize;
    chunks.push({ offset, length: Math.min(chunkSize, videoSize - offset) });
  }
  return { ok: true, chunkSize, totalChunkCount: chunks.length, chunks };
}

export function tiktokContentRange(offset: number, length: number, total: number): string {
  const end = offset + length - 1;
  return `bytes ${offset}-${end}/${total}`;
}

export function inboxInitBody(plan: TikTokPlan, videoSize: number): {
  source_info: { source: "FILE_UPLOAD"; video_size: number; chunk_size: number; total_chunk_count: number };
} {
  return {
    source_info: {
      source: "FILE_UPLOAD",
      video_size: videoSize,
      chunk_size: plan.chunkSize,
      total_chunk_count: plan.totalChunkCount,
    },
  };
}
