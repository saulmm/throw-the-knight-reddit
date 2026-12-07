/**
 * Players shape tomorrow, on the server: storing placements for tomorrow's
 * field, freezing a day's list once, building the day's field from it,
 * counting launches, reports, the moderator list, and deletion. The rules are
 * in src/shared/placements.ts. Docs: docs/placements.md.
 *
 * Per-user index fields (u:<uid>:idx): p:<day> when the user placed for that
 * day, r:<day> when the user reported an object of that day.
 */
import type {
  ApiErrorBody,
  ApiErrorCode,
  BuilderRow,
  BuilderStats,
  BuildersResponse,
  PlacementView,
  PublicPlacement,
  ReportResponse,
  ThanksResponse,
} from '../../shared/api';
import { addDays, utcDay } from '../../shared/days';
import {
  ANON_NAME,
  PLACE_RULES,
  anonymiseOwner,
  blockedSpans,
  checkPlacement,
  countableLaunches,
  fieldForDay,
  parsePlacementInput,
  placeableKinds,
  publicPlacements,
  selectPlacements,
  crewPlacements,
  CREW_OWNER,
  isCrewName,
} from '../../shared/placements';
import type { Candidate, FrozenPlacement, PlacementInput } from '../../shared/placements';
import { isValidDay } from '../../shared/sim/rng';
import type { Field, SimEvent } from '../../shared/sim/types';
import { avatarsFor } from './community';
import { DAY_TTL_S, keys, USER_TTL_S } from './keys';
import type { Deps, RedisPort } from './ports';
import { readStreak } from './streak';

type Reply<T> = { status: number; body: T | ApiErrorBody };

function fail(status: number, code: ApiErrorCode, message: string): Reply<never> {
  return { status, body: { error: { code, message } } };
}

function ok<T>(body: T): Reply<T> {
  return { status: 200, body };
}

/**
 * A frozen list stays as long as a replay of its day can be asked for:
 * shared-throw posts live on. Refreshed by nothing; 800 days from the freeze.
 */
export const FROZEN_TTL_S = USER_TTL_S;
/** Reported objects stay in the moderator list this long. */
export const MOD_KEEP_DAYS = 30;
/** An owner whose object passed the report threshold this recently is left out of new selections. */
export const FLAG_DAYS = 14;
export const TOP_BUILDERS = 10;

// ---------------------------------------------------------------------------
// Fields

const baseCache = new Map<string, Field>();
const dayCache = new Map<string, Field>();

function remember(cache: Map<string, Field>, key: string, make: () => Field): Field {
  let f = cache.get(key);
  if (f === undefined) {
    f = make();
    if (cache.size >= 4) cache.delete(cache.keys().next().value ?? '');
    cache.set(key, f);
  }
  return f;
}

/** A day's generated field without player objects: placements are checked against it. */
export function baseField(day: string): Field {
  return remember(baseCache, day, () => fieldForDay(day, []));
}

/** A day's field with its frozen list. Names are not part of the key: they do not change the field. */
export function dayField(day: string, frozen: readonly FrozenPlacement[]): Field {
  const sig = frozen.map((p) => `${p.id}:${p.kind}:${p.x}:${p.y ?? ''}`).join(',');
  return remember(dayCache, `${day}|${sig}`, () => fieldForDay(day, frozen));
}

// ---------------------------------------------------------------------------
// Stored shapes

type StoredCandidate = { k: string; x: number; y?: number; n: string; s: number };

function parseCandidate(owner: string, raw: string | undefined): Candidate | null {
  if (raw === undefined) return null;
  try {
    const c = JSON.parse(raw) as StoredCandidate;
    if (typeof c.k !== 'string' || typeof c.x !== 'number' || typeof c.n !== 'string') return null;
    const base = { owner, name: c.n, kind: c.k, x: c.x, streak: typeof c.s === 'number' ? c.s : 0 };
    return typeof c.y === 'number' ? { ...base, y: c.y } : base;
  } catch {
    return null;
  }
}

function inputOf(c: { kind: string; x: number; y?: number }): PlacementInput {
  return c.y === undefined ? { kind: c.kind, x: c.x } : { kind: c.kind, x: c.x, y: c.y };
}

