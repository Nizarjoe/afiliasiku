import { describe, expect, it } from 'vitest';
import { PLATFORMS, modeLabel } from './platforms';

describe('batas dan label platform', () => {
  it('Telegram 4096 karakter', () => {
    expect(PLATFORMS.find((item) => item.key === 'telegram')?.captionMax).toBe(4096);
  });

  it('label mode manual berbantu dan bersyarat', () => {
    expect(modeLabel('manual')).toBe('Manual berbantu');
    expect(modeLabel('conditional')).toBe('Bersyarat');
    expect(modeLabel('auto')).toBe('Otomatis');
  });
});
