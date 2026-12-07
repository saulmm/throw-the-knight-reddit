/**
 * The contract between the game client and the server: request and response
 * types, error codes, strict parsing of a throw record, the compact record
 * encoding for post data, and the throw check that the server and the local
 * fake share. Docs: docs/server.md.
 */
import { verifyThrow } from './sim/verify';
import { throwField } from './sim/vary';
import { validateRecord } from './sim/sim';
import { isValidDay } from './sim/rng';
import { MAX_INPUTS } from './sim/tuning';
import { perfectAngleBand, summarizeThrow } from './missions';
import type { MissionProgress, ThrowSummary } from './missions';
import type { WardrobeView } from './wardrobe';
import type { PlacementInput, PublicPlacement, Span } from './placements';
import type { Field, FlierId, InputKind, ObjectKind, SimResult, ThrowInput, ThrowRecord } from './sim/types';

export type { MissionProgress, ThrowSummary } from './missions';
export type { PlacementInput, PublicPlacement, Span } from './placements';

/** Scored throws per day; the best one counts. */
export const THROWS_PER_DAY = 5;

/** Reddit's limit for custom post data. */
export const POST_DATA_MAX_BYTES = 2048;

// ---------------------------------------------------------------------------
// Errors

export type ApiErrorCode =
  | 'bad_request'
  | 'logged_out'
  | 'wrong_day'
  | 'day_closed'
  | 'replay_post'
  | 'no_post'
  | 'no_throws_left'
  | 'invalid_throw'
  | 'busy'
  | 'not_played'
  | 'already_done'
  | 'too_large'
  | 'not_found'
  | 'platform'
  | 'invalid_placement'
  | 'server';

/** Body of every non-2xx answer. */
export type ApiErrorBody = { error: { code: ApiErrorCode; message: string } };

// ---------------------------------------------------------------------------
// Shapes

export type UserInfo = { id?: string; name?: string; loggedIn: boolean };

/** One of the player's scored throws today, as the server replayed it. */
export type ScoredThrow = { record: ThrowRecord; result: ThrowSummary };

/**
 * A leaderboard row. `name` is the Reddit username without "u/".
 * `avatarUrl`: the player's snoovatar on a Reddit image host, when they have one and the server has it cached.
 */
export type LeaderRow = { rank: number; name: string; distance: number; flier: FlierId; avatarUrl?: string };

/** A leaderboard row with the best throw's record, for "watch this throw". */
export type LeaderRowWithRecord = LeaderRow & { record: ThrowRecord };

/**
 * A row of the board. `record`: the best throw, absent when the server cannot say how it was scored (no watch then).
 * `earlier`: the same player's scored throws of that day before the best one, in order. The best throw flew on
 * throwField(field, earlier.length) with the craters those throws dug, so a replay needs them (see `replaySetup`).
 * Absent on rows from an older server: then the replay takes the throw as the day's first.
 */
export type BoardRow = LeaderRow & { record?: ThrowRecord; earlier?: ThrowRecord[] };

export type MissionsView = { missions: MissionProgress[]; crown: boolean };

/** GET /api/init */
export type InitResponse = {
  day: string;
  dayNumber: number;
  dateLabel: string;
  /** 'daily' on a day post, 'replay' on a shared-throw post. */
  postKind: 'daily' | 'replay';
  user: UserInfo;
  throws: ScoredThrow[];
  throwsLeft: number;
  /** Best scored distance today; null before the first scored throw. */
  best: number | null;
  streak: number;
  rank?: number;
  players: number;
  top: LeaderRow[];
  missions: MissionsView;
  /** The player's best scored distance yesterday. */
  yesterdayBest?: number;
  /** The player's best scored distance on any day. */
  personalBest?: number;
  commented: boolean;
  shared: boolean;
  /** ISO time of the server. Use it, not the device clock, for countdowns. */
  serverTime: string;
  /** The day's frozen player objects with their name tags. Build the field with fieldForDay(day, placements). */
  placements: PublicPlacement[];
  /** The caller's builder counters; absent for a logged-out player. */
  builder?: BuilderStats;
  /** Logged in only: true after the player joined the subreddit from the game. Reddit has no API to ask, so false means "not known". */
  subscribed?: boolean;
  /** Logged in only: true after the player set their score flair from the result card. */
  flairSet?: boolean;
  /** The player's cosmetics (the server's per user, the device's for a guest). */
  wardrobe?: WardrobeView;
};

