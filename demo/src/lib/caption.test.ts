import { describe, expect, it } from 'vitest';
import { findIdenticalPairs } from './caption';

describe('cek teks ganda', () => {
  it('menemukan dua caption yang sama setelah dinormalisasi', () => {
    const pairs = findIdenticalPairs([
      { platform: 'Instagram', text: 'Lampu meja 3 mode, link di bio No.02.' },
      { platform: 'TikTok', text: '  lampu   meja 3 mode, link di bio No.02.  ' },
      { platform: 'X', text: 'Rak serbaguna untuk dapur kecil, contoh singkat.' },
    ]);
    expect(pairs).toEqual([{ a: 'Instagram', b: 'TikTok' }]);
  });

  it('kosong bila semua berbeda', () => {
    expect(
      findIdenticalPairs([
        { platform: 'Instagram', text: 'Lampu meja untuk kerja malam, tiga tingkat terang.' },
        { platform: 'Facebook Page', text: 'Botol minum satu liter, tutupnya tidak bocor.' },
      ]),
    ).toEqual([]);
  });
});
