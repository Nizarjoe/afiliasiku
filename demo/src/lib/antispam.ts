import { ymd, wibParts } from './dates';
import { formatDuration, formatWib } from './format';
import { platformByKey } from './platforms';
import { sameCaption } from './caption';

/** Jeda minimal antar posting pada akun yang sama. */
export const MIN_GAP_MS = 3 * 60 * 60 * 1000;

/** Produk yang sama tidak diulang ke akun yang sama di dalam jendela ini. */
export const PRODUCT_REPEAT_MS = 7 * 24 * 60 * 60 * 1000;

export type SpamPost = {
  id: string;
  productId: string;
  accountKey: string;
  runAt: number;
  caption?: string;
};

export type SpamCandidate = {
  id?: string;
  productId: string;
  productLabel: string;
  accountKey: string;
  runAt: number;
  caption?: string;
};

export type SpamRules = {
  minGapMs?: number;
  repeatMs?: number;
  /** Jika diisi, menolak posting ke-(n+1) pada akun dan hari WIB yang sama. */
  maxPerDay?: number;
  blockIdentical?: boolean;
};

export type SpamCode = 'gap' | 'repeat' | 'invalid' | 'stage' | 'identical';

export type SpamViolation = {
  code: SpamCode;
  message: string;
};

function accountLabel(key: string): string {
  return platformByKey(key)?.label ?? key;
}

function sameDay(a: number, b: number): boolean {
  return ymd(wibParts(a)) === ymd(wibParts(b));
}

export function findViolations(
  existing: readonly SpamPost[],
  candidate: SpamCandidate,
  rules?: SpamRules,
): SpamViolation[] {
  if (!Number.isFinite(candidate.runAt)) {
    return [
      {
        code: 'invalid',
        message: 'Ditolak. Waktu tayang tidak terbaca sebagai waktu WIB.',
      },
    ];
  }

  const gapMs = rules?.minGapMs ?? MIN_GAP_MS;
  const repeatMs = rules?.repeatMs ?? PRODUCT_REPEAT_MS;
  const gapHours = Math.round(gapMs / 3_600_000);
  const repeatDays = Math.round(repeatMs / 86_400_000);

  let nearestGap: { at: number; diff: number } | null = null;
  let nearestRepeat: { at: number; diff: number } | null = null;
  let sameDayCount = 0;

  for (const item of existing) {
    if (candidate.id && item.id === candidate.id) continue;
    if (!Number.isFinite(item.runAt)) continue;
    if (item.accountKey === candidate.accountKey) {
      const diff = Math.abs(item.runAt - candidate.runAt);
      if (diff < gapMs && (nearestGap === null || diff < nearestGap.diff)) {
        nearestGap = { at: item.runAt, diff };
      }
      if (
        item.productId === candidate.productId &&
        diff < repeatMs &&
        (nearestRepeat === null || diff < nearestRepeat.diff)
      ) {
        nearestRepeat = { at: item.runAt, diff };
      }
      if (sameDay(item.runAt, candidate.runAt)) sameDayCount += 1;
    }
  }

  const label = accountLabel(candidate.accountKey);
  const out: SpamViolation[] = [];
  if (nearestGap) {
    out.push({
      code: 'gap',
      message: `Ditolak. Jeda ke posting ${label} pada ${formatWib(nearestGap.at)} hanya ${formatDuration(nearestGap.diff)}. Minimal ${gapHours} jam pada akun yang sama.`,
    });
  }
  if (nearestRepeat) {
    out.push({
      code: 'repeat',
      message: `Ditolak. ${candidate.productLabel} sudah dijadwalkan di ${label} pada ${formatWib(nearestRepeat.at)}. Jaraknya ${formatDuration(nearestRepeat.diff)}. Produk yang sama tidak boleh diulang dalam ${repeatDays} hari pada akun yang sama.`,
    });
  }
  if (rules?.maxPerDay && rules.maxPerDay > 0 && sameDayCount >= rules.maxPerDay) {
    out.push({
      code: 'stage',
      message: `Ditolak. Batas tahap ini ${rules.maxPerDay} posting per hari pada ${label}. Hari ini sudah ${sameDayCount}.`,
    });
  }
  if (rules?.blockIdentical && candidate.caption?.trim()) {
    const clash = existing.find(
      (item) =>
        item.accountKey !== candidate.accountKey &&
        item.caption &&
        sameCaption(item.caption, candidate.caption ?? ''),
    );
    if (clash) {
      out.push({
        code: 'identical',
        message: `Ditolak. Caption ini sama dengan caption di ${accountLabel(clash.accountKey)} setelah dinormalisasi.`,
      });
    }
  }
  return out;
}
