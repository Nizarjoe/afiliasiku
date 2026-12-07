import { describe, expect, it } from 'vitest';
import { MIN_GAP_MS, PRODUCT_REPEAT_MS, findViolations, type SpamPost } from './antispam';

const t0 = Date.parse('2026-12-01T08:00:00+07:00');

function post(over: Partial<SpamPost> & Pick<SpamPost, 'runAt'>): SpamPost {
  return {
    id: over.id ?? 'a',
    productId: over.productId ?? 'p-setrika',
    accountKey: over.accountKey ?? 'instagram',
    runAt: over.runAt,
  };
}

describe('jeda 3 jam', () => {
  it('menolak jeda di bawah 3 jam pada akun yang sama', () => {
    const found = findViolations([post({ runAt: t0, productId: 'p-lain' })], {
      productId: 'p-baru',
      productLabel: 'Rak sepatu',
      accountKey: 'instagram',
      runAt: t0 + MIN_GAP_MS - 1,
    });
    expect(found.map((item) => item.code)).toEqual(['gap']);
    expect(found[0]?.message).toMatch(/Ditolak/);
    expect(found[0]?.message).toMatch(/Minimal 3 jam/);
    expect(found[0]?.message).toMatch(/Instagram/);
  });

  it('mengizinkan jeda tepat 3 jam', () => {
    const found = findViolations([post({ runAt: t0, productId: 'p-lain' })], {
      productId: 'p-baru',
      productLabel: 'Rak sepatu',
      accountKey: 'instagram',
      runAt: t0 + MIN_GAP_MS,
    });
    expect(found).toEqual([]);
  });

  it('mengabaikan akun lain meski waktunya sama', () => {
    const found = findViolations([post({ runAt: t0 })], {
      productId: 'p-setrika',
      productLabel: 'Setrika uap lipat',
      accountKey: 'tiktok',
      runAt: t0 + 60 * 60 * 1000,
    });
    expect(found).toEqual([]);
  });
});

describe('ulang produk 7 hari', () => {
  it('menolak produk yang sama pada akun yang sama sebelum 7 hari', () => {
    const found = findViolations([post({ runAt: t0 })], {
      productId: 'p-setrika',
      productLabel: 'Setrika uap lipat',
      accountKey: 'instagram',
      runAt: t0 + PRODUCT_REPEAT_MS - 1,
    });
    expect(found.map((item) => item.code)).toEqual(['repeat']);
    expect(found[0]?.message).toMatch(/7 hari/);
    expect(found[0]?.message).toMatch(/Setrika uap lipat/);
    expect(found[0]?.message).toMatch(/tidak boleh diulang/);
  });

  it('mengizinkan ulang tepat pada 7 hari', () => {
    const found = findViolations([post({ runAt: t0 })], {
      productId: 'p-setrika',
      productLabel: 'Setrika uap lipat',
      accountKey: 'instagram',
      runAt: t0 + PRODUCT_REPEAT_MS,
    });
    expect(found).toEqual([]);
  });

  it('mengizinkan produk yang sama di akun berbeda', () => {
    const found = findViolations([post({ runAt: t0, accountKey: 'instagram' })], {
      productId: 'p-setrika',
      productLabel: 'Setrika uap lipat',
      accountKey: 'x',
      runAt: t0 + 2 * 60 * 60 * 1000,
    });
    expect(found).toEqual([]);
  });

  it('melaporkan jeda dan ulang sekaligus', () => {
    const found = findViolations([post({ runAt: t0 })], {
      productId: 'p-setrika',
      productLabel: 'Setrika uap lipat',
      accountKey: 'instagram',
      runAt: t0 + 60 * 60 * 1000,
    });
    expect(found.map((item) => item.code)).toEqual(['gap', 'repeat']);
  });

  it('menolak posting kedua pada hari yang sama saat tahap 1', () => {
    const found = findViolations([post({ runAt: t0, productId: 'p-lain' })], {
      productId: 'p-baru',
      productLabel: 'Rak sepatu',
      accountKey: 'instagram',
      runAt: t0 + MIN_GAP_MS,
    }, { maxPerDay: 1 });
    expect(found.map((item) => item.code)).toContain('stage');
    expect(found.some((item) => /1 posting per hari/.test(item.message))).toBe(true);
  });

  it('tidak bentrok dengan posting yang sama saat digeser', () => {
    const found = findViolations([post({ id: 's1', runAt: t0 })], {
      id: 's1',
      productId: 'p-setrika',
      productLabel: 'Setrika uap lipat',
      accountKey: 'instagram',
      runAt: t0 + 30 * 60 * 1000,
    });
    expect(found).toEqual([]);
  });
});
