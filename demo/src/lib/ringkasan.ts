import { ymd, wibParts } from './dates';
import { PLATFORMS, platformByKey, platformFromSubId, type PlatformKey } from './platforms';
import type { AppState, Conversion, Schedule } from './types';

export type DayWindow = 7 | 30;

export function dayInWindow(day: string, now: number, days: DayWindow): boolean {
  const start = ymd(wibParts(now - days * 86_400_000));
  const end = ymd(wibParts(now));
  return day >= start && day <= end;
}

export function timeInWindow(epoch: number, now: number, days: DayWindow): boolean {
  return epoch <= now && now - epoch <= days * 86_400_000;
}

export function isLive(item: Pick<Schedule, 'status' | 'mode' | 'runAt'>, now: number): boolean {
  if (item.status === 'posted_manual' || item.status === 'published') return true;
  return item.mode === 'auto' && item.status === 'queued' && item.runAt <= now;
}

export function queueLabel(item: Pick<Schedule, 'status' | 'mode' | 'runAt'>, now: number): string {
  if (item.status === 'posted_manual') return 'Sudah diposting';
  if (item.status === 'due_manual') return 'Menunggu';
  if (isLive(item, now)) return 'Terbit otomatis';
  return 'Terjadwal';
}

export type Summary = {
  clicks: number;
  orders: number;
  commission: number;
  published: number;
  scheduled: number;
  manualLeft: number;
  bars: { key: PlatformKey; label: string; clicks: number }[];
  products: {
    id: string;
    title: string;
    best: string;
    clicks: number;
    orders: number;
    commission: number;
  }[];
  dueToday: string[];
  importDays: number | null;
};

export function summarize(state: AppState, now: number, days: DayWindow): Summary {
  const clickRows = state.clicks.filter((row) => dayInWindow(row.day, now, days));
  const orders = state.conversions.filter(
    (row) => row.status !== 'dibatalkan' && timeInWindow(row.purchasedAt, now, days),
  );
  const schedules = state.schedules.filter((row) => timeInWindow(row.runAt, now, days) || row.runAt > now && dayInWindow(ymd(wibParts(row.runAt)), now, days));
  const upcomingToday = state.schedules.filter((row) => ymd(wibParts(row.runAt)) === ymd(wibParts(now)));
  const inView = [...schedules];
  for (const row of upcomingToday) {
    if (!inView.some((item) => item.id === row.id)) inView.push(row);
  }

  const bars = PLATFORMS.map((platform) => ({
    key: platform.key,
    label: platform.label === 'WhatsApp Channel' ? 'WA Channel' : platform.label,
    clicks: clickRows
      .filter((row) => platformFromSubId(row.subId)?.key === platform.key)
      .reduce((sum, row) => sum + row.clicks, 0),
  }));

  const products = state.products
    .slice()
    .sort((a, b) => a.no - b.no)
    .map((product) => {
      const subs = new Set(state.links.filter((link) => link.productId === product.id).map((link) => link.subId));
      const byPlatform = new Map<PlatformKey, number>();
      let clicks = 0;
      for (const row of clickRows) {
        if (!subs.has(row.subId)) continue;
        clicks += row.clicks;
        const key = platformFromSubId(row.subId)?.key;
        if (!key) continue;
        byPlatform.set(key, (byPlatform.get(key) ?? 0) + row.clicks);
      }
      let bestKey: PlatformKey | null = null;
      let bestClicks = -1;
      for (const [key, total] of byPlatform) {
        if (total > bestClicks) {
          bestClicks = total;
          bestKey = key;
        }
      }
      const related = orders.filter((row) => subs.has(row.subId));
      return {
        id: product.id,
        title: product.title,
        best: bestKey ? (platformByKey(bestKey)?.label ?? bestKey) : 'Belum ada',
        clicks,
        orders: related.length,
        commission: related.reduce((sum, row) => sum + row.commission, 0),
      };
    });

  const lastImport = state.imports.reduce<number | null>((latest, batch) => {
    if (latest === null || batch.importedAt > latest) return batch.importedAt;
    return latest;
  }, null);

  return {
    clicks: clickRows.reduce((sum, row) => sum + row.clicks, 0),
    orders: orders.length,
    commission: orders.reduce((sum, row) => sum + row.commission, 0),
    published: inView.filter((row) => isLive(row, now)).length,
    scheduled: inView.length,
    manualLeft: inView.filter((row) => row.status === 'due_manual').length,
    bars,
    products,
    dueToday: state.schedules
      .filter((row) => row.status === 'due_manual' && ymd(wibParts(row.runAt)) === ymd(wibParts(now)))
      .map((row) => platformByKey(row.platform)?.label ?? row.platform),
    importDays: lastImport === null ? null : Math.floor((now - lastImport) / 86_400_000),
  };
}

export function countedOrders(rows: readonly Conversion[]): Conversion[] {
  return rows.filter((row) => row.status !== 'dibatalkan');
}
