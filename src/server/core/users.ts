/**
 * The per-user key index and account deletion. The index is a hash with one
 * field per day played (d:<day>) and per streak year (y:<year>); every other
 * per-user key follows from the user ID. deleteUser removes all of it,
 * including the user's members in the shared day keys.
 */
import { addDays, utcDay, yearOf } from '../../shared/days';
import { DAY_TTL_S, keys, USER_TTL_S } from './keys';
import { forgetAvatar, forgetDayStats } from './community';
import { refreshSummary } from './leaderboard';
import { deletePlacementData } from './placements';
import type { RedisPort } from './ports';

/**
 * A day key lives DAY_TTL_S after its last write, and a day takes writes for
 * ARCHIVE_DAYS (game.ts, 30) after it. Index entries stay longer than both.
 */
const INDEX_DAYS = Math.ceil(DAY_TTL_S / 86_400) + 35;

/** Records that the user has data for `day`, and drops index entries of days whose keys have expired. */
export async function touchIndex(redis: RedisPort, userId: string, day: string, now: Date): Promise<void> {
  const key = keys.index(userId);
  await redis.hSet(key, { [`d:${day}`]: '1', [`y:${yearOf(day)}`]: '1' });
  const oldest = addDays(utcDay(now), -INDEX_DAYS);
  const stale = (await redis.hKeys(key)).filter((f) => f.startsWith('d:') && f.slice(2) < oldest);
  if (stale.length > 0) await redis.hDel(key, stale);
  await redis.expire(key, USER_TTL_S);
}

/** Deletes every key and every shared-key member of one user. Returns the number of days cleaned. */
export async function deleteUser(redis: RedisPort, userId: string, now: Date): Promise<number> {
  const idx = keys.index(userId);
  const fields = await redis.hKeys(idx);
  const days = fields.filter((f) => f.startsWith('d:')).map((f) => f.slice(2));
  const years = new Set(fields.filter((f) => f.startsWith('y:')).map((f) => Number(f.slice(2))));
  // Streak bits of this year and last year exist even if an index write was lost.
  const thisYear = yearOf(utcDay(now));
  years.add(thisYear);
  years.add(thisYear - 1);
  await deletePlacementData(
    redis,
    userId,
    fields.filter((f) => f.startsWith('p:') || f.startsWith('r:'))
  );
  // The cached snoovatar URL is author-identifying data (Devvit rules, account deletions).
  const name = await redis.hGet(keys.profile(userId), 'name');
  if (name !== undefined) await forgetAvatar(redis, name);
  for (const day of days) {
    await forgetDayStats(redis, userId, day);
    await redis.del(keys.userDay(userId, day));
    const removed = await redis.zRem(keys.board(day), [userId]);
    await redis.hDel(keys.best(day), [userId]);
    if (removed > 0) await refreshSummary(redis, day);
  }
  await redis.del(...[...years].map((y) => keys.streak(userId, y)), keys.profile(userId), keys.wardrobe(userId), keys.lock(userId), keys.thanked(userId), idx);
  return days.length;
}
