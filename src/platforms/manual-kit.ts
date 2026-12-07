export type ManualKit = { copyText: string; usesApi: false };

const MANUAL = new Set(["x", "whatsapp"]);

export function isManualPlatform(platform: string): boolean {
  return MANUAL.has(platform);
}

export function manualKit(platform: string, caption: string, link: string): ManualKit | { ok: false; reason: string } {
  if (!isManualPlatform(platform)) return { ok: false, reason: "bukan platform manual" };
  const text = caption.trim();
  const href = link.trim();
  if (!text || !href) return { ok: false, reason: "caption dan tautan wajib" };
  return { copyText: `${text}\n${href}`, usesApi: false };
}
