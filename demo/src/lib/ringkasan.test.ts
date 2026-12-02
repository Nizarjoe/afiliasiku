import { describe, expect, it } from 'vitest';
import { createSeed } from './sample';
import { summarize } from './ringkasan';

describe('ringkasan contoh', () => {
  const now = Date.parse('2026-12-02T10:00:00+07:00');
  const seed = createSeed(now);

  it('menyusun klik, pesanan, dan komisi seperti cerita mockup', () => {
    expect(seed.clicks.reduce((sum, row) => sum + row.clicks, 0)).toBe(1284);
    const live = seed.conversions.filter((row) => row.status !== 'dibatalkan');
    expect(live).toHaveLength(37);
    expect(live.reduce((sum, row) => sum + row.commission, 0)).toBe(412000);
  });

  it('filter 7 hari memakai angka itu', () => {
    const summary = summarize(seed, now, 7);
    expect(summary.clicks).toBe(1284);
    expect(summary.orders).toBe(37);
    expect(summary.commission).toBe(412000);
    expect(summary.bars.find((bar) => bar.key === 'tiktok')?.clicks).toBe(402);
    expect(summary.dueToday).toEqual(expect.arrayContaining(['TikTok', 'WhatsApp Channel', 'X']));
  });
});
