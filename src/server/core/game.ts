/**
 * The game's server logic, one function per endpoint. Each returns an HTTP
 * status and a JSON body; routes/api.ts only parses the request and sends
 * the answer. Every write is keyed by user ID; logged-out callers store nothing.
 */
import {
  THROWS_PER_DAY,
  POST_DATA_MAX_BYTES,
  byteLength,
  checkThrow,
  decodeRecord,
  encodeRecord,
  parseThrowRecord,
  readPostData,
  sameRecord,
  scoreOf,
} from '../../shared/api';
import type {
  ApiErrorBody,
  ApiErrorCode,
  CommentResponse,
  InitResponse,
  LeaderboardResponse,
  ReplayPostData,
  ReplayResponse,
  ScoredThrow,
  ShareResponse,
  SplashData,
  ThrowResponse,
  ThrowSummary,
} from '../../shared/api';
import { addDays, dateLabel, dayNumber, FIRST_DAY, utcDay } from '../../shared/days';
import { dailyMissions, evaluateMissions } from '../../shared/missions';
import { publicPlacements } from '../../shared/placements';
import { isValidDay } from '../../shared/sim/rng';
import { ZONE_COUNT, zoneName, zoneOfTier } from '../../shared/sim/zones';
import { DAY_TTL_S, keys, LOCK_TTL_S, USER_TTL_S } from './keys';
import { bestEntry, boardRows, ownBoardRow, rankOf, rankOfScore, refreshSummary, topRows, withoutRecords } from './leaderboard';
import { builderStats, countLaunches, ensureFrozen, loadField, placementsWithAvatars, publicFrozen, readFrozen } from './placements';
import { avatarsFor, pinnedComment, recordDayStats, scoreFlairText, withAvatars } from './community';
import type { Deps, RequestContext } from './ports';
import { flairMilestone, flairText, markStreakDay, readStreak, streakEligible } from './streak';
import { touchIndex } from './users';
import { recordScored, wardrobeView } from './wardrobe';

export type Reply<T> = { status: number; body: T | ApiErrorBody };

export function fail(status: number, code: ApiErrorCode, message: string): Reply<never> {
  return { status, body: { error: { code, message } } };
}

function ok<T>(body: T): Reply<T> {
  return { status: 200, body };
}

/** Scored throws on posts older than this are closed (their keys have expired or soon will). */
export const ARCHIVE_DAYS = 30;
export const TOP_INIT = 10;
export const TOP_BOARD = 50;

// ---------------------------------------------------------------------------
// Helpers

type PostInfo = { day: string; kind: 'daily' | 'replay'; replay: ReplayPostData | null };

/** The post's day from its post data, else the server's UTC day. Never a client clock. */
export function postInfo(ctx: RequestContext, now: Date): PostInfo {
  const pd = readPostData(ctx.postData);
  if (pd === null) return { day: utcDay(now), kind: 'daily', replay: null };
  return pd.kind === 'replay' ? { day: pd.day, kind: 'replay', replay: pd } : { day: pd.day, kind: 'daily', replay: null };
}

type StoredThrow = { r: string; s: ThrowSummary };

type UserDay = {
  throws: ScoredThrow[];
  best: number | null;
  crown: boolean;
  commented: boolean;
  shared: boolean;
  journeyId: string | null;
};

function parseThrows(raw: string | undefined): ScoredThrow[] {
  if (raw === undefined) return [];
  try {
    const list = JSON.parse(raw) as StoredThrow[];
    const out: ScoredThrow[] = [];
    for (const t of list) {
      const record = decodeRecord(t.r);
      if (record !== null) out.push({ record, result: t.s });
    }
    return out;
  } catch {
    return [];
  }
}

function serializeThrows(list: readonly ScoredThrow[]): string {
  return JSON.stringify(list.map((t): StoredThrow => ({ r: encodeRecord(t.record), s: t.result })));
}

function toUserDay(h: Record<string, string>): UserDay {
  const best = h['best'];
  return {
    throws: parseThrows(h['t']),
    best: best === undefined ? null : Number(best),
    crown: h['crown'] === '1',
    commented: h['cm'] !== undefined,
    shared: h['sh'] !== undefined,
    journeyId: h['j'] ?? null,
  };
}

