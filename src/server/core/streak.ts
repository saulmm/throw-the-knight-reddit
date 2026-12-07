/**
 * Streaks with the bitfield method from the Devvit docs ("Adding Streaks"):
 * one key per user per year, one bit per day (0 is 1 January), the day taken
 * from the post, never from a client clock.
 */
import { addDays, countStreak, dayOfYear, utcDay, yearOf } from '../../shared/days';
import { keys, USER_TTL_S } from './keys';
import type { RedisPort } from './ports';

/** A throw on yesterday's post still counts for yesterday during this first hour of the new UTC day. */
export const STREAK_GRACE_HOURS = 1;

/** Streak milestones that set user flair. */
export const FLAIR_MILESTONES = [3, 7, 14, 30] as const;

/**
 * Whether a scored throw on the post of `postDay` earns streak credit now.
 * Replays of old posts never change the streak.
 */
export function streakEligible(postDay: string, now: Date): boolean {
  const today = utcDay(now);
  if (postDay === today) return true;
  return postDay === addDays(today, -1) && now.getUTCHours() < STREAK_GRACE_HOURS;
}

export async function markStreakDay(redis: RedisPort, userId: string, day: string): Promise<void> {
  const key = keys.streak(userId, yearOf(day));
  await redis.bitfield(key, 'set', 'u1', dayOfYear(day), 1);
  await redis.expire(key, USER_TTL_S);
}

function bitSet(buf: Buffer | undefined, offset: number): boolean {
  if (buf === undefined) return false;
  const byte = buf[offset >> 3];
  return byte !== undefined && (byte & (0x80 >> (offset & 7))) !== 0;
}

/** The current streak on `today` (the server's UTC day). Reads each year's bitfield at most once. */
export async function readStreak(redis: RedisPort, userId: string, today: string): Promise<number> {
  const years = new Map<number, Buffer | undefined>();
  const load = async (year: number): Promise<void> => {
    if (!years.has(year)) years.set(year, await redis.getBuffer(keys.streak(userId, year)));
  };
  // Walk with the pure counter; load a year the first time the walk needs it.
  await load(yearOf(today));
  for (;;) {
    const need: { year: number | null } = { year: null };
    const n = countStreak(today, (day) => {
      const y = yearOf(day);
      if (!years.has(y)) {
        need.year = y;
        return false;
      }
      return bitSet(years.get(y), dayOfYear(day));
    });
    if (need.year === null) return n;
    await load(need.year);
  }
}

/** The milestone a streak just reached and that the player has not had yet, or null. */
export function flairMilestone(streak: number, given: number): number | null {
  const m = [...FLAIR_MILESTONES].reverse().find((x) => streak >= x);
  return m !== undefined && m > given ? m : null;
}

export function flairText(milestone: number): string {
  return `🔥 ${milestone}-day streak`;
}