/** The frozen list of a day, or null when the day is not frozen. Hidden tags come from h:<id> fields. */
export async function readFrozen(redis: RedisPort, day: string): Promise<FrozenPlacement[] | null> {
  const h = await redis.hGetAll(keys.frozen(day));
  const v = h['v'];
  if (v === undefined) return null;
  let list: FrozenPlacement[];
  try {
    list = JSON.parse(v) as FrozenPlacement[];
  } catch {
    throw new Error(`frozen list of ${day} is damaged`);
  }
  return list.map((p) => (h[`h:${p.id}`] !== undefined ? { ...p, hidden: true } : p));
}

/** Owners whose objects passed the report threshold in the last FLAG_DAYS days. */
async function flaggedOwners(redis: RedisPort, day: string): Promise<Set<string>> {
  const out = new Set<string>();
  const since = addDays(day, -FLAG_DAYS);
  for (const raw of Object.values(await redis.hGetAll(keys.modPlacements()))) {
    const e = parseModEntry(raw);
    if (e !== null && e.u !== null && e.r >= PLACE_RULES.reportThreshold && e.d >= since) out.add(e.u);
  }
  return out;
}

/**
 * The frozen list of `day`, freezing it first when needed. Freezing happens
 * once: the first caller writes with hSetNX, and every caller returns what is
 * stored. A future day is never frozen. A day without candidates writes
 * nothing (placing for it is closed once it begins, see putPlacement).
 */
export async function ensureFrozen(deps: Deps, day: string): Promise<FrozenPlacement[]> {
  const { redis } = deps;
  const stored = await readFrozen(redis, day);
  if (stored !== null) return stored;
  if (day > utcDay(deps.now())) return [];
  const raw = await redis.hGetAll(keys.placements(day));
  const owners = Object.keys(raw);
  // Nothing placed: nothing is written. The crew's bombs are never added here, only when the day's post is created
  // (freezeForNewPost): a day already played without them must keep its field, whatever version is installed.
  if (owners.length === 0) return [];
  const flagged = await flaggedOwners(redis, day);
  const candidates = owners
    .filter((u) => !flagged.has(u))
    .map((u) => parseCandidate(u, raw[u]))
    .filter((c): c is Candidate => c !== null);
  const frozen = selectPlacements(day, candidates, baseField(day));
  const key = keys.frozen(day);
  if ((await redis.hSetNX(key, 'v', JSON.stringify(frozen))) === 1) {
    await redis.expire(key, FROZEN_TTL_S);
    deps.log.info(`placements: froze ${day} with ${frozen.length} of ${owners.length}`);
  }
  return (await readFrozen(redis, day)) ?? frozen;
}

/**
 * The freeze when the day's post is being created (posts.ts, before the post exists, so nobody has played the day):
 * the players' objects as ensureFrozen does, or, when nobody placed for the day, the catapult crew's bombs. Only this
 * call ever adds crew bombs, and only for a day without a post yet: a day already played keeps its field.
 */
export async function freezeForNewPost(deps: Deps, day: string): Promise<FrozenPlacement[]> {
  const { redis } = deps;
  const stored = await readFrozen(redis, day);
  if (stored !== null) return stored;
  if (Object.keys(await redis.hGetAll(keys.placements(day))).length > 0) return ensureFrozen(deps, day);
  const crew = crewPlacements(day, baseField(day));
  if (crew.length === 0) return [];
  const key = keys.frozen(day);
  if ((await redis.hSetNX(key, 'v', JSON.stringify(crew))) === 1) {
    await redis.expire(key, FROZEN_TTL_S);
    deps.log.info(`placements: froze ${day} with ${crew.length} crew bombs`);
  }
  return (await readFrozen(redis, day)) ?? crew;
}

/** The field to score and replay a day's throws on. */
export async function loadField(deps: Deps, day: string): Promise<{ field: Field; frozen: FrozenPlacement[] }> {
  const frozen = await ensureFrozen(deps, day);
  return { field: dayField(day, frozen), frozen };
}

export async function publicFrozen(redis: RedisPort, day: string): Promise<PublicPlacement[]> {
  return publicPlacements((await readFrozen(redis, day)) ?? []);
}

/** The public list with each named owner's snoovatar, for the thanks row on the end card. Hidden names get none. */
export async function placementsWithAvatars(deps: Deps, list: readonly PublicPlacement[]): Promise<PublicPlacement[]> {
  const named = list.filter((p) => p.name !== ANON_NAME && !isCrewName(p.name));
  if (named.length === 0) return [...list];
  const urls = await avatarsFor(
    deps,
    named.map((p) => p.name)
  );
  return list.map((p) => {
    const url = p.name === ANON_NAME || isCrewName(p.name) ? undefined : urls.get(p.name);
    return url === undefined ? p : { ...p, avatarUrl: url };
  });
}