export async function readUserDay(deps: Deps, userId: string, day: string): Promise<UserDay> {
  return toUserDay(await deps.redis.hGetAll(keys.userDay(userId, day)));
}

async function firstDay(deps: Deps): Promise<string> {
  const d = await deps.redis.hGet(keys.app(), 'firstDay');
  return d !== undefined && isValidDay(d) ? d : FIRST_DAY;
}

function displayName(ctx: RequestContext): string {
  return ctx.username ?? 'player';
}

// ---------------------------------------------------------------------------
// GET /api/init

export async function init(deps: Deps): Promise<Reply<InitResponse>> {
  const ctx = deps.context();
  const now = deps.now();
  const post = postInfo(ctx, now);
  const { day } = post;
  // The first init of a day freezes its player objects (placements.ts); a future day is never frozen.
  const [first, summary, topWithRecords, frozen] = await Promise.all([
    firstDay(deps),
    deps.redis.hGetAll(keys.summary(day)),
    topRows(deps.redis, day, TOP_INIT),
    ensureFrozen(deps, day),
  ]);
  const missions = dailyMissions(day);
  const base: InitResponse = {
    day,
    dayNumber: dayNumber(day, first),
    dateLabel: dateLabel(day),
    postKind: post.kind,
    user: { loggedIn: false },
    throws: [],
    throwsLeft: THROWS_PER_DAY,
    best: null,
    streak: 0,
    players: Number(summary['players'] ?? 0),
    top: await withAvatars(deps, withoutRecords(topWithRecords)),
    missions: evaluateMissions(missions, []),
    commented: false,
    shared: false,
    serverTime: now.toISOString(),
    placements: await placementsWithAvatars(deps, publicPlacements(frozen)),
  };
  if (ctx.userId === undefined) return ok(base);

  const uid = ctx.userId;
  const [ud, streak, rank, profile, yBest, builder, wardrobe] = await Promise.all([
    readUserDay(deps, uid, day),
    readStreak(deps.redis, uid, utcDay(now)),
    rankOf(deps.redis, day, uid),
    deps.redis.hGetAll(keys.profile(uid)),
    deps.redis.hGet(keys.userDay(uid, addDays(day, -1)), 'best'),
    builderStats(deps.redis, uid, day, frozen),
    wardrobeView(deps.redis, uid),
  ]);
  const out: InitResponse = {
    ...base,
    user: { id: uid, loggedIn: true, ...(ctx.username !== undefined ? { name: ctx.username } : {}) },
    throws: ud.throws,
    throwsLeft: Math.max(0, THROWS_PER_DAY - ud.throws.length),
    best: ud.best,
    streak,
    missions: evaluateMissions(missions, ud.throws.map((t) => t.result)),
    commented: ud.commented,
    shared: ud.shared,
    builder,
    subscribed: profile['sub'] === '1',
    flairSet: profile['fs'] === '1',
    wardrobe,
  };
  const pb = profile['pb'];
  if (rank !== undefined) out.rank = rank;
  if (pb !== undefined) out.personalBest = Number(pb);
  if (yBest !== undefined) out.yesterdayBest = Number(yBest);
  return ok(out);
}

// ---------------------------------------------------------------------------
// POST /api/throw

export async function submitThrow(deps: Deps, body: unknown): Promise<Reply<ThrowResponse>> {
  const ctx = deps.context();
  const now = deps.now();
  if (ctx.userId === undefined) return fail(401, 'logged_out', 'log in to score throws; logged-out play stays on the device');
  const uid = ctx.userId;
  if (typeof body !== 'object' || body === null || Object.keys(body).length !== 1 || !('record' in body)) {
    return fail(400, 'bad_request', 'body must be { record }');
  }
  const parsed = parseThrowRecord((body as { record: unknown }).record);
  if (!parsed.ok) return fail(400, 'invalid_throw', parsed.reason);
  const record = parsed.record;
  const post = postInfo(ctx, now);
  if (post.kind === 'replay') return fail(400, 'replay_post', 'throws are scored on the daily post');
  if (record.day !== post.day) return fail(400, 'wrong_day', `this post is for ${post.day}`);
  const today = utcDay(now);
  if (post.day > today) return fail(400, 'wrong_day', 'this day has not started');
  if (post.day < addDays(today, -ARCHIVE_DAYS)) return fail(400, 'day_closed', 'this day is closed');

  const day = post.day;
  const lockKey = keys.lock(uid);
  const holders = await deps.redis.incrBy(lockKey, 1);
  await deps.redis.expire(lockKey, LOCK_TTL_S);
  if (holders !== 1) return fail(409, 'busy', 'a throw is already being scored; try again');
  try {
    return await scoreLocked(deps, ctx, uid, day, record, now);
  } finally {
    await deps.redis.del(lockKey);
  }
}

