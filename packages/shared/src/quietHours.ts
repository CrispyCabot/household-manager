import { z } from 'zod';
import { TimeOfDaySchema } from './boards/tasks/schemas.js';
import { easternWallClockParts } from './time.js';

/** A nightly window, in Eastern wall-clock time, when the hourly sweep holds a person's reminders. */
export const QuietHoursSchema = z
  .object({
    enabled: z.boolean(),
    start: TimeOfDaySchema,
    end: TimeOfDaySchema,
  })
  .refine((q) => q.start !== q.end, { message: 'Start and end must differ', path: ['end'] });
export type QuietHours = z.infer<typeof QuietHoursSchema>;

export const DEFAULT_QUIET_HOURS: QuietHours = { enabled: true, start: '22:00', end: '06:00' };

function minuteOfDay(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Start is inclusive and end exclusive; a start later than the end wraps past midnight. */
export function inQuietHours(quietHours: QuietHours, instantIso: string): boolean {
  if (!quietHours.enabled) return false;
  const start = minuteOfDay(quietHours.start);
  const end = minuteOfDay(quietHours.end);
  const { minutes } = easternWallClockParts(instantIso);
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
