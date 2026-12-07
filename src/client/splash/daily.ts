/**
 * The look of one day's post, derived from the game's daily seed so each post
 * in the feed differs from the one before it.
 *
 * The layout stays the same every day (user, 2026-11-16), and the picture is a
 * calm starting tableau like the game's aim screen: the castle on the left,
 * the operator, the catapult with the day's flier sitting in the bucket, and
 * bombs waiting on the right. No flier in flight. What changes each day: the
 * land, the time of day, the operator's pose, who sits in the bucket (and who
 * waits beside the catapult), the bomb group, and one small extra. None of
 * them repeats on two days in a row.
 */
import { dayNumber } from '../../shared/days';
import { dayTwist } from '../twistArt';
import type { TwistId } from '../../shared/sim/twist';
import { overridesOf, twistForDay } from '../../shared/sim/twist';
import { WIND } from '../../shared/sim/tuning';
import { dailyRng, isValidDay, nextFloat, nextInt } from '../../shared/sim/rng';
import { BEYOND_TIER, BIOMES, ZONES6_SINCE, zoneOrder, type BiomeId, type ZoneId } from '../../shared/sim/zones';
import type { FlierId } from '../../shared/sim/types';
import { dailyCast } from '../../shared/sim/fliers';

/**
 * The day's wind, as generateField finds it (src/shared/sim/field.ts: the first draw of the 'field' stream plus the
 * twist's wind), without the rest of the field: generateField runs a few hundred sample throws, about 800 ms at 4x
 * CPU on the feed splash, for this one number (docs/perf.md load3). daily.test.ts checks both agree.
 */
export function dayWind(day: string): number {
  const windSteps = Math.floor((2 * WIND.max) / WIND.step);
  const tw = overridesOf(twistForDay(day)?.id ?? undefined, day);
  return -WIND.max + nextInt(dailyRng(day, 'field'), 0, windSteps) * WIND.step + tw.windAdd;
}

export type Daylight = 'dawn' | 'noon' | 'sunset' | 'night';
/** The operator's pose at the crank end of the catapult. */
export const OP_POSES = ['crank', 'raise', 'cheer', 'tap', 'sneeze'] as const;
export type OpPose = (typeof OP_POSES)[number];
/** The bombs waiting on the right. */
export const BOMB_GROUPS = ['row', 'giant', 'golden', 'balloon', 'mine'] as const;
export type BombGroup = (typeof BOMB_GROUPS)[number];
/** One small extra on the open ground. */
export const EXTRAS = ['flag', 'crater', 'critter'] as const;
export type Extra = (typeof EXTRAS)[number];

export type DailyLook = {
  day: string;
  dayNumber: number;
  dateLabel: string;
  zone: ZoneId;
  zoneName: string;
  daylight: Daylight;
  op: OpPose;
  bombs: BombGroup;
  extra: Extra;
  /** The day's wind in m/s from the field generator; positive is a tailwind. */
  wind: number;
  /** Who sits in the bucket: the knight on most days, one of the day's two guests every third day. */
  flier: FlierId;
  /** A guest who waits beside the catapult with a thumbs up, or null. */
  beside: FlierId | null;
  /** Seeded numbers in [0, 1) for placement. */
  r: readonly number[];
  /** The day's twist (its in-world cue shows on the card), or null. */
  twist: TwistId | null;
};

const DAY_MS = 86_400_000;

function utcMs(day: string): number {
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
}