/** How many knights the player's objects launched. */
export type BuilderStats = {
  /** The player's object on today's field, its launches so far, and the thanks it got (absent: 0). */
  today: { id: string; launches: number; thanks?: number } | null;
  /** The player's object on yesterday's field: "your bomb launched N knights · M thanks". */
  yesterday: { id: string; launches: number; thanks?: number } | null;
  /** All launches by the player's objects, all days. */
  total: number;
};

/** POST /api/throw */
export type ThrowRequest = { record: ThrowRecord };

export type ThrowResponse = {
  result: ThrowSummary;
  throwsLeft: number;
  best: number;
  rank: number;
  players: number;
  top: LeaderRow[];
  streak: number;
  missions: MissionsView;
  isNewBest: boolean;
  /** Journeys: pass to telemetry.setJourneyId on the client when present. */
  journeyId?: string;
  /** The player's cosmetics after this throw, and the items it unlocked. */
  wardrobe?: WardrobeView;
  unlocked?: string[];
};

/** GET /api/leaderboard?day= */
export type LeaderboardResponse = {
  day: string;
  players: number;
  rows: BoardRow[];
  /** The caller's row, also when outside the top 50. */
  me?: BoardRow;
  /** The day's frozen player objects: replay the rows on fieldForDay(day, placements). */
  placements?: PublicPlacement[];
};

/** GET /api/splash: the contract in docs/splash/README.md. */
export type SplashData = {
  day: string;
  dayNumber: number;
  dateLabel: string;
  username?: string;
  best?: number;
  streak?: number;
  /** Today's leader. `avatarUrl`: their snoovatar on a Reddit image host, when known. */
  top?: { name: string; distance: number; avatarUrl?: string };
  /** Yesterday's winner, sent only while today has no throw yet (no `top`). */
  yesterday?: { name: string; distance: number; avatarUrl?: string };
  players?: number;
  /** Logged in only: launches by the player's object on yesterday's field, and all-time; `today` only when the player has an object on today's field. */
  builder?: { yesterday: number; total: number; today?: number; yesterdayThanks?: number; todayThanks?: number };
};

/** POST /api/subscribe (no body): joins the current subreddit as the player, on their tap only. */
export type SubscribeResponse = { subscribed: true };

/** A practice throw's answer: the cosmetics after it (practice counts for stars and totals, never the score). */
export type PracticeResponse = { wardrobe: WardrobeView; unlocked: string[] };
export type WardrobeResponse = { wardrobe: WardrobeView };
/** The crown chest: the item won (null: all owned, `stars` instead). */
export type ChestResponse = { wardrobe: WardrobeView; item: string | null; stars: number };

/** POST /api/flair (no body): sets the player's user flair to their best distance and streak. The server builds the text. */
export type FlairResponse = { text: string };

/** POST /api/comment (no body). */
export type CommentResponse = { commentId: string; text: string };

/** POST /api/share, body optional: which scored throw (0 to 2); the best one by default. */
export type ShareRequest = { throwIndex?: number };

export type ShareResponse = { postId: string; url: string };

/** GET /api/replay on a shared-throw post. `placements`: replay on fieldForDay(day, placements). */
export type ReplayResponse = {
  day: string;
  record: ThrowRecord;
  name: string;
  distance: number;
  /** The throw's index in its player's scored throws of the day: replay on throwField(field, throwIndex). Absent: 0. */
  throwIndex?: number;
  placements?: PublicPlacement[];
  /** Today's daily post, for "Throw today's"; absent when it does not exist yet. */
  today?: { postId: string; url: string };
};