// ---------------------------------------------------------------------------
// GET / POST / DELETE /api/placement

function endOfDay(day: string): string {
  return `${addDays(day, 1)}T00:00:00.000Z`;
}

async function view(deps: Deps, uid: string): Promise<PlacementView> {
  const today = utcDay(deps.now());
  const target = addDays(today, 1);
  const [best, raw] = await Promise.all([deps.redis.hGet(keys.userDay(uid, today), 'best'), deps.redis.hGet(keys.placements(target), uid)]);
  const mine = parseCandidate(uid, raw);
  const field = baseField(target);
  return {
    day: target,
    open: best !== undefined,
    closesAt: endOfDay(today),
    mine: mine === null ? null : inputOf(mine),
    kinds: placeableKinds().map((k) => ({ id: k.id, hang: k.hang })),
    rules: { minX: PLACE_RULES.minX, maxX: PLACE_RULES.maxX, minGap: PLACE_RULES.minGap, quantum: PLACE_RULES.quantum },
    blocked: blockedSpans(field),
    objects: field.objects.map((o) => ({ kind: o.kind, x: o.x, y: o.y })),
  };
}

export async function getPlacement(deps: Deps): Promise<Reply<PlacementView>> {
  const uid = deps.context().userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to place an object');
  return ok(await view(deps, uid));
}

async function touchPlacementIndex(redis: RedisPort, uid: string, field: string): Promise<void> {
  await redis.hSet(keys.index(uid), { [field]: '1' });
  await redis.expire(keys.index(uid), USER_TTL_S);
}

export async function putPlacement(deps: Deps, body: unknown): Promise<Reply<PlacementView>> {
  const ctx = deps.context();
  const uid = ctx.userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to place an object');
  const parsed = parsePlacementInput(body);
  if (!parsed.ok) return fail(400, 'bad_request', parsed.reason);
  const { redis } = deps;
  const today = utcDay(deps.now());
  const target = addDays(today, 1);
  if ((await redis.hGet(keys.userDay(uid, today), 'best')) === undefined) return fail(409, 'not_played', 'score a throw today first');
  const reason = checkPlacement(parsed.input, baseField(target));
  if (reason !== null) return fail(422, 'invalid_placement', reason);
  const streak = await readStreak(redis, uid, today);
  const stored: StoredCandidate = { k: parsed.input.kind, x: parsed.input.x, n: ctx.username ?? 'player', s: streak };
  if (parsed.input.y !== undefined) stored.y = parsed.input.y;
  const key = keys.placements(target);
  await redis.hSet(key, { [uid]: JSON.stringify(stored) });
  await redis.expire(key, DAY_TTL_S);
  await touchPlacementIndex(redis, uid, `p:${target}`);
  // A request that started before midnight and wrote after it is too late: the day may be frozen already.
  if (utcDay(deps.now()) >= target || (await readFrozen(redis, target)) !== null) {
    await redis.hDel(key, [uid]);
    return fail(400, 'day_closed', 'tomorrow has begun; place on the next field');
  }
  return ok(await view(deps, uid));
}

/**
 * Without a day: removes the caller's placement for tomorrow. With a day that
 * is frozen: removes the caller's name from their object on that day's field
 * (the object stays, so scored throws stay valid).
 */
export async function deletePlacement(deps: Deps, dayParam: string | undefined): Promise<Reply<PlacementView>> {
  const uid = deps.context().userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in first');
  const { redis } = deps;
  if (dayParam === undefined || dayParam === '') {
    const target = addDays(utcDay(deps.now()), 1);
    await redis.hDel(keys.placements(target), [uid]);
    return ok(await view(deps, uid));
  }
  if (!isValidDay(dayParam)) return fail(400, 'bad_request', 'day must be YYYY-MM-DD');
  const frozen = await readFrozen(redis, dayParam);
  if (frozen === null || !frozen.some((p) => p.owner === uid)) return fail(404, 'not_found', 'you have no object on that day');
  await redis.hSet(keys.frozen(dayParam), { v: JSON.stringify(anonymiseOwner(frozen, uid)) });
  return ok(await view(deps, uid));
}

// ---------------------------------------------------------------------------
// Counting

/**
 * After a scored throw: +1 for each placed object that launched the knight
 * (once per throw), and +1 to its owner's total. Never for the thrower's own
 * objects. The caller calls this only for a new scored throw, never a retry.
 */
