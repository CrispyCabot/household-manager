import { describe, expect, it } from 'vitest';
import { DEFAULT_QUIET_HOURS, QuietHoursSchema, inQuietHours } from './quietHours.js';

describe('inQuietHours', () => {
  it('holds 10 PM to 6 AM Eastern by default, across midnight', () => {
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-12-07T02:59:00.000Z')).toBe(false);
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-12-07T03:00:05.000Z')).toBe(true);
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-12-07T08:00:05.000Z')).toBe(true);
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-12-07T10:59:59.000Z')).toBe(true);
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-12-07T11:00:05.000Z')).toBe(false);
  });

  it('follows daylight saving time', () => {
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-07-15T02:00:05.000Z')).toBe(true);
    expect(inQuietHours(DEFAULT_QUIET_HOURS, '2026-07-15T10:00:05.000Z')).toBe(false);
  });

  it('handles a window inside one day', () => {
    const afternoon = { enabled: true, start: '13:00', end: '15:30' };
    expect(inQuietHours(afternoon, '2026-12-07T18:00:00.000Z')).toBe(true);
    expect(inQuietHours(afternoon, '2026-12-07T20:30:00.000Z')).toBe(false);
    expect(inQuietHours(afternoon, '2026-12-07T05:00:00.000Z')).toBe(false);
  });

  it('never holds when turned off', () => {
    expect(inQuietHours({ ...DEFAULT_QUIET_HOURS, enabled: false }, '2026-12-07T05:00:00.000Z')).toBe(false);
  });
});

describe('QuietHoursSchema', () => {
  it('rejects a window that starts and ends at the same time', () => {
    expect(QuietHoursSchema.safeParse({ enabled: true, start: '06:00', end: '06:00' }).success).toBe(false);
  });
});
