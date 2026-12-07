import { epochFromWib, wibDay } from "../wib";
import { GAP_MS, PRODUCT_WINDOW_MS } from "../anti-spam";
import { AUTO_PLATFORMS, type PlatformKey } from "../platforms/registry";

export type HistoryPost = { platform: string; productId: string | null; runAt: number };

export type CaptionChoice = { productId: string; platform: string; caption: string; hash: string };

export type PlannedItem = {
  productId: string;
  platform: string;
  runAt: number;
  wibDay: string;
  caption: string;
  textHash: string;
};

export type PlanSkip = { platform: string; wibDay: string; reason: string };

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function weekStartDay(epochMs: number): string {
  const day = wibDay(epochMs);
  const [year, month, date] = day.split("-").map((part) => Number(part));
  const noon = epochFromWib(year ?? 1970, month ?? 1, date ?? 1, 12, 0, 0);
  const label = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", weekday: "short" }).format(new Date(noon));
  const index = WEEKDAY_INDEX[label] ?? 1;
  const sinceMonday = index === 0 ? 6 : index - 1;
  return wibDay(epochFromWib(year ?? 1970, month ?? 1, date ?? 1, 0, 0, 0) - sinceMonday * 86_400_000);
}

export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map((part) => Number(part));
  return wibDay(epochFromWib(year ?? 1970, month ?? 1, date ?? 1, 0, 0, 0) + days * 86_400_000);
}

export function dayAtHour(day: string, hour: number): number {
  const [year, month, date] = day.split("-").map((part) => Number(part));
  return epochFromWib(year ?? 1970, month ?? 1, date ?? 1, hour, 0, 0);
}

function violates(item: { platform: string; productId: string; runAt: number }, history: HistoryPost[]): string | null {
  const same = history.filter((row) => row.platform === item.platform);
  const day = wibDay(item.runAt);
  if (same.some((row) => wibDay(row.runAt) === day)) return "Maksimal 1 posting per platform pada hari WIB yang sama.";
  if (same.some((row) => Math.abs(row.runAt - item.runAt) < GAP_MS)) return "Jeda antar posting di platform yang sama minimal 3 jam.";
  if (same.some((row) => row.productId === item.productId && Math.abs(row.runAt - item.runAt) < PRODUCT_WINDOW_MS)) {
    return "Produk yang sama tidak diulang dalam 7 hari pada platform ini.";
  }
  return null;
}

export function planWeek(input: {
  weekStart: string;
  platforms?: readonly string[];
  products: { id: string }[];
  captions: CaptionChoice[];
  history: HistoryPost[];
  hour?: number;
}): { items: PlannedItem[]; skipped: PlanSkip[] } {
  const platforms = input.platforms ?? AUTO_PLATFORMS;
  const hour = input.hour ?? 9;
  const usedHashes = new Set<string>();
  const placed: HistoryPost[] = [...input.history];
  const items: PlannedItem[] = [];
  const skipped: PlanSkip[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const wib = addDays(input.weekStart, offset);
    for (const platform of platforms) {
      const runAt = dayAtHour(wib, hour);
      const choices = input.captions.filter((row) => row.platform === platform);
      let placedItem = false;
      let reason = "Tidak ada caption untuk platform ini.";
      for (const product of input.products) {
        const caption = choices.find((row) => row.productId === product.id);
        if (!caption) {
          reason = "Tidak ada caption untuk produk ini.";
          continue;
        }
        if (usedHashes.has(caption.hash)) {
          reason = "Caption identik sudah dipakai.";
          continue;
        }
        const violation = violates({ platform, productId: product.id, runAt }, placed);
        if (violation) {
          reason = violation;
          continue;
        }
        items.push({
          productId: product.id,
          platform,
          runAt,
          wibDay: wib,
          caption: caption.caption,
          textHash: caption.hash,
        });
        usedHashes.add(caption.hash);
        placed.push({ platform, productId: product.id, runAt });
        placedItem = true;
        break;
      }
      if (!placedItem) skipped.push({ platform, wibDay: wib, reason });
    }
  }
  return { items, skipped };
}

export function isAutoPlatform(platform: string): platform is PlatformKey {
  return (AUTO_PLATFORMS as readonly string[]).includes(platform);
}
