import { describe, expect, it } from 'vitest';
import { parseRupiahInput } from './format';

describe('input harga Rupiah', () => {
  it('menerima Rp dan pemisah ribuan', () => {
    expect(parseRupiahInput('Rp89.000')).toBe(89000);
    expect(parseRupiahInput('Rp 89.000')).toBe(89000);
    expect(parseRupiahInput('6.200')).toBe(6200);
    expect(parseRupiahInput('259000')).toBe(259000);
  });

  it('menolak kosong, nol, dan pecahan', () => {
    expect(parseRupiahInput('')).toBeNull();
    expect(parseRupiahInput('0')).toBeNull();
    expect(parseRupiahInput('Rp89,5')).toBeNull();
  });
});