export async function countLaunches(
  deps: Deps,
  day: string,
  thrower: string,
  field: Field,
  frozen: readonly FrozenPlacement[],
  events: readonly SimEvent[]
): Promise<string[]> {
  const ids = countableLaunches(field, events, frozen, thrower);
  if (ids.length === 0) return ids;
  const { redis } = deps;
  for (const id of ids) {
    await redis.hIncrBy(keys.launches(day), id, 1);
    const owner = frozen.find((p) => p.id === id)?.owner ?? null;
    if (owner !== null) {
      await redis.hIncrBy(keys.profile(owner), 'pl', 1);
      await redis.expire(keys.profile(owner), USER_TTL_S);
    }
  }
  await redis.expire(keys.launches(day), DAY_TTL_S);
  return ids;
}

async function launchesOf(
  redis: RedisPort,
  day: string,
  frozen: readonly FrozenPlacement[] | null,
  uid: string
): Promise<{ id: string; launches: number; thanks: number } | null> {
  const mine = frozen?.find((p) => p.owner === uid);
  if (mine === undefined) return null;
  const [launches, thanks] = await Promise.all([redis.hGet(keys.launches(day), mine.id), redis.hGet(keys.launches(day), `t:${mine.id}`)]);
  return { id: mine.id, launches: Number(launches ?? 0), thanks: Number(thanks ?? 0) };
}

/** The caller's counters for the post's day. `frozenToday` is the day's list when the caller has it already. */
export async function builderStats(redis: RedisPort, uid: string, day: string, frozenToday?: readonly FrozenPlacement[]): Promise<BuilderStats> {
  const yesterday = addDays(day, -1);
  const [todayList, yList, total] = await Promise.all([
    frozenToday ?? readFrozen(redis, day),
    readFrozen(redis, yesterday),
    redis.hGet(keys.profile(uid), 'pl'),
  ]);
  const [t, y] = await Promise.all([launchesOf(redis, day, todayList, uid), launchesOf(redis, yesterday, yList, uid)]);
  return { today: t, yesterday: y, total: Number(total ?? 0) };
}

/** GET /api/builders?day=: the top objects of a day by launches, with names. */
export async function builders(deps: Deps, day: string): Promise<Reply<BuildersResponse>> {
  if (!isValidDay(day)) return fail(400, 'bad_request', 'day must be YYYY-MM-DD');
  if (day > utcDay(deps.now())) return fail(400, 'wrong_day', 'this day has not started');
  const [frozen, counts] = await Promise.all([readFrozen(deps.redis, day), deps.redis.hGetAll(keys.launches(day))]);
  const pub = publicPlacements(frozen ?? []);
  const scored = pub
    .map((p) => ({ p, launches: Number(counts[p.id] ?? 0) }))
    .filter((r) => r.launches > 0)
    .sort((a, b) => b.launches - a.launches || a.p.x - b.p.x)
    .slice(0, TOP_BUILDERS);
  const rows: BuilderRow[] = [];
  scored.forEach((r, i) => {
    const prev = rows[i - 1];
    const rank = prev !== undefined && prev.launches === r.launches ? prev.rank : i + 1;
    rows.push({ rank, id: r.p.id, kind: r.p.kind, x: r.p.x, name: r.p.name, launches: r.launches });
  });
  return ok({ day, rows });
}

// ---------------------------------------------------------------------------
// Thanks

/** Fields of u:<uid>:th older than this many days are pruned on each thanks. */
export const THANKS_KEEP_DAYS = Math.ceil(DAY_TTL_S / 86_400) + 10;

/**
 * POST /api/thanks { day, placementId }: a fixed "Thanks!" from a player to
 * the owner of a placed object of that day. No text. One thanks per player
 * per object; a repeat answers thanked: false. The count is t:<id> in the
 * day's counter hash (next to the launches); the player's own record is the
 * hash u:<uid>:th, so deleteUser can remove it. A player must have scored a
 * throw that day, cannot thank their own object, and cannot thank an object
 * whose owner deleted their data.
 */
