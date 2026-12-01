import { formatDuration, formatWib } from './format';
import { platformByKey } from './platforms';

/** Jeda minimal antar posting pada akun yang sama. */
export const MIN_GAP_MS = 3 * 60 * 60 * 1000;

/** Produk yang sama tidak diulang ke akun yang sama di dalam jendela ini. */
export const PRODUCT_REPEAT_MS = 7 * 24 * 60 * 60 * 1000;

export type SpamPost = {
  id: string;
  productId: string;
  accountKey: string;
  runAt: number;
};

export type SpamCandidate = {
  id?: string;
  productId: string;
  productLabel: string;
  accountKey: string;
  runAt: number;
};

export type SpamCode = 'gap' | 'repeat' | 'invalid';

export type SpamViolation = {
  code: SpamCode;
  message: string;
};

function accountLabel(key: string): string {
  return platformByKey(key)?.label ?? key;
}

export function findViolations(
  existing: readonly SpamPost[],
  candidate: SpamCandidate,
): SpamViolation[] {
  if (!Number.isFinite(candidate.runAt)) {
    return [
      {
        code: 'invalid',
        message: 'Ditolak. Waktu tayang tidak terbaca sebagai waktu WIB.',
      },
    ];
  }

  let nearestGap: { at: number; diff: number } | null = null;
  let nearestRepeat: { at: number; diff: number } | null = null;

  for (const item of existing) {
    if (candidate.id && item.id === candidate.id) continue;
    if (item.accountKey !== candidate.accountKey) continue;
    if (!Number.isFinite(item.runAt)) continue;
    const diff = Math.abs(item.runAt - candidate.runAt);
    if (diff < MIN_GAP_MS && (nearestGap === null || diff < nearestGap.diff)) {
      nearestGap = { at: item.runAt, diff };
    }
    if (
      item.productId === candidate.productId &&
      diff < PRODUCT_REPEAT_MS &&
      (nearestRepeat === null || diff < nearestRepeat.diff)
    ) {
      nearestRepeat = { at: item.runAt, diff };
    }
  }

  const label = accountLabel(candidate.accountKey);
  const out: SpamViolation[] = [];
  if (nearestGap) {
    out.push({
      code: 'gap',
      message: `Ditolak. Jeda ke posting ${label} pada ${formatWib(nearestGap.at)} hanya ${formatDuration(nearestGap.diff)}. Minimal 3 jam pada akun yang sama.`,
    });
  }
  if (nearestRepeat) {
    out.push({
      code: 'repeat',
      message: `Ditolak. ${candidate.productLabel} sudah dijadwalkan di ${label} pada ${formatWib(nearestRepeat.at)}. Jaraknya ${formatDuration(nearestRepeat.diff)}. Produk yang sama tidak boleh diulang dalam 7 hari pada akun yang sama.`,
    });
  }
  return out;
}
