import { describe, expect, it } from 'vitest';
import { matchesBioQuery, padNo } from './bioSearch';

describe('pencarian link-in-bio', () => {
  it('pad nomor dua digit', () => {
    expect(padNo(2)).toBe('02');
    expect(padNo(12)).toBe('12');
  });

  it('02 dan No.02 menemukan nomor 2, bukan nomor 1', () => {
    expect(matchesBioQuery(2, 'Lampu meja LED (contoh)', '02')).toBe(true);
    expect(matchesBioQuery(2, 'Lampu meja LED (contoh)', '2')).toBe(true);
    expect(matchesBioQuery(2, 'Lampu meja LED (contoh)', 'No.02')).toBe(true);
    expect(matchesBioQuery(1, 'Botol minum 1L (contoh)', '02')).toBe(false);
  });

  it('cocok ke nama produk', () => {
    expect(matchesBioQuery(3, 'Rak serbaguna (contoh)', 'rak')).toBe(true);
    expect(matchesBioQuery(3, 'Rak serbaguna (contoh)', '')).toBe(true);
  });
});