export async function thankPlacement(deps: Deps, body: unknown): Promise<Reply<ThanksResponse>> {
  const uid = deps.context().userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to say thanks');
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail(400, 'bad_request', 'body must be { day, placementId }');
  const b = body as Record<string, unknown>;
  const { day, placementId } = b;
  if (
    Object.keys(b).some((k) => k !== 'day' && k !== 'placementId') ||
    typeof day !== 'string' ||
    typeof placementId !== 'string' ||
    placementId.length === 0 ||
    placementId.length > 8
  ) {
    return fail(400, 'bad_request', 'body must be { day, placementId }');
  }
  const today = utcDay(deps.now());
  if (!isValidDay(day) || day > today) return fail(400, 'bad_request', 'not a played day');
  const { redis } = deps;
  const frozen = await readFrozen(redis, day);
  const obj = frozen?.find((p) => p.id === placementId);
  if (obj === undefined || obj.owner === null) return fail(404, 'not_found', 'no such object');
  if (obj.owner === uid) return fail(400, 'bad_request', 'that is your own object');
  if (obj.owner === CREW_OWNER) return fail(400, 'bad_request', "that is the catapult crew's bomb");
  if ((await redis.hGet(keys.userDay(uid, day), 'best')) === undefined) return fail(409, 'not_played', 'score a throw that day first');
  const ck = keys.launches(day);
  const tk = keys.thanked(uid);
  const field = `t:${placementId}`;
  if ((await redis.hSetNX(tk, `${day}|${placementId}`, '1')) !== 1) {
    return ok({ thanked: false, thanks: Number((await redis.hGet(ck, field)) ?? 0) });
  }
  await redis.expire(tk, USER_TTL_S);
  const thanks = await redis.hIncrBy(ck, field, 1);
  await redis.expire(ck, DAY_TTL_S);
  const oldest = addDays(today, -THANKS_KEEP_DAYS);
  const stale = (await redis.hKeys(tk)).filter((f) => f.slice(0, 10) < oldest);
  if (stale.length > 0) await redis.hDel(tk, stale);
  return ok({ thanked: true, thanks });
}

// ---------------------------------------------------------------------------
// Reports and moderation

/** A reported object in the moderator list. u is null after the owner deleted their data. */
type ModEntry = { d: string; i: string; u: string | null; n: string | null; r: number };

function parseModEntry(raw: string | undefined): ModEntry | null {
  if (raw === undefined) return null;
  try {
    const e = JSON.parse(raw) as ModEntry;
    return typeof e.d === 'string' && typeof e.i === 'string' && typeof e.r === 'number' ? e : null;
  } catch {
    return null;
  }
}

/**
 * POST /api/placement/report { day, objectId }: one report per player per
 * object. A frozen field never changes (scored throws depend on it), so a
 * report cannot remove an object. At PLACE_RULES.reportThreshold reports the
 * name tag is hidden for everyone and the owner is left out of the next
 * selections for FLAG_DAYS days. Every reported object is in the moderator list.
 */
export async function reportPlacement(deps: Deps, body: unknown): Promise<Reply<ReportResponse>> {
  const uid = deps.context().userId;
  if (uid === undefined) return fail(401, 'logged_out', 'log in to report');
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail(400, 'bad_request', 'body must be { day, objectId }');
  const b = body as Record<string, unknown>;
  const { day, objectId } = b;
  if (Object.keys(b).some((k) => k !== 'day' && k !== 'objectId') || typeof day !== 'string' || typeof objectId !== 'string') {
    return fail(400, 'bad_request', 'body must be { day, objectId }');
  }
  if (!isValidDay(day) || day > utcDay(deps.now())) return fail(400, 'bad_request', 'not a played day');
  const { redis } = deps;
  const frozen = await readFrozen(redis, day);
  const obj = frozen?.find((p) => p.id === objectId);
  if (obj === undefined) return fail(404, 'not_found', 'no such object');
  if (obj.owner === uid) return fail(400, 'bad_request', 'that is your own object; remove its name instead');
  if (obj.owner === CREW_OWNER) return fail(400, 'bad_request', "that is the catapult crew's bomb");
  const rk = keys.reports(day);
  if ((await redis.hSetNX(rk, `u:${objectId}:${uid}`, '1')) !== 1) return ok({ reported: false });
  const count = await redis.hIncrBy(rk, `n:${objectId}`, 1);
  await redis.expire(rk, DAY_TTL_S);
  await touchPlacementIndex(redis, uid, `r:${day}`);
  if (count >= PLACE_RULES.reportThreshold) {
    await redis.hSet(keys.frozen(day), { [`h:${objectId}`]: '1' });
  }
  const entry: ModEntry = { d: day, i: objectId, u: obj.owner, n: obj.name, r: count };
  await redis.hSet(keys.modPlacements(), { [`${day}|${objectId}`]: JSON.stringify(entry) });
  await pruneModList(redis, utcDay(deps.now()));
  return ok({ reported: true });
}

