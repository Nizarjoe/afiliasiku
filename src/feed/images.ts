import { imageHostAllowed } from "./csv";

export const FEED_IMAGE_MAX = 512 * 1024;

export type ImageFetchResult =
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; reason: string };

export async function fetchFeedImage(url: string, fetchImpl: typeof fetch): Promise<ImageFetchResult> {
  if (!imageHostAllowed(url)) return { ok: false, reason: "host_ditolak" };
  let response: Response;
  try {
    response = await fetchImpl(url, { method: "GET", redirect: "manual" });
  } catch {
    return { ok: false, reason: "gagal_unduh" };
  }
  if (response.status >= 300 && response.status < 400) return { ok: false, reason: "redirect_ditolak" };
  if (!response.ok || !response.body) return { ok: false, reason: "status_gagal" };
  const mime = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!mime.startsWith("image/")) return { ok: false, reason: "bukan_gambar" };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > FEED_IMAGE_MAX) {
      await reader.cancel();
      return { ok: false, reason: "gambar_terlalu_besar" };
    }
    chunks.push(next.value);
  }
  if (total === 0) return { ok: false, reason: "gambar_kosong" };
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes, mime };
}
