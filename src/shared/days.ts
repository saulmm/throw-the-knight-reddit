/**
 * UTC day helpers shared by the server and the local fake. A day is a
 * YYYY-MM-DD string. Nothing here reads a clock: callers pass `now`.
 */
import { isValidDay } from './sim/rng';

/**
 * Day 1 of the game when the server has not stored a first day: the day of
 * the first daily post ("Day 1 · Sat 14 Nov"). The server stores that day as
 * `firstDay`; the client, the splash, and post titles all count from here.
 */
export const FIRST_DAY = '2026-11-14';

const MS_PER_DAY = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** The UTC day of an instant. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function epochDays(day: string): number {
  if (!isValidDay(day)) throw new Error(`invalid day: ${JSON.stringify(day)}`);
  return Math.round(Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY);
}

/** The day `n` days after `day` (negative goes back). */
export function addDays(day: string, n: number): string {
  return new Date((epochDays(day) + n) * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`: positive when b is later. */
export function daysBetween(a: string, b: string): number {
  return epochDays(b) - epochDays(a);
}

/** 1 for the first day, never below 1. */
export function dayNumber(day: string, firstDay: string = FIRST_DAY): number {
  return Math.max(1, daysBetween(firstDay, day) + 1);
}

/** Short label such as "Sat 14 Nov". */
export function dateLabel(day: string): string {
  const d = new Date(epochDays(day) * MS_PER_DAY);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The UTC year of a day. */
export function yearOf(day: string): number {
  return Number(day.slice(0, 4));
}

/** Index in its year: 0 is 1 January (the bit offset of the streak bitfield). */
export function dayOfYear(day: string): number {
  return daysBetween(`${day.slice(0, 4)}-01-01`, day);
}

/** The most days a streak count walks back. */
export const STREAK_MAX = 3660;

/**
 * Current streak: consecutive played days ending today, or ending yesterday
 * when today is not played yet (the streak is still alive until the day ends).
 */
export function countStreak(today: string, played: (day: string) => boolean): number {
  let day = played(today) ? today : addDays(today, -1);
  let n = 0;
  while (n < STREAK_MAX && played(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}
