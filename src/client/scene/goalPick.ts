/** The goal for the next throw (goal.ts), as pure arithmetic so it can be tested without the scene. */
import { groupInt } from '../../shared/format';
export type Goal = { kind: 'flag' | 'gate' | 'mark'; name: string; dist: number };

/** A mark this close past the best (m) does not count as ahead. */
const AHEAD = 0.5;
/** A goal is at most this many times today's best, and at most REACH_MAX metres past it. */
const REACH_RATIO = 1.5;
const REACH_MAX = 400;
/** The fallback goal: the next flag of the field's 100 m flags. */
const MARK_STEP = 100;
/** The nearest flag or gate past `best` and within reach of it; else the next 100 m flag. */
export function pickGoal(best: number, flags: readonly { name: string; dist: number }[], gates: readonly { name: string; dist: number }[]): Goal {
  const reach = Math.min(best * REACH_RATIO, best + REACH_MAX);
  let goal: Goal | null = null;
  const consider = (kind: 'flag' | 'gate', m: { name: string; dist: number }): void => {
    if (m.dist > best + AHEAD && m.dist <= reach && (goal === null || m.dist < goal.dist)) goal = { kind, name: m.name, dist: m.dist };
  };
  for (const f of flags) consider('flag', f);
  for (const g of gates) consider('gate', g);
  return goal ?? { kind: 'mark', name: '', dist: (Math.floor((best + AHEAD) / MARK_STEP) + 1) * MARK_STEP };
}

/** What a throw just missed (the end card's "so close" line): a target, its kind, and the metres short. */
export type CloseMiss = { kind: 'flag' | 'gate' | 'best'; name: string; short: number };

/** A miss counts when it is at most this share of the target's distance, and at least MIN_SHORT metres. */
const CLOSE_SHARE = 0.1;
const MIN_SHORT = 0.5;

/**
 * The nearest target the throw stopped short of, when it was within CLOSE_SHARE of it (advisor, 2026-11-18: near-miss
 * goals keep players throwing): another player's sign, the player's best today, or a zone gate. Null with none.
 */
export function closeMiss(distance: number, flags: readonly { name: string; dist: number }[], gates: readonly { name: string; dist: number }[], best: number): CloseMiss | null {
  const all: { kind: CloseMiss['kind']; name: string; dist: number }[] = [
    ...flags.map((f) => ({ kind: 'flag' as const, ...f })),
    ...gates.map((g) => ({ kind: 'gate' as const, ...g })),
    ...(best > 0 ? [{ kind: 'best' as const, name: '', dist: best }] : []),
  ];
  let pick: CloseMiss | null = null;
  for (const t of all) {
    const short = t.dist - distance;
    if (short < MIN_SHORT || short > t.dist * CLOSE_SHARE) continue;
    if (pick === null || short < pick.short) pick = { kind: t.kind, name: t.name, short };
  }
  return pick;
}

/** The line: "12 m short of u/name!", "3 m short of your best!", "40 m short of The Fen!". */
export function closeMissText(m: CloseMiss): string {
  const metres = m.short < 10 ? m.short.toFixed(1) : groupInt(Math.round(m.short));
  // A flag's name comes as the tag shows it ("u/name").
  const what = m.kind === 'best' ? 'your best' : m.name;
  return `${metres} m short of ${what}!`;
}
