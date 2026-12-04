import { describe, expect, it } from 'vitest';
import { computeSlaInfo, formatMmSs, formatUzs } from '../src/types/food';

describe('Test infratuzilmasi (Faza 0)', () => {
  it('SLA vaqt hisoblash funksiyasi to‘g‘ri ishlaydi', () => {
    const start = 1_700_000_000_000;
    expect(
      computeSlaInfo({ startedAtMs: start, prepMinutes: 10, completedAtMs: start + 5 * 60_000 })
        .status,
    ).toBe('on_time');
    expect(
      computeSlaInfo({ startedAtMs: start, prepMinutes: 10, completedAtMs: start + 13 * 60_000 })
        .status,
    ).toBe('late_5');
    expect(
      computeSlaInfo({ startedAtMs: start, prepMinutes: 10, completedAtMs: start + 18 * 60_000 })
        .status,
    ).toBe('late_5_plus');
  });

  it('formatMmSs va formatUzs yordamchilari kutilgan formatni qaytaradi', () => {
    expect(formatMmSs(65_000)).toBe('01:05');
    expect(formatUzs(35000)).toContain('so‘m');
  });
});
