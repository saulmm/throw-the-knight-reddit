/**
 * The daily cast: a roster of fliers, each with one clear flight trait, and
 * the seeded pick of three for each day (the same three for every player).
 * The trait numbers are in tuning.ts FLIERS; sim.ts calls the small hooks
 * here at the points where a trait acts. Pure: seeded by the day only.
 */
import { dailyRng, hashString, nextInt } from './rng';
import { FLIERS, type FlierTuning } from './tuning';
import { twistForDay } from './twist';
import type { FlierId } from './types';

/** Every flier the day can pick, in roster order. */
export const ROSTER = ['knight', 'dragon', 'monk', 'pig', 'priest', 'king', 'jester', 'wizard'] as const satisfies readonly FlierId[];
export type CastId = (typeof ROSTER)[number];

/** The first three knights: old records keep these ids and keep verifying; the roster never picks them. */
export const LEGACY_FLIERS = ['balanced', 'heavy', 'light'] as const satisfies readonly FlierId[];

/** Every flier id a record may carry. */
export const FLIER_IDS: readonly FlierId[] = Object.keys(FLIERS) as FlierId[];

export function isFlierId(v: unknown): v is FlierId {
  return typeof v === 'string' && FLIER_IDS.includes(v as FlierId);
}

/** How many fliers each day offers. */
export const CAST_SIZE = 3;

/**
 * The day's three fliers, the same for every player: the knight always comes
 * first (the game is "Throw the Knight"), then two other roster fliers,
 * distinct, in a seeded order that changes each day. On King's Day (docs/themes.md) the king is always the second,
 * and the seed picks the third from the rest.
 */
export function dailyCast(day: string): CastId[] {
  const rng = dailyRng(day, 'cast');
  const king = twistForDay(day)?.id === 'kingsDay';
  const pool: CastId[] = ROSTER.filter((id) => id !== 'knight' && !(king && id === 'king'));
  const out: CastId[] = king ? ['knight', 'king'] : ['knight'];
  while (out.length < CAST_SIZE && pool.length > 0) {
    const id = pool.splice(nextInt(rng, 0, pool.length - 1), 1)[0];
    if (id !== undefined) out.push(id);
  }
  return out;
}

/** The one trait each flier has; the picker shows it as an icon. */
export type Trait = 'allround' | 'glide' | 'slide' | 'heavy' | 'float' | 'blast' | 'bounce' | 'boost';
export const TRAIT: Record<FlierId, Trait> = {
  balanced: 'allround',
  heavy: 'heavy',
  light: 'glide',
  knight: 'allround',
  dragon: 'glide',
  monk: 'slide',
  pig: 'heavy',
  priest: 'float',
  king: 'blast',
  jester: 'bounce',
  wizard: 'boost',
};

type TraitState = { flier: FlierId; field: { day: string }; bounces: number; x: number; floatLeft: number; diving: boolean };

function tuningOf(state: { flier: FlierId }): FlierTuning {
  return FLIERS[state.flier];
}

/** Gravity share in the air this tick: a glider falls slowly; a floater is light for a while after a blast. */
export function airGravity(state: TraitState, falling: boolean): number {
  const f = tuningOf(state);
  let k = 1;
  if (falling && !state.diving && f.fallGravity !== undefined) k *= f.fallGravity;
  if (state.floatLeft > 0 && !state.diving) k *= f.floatGravity ?? 1;
  return k;
}

/** The soft terminal fall speed's share: a glider sinks slowly. Never while diving. */
export function terminalShare(state: TraitState): number {
  return state.diving ? 1 : (tuningOf(state).terminalScale ?? 1);
}

/** Ground deceleration share: a slider brakes less, and least on slick ground. */
export function groundDecel(state: TraitState, slick: boolean): number {
  const f = tuningOf(state);
  return (f.slideScale ?? 1) * (slick ? (f.slickScale ?? 1) : 1);
}

/**
 * The bounce's share for an erratic bouncer: a seeded value from the day,
 * the bounce number, and the metre where it lands, in 1 - j .. 1 + j. The
 * same throw always bounces the same way: fair, though surprising.
 */
export function bounceShare(state: TraitState): number {
  const j = tuningOf(state).bounceJitter;
  if (j === undefined) return 1;
  const u = hashString(`${state.field.day}|${state.bounces}|${Math.floor(state.x)}`, 0x5bd1e995) / 4294967296;
  return 1 - j + 2 * j * u;
}

/** A blast happened: a floater starts its light spell. */
export function afterBlast(state: TraitState): void {
  const t = tuningOf(state).floatTicks;
  if (t !== undefined) state.floatLeft = t;
}

/** One tick passed: the light spell runs down. */
export function traitTick(state: TraitState): void {
  if (state.floatLeft > 0) state.floatLeft--;
}

/** A push's share of lift and kick: the booster pushes harder. */
export function boostShare(state: { flier: FlierId }): number {
  return tuningOf(state).boostScale ?? 1;
}
