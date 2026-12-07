/**
 * The day's leaderboard: a sorted set of user IDs scored by distance in
 * decimetres, plus a hash with each player's best throw. Ranks are
 * competition ranks: equal distances share a rank (1, 2, 2, 4).
 */
import { decodeRecord, distanceOfScore, earlierThan, encodeRecord } from '../../shared/api';
import type { BoardRow, LeaderRow, LeaderRowWithRecord } from '../../shared/api';
import type { FlierId, ThrowRecord } from '../../shared/sim/types';
import { DAY_TTL_S, keys } from './keys';
import type { RedisPort } from './ports';

/** Above any possible score (the field is under 3 km, so under 30 000 dm). */
const SCORE_CEILING = 1_000_000_000;

export type BestEntry = { n: string; d: number; f: FlierId; r: string };

export function bestEntry(name: string, distance: number, record: ThrowRecord): string {
  const e: BestEntry = { n: name, d: distance, f: record.flier, r: encodeRecord(record) };
  return JSON.stringify(e);
}

function parseBest(raw: string | undefined): BestEntry | null {
  if (raw === undefined) return null;
  try {
    const e = JSON.parse(raw) as BestEntry;
    return typeof e.n === 'string' && typeof e.d === 'number' && typeof e.r === 'string' ? e : null;
  } catch {
    return null;
  }
}

/** Rank of a score: 1 + the number of players with a strictly higher score. */
export async function rankOfScore(redis: RedisPort, day: string, score: number): Promise<number> {
  const key = keys.board(day);
  const above = await redis.zRange(key, score + 1, SCORE_CEILING, { by: 'score', limit: { offset: 0, count: 1 } });
  const first = above[0];
  if (first === undefined) return 1;
  const [idx, card] = await Promise.all([redis.zRank(key, first.member), redis.zCard(key)]);
  return idx === undefined ? 1 : card - idx + 1;
}

export async function rankOf(redis: RedisPort, day: string, userId: string): Promise<number | undefined> {
  const score = await redis.zScore(keys.board(day), userId);
  return score === undefined ? undefined : rankOfScore(redis, day, score);
}

type Entry = { uid: string; row: LeaderRowWithRecord };

/** The top `n` rows, best first, with their records. */
export async function topRows(redis: RedisPort, day: string, n: number): Promise<LeaderRowWithRecord[]> {
  return (await topEntries(redis, day, n)).map((e) => e.row);
}

async function topEntries(redis: RedisPort, day: string, n: number): Promise<Entry[]> {
  const members = await redis.zRange(keys.board(day), 0, n - 1, { by: 'rank', reverse: true });
  const entries = await Promise.all(members.map((m) => redis.hGet(keys.best(day), m.member)));
  const rows: Entry[] = [];
  let rank = 0;
  let lastScore = Number.NaN;
  members.forEach((m, i) => {
    if (m.score !== lastScore) rank = i + 1;
    lastScore = m.score;
    const e = parseBest(entries[i]);
    const record = e === null ? null : decodeRecord(e.r);
    if (e === null || record === null) return;
    rows.push({ uid: m.member, row: { rank, name: e.n, distance: distanceOfScore(m.score), flier: e.f, record } });
  });
  return rows;
}

export function withoutRecords(rows: readonly LeaderRowWithRecord[]): LeaderRow[] {
  return rows.map(({ rank, name, distance, flier }) => ({ rank, name, distance, flier }));
}

/**
 * The player's scored records of a day, in order, from the user-day hash's `t` (game.ts serializeThrows); null when
 * the hash is gone or any record does not decode (the order would not be the scored order).
 */
function scoredRecords(raw: string | undefined): ThrowRecord[] | null {
  if (raw === undefined) return null;
  try {
    const list = JSON.parse(raw) as { r?: unknown }[];
    if (!Array.isArray(list)) return null;
    const out: ThrowRecord[] = [];
    for (const t of list) {
      const record = typeof t.r === 'string' ? decodeRecord(t.r) : null;
      if (record === null) return null;
      out.push(record);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * A row for the board's "watch": with `earlier`, the player's scored throws before the best one (the best throw flew
 * on throwField(field, earlier.length) over their craters; a replay without them ends at another distance). Read
 * from the user-day hash, one hGet per row, so rows stored before this field existed get it too. A row whose
 * throws are gone, or do not hold its record, goes out without `record`: no watch is better than a wrong one.
 */
async function forWatch(redis: RedisPort, day: string, e: Entry): Promise<BoardRow> {
  const { record, ...plain } = e.row;
  const throws = scoredRecords(await redis.hGet(keys.userDay(e.uid, day), 't'));
  const earlier = throws === null ? null : earlierThan(throws, record);
  return earlier === null ? plain : { ...plain, record, earlier };
}

/** The top `n` rows for the board, best first, each with what a replay of its best throw needs. */
export async function boardRows(redis: RedisPort, day: string, n: number): Promise<BoardRow[]> {
  const entries = await topEntries(redis, day, n);
  return Promise.all(entries.map((e) => forWatch(redis, day, e)));
}

/** The caller's own row for the board (as boardRows'), or undefined when they have no scored throw that day. */
export async function ownBoardRow(redis: RedisPort, day: string, userId: string): Promise<BoardRow | undefined> {
  const row = await ownRow(redis, day, userId);
  return row === undefined ? undefined : forWatch(redis, day, { uid: userId, row });
}

/** The caller's own row, or undefined when they have no scored throw that day. */
export async function ownRow(redis: RedisPort, day: string, userId: string): Promise<LeaderRowWithRecord | undefined> {
  const [score, raw] = await Promise.all([redis.zScore(keys.board(day), userId), redis.hGet(keys.best(day), userId)]);
  const e = parseBest(raw);
  const record = e === null ? null : decodeRecord(e.r);
  if (score === undefined || e === null || record === null) return undefined;
  return { rank: await rankOfScore(redis, day, score), name: e.n, distance: distanceOfScore(score), flier: e.f, record };
}

/** Rewrites the cached splash numbers (top throw and player count) from the board. */
export async function refreshSummary(redis: RedisPort, day: string): Promise<void> {
  const [top] = await topRows(redis, day, 1);
  const players = await redis.zCard(keys.board(day));
  const fields: Record<string, string> = { players: String(players) };
  if (top !== undefined) {
    fields['topName'] = top.name;
    fields['topDist'] = String(top.distance);
  }
  await redis.hSet(keys.summary(day), fields);
  if (top === undefined) await redis.hDel(keys.summary(day), ['topName', 'topDist']);
  await redis.expire(keys.summary(day), DAY_TTL_S);
}
