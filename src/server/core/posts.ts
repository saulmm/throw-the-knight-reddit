/**
 * The daily post: one per UTC day, created by the scheduler, the install
 * trigger, or the moderator menu. A Redis claim makes it idempotent: two
 * calls for the same day create one post.
 */
import { dailyPostData } from '../../shared/api';
import { themeName, themeSlot, twistForDay } from '../../shared/sim/twist';
import { dateLabel, dayNumber } from '../../shared/days';
import { DAY_TTL_S, keys } from './keys';
import { freezeForNewPost } from './placements';
import type { Deps } from './ports';

export type DailyPostResult =
  | { status: 'created'; postId: string; url: string }
  | { status: 'exists'; postId: string }
  | { status: 'pending' };

/**
 * The feed sees the title before the splash loads: it names the day, and the day's theme when it has one
 * ("Throw the Knight · Day 9 · Giant Bomb Day"), else the date and what the game is in one line.
 */
export function dailyTitle(day: string, firstDay: string): string {
  const tw = twistForDay(day);
  if (tw !== null && themeSlot(day) !== null) return `Throw the Knight · Day ${dayNumber(day, firstDay)} · ${themeName(tw.id)}`;
  return `Throw the Knight · Day ${dayNumber(day, firstDay)} · ${dateLabel(day)} · Catapult a knight off bombs. How far can he fly?`;
}

export async function ensureDailyPost(deps: Deps, day: string, subredditName: string): Promise<DailyPostResult> {
  const { redis } = deps;
  const existing = await redis.get(keys.post(day));
  if (existing !== undefined) return { status: 'exists', postId: existing };
  const claims = await redis.incrBy(keys.postClaim(day), 1);
  await redis.expire(keys.postClaim(day), 3600);
  if (claims !== 1) {
    const now = await redis.get(keys.post(day));
    return now === undefined ? { status: 'pending' } : { status: 'exists', postId: now };
  }
  try {
    // The day's field before its post: the players' objects, or the crew's bombs when nobody placed. A day whose
    // post exists returned above and keeps the field it was played on.
    await freezeForNewPost(deps, day);
    // The first daily post ever fixes day 1.
    await redis.hSetNX(keys.app(), 'firstDay', day);
    const first = (await redis.hGet(keys.app(), 'firstDay')) ?? day;
    const post = await deps.reddit.submitDailyPost({
      subredditName,
      title: dailyTitle(day, first),
      postData: dailyPostData(day),
      fallback: `Throw the Knight, day ${dayNumber(day, first)}: five throws, the best one counts. Open the post in the Reddit app to play.`,
    });
    await redis.set(keys.post(day), post.id);
    await redis.expire(keys.post(day), DAY_TTL_S);
    return { status: 'created', postId: post.id, url: post.url };
  } catch (e) {
    // Give the claim back so the next run can try again.
    await redis.del(keys.postClaim(day));
    throw e;
  }
}
