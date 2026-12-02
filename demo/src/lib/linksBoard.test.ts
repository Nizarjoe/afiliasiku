import { describe, expect, it } from 'vitest';
import { fillLabel, linkFill, subIdBlock } from './linksBoard';

describe('papan sub_id', () => {
  it('status terisi x/9', () => {
    const five = [null, 'https://s.shopee.co.id/a', '', 'https://s.shopee.co.id/b', null, 'x', 'y', 'z', null];
    expect(linkFill(five)).toEqual({ filled: 5, total: 9 });
    expect(fillLabel(5)).toBe('5/9');
    expect(fillLabel(9)).toBe('9/9');
  });

  it('salin semua sub_id dipisah baris baru', () => {
    expect(subIdBlock(['ig-lampu-49', 'fb-lampu-49'])).toBe('ig-lampu-49\nfb-lampu-49');
  });
});