async function scoreLocked(
  deps: Deps,
  ctx: RequestContext,
  uid: string,
  day: string,
  record: ScoredThrow['record'],
  now: Date
): Promise<Reply<ThrowResponse>> {
  const { redis } = deps;
  const udKey = keys.userDay(uid, day);
  // The day's field includes its frozen player objects; this freezes the day if no one has yet.
  const { field, frozen } = await loadField(deps, day);
  const tx = await redis.watch(udKey);
  const ud = toUserDay(await redis.hGetAll(udKey));

  // The same record again (a retry after a lost answer) gets the stored result, not a new throw.
  const again = ud.throws.findIndex((t) => sameRecord(t.record, record));
  if (again >= 0) {
    await tx.unwatch();
    const prior = ud.throws[again];
    if (prior === undefined) return fail(500, 'server', 'stored throw missing');
    return ok(await throwReply(deps, uid, day, ud, prior.result, false, now, ud.journeyId));
  }
  const check = checkThrow(
    ud.throws.map((t) => t.record),
    record,
    field
  );
  if (!check.ok) {
    await tx.unwatch();
    const status = check.code === 'no_throws_left' ? 409 : check.code === 'wrong_day' ? 400 : 422;
    return fail(status, check.code, check.reason);
  }
  const summary = check.summary;
  const throws = [...ud.throws, { record, result: summary }];
  const isNewBest = ud.best === null || summary.distance > ud.best;
  const best = isNewBest ? summary.distance : (ud.best ?? summary.distance);
  const state = evaluateMissions(
    dailyMissions(day),
    throws.map((t) => t.result)
  );
  const name = displayName(ctx);

  await tx.multi();
  const fields: Record<string, string> = { t: serializeThrows(throws), best: String(best) };
  if (state.crown) fields['crown'] = '1';
  await tx.hSet(udKey, fields);
  await tx.expire(udKey, DAY_TTL_S);
  if (isNewBest) {
    await tx.zAdd(keys.board(day), { member: uid, score: scoreOf(best) });
    await tx.hSet(keys.best(day), { [uid]: bestEntry(name, best, record) });
    await tx.expire(keys.board(day), DAY_TTL_S);
    await tx.expire(keys.best(day), DAY_TTL_S);
  }
  const committed = await tx.exec();
  if (committed === null) return fail(409, 'busy', 'a throw is already being scored; try again');

  // After the commit: caches, profile, index, streak, flair, telemetry. None of these fail the throw.
  const after: UserDay = { ...ud, throws, best, crown: state.crown };
  await touchIndex(redis, uid, day, now);
  await updateProfile(deps, uid, name, best, summary.stars);
  if (isNewBest) await refreshSummary(redis, day);
  if (ud.throws.length === 0 && streakEligible(day, now)) await markStreakDay(redis, uid, day);
  try {
    await recordDayStats(redis, day, uid, summary);
  } catch (e) {
    deps.log.warn('day stats not recorded', e);
  }
  try {
    await countLaunches(deps, day, uid, field, frozen, check.result.events);
  } catch (e) {
    deps.log.warn('placement launches not counted', e);
  }
  const journeyId = await journey(deps, uid, day, throws.length, best, ud.journeyId);
  const reply = await throwReply(deps, uid, day, after, summary, isNewBest, now, journeyId);
  // Cosmetics: the verified throw counts for stars and unlocks (the first scored throw of a day counts the day).
  const w = await recordScored(deps, uid, day, summary, reply.streak);
  if (w !== null) {
    reply.wardrobe = w.wardrobe;
    reply.unlocked = w.unlocked;
  }
  await maybeFlair(deps, ctx, uid, reply.streak);
  return ok(reply);
}