export function dayIndex(day: string): number {
  return Math.round(utcMs(day) / DAY_MS);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sat 14 Nov", in UTC, without Intl so every client prints the same. */
export function dateLabelOf(day: string): string {
  const d = new Date(utcMs(day));
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function dayOf(index: number): string {
  return new Date(index * DAY_MS).toISOString().slice(0, 10);
}

/** A seeded order of 0..n-1 for one block of n days. */
function shuffled(block: number, n: number, salt: string): number[] {
  const rng = dailyRng(dayOf(block * n), salt);
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = nextInt(rng, 0, i);
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/**
 * A value in 0..n-1 for day index d that never equals the value of day d-1,
 * and for n > 4 not the value of day d-2 either (so the week never reads
 * A B A B). Days go in blocks of n, each a seeded shuffle; the last two slots
 * of a block never move, and the first two slots of the next block are picked
 * from its other values so they clash with neither. Exported for the test.
 */
export function cycle(d: number, n: number, salt: string): number {
  const block = Math.floor(d / n);
  const k = d - block * n;
  const cur = shuffled(block, n, salt);
  const prev = shuffled(block - 1, n, salt);
  const p1 = prev[n - 1];
  const p2 = n > 4 ? prev[n - 2] : undefined;
  const free = cur.slice(0, n - 2);
  const a = free.find((v) => v !== p1 && v !== p2);
  const b = n > 4 ? free.find((v) => v !== a && v !== p1) : free.find((v) => v !== a);
  if (a !== undefined && b !== undefined) {
    const rest = free.filter((v) => v !== a && v !== b);
    cur.splice(0, n - 2, a, b, ...rest);
  }
  return cur[k] ?? 0;
}

const DAYLIGHTS: readonly Daylight[] = ['dawn', 'noon', 'sunset', 'night'];
/** The splash lands: every named biome. The Beyond is the endless tail, never a day's land. */
const LANDS = BIOMES.filter((b) => b.id !== 'beyond');

/** The zones6 lands (from ZONES6_SINCE): they lead the splash while they are new. */
const NEW_LANDS: ReadonlySet<BiomeId> = new Set<BiomeId>(['reef', 'forge', 'banquet', 'temple']);
/** How many days from ZONES6_SINCE the new lands come first on the splash when the day's order has one. */
const NEW_LAND_DAYS = 21;
/**
 * Lands the splash never features (user, 2026-12-07, on the Banquet splash: "the splash is wrong"): an indoor land's
 * wall and window do not read as a place behind the castle and the catapult. The land still plays in the day's field.
 */
const INDOOR_LANDS: ReadonlySet<BiomeId> = new Set<BiomeId>(['banquet']);
const featuredMemo: BiomeId[] = [];

/**
 * The featured land of a day from ZONES6_SINCE on (review 14, #9): one of the lands the day's field really has (slots 1
 * to 7 of zoneOrder: the six middle biomes and the Edge), never the land of either of the two days before. Of those,
 * a new land first during its first NEW_LAND_DAYS, then the land shown least recently, then a seeded pick. Each day
 * depends on the days before it, so the days are walked once from ZONES6_SINCE and kept.
 */
function featuredLand(day: string): BiomeId {
  const start = dayIndex(ZONES6_SINCE);
  const target = dayIndex(day) - start;
  for (let i = featuredMemo.length; i <= target; i++) {
    const d = shiftDay(ZONES6_SINCE, i);
    const recent = [featuredMemo[i - 1] ?? oldLand(shiftDay(d, -1)), featuredMemo[i - 2] ?? oldLand(shiftDay(d, -2))];
    const cands = zoneOrder(d)
      .slice(1, BEYOND_TIER)
      .filter((b) => !recent.includes(b) && !INDOOR_LANDS.has(b));
    const lastSeen = (b: BiomeId): number => featuredMemo.lastIndexOf(b);
    const fresh = (b: BiomeId): number => (i < NEW_LAND_DAYS && NEW_LANDS.has(b) ? 0 : 1);
    const rot = nextInt(dailyRng(d, 'splash-land6'), 0, cands.length - 1);
    const seeded = (b: BiomeId): number => (cands.indexOf(b) - rot + cands.length) % cands.length;
    const pick = [...cands].sort((a, b) => fresh(a) - fresh(b) || lastSeen(a) - lastSeen(b) || seeded(a) - seeded(b))[0];
    featuredMemo.push(pick ?? 'fields');
  }
  return featuredMemo[target] ?? 'fields';
}

/** The old seeded loop's land of day index di. */
function seededLand(di: number): BiomeId {
  return (LANDS[cycle(di, LANDS.length, 'splash-land')] ?? LANDS[0])?.id ?? 'fields';
}

/**
 * The land of a day before ZONES6_SINCE: the old seeded pick, unchanged, unless it is a new land, which that day's
 * field does not have. Then the first land of the day's own field that neither the two days before nor the next day
 * shows (the next day keeps its old pick, or, if that is new, picks around this one).
 */
function oldLand(day: string): BiomeId {
  const di = dayIndex(day);
  const own = seededLand(di);
  if (!NEW_LANDS.has(own)) return own;
  const near = [oldLand(shiftDay(day, -1)), oldLand(shiftDay(day, -2)), seededLand(di + 1)];
  return zoneOrder(day).slice(1, BEYOND_TIER).find((b) => !near.includes(b)) ?? 'fields';
}

/** Day d's slot in a fixed loop of three with a seeded start: never the same on two days in a row. */
function third(d: number, salt: string): number {
  const off = nextInt(dailyRng('2026-01-01', salt), 0, 2);
  return (((d + off) % 3) + 3) % 3;
}

/** A guest sits in the bucket every third day. */
export function guestHero(d: number): boolean {
  return ((d % 3) + 3) % 3 === 1;
}

/** On the day after a guest's day, a guest waits beside the catapult while the knight sits in the bucket. */
export function guestBeside(d: number): boolean {
  return ((d % 3) + 3) % 3 === 2;
}

/** The seeded time of day of day index di. */
function seededLight(di: number): Daylight {
  return DAYLIGHTS[cycle(di, DAYLIGHTS.length, 'splash-light')] ?? 'noon';
}

/** The day k days after d (YYYY-MM-DD; Date.UTC reads no clock). */
function shiftDay(d: string, k: number): string {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (dd ?? 1) + k)).toISOString().slice(0, 10);
}

/**
 * A day's time of day. Firework Night is always night (dailyLook): a neighbour whose seeded light is night takes the
 * first other light that its other neighbour does not have, so two days in a row never share a light.
 */
function lightNear(d: string, di: number): Daylight {
  const own = seededLight(di);
  if (own !== 'night') return own;
  for (const k of [-1, 1]) {
    if (dayTwist(shiftDay(d, k), false) !== 'fireworkNight') continue;
    const other = seededLight(di - k);
    return DAYLIGHTS.find((l) => l !== 'night' && l !== other) ?? 'dawn';
  }
  return own;
}

export function dailyLook(day: string): DailyLook {
  const d = isValidDay(day) ? day : todayUtc();
  const di = dayIndex(d);
  const rng = dailyRng(d, 'splash');
  const twist = dayTwist(d);
  const seeded = BOMB_GROUPS[cycle(di, BOMB_GROUPS.length, 'splash-bombs')] ?? 'row';
  // A twist with a bomb cue shows it in the bomb group.
  const bombs: BombGroup = twist === 'bombRain' ? 'balloon' : twist === 'giantDay' ? 'giant' : twist === 'goldenDay' ? 'golden' : seeded;
  const cast = dailyCast(d);
  const guest = cast[1 + nextInt(rng, 0, 1)] ?? cast[1] ?? 'pig';
  // King's Day: the king sits in the bucket, waving his crown on (docs/themes.md).
  const flier: FlierId = twist === 'kingsDay' ? 'king' : guestHero(di) ? guest : 'knight';
  // Before ZONES6_SINCE the old seeded loop over every land, but never a new land; from it, a land of the day's own field.
  const zoneId = d < ZONES6_SINCE ? oldLand(d) : featuredLand(d);
  const zone = BIOMES.find((b) => b.id === zoneId);
  const r: number[] = [];
  for (let i = 0; i < 16; i++) r.push(nextFloat(rng));
  return {
    day: d,
    dayNumber: dayNumber(d), // the server's dayNumber wins when it arrives
    dateLabel: dateLabelOf(d),
    zone: (zone?.id ?? 'fields') as BiomeId,
    zoneName: zone?.name ?? '',
    daylight: twist === 'fireworkNight' ? 'night' : lightNear(d, di),
    op: OP_POSES[cycle(di, OP_POSES.length, 'splash-op')] ?? 'crank',
    bombs,
    extra: EXTRAS[third(di, 'splash-extra')] ?? 'flag',
    wind: dayWind(d),
    flier,
    beside: guestBeside(di) && !(twist === 'kingsDay' && guest === 'king') ? guest : null,
    r,
    twist,
  };
}
