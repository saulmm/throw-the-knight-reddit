/**
 * The Reddit-community side of the game: snoovatars next to names, Join and
 * score flair on the player's tap, the app's pinned how-to comment on each
 * daily post, and the app's recap comment before the day closes.
 * Every Reddit call goes through the RedditPort (platform.ts).
 * Docs: docs/server.md ("Community").
 */
import { isRedditImageUrl } from '../../shared/api';
import type { ApiErrorBody, ApiErrorCode, FlairResponse, LeaderRow, SubscribeResponse, ThrowSummary } from '../../shared/api';
import { dayNumber, FIRST_DAY, utcDay } from '../../shared/days';
import { hashString, isValidDay } from '../../shared/sim/rng';
import { zoneName } from '../../shared/sim/zones';
import { DAY_TTL_S, keys, USER_TTL_S } from './keys';
import { topRows } from './leaderboard';
import type { Deps, RedisPort } from './ports';
import type { DailyPostResult } from './posts';
import { readStreak } from './streak';

type Reply<T> = { status: number; body: T | ApiErrorBody };

function fail(status: number, code: ApiErrorCode, message: string): Reply<never> {
  return { status, body: { error: { code, message } } };
}

// ---------------------------------------------------------------------------
// Snoovatars

/** A cached snoovatar URL is fetched again after this long. */
export const AVATAR_TTL_MS = 24 * 3600 * 1000;
/** At most this many snoovatar lookups per request; the rest fill in on later requests. */
export const AVATAR_FETCH_MAX = 12;

type AvatarEntry = { u: string; t: number };

function parseAvatar(raw: string | undefined): AvatarEntry | null {
  if (raw === undefined) return null;
  try {
    const e = JSON.parse(raw) as AvatarEntry;
    return typeof e.u === 'string' && typeof e.t === 'number' ? e : null;
  } catch {
    return null;
  }
}

const avatarField = (name: string): string => name.toLowerCase();

/**
 * The snoovatar URL for each name that has one, from the 24 h cache, with
 * lookups for missing or old entries. Only URLs on Reddit's own image hosts
 * are kept. Never throws: a failed lookup leaves the name without a picture.
 */
export async function avatarsFor(deps: Deps, names: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(names.filter((n) => n !== ''))];
  if (unique.length === 0) return out;
  try {
    const key = keys.avatars();
    const now = deps.now().getTime();
    const cached = await Promise.all(unique.map((n) => deps.redis.hGet(key, avatarField(n))));
    const stale: string[] = [];
    unique.forEach((name, i) => {
      const e = parseAvatar(cached[i]);
      if (e !== null && isRedditImageUrl(e.u)) out.set(name, e.u);
      if (e === null || now - e.t >= AVATAR_TTL_MS) stale.push(name);
    });
    const fetched = await Promise.all(
      stale.slice(0, AVATAR_FETCH_MAX).map(async (name) => {
        try {
          return { name, url: (await deps.reddit.snoovatarUrl(name)) ?? '' };
        } catch (e) {
          deps.log.warn('snoovatar lookup failed', e);
          return null;
        }
      })
    );
    const fields: Record<string, string> = {};
    for (const f of fetched) {
      if (f === null) continue;
      const url = isRedditImageUrl(f.url) ? f.url : '';
      fields[avatarField(f.name)] = JSON.stringify({ u: url, t: now } satisfies AvatarEntry);
      if (url === '') out.delete(f.name);
      else out.set(f.name, url);
    }
    if (Object.keys(fields).length > 0) {
      await deps.redis.hSet(key, fields);
      // Entries are rewritten at most daily; the whole cache goes when nobody played for two days.
      await deps.redis.expire(key, 2 * 86_400);
    }
  } catch (e) {
    deps.log.warn('snoovatars unavailable', e);
  }
  return out;
}

/** Copies of the rows with `avatarUrl` set where the player has one. */
export async function withAvatars<T extends LeaderRow>(deps: Deps, rows: readonly T[]): Promise<T[]> {
  const urls = await avatarsFor(
    deps,
    rows.map((r) => r.name)
  );
  return rows.map((r) => {
    const url = urls.get(r.name);
    return url === undefined ? r : { ...r, avatarUrl: url };
  });
}

/** Drops a user's cached snoovatar (account deletion). */
export async function forgetAvatar(redis: RedisPort, name: string): Promise<void> {
  await redis.hDel(keys.avatars(), [avatarField(name)]);
}

// ---------------------------------------------------------------------------
// The day's facts for the recap