async function throwReply(
  deps: Deps,
  uid: string,
  day: string,
  ud: UserDay,
  result: ThrowSummary,
  isNewBest: boolean,
  now: Date,
  journeyId: string | null
): Promise<ThrowResponse> {
  const best = ud.best ?? result.distance;
  const [rank, players, top, streak] = await Promise.all([
    rankOfScore(deps.redis, day, scoreOf(best)),
    deps.redis.zCard(keys.board(day)),
    topRows(deps.redis, day, TOP_INIT),
    readStreak(deps.redis, uid, utcDay(now)),
  ]);
  const out: ThrowResponse = {
    result,
    throwsLeft: Math.max(0, THROWS_PER_DAY - ud.throws.length),
    best,
    rank,
    players,
    top: withoutRecords(top),
    streak,
    missions: evaluateMissions(
      dailyMissions(day),
      ud.throws.map((t) => t.result)
    ),
    isNewBest,
  };
  if (journeyId !== null && journeyId !== '') out.journeyId = journeyId;
  return out;
}

async function updateProfile(deps: Deps, uid: string, name: string, best: number, stars: number): Promise<void> {
  const key = keys.profile(uid);
  const pb = await deps.redis.hGet(key, 'pb');
  const fields: Record<string, string> = { name };
  if (pb === undefined || best > Number(pb)) fields['pb'] = String(best);
  await deps.redis.hSet(key, fields);
  if (stars > 0) await deps.redis.hIncrBy(key, 'stars', stars);
  await deps.redis.expire(key, USER_TTL_S);
}

/** Journeys: the first scored throw starts the journey, each throw is progress, the last scored throw ends it with the score. */
async function journey(deps: Deps, uid: string, day: string, count: number, best: number, stored: string | null): Promise<string | null> {
  try {
    let id = stored;
    // The client may have started the journey on the first tap (clientJourneyStart); the first throw then reuses it.
    if (count === 1 && (id === null || id === '')) {
      id = await deps.telemetry.startJourney();
      if (id !== null && id !== '') await deps.redis.hSet(keys.userDay(uid, day), { j: id });
    }
    if (id === null || id === '') return null;
    await deps.telemetry.progress(id, count / THROWS_PER_DAY, 'scored_throw');
    if (count === THROWS_PER_DAY) await endJourneyOnce(deps, uid, day, id, best);
    return id;
  } catch (e) {
    deps.log.warn('journey telemetry failed', e);
    return null;
  }
}

/** Ends the day's journey with the server's best, once: Journeys deny a second end as a duplicate. */
async function endJourneyOnce(deps: Deps, uid: string, day: string, id: string, best: number): Promise<void> {
  const key = keys.userDay(uid, day);
  if ((await deps.redis.hSetNX(key, 'je', '1')) !== 1) return;
  await deps.redis.expire(key, DAY_TTL_S);
  await deps.telemetry.end(id, scoreOf(best));
}

/** The receipt the client telemetry expects; the server logs the real one (platform.ts). */
const CLIENT_RECEIPT = { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: '' } as const;

/**
 * POST /api/telemetry/journey/start: the client's first explicit tap of the
 * day. A logged-in player's journey id goes into their day hash, so the first
 * scored throw continues it. A logged-out player gets no journey and nothing
 * is written.
 */
export async function clientJourneyStart(deps: Deps): Promise<{ journeyId: string; receipt: typeof CLIENT_RECEIPT }> {
  const ctx = deps.context();
  if (ctx.userId === undefined) return { journeyId: '', receipt: CLIENT_RECEIPT };
  const now = deps.now();
  const { day, kind } = postInfo(ctx, now);
  if (kind !== 'daily') return { journeyId: '', receipt: CLIENT_RECEIPT };
  const key = keys.userDay(ctx.userId, day);
  const stored = await deps.redis.hGet(key, 'j');
  if (stored !== undefined && stored !== '') return { journeyId: stored, receipt: CLIENT_RECEIPT };
  const id = await deps.telemetry.startJourney();
  if (id === null || id === '') return { journeyId: '', receipt: CLIENT_RECEIPT };
  if ((await deps.redis.hSetNX(key, 'j', id)) !== 1) return { journeyId: (await deps.redis.hGet(key, 'j')) ?? id, receipt: CLIENT_RECEIPT };
  await deps.redis.expire(key, DAY_TTL_S);
  await touchIndex(deps.redis, ctx.userId, day, now);
  return { journeyId: id, receipt: CLIENT_RECEIPT };
}

