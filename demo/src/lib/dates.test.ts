import { describe, expect, it } from 'vitest';
import { shiftMonth } from './dates';

describe('geser bulan', () => {
  it('mundur dari Januari ke Desember tahun sebelumnya', () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('maju dari Desember ke Januari tahun berikutnya', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
  });
});
