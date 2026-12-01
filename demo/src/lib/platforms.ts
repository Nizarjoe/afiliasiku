export const PLATFORM_KEYS = [
  'instagram',
  'facebook',
  'threads',
  'youtube',
  'telegram',
  'pinterest',
  'x',
  'tiktok',
  'whatsapp',
] as const;

export type PlatformKey = (typeof PLATFORM_KEYS)[number];

export type PlatformMode = 'auto' | 'manual' | 'conditional';

export type Platform = {
  key: PlatformKey;
  label: string;
  mode: PlatformMode;
  captionMax: number;
};

export const PLATFORMS: readonly Platform[] = [
  { key: 'instagram', label: 'Instagram', mode: 'auto', captionMax: 2200 },
  { key: 'facebook', label: 'Facebook Page', mode: 'auto', captionMax: 5000 },
  { key: 'threads', label: 'Threads', mode: 'auto', captionMax: 500 },
  { key: 'youtube', label: 'YouTube', mode: 'auto', captionMax: 5000 },
  { key: 'telegram', label: 'Telegram', mode: 'auto', captionMax: 1024 },
  { key: 'pinterest', label: 'Pinterest', mode: 'conditional', captionMax: 500 },
  { key: 'x', label: 'X', mode: 'manual', captionMax: 280 },
  { key: 'tiktok', label: 'TikTok', mode: 'manual', captionMax: 2200 },
  { key: 'whatsapp', label: 'WhatsApp Channel', mode: 'manual', captionMax: 1000 },
];

export function platformByKey(key: string): Platform | undefined {
  return PLATFORMS.find((item) => item.key === key);
}

export function isPlatformKey(key: string): key is PlatformKey {
  return PLATFORMS.some((item) => item.key === key);
}

export function deliveryMode(platform: Platform): 'auto' | 'manual' {
  return platform.mode === 'auto' ? 'auto' : 'manual';
}

export function modeLabel(mode: PlatformMode): string {
  if (mode === 'auto') return 'Otomatis';
  if (mode === 'conditional') return 'Bersyarat, jalur manual';
  return 'Manual';
}

export function platformFromSubId(subId: string): Platform | undefined {
  const ordered = [...PLATFORMS].sort((a, b) => b.key.length - a.key.length);
  return ordered.find((item) => subId === item.key || subId.startsWith(`${item.key}-`));
}
