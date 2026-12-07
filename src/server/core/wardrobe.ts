/**
 * The player's cosmetics on the server: one hash per user (keys.wardrobe),
 * field v the JSON WardrobeState, field pr the last practice records counted
 * (so a retried practice answer counts once). Every change comes from a
 * throw the server replayed itself, or from a buy, equip, or chest call it
 * checks with the shared rules (src/shared/wardrobe.ts, unlocks.ts).
 */
import { checkPractice, encodeRecord, parseThrowRecord, type ChestResponse, type PracticeResponse, type WardrobeResponse } from '../../shared/api';
import { utcDay } from '../../shared/days';
import { dailyMissions, evaluateMissions, type ThrowSummary } from '../../shared/missions';
import { applyThrow, buyItem, equip, factsOf, openChest, parseWardrobe, viewOf, WARDROBE_ON, type WardrobeState, type WardrobeView } from '../../shared/wardrobe';
import { fail, postInfo, readUserDay, type Reply } from './game';
import { keys, USER_TTL_S } from './keys';
import { loadField } from './placements';
import type { Deps, RedisPort } from './ports';
import { readStreak } from './streak';

/** Practice records remembered for retries. */
const PRACTICE_SEEN = 20;

export async function readWardrobe(redis: RedisPort, uid: string): Promise<WardrobeState> {
  return parseWardrobe(await redis.hGet(keys.wardrobe(uid), 'v'));
}

async function writeWardrobe(redis: RedisPort, uid: string, w: WardrobeState, extra: Record<string, string> = {}): Promise<void> {
  await redis.hSet(keys.wardrobe(uid), { v: JSON.stringify(w), ...extra });
  await redis.expire(keys.wardrobe(uid), USER_TTL_S);
}

export async function wardrobeView(redis: RedisPort, uid: string): Promise<WardrobeView> {
  return viewOf(await readWardrobe(redis, uid));
}

/** After a scored throw is committed: count it (and the day, on its first scored throw). Never fails the throw. */
export async function recordScored(deps: Deps, uid: string, day: string, summary: ThrowSummary, streak: number): Promise<{ wardrobe: WardrobeView; unlocked: string[] } | null> {
  if (!WARDROBE_ON) return null;
  try {
    const r = applyThrow(await readWardrobe(deps.redis, uid), factsOf(summary), day, streak);
    await writeWardrobe(deps.redis, uid, r.state);
    return { wardrobe: viewOf(r.state), unlocked: r.unlocked };
  } catch (e) {
    deps.log.warn('wardrobe not updated', e);
    return null;
  }
}

/** POST /api/practice { record }: replays a practice throw after the day's scored throws and counts it. */
export async function practice(deps: Deps, body: unknown): Promise<Reply<PracticeResponse>> {
  const ctx = deps.context();
  if (ctx.userId === undefined) return fail(401, 'logged_out', 'log in to keep cosmetics on the server');
  const uid = ctx.userId;
  if (typeof body !== 'object' || body === null || !('record' in body)) return fail(400, 'bad_request', 'body must be { record }');
  const parsed = parseThrowRecord((body as { record: unknown }).record);
  if (!parsed.ok) return fail(400, 'invalid_throw', parsed.reason);
  const record = parsed.record;
  const post = postInfo(ctx, deps.now());
  if (record.day !== post.day) return fail(400, 'wrong_day', `this post is for ${post.day}`);
  const code = encodeRecord(record);
  const seenRaw = (await deps.redis.hGet(keys.wardrobe(uid), 'pr')) ?? '';
  const seen = seenRaw === '' ? [] : seenRaw.split('\n');
  const w0 = await readWardrobe(deps.redis, uid);
  if (seen.includes(code)) return { status: 200, body: { wardrobe: viewOf(w0), unlocked: [] } };
  const ud = await readUserDay(deps, uid, post.day);
  const { field } = await loadField(deps, post.day);
  const check = checkPractice(
    ud.throws.map((t) => t.record),
    record,
    field
  );
  if (!check.ok) return fail(422, check.code, check.reason);
  const r = applyThrow(w0, factsOf(check.summary), null);
  await writeWardrobe(deps.redis, uid, r.state, { pr: [...seen, code].slice(-PRACTICE_SEEN).join('\n') });
  return { status: 200, body: { wardrobe: viewOf(r.state), unlocked: r.unlocked } };
}

function idOf(body: unknown): string | null {
  return typeof body === 'object' && body !== null && typeof (body as { id?: unknown }).id === 'string' ? (body as { id: string }).id : null;
}

/** POST /api/wardrobe/buy { id }. */
export async function buy(deps: Deps, body: unknown): Promise<Reply<WardrobeResponse>> {
  const uid = deps.context().userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to keep cosmetics on the server');
  const id = idOf(body);
  if (id === null) return fail(400, 'bad_request', 'body must be { id }');
  const r = buyItem(await readWardrobe(deps.redis, uid), id);
  if (!r.ok) return fail(409, 'bad_request', r.reason);
  await writeWardrobe(deps.redis, uid, r.state);
  return { status: 200, body: { wardrobe: viewOf(r.state) } };
}

/** POST /api/wardrobe/equip { loadout }: slots that are not owned keep what is worn. */
export async function wear(deps: Deps, body: unknown): Promise<Reply<WardrobeResponse>> {
  const uid = deps.context().userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to keep cosmetics on the server');
  const loadout = typeof body === 'object' && body !== null ? (body as { loadout?: unknown }).loadout : undefined;
  if (typeof loadout !== 'object' || loadout === null) return fail(400, 'bad_request', 'body must be { loadout }');
  const next = equip(await readWardrobe(deps.redis, uid), loadout as Record<string, unknown>);
  await writeWardrobe(deps.redis, uid, next);
  return { status: 200, body: { wardrobe: viewOf(next) } };
}

/** POST /api/wardrobe/chest: today's crown chest, once, after all three missions. */
export async function chest(deps: Deps): Promise<Reply<ChestResponse>> {
  const ctx = deps.context();
  const uid = ctx.userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to keep cosmetics on the server');
  const now = deps.now();
  const day = postInfo(ctx, now).day;
  const ud = await readUserDay(deps, uid, day);
  const crown = evaluateMissions(
    dailyMissions(day),
    ud.throws.map((t) => t.result)
  ).crown;
  if (!crown) return fail(409, 'bad_request', 'the chest opens after all three missions');
  const streak = await readStreak(deps.redis, uid, utcDay(now));
  const r = openChest(await readWardrobe(deps.redis, uid), uid, day, streak);
  if (!r.ok) return fail(409, 'bad_request', r.reason);
  await writeWardrobe(deps.redis, uid, r.state);
  return { status: 200, body: { wardrobe: viewOf(r.state), item: r.item, stars: r.stars } };
}