/** After each new scored throw: the throw count, the longest combo (and who), and the furthest zone. */
export async function recordDayStats(redis: RedisPort, day: string, userId: string, s: ThrowSummary): Promise<void> {
  const key = keys.dayStats(day);
  await redis.hIncrBy(key, 'throws', 1);
  const st = await redis.hGetAll(key);
  const fields: Record<string, string> = {};
  if (s.bestCombo > Number(st['combo'] ?? 0)) {
    fields['combo'] = String(s.bestCombo);
    fields['cu'] = userId;
  }
  if (s.zone > Number(st['zone'] ?? -1)) fields['zone'] = String(s.zone);
  if (Object.keys(fields).length > 0) await redis.hSet(key, fields);
  await redis.expire(key, DAY_TTL_S);
}

/** Removes a user's ID from the day facts (account deletion). The counts stay: they hold no user data. */
export async function forgetDayStats(redis: RedisPort, userId: string, day: string): Promise<void> {
  const key = keys.dayStats(day);
  if ((await redis.hGet(key, 'cu')) === userId) await redis.hDel(key, ['cu']);
}

// ---------------------------------------------------------------------------
// Join and flair, on the player's tap only

/** POST /api/subscribe: joins the subreddit as the player. Reddit's rule: only on an explicit tap, never automatically. */
export async function subscribe(deps: Deps): Promise<Reply<SubscribeResponse>> {
  const ctx = deps.context();
  if (ctx.userId === undefined) return fail(401, 'logged_out', 'log in to join');
  const key = keys.profile(ctx.userId);
  if ((await deps.redis.hGet(key, 'sub')) === '1') return { status: 200, body: { subscribed: true } };
  try {
    await deps.reddit.subscribeUser();
  } catch (e) {
    deps.log.error('subscribe failed', e);
    return fail(502, 'platform', 'Reddit did not take the subscription');
  }
  // Reddit has no API to ask whether a user is subscribed; this flag only hides the Join button.
  await deps.redis.hSet(key, { sub: '1' });
  await deps.redis.expire(key, USER_TTL_S);
  return { status: 200, body: { subscribed: true } };
}

const metres = (d: number): string => d.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** The score flair: the player's best distance on any day and their streak. At most 64 characters (Reddit's flair limit). */
export function scoreFlairText(best: number, streak: number): string {
  const line = `Threw a knight ${metres(best)} m`;
  return streak >= 2 ? `${line} · ${streak}-day streak` : line;
}

/** POST /api/flair: sets the player's user flair to their best and streak. The text is the server's; the client sends none. */
export async function setScoreFlair(deps: Deps): Promise<Reply<FlairResponse>> {
  const ctx = deps.context();
  if (ctx.userId === undefined || ctx.username === undefined) return fail(401, 'logged_out', 'log in to set flair');
  if (ctx.subredditName === undefined) return fail(400, 'no_post', 'no subreddit in context');
  const key = keys.profile(ctx.userId);
  const [pb, streak] = await Promise.all([deps.redis.hGet(key, 'pb'), readStreak(deps.redis, ctx.userId, utcDay(deps.now()))]);
  if (pb === undefined) return fail(409, 'not_played', 'score a throw first');
  const text = scoreFlairText(Number(pb), streak);
  try {
    await deps.reddit.setUserFlair({ subredditName: ctx.subredditName, username: ctx.username, text });
  } catch (e) {
    deps.log.error('flair failed', e);
    return fail(502, 'platform', 'Reddit did not take the flair');
  }
  // From now on a streak milestone keeps the distance in the flair (game.ts maybeFlair).
  await deps.redis.hSet(key, { fs: '1' });
  await deps.redis.expire(key, USER_TTL_S);
  return { status: 200, body: { text } };
}

// ---------------------------------------------------------------------------
// The app's comments on the daily post

export const HOW_TO_TEXT = [
  'How to play: tap once to lock the angle, tap again to swing the hammer. Every bomb he touches launches him on; chain them without touching the ground for a combo. In the air, tap BOOST for an extra kick.',
  'Five throws a day, your best one counts. After your fifth, leave a bomb with your name on tomorrow\'s field. Post your throw below.',
].join('\n\n');

/**
 * Pins the app's how-to comment on the day's post, once. Score comments then
 * reply to it, as the Devvit rules ask. Never throws.
 */
export async function ensurePinned(deps: Deps, day: string, postId: string): Promise<void> {
  const key = keys.dayApp(day);
  try {
    if ((await deps.redis.hSetNX(key, 'pin', 'pending')) !== 1) return;
    await deps.redis.expire(key, DAY_TTL_S);
    try {
      const c = await deps.reddit.submitAppComment({ postId, text: HOW_TO_TEXT, sticky: true });
      await deps.redis.hSet(key, { pin: c.id });
    } catch (e) {
      // Give the claim back: the next scheduler run or menu tap tries again.
      await deps.redis.hDel(key, ['pin']);
      deps.log.warn('how-to comment not posted', e);
    }
  } catch (e) {
    deps.log.warn('how-to comment skipped', e);
  }
}

