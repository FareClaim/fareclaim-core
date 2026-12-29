import { Trip } from '../models/trip.js';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseTimeParts(timeStr?: string | null): { hours: number; minutes: number; seconds: number } | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim();
  if (!trimmed || /^unknown$/i.test(trimmed)) return null;

  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return null;

  let hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  const seconds = match[3] ? Number.parseInt(match[3], 10) : 0;
  const period = match[4]?.toUpperCase();

  // Go Card CSV exports can contain 24-hour values with AM/PM suffixes such as "19:52 PM".
  // Treat 13-23 as already 24-hour normalized.
  if (period === 'PM' && hours < 12) {
    hours += 12;
  } else if (period === 'AM' && hours === 12) {
    hours = 0;
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
    return null;
  }

  return { hours, minutes, seconds };
}

/**
 * Returns the effective timestamp for a trip's touch-on (or touch-off) by combining
 * the calendar day from `trip.date` with `timeStr` when `trip.date` is at midnight
 * or when `preferTimeStr` is true. Prevents false duplicate matches when `date`
 * carries only the calendar date (00:00:00).
 */
export function getEffectiveTimestamp(
  trip: Pick<Trip, 'date' | 'touchOnTime' | 'touchOffTime'>,
  which: 'touchOn' | 'touchOff' = 'touchOn',
): number {
  const base = trip.date instanceof Date ? trip.date : new Date(trip.date);
  const timeStr = which === 'touchOn' ? trip.touchOnTime : trip.touchOffTime;
  const parsed = parseTimeParts(timeStr);

  if (!parsed) {
    return base.getTime();
  }

  const baseIsMidnight =
    base.getHours() === 0 && base.getMinutes() === 0 && base.getSeconds() === 0;

  if (which === 'touchOff' || baseIsMidnight) {
    return new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      parsed.hours,
      parsed.minutes,
      parsed.seconds,
    ).getTime();
  }

  return base.getTime();
}

export function isSameCalendarDay(date1: Date, date2: Date): boolean {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
}

export function minutesBetweenTimestamps(ts1: number, ts2: number): number {
  return Math.abs(ts1 - ts2) / 60_000;
}