async function pruneModList(redis: RedisPort, today: string): Promise<void> {
  const oldest = addDays(today, -MOD_KEEP_DAYS);
  const stale = (await redis.hKeys(keys.modPlacements())).filter((f) => f.slice(0, 10) < oldest);
  if (stale.length > 0) await redis.hDel(keys.modPlacements(), stale);
}

export type ModOption = { label: string; value: string };

/**
 * The moderator menu list: for each reported object, hide its tag or dismiss
 * its reports; for each reported owner, remove their placement that is not
 * frozen yet (tomorrow's).
 */
export async function moderationOptions(deps: Deps): Promise<ModOption[]> {
  const { redis } = deps;
  const target = addDays(utcDay(deps.now()), 1);
  const entries = Object.values(await redis.hGetAll(keys.modPlacements()))
    .map(parseModEntry)
    .filter((e): e is ModEntry => e !== null)
    .sort((a, b) => b.r - a.r || (a.d < b.d ? 1 : -1));
  const out: ModOption[] = [];
  const owners = new Set<string>();
  for (const e of entries) {
    const who = e.n === null ? 'a deleted player' : `u/${e.n}`;
    out.push({ label: `Hide name: ${who}, ${e.d}, object ${e.i} (${e.r} reports)`, value: `hide|${e.d}|${e.i}` });
    out.push({ label: `Dismiss reports: ${who}, ${e.d}, object ${e.i}`, value: `dismiss|${e.d}|${e.i}` });
    if (e.u !== null) owners.add(e.u);
  }
  const pending = await redis.hGetAll(keys.placements(target));
  for (const u of owners) {
    const c = parseCandidate(u, pending[u]);
    if (c !== null) out.push({ label: `Remove placement for ${target}: u/${c.name} at ${c.x} m`, value: `remove|${target}|${u}` });
  }
  return out;
}

/** Runs one moderator option. Returns the toast text. */
export async function moderate(deps: Deps, value: string): Promise<string> {
  const { redis } = deps;
  const [action, day, id] = value.split('|');
  if (day === undefined || !isValidDay(day) || id === undefined || id === '') return 'Not a valid choice';
  if (action === 'hide') {
    await redis.hSet(keys.frozen(day), { [`h:${id}`]: '1' });
    return `Name hidden on object ${id} of ${day}`;
  }
  if (action === 'dismiss') {
    await redis.hDel(keys.modPlacements(), [`${day}|${id}`]);
    await redis.hDel(keys.frozen(day), [`h:${id}`]);
    return `Reports dismissed for object ${id} of ${day}`;
  }
  if (action === 'remove') {
    if ((await readFrozen(redis, day)) !== null) return `${day} is frozen already; hide the name instead`;
    const n = await redis.hDel(keys.placements(day), [id]);
    return n > 0 ? `Placement removed from ${day}` : 'That placement is gone already';
  }
  return 'Not a valid choice';
}

// ---------------------------------------------------------------------------
// Deletion

/**
 * Removes one user's placement data: candidates, reports they made, their
 * entries in the moderator list, and their object counters (launches and
 * thanks). deleteUser removes the user's own thanks record (u:<uid>:th). On frozen days
 * their objects stay with no owner and no name ("a builder"), so that scored
 * throws stay valid.
 */
export async function deletePlacementData(redis: RedisPort, uid: string, indexFields: readonly string[]): Promise<void> {
  for (const f of indexFields) {
    const day = f.slice(2);
    if (!isValidDay(day)) continue;
    if (f.startsWith('p:')) {
      await redis.hDel(keys.placements(day), [uid]);
      const frozen = await readFrozen(redis, day);
      const mine = frozen?.filter((p) => p.owner === uid) ?? [];
      if (frozen !== null && mine.length > 0) {
        await redis.hSet(keys.frozen(day), { v: JSON.stringify(anonymiseOwner(frozen, uid)) });
        await redis.hDel(
          keys.launches(day),
          mine.flatMap((p) => [p.id, `t:${p.id}`])
        );
      }
    } else if (f.startsWith('r:')) {
      const mine = (await redis.hKeys(keys.reports(day))).filter((k) => k.startsWith('u:') && k.endsWith(`:${uid}`));
      if (mine.length > 0) await redis.hDel(keys.reports(day), mine);
    }
  }
  const mod = await redis.hGetAll(keys.modPlacements());
  for (const [field, raw] of Object.entries(mod)) {
    const e = parseModEntry(raw);
    if (e !== null && e.u === uid) await redis.hSet(keys.modPlacements(), { [field]: JSON.stringify({ ...e, u: null, n: null }) });
  }
}