/**
 * POST /api/telemetry/journey/end: "Done for today" on the end card, before
 * the last scored throw. Ends the day's journey with the best distance from
 * the server's own records; the request body is ignored. Once per player and
 * day: a later fifth throw does not end it again. Logged out, a replay post,
 * no scored throw or no journey: nothing happens.
 */
export async function clientJourneyEnd(deps: Deps): Promise<{ receipt: typeof CLIENT_RECEIPT }> {
  const ctx = deps.context();
  if (ctx.userId === undefined) return { receipt: CLIENT_RECEIPT };
  const { day, kind } = postInfo(ctx, deps.now());
  if (kind !== 'daily') return { receipt: CLIENT_RECEIPT };
  try {
    const ud = await readUserDay(deps, ctx.userId, day);
    if (ud.throws.length === 0 || ud.best === null || ud.journeyId === null || ud.journeyId === '') return { receipt: CLIENT_RECEIPT };
    await endJourneyOnce(deps, ctx.userId, day, ud.journeyId, ud.best);
  } catch (e) {
    deps.log.warn('journey end failed', e);
  }
  return { receipt: CLIENT_RECEIPT };
}

/** POST /api/telemetry/journey/app-ready: the client's first interactive frame. */
export async function clientAppReady(deps: Deps): Promise<{ receipt: typeof CLIENT_RECEIPT }> {
  await deps.telemetry.appReady();
  return { receipt: CLIENT_RECEIPT };
}

async function maybeFlair(deps: Deps, ctx: RequestContext, uid: string, streak: number): Promise<void> {
  if (ctx.username === undefined || ctx.subredditName === undefined) return;
  try {
    const profile = await deps.redis.hGetAll(keys.profile(uid));
    const milestone = flairMilestone(streak, Number(profile['flair'] ?? 0));
    if (milestone === null) return;
    // A player who set their score flair (community.ts) keeps the distance in it.
    const pb = profile['pb'];
    const text = profile['fs'] === '1' && pb !== undefined ? scoreFlairText(Number(pb), streak) : flairText(milestone);
    await deps.reddit.setUserFlair({ subredditName: ctx.subredditName, username: ctx.username, text });
    await deps.redis.hSet(keys.profile(uid), { flair: String(milestone) });
  } catch (e) {
    deps.log.warn('flair not set', e);
  }
}

// ---------------------------------------------------------------------------
// GET /api/leaderboard

export async function leaderboard(deps: Deps, dayParam: string | undefined): Promise<Reply<LeaderboardResponse>> {
  const ctx = deps.context();
  const now = deps.now();
  const day = dayParam === undefined || dayParam === '' ? postInfo(ctx, now).day : dayParam;
  if (!isValidDay(day)) return fail(400, 'bad_request', 'day must be YYYY-MM-DD');
  if (day > utcDay(now)) return fail(400, 'wrong_day', 'this day has not started');
  const [rows, players, placements] = await Promise.all([
    boardRows(deps.redis, day, TOP_BOARD),
    deps.redis.zCard(keys.board(day)),
    publicFrozen(deps.redis, day),
  ]);
  const out: LeaderboardResponse = { day, players, rows: await withAvatars(deps, rows), placements };
  if (ctx.userId !== undefined) {
    const me = await ownBoardRow(deps.redis, day, ctx.userId);
    if (me !== undefined) out.me = (await withAvatars(deps, [me]))[0] ?? me;
  }
  return ok(out);
}

// ---------------------------------------------------------------------------
// GET /api/splash (contract: docs/splash/README.md)

