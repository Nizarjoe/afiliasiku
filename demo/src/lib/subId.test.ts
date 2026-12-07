import { describe, expect, it } from 'vitest';
import { isoWeekFromYmd } from './dates';
import { buildSubId, exampleCustomLink, slugPart } from './subId';

describe('generator sub_id', () => {
  it('minggu ISO memakai patokan kalender yang dikenal', () => {
    expect(isoWeekFromYmd(2005, 1, 1)).toEqual({ week: 53, weekYear: 2004 });
    expect(isoWeekFromYmd(2005, 1, 3)).toEqual({ week: 1, weekYear: 2005 });
  });

  it('menyusun platform-produk-minggu', () => {
    const at = Date.parse('2005-01-03T10:00:00+07:00');
    expect(buildSubId('Instagram', 'Setrika Uap!!', at)).toEqual({
      ok: true,
      subId: 'instagram-setrika-uap-01',
      week: 1,
    });
  });

  it('membuang karakter di luar huruf dan angka', () => {
    expect(slugPart('  Setrika @Uap!! ')).toBe('setrika-uap');
  });

  it('menolak nama produk yang tidak bersisa', () => {
    const result = buildSubId('instagram', '!!!', Date.parse('2005-01-03T10:00:00+07:00'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(0);
  });

  it('memotong supaya tidak lewat 50 karakter', () => {
    const result = buildSubId('instagram', 'produk '.repeat(40), Date.parse('2005-01-03T10:00:00+07:00'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.subId.length).toBeLessThanOrEqual(50);
      expect(result.subId).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(result.subId.endsWith('-01')).toBe(true);
      expect(result.subId.startsWith('instagram-')).toBe(true);
    }
  });

  it('contoh URL hanya untuk host Shopee dan tidak butuh jaringan', () => {
    const ok = exampleCustomLink('https://shopee.co.id/Setrika-i.1.2', 'instagram-setrika-01');
    expect(ok).toBe('https://shopee.co.id/Setrika-i.1.2?sub_id=instagram-setrika-01');
    expect(exampleCustomLink('http://shopee.co.id/x', 'a-b-01')).toBeNull();
    expect(exampleCustomLink('https://example.com/x', 'a-b-01')).toBeNull();
  });
});