/** The how-to pin for the day's post once the post exists (scheduler, install trigger, moderator menu). Never throws. */
export async function pinFor(deps: Deps, day: string, r: DailyPostResult): Promise<void> {
  if (r.status === 'pending') return;
  await ensurePinned(deps, day, r.postId);
}

/** The app's pinned comment on the day's post, for score comments to reply to; undefined when there is none. */
export async function pinnedComment(redis: RedisPort, day: string): Promise<string | undefined> {
  const id = await redis.hGet(keys.dayApp(day), 'pin');
  return id !== undefined && id.startsWith('t1_') ? id : undefined;
}

const DEADPAN = [
  'No knights were harmed. Several were inconvenienced.',
  'The catapult has asked for a day off. Request denied.',
  'The castle would like its knights back, please.',
  'Somewhere in the Fen, a helmet is still rolling.',
  'The bombs have been restocked. Nobody asked where from.',
  'Same time tomorrow. Bring a spare knight.',
  'The operator says his arm is fine. It is not fine.',
  'Tomorrow the field moves. The knights do not get a say.',
];

/** The deadpan closing line of a day's recap: the same line for the same day. */
export function deadpanLine(day: string): string {
  return DEADPAN[hashString(day, 7) % DEADPAN.length] ?? DEADPAN[0] ?? '';
}

const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export type RecapFacts = {
  dayNo: number;
  top: { name: string; distance: number }[];
  players: number;
  throws: number;
  combo: number;
  comboBy: string | null;
  zone: number;
  day: string;
};

/** The recap comment: the top three, the counts, the longest combo, the furthest zone, and one deadpan line. */
export function recapText(f: RecapFacts): string {
  const podium = f.top.slice(0, 3).map((r, i) => `${i + 1}. u/${r.name}: ${metres(r.distance)} m`);
  const facts = [`${plural(f.throws, 'throw', 'throws')} by ${plural(f.players, 'knight', 'knights')}.`];
  if (f.combo >= 2) facts.push(f.comboBy !== null ? `Longest combo: x${f.combo}, by u/${f.comboBy}.` : `Longest combo: x${f.combo}.`);
  const zone = zoneName(f.day, f.zone);
  facts.push(`Furthest anyone got: ${zone}.`);
  return [`Day ${f.dayNo} is about to close. The final board:`, podium.join('\n'), facts.join(' '), deadpanLine(f.day)].join('\n\n');
}

export type RecapResult = 'posted' | 'exists' | 'no_post' | 'no_players';

/**
 * Posts the day's recap as the app on the day's post, once per day. Skipped
 * when the day has no post or nobody played. A failed Reddit call gives the
 * claim back and throws, so a second run can post it.
 */
export async function postRecap(deps: Deps, day: string): Promise<RecapResult> {
  const { redis } = deps;
  const postId = await redis.get(keys.post(day));
  if (postId === undefined || postId === '') return 'no_post';
  const players = await redis.zCard(keys.board(day));
  if (players === 0) return 'no_players';
  const key = keys.dayApp(day);
  if ((await redis.hSetNX(key, 'recap', 'pending')) !== 1) return 'exists';
  await redis.expire(key, DAY_TTL_S);
  try {
    const [top, st, firstRaw] = await Promise.all([topRows(redis, day, 3), redis.hGetAll(keys.dayStats(day)), redis.hGet(keys.app(), 'firstDay')]);
    const first = firstRaw !== undefined && isValidDay(firstRaw) ? firstRaw : FIRST_DAY;
    const cu = st['cu'];
    let comboBy: string | null = null;
    if (cu !== undefined) {
      const raw = await redis.hGet(keys.best(day), cu);
      try {
        comboBy = raw === undefined ? null : ((JSON.parse(raw) as { n?: unknown }).n as string | undefined) ?? null;
      } catch {
        comboBy = null;
      }
    }
    const text = recapText({
      day,
      dayNo: dayNumber(day, first),
      top: top.map((r) => ({ name: r.name, distance: r.distance })),
      players,
      // The counter started with this feature: never fewer throws than players.
      throws: Math.max(players, Number(st['throws'] ?? 0)),
      combo: Number(st['combo'] ?? 0),
      comboBy: typeof comboBy === 'string' ? comboBy : null,
      zone: Number(st['zone'] ?? 0),
    });
    const c = await deps.reddit.submitAppComment({ postId, text, sticky: false });
    await redis.hSet(key, { recap: c.id });
    return 'posted';
  } catch (e) {
    await redis.hDel(key, ['recap']);
    throw e;
  }
}
