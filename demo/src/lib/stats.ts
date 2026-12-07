import type { Conversion } from './types';
import { platformFromSubId } from './platforms';

export type PlatformTotal = {
  key: string;
  label: string;
  total: number;
};

export function countedConversions(rows: readonly Conversion[]): Conversion[] {
  return rows.filter((row) => row.status !== 'dibatalkan');
}

export function commissionByPlatform(rows: readonly Conversion[]): PlatformTotal[] {
  const map = new Map<string, PlatformTotal>();
  for (const row of countedConversions(rows)) {
    if (row.commission <= 0) continue;
    const platform = platformFromSubId(row.subId);
    const key = platform?.key ?? 'lainnya';
    const label = platform?.label ?? 'Lainnya';
    const current = map.get(key) ?? { key, label, total: 0 };
    current.total += row.commission;
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export function commissionTotal(rows: readonly Conversion[]): number {
  return countedConversions(rows).reduce((sum, row) => sum + row.commission, 0);
}
