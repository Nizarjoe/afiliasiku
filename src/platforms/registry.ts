export type PlatformMode = "auto" | "manual" | "conditional";

export type PlatformKey =
  | "instagram"
  | "facebook"
  | "threads"
  | "youtube"
  | "telegram"
  | "pinterest"
  | "x"
  | "tiktok"
  | "whatsapp";

export interface PlatformAdapter {
  key: PlatformKey;
  mode: PlatformMode;
  limits(): { captionMax: number };
  manualKit(input: { caption: string; link: string }): { copyText: string } | null;
}

const MAX: Record<PlatformKey, number> = {
  instagram: 2200,
  facebook: 5000,
  threads: 500,
  youtube: 5000,
  telegram: 4096,
  pinterest: 500,
  x: 280,
  tiktok: 2200,
  whatsapp: 1000,
};

export function adapterFor(key: PlatformKey, pinterestEnabled: boolean): PlatformAdapter {
  const mode: PlatformMode =
    key === "x" || key === "whatsapp"
      ? "manual"
      : key === "pinterest"
        ? pinterestEnabled
          ? "auto"
          : "conditional"
        : "auto";
  return {
    key,
    mode,
    limits: () => ({ captionMax: MAX[key] }),
    manualKit: (input) => {
      if (mode === "auto") return null;
      return { copyText: `${input.caption.trim()}\n${input.link.trim()}` };
    },
  };
}

export const AUTO_PLATFORMS: PlatformKey[] = ["instagram", "facebook", "threads", "youtube", "telegram", "tiktok"];