export async function splash(deps: Deps): Promise<Reply<SplashData>> {
  const ctx = deps.context();
  const now = deps.now();
  const { day } = postInfo(ctx, now);
  const [first, summary] = await Promise.all([firstDay(deps), deps.redis.hGetAll(keys.summary(day))]);
  const out: SplashData = { day, dayNumber: dayNumber(day, first), dateLabel: dateLabel(day), players: Number(summary['players'] ?? 0) };
  const topName = summary['topName'];
  const topDist = summary['topDist'];
  if (topName !== undefined && topDist !== undefined) {
    out.top = { name: `u/${topName}`, distance: Number(topDist) };
    const avatar = (await avatarsFor(deps, [topName])).get(topName);
    if (avatar !== undefined) out.top.avatarUrl = avatar;
  } else {
    // Nobody threw today yet: yesterday's winner is the name to beat (REVIEW-11 #9: a real person on the card every day).
    const y = await deps.redis.hGetAll(keys.summary(addDays(day, -1)));
    const yName = y['topName'];
    const yDist = y['topDist'];
    if (yName !== undefined && yDist !== undefined) {
      out.yesterday = { name: `u/${yName}`, distance: Number(yDist) };
      const avatar = (await avatarsFor(deps, [yName])).get(yName);
      if (avatar !== undefined) out.yesterday.avatarUrl = avatar;
    }
  }
  if (ctx.userId !== undefined) {
    if (ctx.username !== undefined) out.username = ctx.username;
    const [best, streak] = await Promise.all([
      deps.redis.hGet(keys.userDay(ctx.userId, day), 'best'),
      readStreak(deps.redis, ctx.userId, utcDay(now)),
    ]);
    if (best !== undefined) out.best = Number(best);
    out.streak = streak;
    const builder = await builderStats(deps.redis, ctx.userId, day);
    if (builder.today !== null || builder.yesterday !== null || builder.total > 0) {
      out.builder = { yesterday: builder.yesterday?.launches ?? 0, total: builder.total };
      if ((builder.yesterday?.thanks ?? 0) > 0) out.builder.yesterdayThanks = builder.yesterday?.thanks ?? 0;
      // The player's object on today's field (frozen at the day's start): its launches so far.
      if (builder.today !== null) {
        out.builder.today = builder.today.launches;
        if ((builder.today.thanks ?? 0) > 0) out.builder.todayThanks = builder.today.thanks ?? 0;
      }
    }
  }
  return ok(out);
}

// ---------------------------------------------------------------------------
// POST /api/comment

/** A distance as players read it: "1,204.6 m". */
function metres(d: number): string {
  return `${d.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`;
}

/** The fixed comment line: no free text from the client. */
export function commentText(day: string, dayNo: number, best: number, zone: number, streak: number): string {
  const reached = zoneOfTier(zone);
  const squares = Array.from({ length: ZONE_COUNT }, (_, i) => (i <= reached ? '🟩' : '⬜')).join('');
  // A line that sells (advisor, 2026-11-18): the distance first, the lands reached, the streak, then a dare.
  const lines = [`🏰 Throw the Knight, day ${dayNo}: I threw him ${metres(best)}!`, `${squares} ${zoneName(day, reached)}`];
  if (streak >= 2) lines.push(`🔥 ${streak}-day streak`);
  lines.push('Can you beat it?');
  return lines.join('\n\n');
}

export async function comment(deps: Deps): Promise<Reply<CommentResponse>> {
  const ctx = deps.context();
  const now = deps.now();
  if (ctx.userId === undefined) return fail(401, 'logged_out', 'log in to comment');
  const post = postInfo(ctx, now);
  if (ctx.postId === undefined || post.kind !== 'daily') return fail(400, 'no_post', 'comments go on the daily post');
  const uid = ctx.userId;
  const udKey = keys.userDay(uid, post.day);
  const ud = await readUserDay(deps, uid, post.day);
  const bestThrow = bestOf(ud.throws);
  if (ud.best === null || bestThrow === undefined) return fail(409, 'not_played', 'score a throw first');
  // Claim the one comment of the day before calling Reddit; give the claim back if Reddit fails.
  if ((await deps.redis.hSetNX(udKey, 'cm', 'pending')) !== 1) return fail(409, 'already_done', 'one comment per day');
  try {
    const [first, streak, pin] = await Promise.all([firstDay(deps), readStreak(deps.redis, uid, utcDay(now)), pinnedComment(deps.redis, post.day)]);
    const text = commentText(post.day, dayNumber(post.day, first), ud.best, bestThrow.result.zone, streak);
    // The Devvit rules ask score comments to reply to one stickied comment: the app's pinned how-to (community.ts).
    const c = await deps.reddit.submitUserComment(pin !== undefined ? { postId: ctx.postId, text, replyTo: pin } : { postId: ctx.postId, text });
    await deps.redis.hSet(udKey, { cm: c.id });
    return ok({ commentId: c.id, text });
  } catch (e) {
    await deps.redis.hDel(udKey, ['cm']);
    deps.log.error('comment failed', e);
    return fail(502, 'platform', 'Reddit did not take the comment');
  }
}