/** GET, POST and DELETE /api/placement: the player's object for tomorrow's field. */
export type PlacementView = {
  /** The day the placement is for: tomorrow by the server's UTC clock. */
  day: string;
  /** True after a scored throw today. The placement can change until `closesAt`. */
  open: boolean;
  /** ISO time when today ends and tomorrow's field freezes. */
  closesAt: string;
  /** The caller's placement; the last one counts. */
  mine: PlacementInput | null;
  /** The kinds on offer. `hang` is the permitted height range for a hanging kind, null for a ground kind. */
  kinds: { id: string; hang: { min: number; max: number } | null }[];
  rules: { minX: number; maxX: number; minGap: number; quantum: number };
  /** Where placing is blocked on tomorrow's generated field (open ranges). */
  blocked: Span[];
  /** Tomorrow's generated objects, to draw the strip. */
  objects: { kind: ObjectKind; x: number; y: number }[];
};

/** POST /api/placement/report */
export type ReportRequest = { day: string; objectId: string };
export type ReportResponse = { reported: boolean };

/** POST /api/thanks: a fixed "Thanks!" to the owner of a placed object that launched the player. No text. */
export type ThanksRequest = { day: string; placementId: string };
/** `thanked` false: this player thanked that object before (the count did not change). `thanks`: the object's count now. */
export type ThanksResponse = { thanked: boolean; thanks: number };

/** GET /api/builders?day=: the day's placed objects by launches. */
export type BuilderRow = { rank: number; id: string; kind: string; x: number; name: string; launches: number };
export type BuildersResponse = { day: string; rows: BuilderRow[] };

/** One function per endpoint: the HTTP client and the local fake both implement it. */
export interface GameApi {
  init(): Promise<InitResponse>;
  submitThrow(record: ThrowRecord): Promise<ThrowResponse>;
  leaderboard(day?: string): Promise<LeaderboardResponse>;
  splash(): Promise<SplashData>;
  comment(): Promise<CommentResponse>;
  share(throwIndex?: number): Promise<ShareResponse>;
  replay(): Promise<ReplayResponse>;
  /** The caller's placement for tomorrow and where placing is allowed. */
  placement(): Promise<PlacementView>;
  /** Places or moves the caller's object on tomorrow's field. */
  place(input: PlacementInput): Promise<PlacementView>;
  /** Without a day: removes the placement for tomorrow. With a past or today's day: removes the name tag from the caller's frozen object of that day. */
  removePlacement(day?: string): Promise<PlacementView>;
  report(day: string, objectId: string): Promise<ReportResponse>;
  builders(day?: string): Promise<BuildersResponse>;
  /** Says "Thanks!" to the owner of a placed object of that day. Only on an explicit tap. */
  thank(day: string, placementId: string): Promise<ThanksResponse>;
  /** Joins the subreddit as the player. Only on an explicit tap, after the result. */
  subscribe(): Promise<SubscribeResponse>;
  /** Sets the player's user flair to their best distance and streak. Only on an explicit tap. */
  setFlair(): Promise<FlairResponse>;
  /** Counts a practice throw for the wardrobe: the server replays it after the day's scored throws. */
  practice(record: ThrowRecord): Promise<PracticeResponse>;
  /** Buys a cosmetic for stars. */
  buyItem(id: string): Promise<WardrobeResponse>;
  /** Wears a loadout (slots not owned keep what is worn). */
  equip(loadout: Partial<Record<string, string>>): Promise<WardrobeResponse>;
  /** Opens today's crown chest (all three missions done, once a day). */
  openChest(): Promise<ChestResponse>;
  /** Journeys: "Done for today" before the last scored throw. The server ends the journey with its own best, once. Only the server API has it. */
  endJourney?(): Promise<unknown>;
}

/** Reddit's own image hosts. A snoovatar URL on any other host is dropped (no third-party images). */
const REDDIT_IMAGE_HOSTS = ['redd.it', 'redditmedia.com', 'redditstatic.com', 'reddit.com'];

/** True for an https URL on a Reddit image host (i.redd.it, preview.redd.it, styles.redditmedia.com, ...). */
export function isRedditImageUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 1024) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  return REDDIT_IMAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

// ---------------------------------------------------------------------------
// Strict parsing

const RECORD_KEYS = ['angle', 'day', 'flier', 'inputs', 'power'];
const INPUT_KEYS = ['kind', 'tick'];

function sameKeys(o: object, keys: readonly string[]): boolean {
  const k = Object.keys(o).sort();
  return k.length === keys.length && k.every((x, i) => x === keys[i]);
}

/**
 * Parses an untrusted throw record: exactly the record's fields, nothing
 * more, and a record that validateRecord accepts. Returns a clean copy.
 */
export function parseThrowRecord(raw: unknown): { ok: true; record: ThrowRecord } | { ok: false; reason: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, reason: 'record is not an object' };
  if (!sameKeys(raw, RECORD_KEYS)) return { ok: false, reason: 'record must have exactly day, flier, power, angle, inputs' };
  const r = raw as Record<string, unknown>;
  const inputs = r['inputs'];
  if (!Array.isArray(inputs)) return { ok: false, reason: 'inputs is not a list' };
  if (inputs.length > MAX_INPUTS) return { ok: false, reason: `more than ${MAX_INPUTS} inputs` };
  const clean: ThrowInput[] = [];
  for (const i of inputs as unknown[]) {
    if (typeof i !== 'object' || i === null || Array.isArray(i) || !sameKeys(i, INPUT_KEYS)) {
      return { ok: false, reason: 'an input must have exactly tick and kind' };
    }
    const { tick, kind } = i as { tick: unknown; kind: unknown };
    clean.push({ tick: tick as number, kind: kind as InputKind });
  }
  const record: ThrowRecord = {
    day: r['day'] as string,
    flier: r['flier'] as FlierId,
    power: r['power'] as number,
    angle: r['angle'] as number,
    inputs: clean,
  };
  const reason = validateRecord(record);
  return reason === null ? { ok: true, record } : { ok: false, reason };
}

export function sameRecord(a: ThrowRecord, b: ThrowRecord): boolean {
  return (
    a.day === b.day &&
    a.flier === b.flier &&
    a.power === b.power &&
    a.angle === b.angle &&
    a.inputs.length === b.inputs.length &&
    a.inputs.every((x, i) => x.tick === b.inputs[i]?.tick && x.kind === b.inputs[i]?.kind)
  );
}

// ---------------------------------------------------------------------------
// The throw check (server and local fake)

export type CheckResult =
  | { ok: true; summary: ThrowSummary; result: SimResult }
  | { ok: false; code: 'no_throws_left' | 'invalid_throw' | 'wrong_day'; reason: string };

/**
 * Checks a new scored throw against the player's earlier scored throws of the
 * day (their craters stay) and returns the replayed facts. Never trusts a
 * client distance: there is none in the record.
 * `band`: the gold angle band of throwField(field, earlier.length) for the record's flier when the caller already
 * found it (the local stand-in, in a worker: perf12); else it is searched here.
 */
export function checkThrow(earlier: readonly ThrowRecord[], record: ThrowRecord, field: Field, band?: { lo: number; hi: number } | null): CheckResult {
  if (record.day !== field.day) return { ok: false, code: 'wrong_day', reason: `record day ${record.day} is not ${field.day}` };
  if (earlier.length >= THROWS_PER_DAY) return { ok: false, code: 'no_throws_left', reason: `${THROWS_PER_DAY} scored throws today already` };
  const v = verifyThrow([...earlier, record], field);
  if (!v.ok) return { ok: false, code: 'invalid_throw', reason: v.reason };
  return { ok: true, summary: summarizeThrow(record, v.result, band !== undefined ? band : perfectAngleBand(throwField(field, earlier.length), record.flier)), result: v.result };
}

/**
 * The records before `best` in a player's scored throws of a day, in order; null when `best` is not among them.
 * A board row's `earlier`.
 */
export function earlierThan(throws: readonly ThrowRecord[], best: ThrowRecord): ThrowRecord[] | null {
  const i = throws.findIndex((t) => sameRecord(t, best));
  return i < 0 ? null : throws.slice(0, i);
}