function bestOf(throws: readonly ScoredThrow[]): ScoredThrow | undefined {
  let best: ScoredThrow | undefined;
  for (const t of throws) if (best === undefined || t.result.distance > best.result.distance) best = t;
  return best;
}

// ---------------------------------------------------------------------------
// POST /api/share

/** Off: the subreddit holds only the daily posts (user, 2026-11-23). Old clients that still ask get a refusal and copy a line. */
const REPLAY_POSTS = false;

export async function share(deps: Deps, body: unknown): Promise<Reply<ShareResponse>> {
  if (!REPLAY_POSTS) return fail(403, 'replay_post', 'replay posts are off');
  const ctx = deps.context();
  const now = deps.now();
  if (ctx.userId === undefined || ctx.username === undefined) return fail(401, 'logged_out', 'log in to share');
  if (ctx.subredditName === undefined) return fail(400, 'no_post', 'no subreddit in context');
  let index: number | undefined;
  if (body !== undefined && body !== null) {
    if (typeof body !== 'object' || Object.keys(body).some((k) => k !== 'throwIndex')) return fail(400, 'bad_request', 'body must be { throwIndex? }');
    const t = (body as { throwIndex?: unknown }).throwIndex;
    if (t !== undefined && (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t >= THROWS_PER_DAY)) {
      return fail(400, 'bad_request', 'throwIndex must be 0, 1 or 2');
    }
    index = t;
  }
  const post = postInfo(ctx, now);
  const uid = ctx.userId;
  const udKey = keys.userDay(uid, post.day);
  const ud = await readUserDay(deps, uid, post.day);
  const chosen = index === undefined ? bestOf(ud.throws) : ud.throws[index];
  if (chosen === undefined) return fail(409, 'not_played', 'no such scored throw');

  const first = await firstDay(deps);
  const n = dayNumber(post.day, first);
  const distance = chosen.result.distance;
  // The throw's place in the day: its replay stands on that throw's field (vary.ts throwField).
  const at = ud.throws.indexOf(chosen);
  const postData: ReplayPostData = { kind: 'replay', day: post.day, rec: encodeRecord(chosen.record), name: ctx.username, distance, ...(at > 0 ? { n: at } : {}) };
  if (byteLength(postData) > POST_DATA_MAX_BYTES) return fail(413, 'too_large', 'the throw does not fit in post data');
  if ((await deps.redis.hSetNX(udKey, 'sh', 'pending')) !== 1) return fail(409, 'already_done', 'one shared throw per day');
  try {
    const title = `u/${ctx.username} threw the knight ${metres(distance)} on day ${n}. Watch it, then beat it!`;
    const p = await deps.reddit.submitReplayPost({
      subredditName: ctx.subredditName,
      title,
      postData,
      fallback: `A replay of a ${metres(distance)} throw on day ${n}. Open the post in the Reddit app to watch it.`,
    });
    await deps.redis.hSet(udKey, { sh: p.id });
    return ok({ postId: p.id, url: p.url });
  } catch (e) {
    await deps.redis.hDel(udKey, ['sh']);
    deps.log.error('share failed', e);
    return fail(502, 'platform', 'Reddit did not take the post');
  }
}

// ---------------------------------------------------------------------------
// GET /api/replay

export async function replay(deps: Deps): Promise<Reply<ReplayResponse>> {
  const post = postInfo(deps.context(), deps.now());
  if (post.replay === null) return fail(404, 'not_found', 'this is not a replay post');
  const record = decodeRecord(post.replay.rec);
  if (record === null || record.day !== post.day) return fail(404, 'not_found', 'the replay data is damaged');
  const ctx = deps.context();
  const [frozen, todayPost] = await Promise.all([readFrozen(deps.redis, post.day), deps.redis.get(keys.post(utcDay(deps.now())))]);
  const out: ReplayResponse = { day: post.day, record, name: post.replay.name, distance: post.replay.distance, placements: publicPlacements(frozen ?? []), ...(post.replay.n !== undefined ? { throwIndex: post.replay.n } : {}) };
  if (todayPost !== undefined && todayPost !== '' && ctx.subredditName !== undefined) {
    out.today = { postId: todayPost, url: `https://www.reddit.com/r/${ctx.subredditName}/comments/${todayPost.replace(/^t3_/, '')}/` };
  }
  return ok(out);
}