/** A practice throw: replayed after the day's scored throws (their craters), at any count. `band`: as checkThrow's. */
export function checkPractice(scored: readonly ThrowRecord[], record: ThrowRecord, field: Field, band?: { lo: number; hi: number } | null): CheckResult {
  if (record.day !== field.day) return { ok: false, code: 'wrong_day', reason: `record day ${record.day} is not ${field.day}` };
  const v = verifyThrow([...scored, record], field);
  if (!v.ok) return { ok: false, code: 'invalid_throw', reason: v.reason };
  return { ok: true, summary: summarizeThrow(record, v.result, band !== undefined ? band : perfectAngleBand(throwField(field, scored.length), record.flier)), result: v.result };
}

/** Leaderboard score: distance in decimetres, an integer. */
export function scoreOf(distance: number): number {
  return Math.round(distance * 10);
}

export function distanceOfScore(score: number): number {
  return score / 10;
}

// ---------------------------------------------------------------------------
// Compact record encoding (post data holds at most 2 KB)

const KIND_CODE: Record<InputKind, string> = { flap: 'f', diveStart: 's', diveEnd: 'e' };
const CODE_KIND: Record<string, InputKind> = { f: 'flap', s: 'diveStart', e: 'diveEnd' };

/**
 * "day|flier|power|angle|f1a.s2b..." with input ticks as base-36 deltas.
 * A record with 60 inputs is under 400 bytes.
 */
export function encodeRecord(r: ThrowRecord): string {
  let last = 0;
  const inputs = r.inputs
    .map((i) => {
      const s = `${KIND_CODE[i.kind]}${(i.tick - last).toString(36)}`;
      last = i.tick;
      return s;
    })
    .join('.');
  return [r.day, r.flier, r.power.toString(36), r.angle.toString(36), inputs].join('|');
}

/** Inverse of encodeRecord; null for anything malformed or invalid. */
export function decodeRecord(s: unknown): ThrowRecord | null {
  if (typeof s !== 'string' || s.length > POST_DATA_MAX_BYTES) return null;
  const parts = s.split('|');
  if (parts.length !== 5) return null;
  const [day, flier, power, angle, inputs] = parts as [string, string, string, string, string];
  let tick = 0;
  const list: ThrowInput[] = [];
  for (const tok of inputs === '' ? [] : inputs.split('.')) {
    const kind = CODE_KIND[tok.slice(0, 1)];
    const delta = parseInt(tok.slice(1), 36);
    if (kind === undefined || !/^[0-9a-z]+$/.test(tok.slice(1)) || !Number.isFinite(delta)) return null;
    tick += delta;
    list.push({ tick, kind });
  }
  const num = (x: string): number => (/^[0-9a-z]+$/.test(x) ? parseInt(x, 36) : NaN);
  const parsed = parseThrowRecord({ day, flier, power: num(power), angle: num(angle), inputs: list });
  return parsed.ok ? parsed.record : null;
}

/** Post data of a daily post. */
export type DailyPostData = { kind: 'daily'; day: string };

/** Post data of a shared-throw post. */
/** `n`: the throw's index in the player's scored throws of the day (vary.ts throwField); absent on older posts (0). */
export type ReplayPostData = { kind: 'replay'; day: string; rec: string; name: string; distance: number; n?: number };

export function dailyPostData(day: string): DailyPostData {
  return { kind: 'daily', day };
}

/** Reads post data written by this app. Older or foreign post data gives null. */
export function readPostData(raw: unknown): DailyPostData | ReplayPostData | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const day = o['day'];
  if (typeof day !== 'string' || !isValidDay(day)) return null;
  if (o['kind'] === 'replay') {
    const { rec, name, distance, n } = o;
    if (typeof rec !== 'string' || typeof name !== 'string' || typeof distance !== 'number') return null;
    const index = typeof n === 'number' && Number.isInteger(n) && n > 0 && n < THROWS_PER_DAY ? n : undefined;
    return { kind: 'replay', day, rec, name, distance, ...(index !== undefined ? { n: index } : {}) };
  }
  return { kind: 'daily', day };
}

export function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}
