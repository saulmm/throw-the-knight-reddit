import { canPush, createState, simulate, step } from '../src/shared/sim/index';
import type { Field, FieldObject, InputKind, SimResult, ThrowRecord } from '../src/shared/sim/index';
import { GRAVITY, MAX_INPUTS, MAX_TICKS } from '../src/shared/sim/tuning';
import { isSky } from '../src/shared/sim/sky';
import { dragonAt } from '../src/shared/sim/dragonRide';
import { DT } from '../src/shared/sim/tuning';
import { createRng, nextFloat } from '../src/shared/sim/rng';
import type { Crater } from '../src/shared/sim/terrain';

/**
 * A simple player in the air: it flaps when falling short of the next bomb
 * (a charge left, falling, and the bomb further than the ballistic landing),
 * and dives when it is above a bomb ahead within `diveReach` metres; the
 * dive ends when the bomb is passed. `look` scales how far ahead it plans.
 * In FRENZY it mashes BOOST whenever it is not diving: the worst case for
 * the distance targets.
 */
export type Bot = { diveReach: number; look: number; flapBelow: number; noDive?: boolean; saveOne?: boolean };

/** saveOne: a bot that keeps a charge for the glide's end hops when this slow (m/s) with a post or bomb this close ahead (m). */
const HOP_SPEED = 3;
const HOP_POST = 6;
const HOP_BOMB = 8;

/**
 * Sky bombs: the bot looks this far ahead (m) for one. If its plain path
 * would pass under it by at most SKY_LIFT m it pushes up toward it; if it
 * would pass over it, close ahead, it dives into it. Ground targets ignore
 * sky bombs, as a player keeps aiming at the bombs on the ground.
 */
const SKY_LOOK = 60;
const SKY_LIFT = 14;
const SKY_DIVE = 25;

export function playBot(base: ThrowRecord, field: Field, bot: Bot, craters: readonly Crater[] = []): SimResult {
  const s = createState(base, field, craters);
  const inputs: { tick: number; kind: InputKind }[] = [];
  let skyDive = -1;
  while (!s.atRest) {
    let input: InputKind | null = null;
    if (!s.grounded && inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS) {
      // The next bomb ahead that is still there, and the next sky bomb ahead within SKY_LOOK.
      let target: FieldObject | undefined;
      let sky: FieldObject | undefined;
      let skyIndex = -1;
      for (let i = 0; i < field.objects.length; i++) {
        const o = field.objects[i];
        if (o === undefined || s.consumed[i] || o.x <= s.x + 1) continue;
        if (o.x > s.x + SKY_LOOK && target !== undefined) break;
        if (isSky(o)) {
          if (sky === undefined && o.x < s.x + SKY_LOOK) {
            sky = o;
            skyIndex = i;
          }
        } else target ??= o;
      }
      // The day's dragon (dragonRide.ts) is a sky target too: where it will be when he gets there.
      const dr = field.dragon;
      if (dr !== undefined && !s.dragonUsed && s.mount === 0) {
        const t0 = (dr.x - s.x) / Math.max(1, s.vx);
        const at = dragonAt(dr, s.tick + Math.max(0, t0) / DT);
        if (at.x > s.x + 1 && at.x < s.x + SKY_LOOK && (sky === undefined || at.x < sky.x)) {
          sky = { kind: 'cloud', x: at.x, y: at.y, owner: null };
          skyIndex = -2;
        }
      }
      if (skyDive >= 0 && (s.consumed[skyDive] || (field.objects[skyDive]?.x ?? 0) < s.x - 1)) {
        // The sky bomb it dived for is hit or passed: the dive ends.
        skyDive = -1;
        if (s.diving) input = 'diveEnd';
      } else if (sky !== undefined && skyDive < 0) {
        const t = (sky.x - s.x) / Math.max(1, s.vx);
        const yAt = s.y + s.vy * t - 0.5 * GRAVITY * 0.8 * t * t;
        const under = sky.y - yAt;
        if (!s.diving && canPush(s) && s.vy < 12 && under > 2 && under < SKY_LIFT) input = 'flap';
        else if (bot.noDive !== true && skyIndex >= 0 && !s.diving && under < -3 && sky.x - s.x < SKY_DIVE && s.y > sky.y + 2) {
          input = 'diveStart';
          skyDive = skyIndex;
        }
      }
      if (input === null && skyDive < 0 && target !== undefined) {
        const dx = target.x - s.x;
        const above = s.y - target.y;
        // Where a plain fall would land, roughly: time to drop the height at the current fall speed.
        const t = (Math.max(0, s.vy) + Math.sqrt(s.vy * s.vy + 2 * GRAVITY * Math.max(0, s.y - target.y))) / GRAVITY;
        const reach = s.vx * t * bot.look;
        if (s.diving && dx < -1) input = 'diveEnd';
        else if (!s.diving && dx > 0 && dx < bot.diveReach && above > 3) input = 'diveStart';
        // A saving bot keeps one charge in the air for the glide's end (the post goal, the lure: 2026-11-19).
        else if (!s.diving && canPush(s) && s.vy < -bot.flapBelow && reach < dx && (bot.saveOne !== true || s.charges > 1 || s.frenzyLeft > 0)) input = 'flap';
      }
      // FRENZY (free pushes): an excited player mashes BOOST, as often as the cool-down lets him.
      if (input === null && s.frenzyLeft > 0 && !s.diving && canPush(s)) input = 'flap';
    }
    if (input === null && bot.saveOne === true && s.grounded && canPush(s) && inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS) {
      // The glide's end: a hop past the next post or onto the next ground bomb when he is about to stop short.
      const v = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
      const post = Math.ceil((s.x + 0.01) / 50) * 50 - s.x;
      const bomb = field.objects.findIndex((o, i) => !s.consumed[i] && !isSky(o) && o.x > s.x && o.x - s.x < HOP_BOMB);
      if (v > 0.2 && v < HOP_SPEED && (post < HOP_POST || bomb >= 0)) input = 'flap';
    }
    if (input !== null) inputs.push({ tick: s.tick + 1, kind: input });
    const before = s.events.length;
    step(s, { input });
    // Keep only inputs that acted, as the client does.
    if (input !== null && !s.events.slice(before).some((e) => e.type === (input === 'flap' ? 'tap' : input))) inputs.pop();
  }
  return simulate({ ...base, inputs }, field, craters);
}

/**
 * The player's bot since DIVE left the game (user, 2026-11-17): the first
 * bot's BOOST timing, never a dive. The distance targets are measured on it.
 */
export const BOOST_BOT: Bot = { diveReach: 0, look: 1, flapBelow: 5, noDive: true, saveOne: true };
/** The boost bot before 2026-11-19 (it spent every charge in the air), for one comparison. */
export const BOOST_BOT_OLD: Bot = { diveReach: 0, look: 1, flapBelow: 5, noDive: true };

export const BOTS: Bot[] = [
  { diveReach: 12, look: 1, flapBelow: 5 },
  { diveReach: 20, look: 1, flapBelow: 2 },
  { diveReach: 8, look: 0.8, flapBelow: 10 },
  { diveReach: 30, look: 1.2, flapBelow: 0 },
];


/**
 * The casual player (REVIEW-8: the judge's real play): every charge spent in the first CASUAL.early seconds of the
 * climb, one tap each CASUAL.gap seconds; after that a tap only when the ending's SAVE prompt would show (on the
 * ground, slow, with a charge), at most once per CASUAL.gap. The target for feel.
 */
export const CASUAL = { early: 4, gap: 1, saveSpeed: 18 } as const;

export function playCasual(base: ThrowRecord, field: Field, craters: readonly Crater[] = []): SimResult {
  const s = createState(base, field, craters);
  const inputs: { tick: number; kind: InputKind }[] = [];
  let last = -1e9;
  const gap = Math.round(CASUAL.gap / DT);
  while (!s.atRest) {
    let input: InputKind | null = null;
    const t = s.tick * DT;
    if (inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS && s.tick - last >= gap && canPush(s)) {
      if (t >= 0.6 && t < CASUAL.early && !s.grounded) input = 'flap';
      else if (t >= CASUAL.early && s.grounded && Math.hypot(s.vx, s.vy) < CASUAL.saveSpeed) input = 'flap';
    }
    if (input !== null) inputs.push({ tick: s.tick + 1, kind: input });
    const before = s.events.length;
    step(s, { input });
    if (input !== null) {
      if (s.events.slice(before).some((e) => e.type === 'tap')) last = s.tick;
      else inputs.pop();
    }
  }
  return simulate({ ...base, inputs }, field, craters);
}

/**
 * The random tapper (REVIEW-9: taps barely matter for a casual random tapper): BOOST at random moments, about one
 * each RANDOM_TAP.every seconds on average while charges last, in the air or on the ground, with no plan. Seeded
 * from the throw, so a run is repeatable.
 */
export const RANDOM_TAP = { every: 2.5, from: 0.6 } as const;

export function playRandomTaps(base: ThrowRecord, field: Field): SimResult {
  const s = createState(base, field);
  const rng = createRng(`random-tap/${base.day}/${base.flier}/${base.power}/${base.angle}`);
  const inputs: { tick: number; kind: InputKind }[] = [];
  const chance = DT / RANDOM_TAP.every;
  while (!s.atRest) {
    let input: InputKind | null = null;
    // One draw per tick whatever happens, so a tap that does nothing does not shift the later ones.
    const roll = nextFloat(rng);
    if (s.tick * DT >= RANDOM_TAP.from && roll < chance && inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS && canPush(s)) input = 'flap';
    if (input !== null) inputs.push({ tick: s.tick + 1, kind: input });
    const before = s.events.length;
    step(s, { input });
    if (input !== null && !s.events.slice(before).some((e) => e.type === 'tap')) inputs.pop();
  }
  return simulate({ ...base, inputs }, field);
}

/**
 * The lazy player (REVIEW-11, defect 1): two or three BOOSTs at random moments of the throw, with no plan. The tap
 * times are drawn uniformly in LAZY.from..(share of the same aim's no-tap flight time); a tap waits for a charge.
 */
export const LAZY = { from: 0.6, share: 0.8 } as const;

export function playLazy(base: ThrowRecord, field: Field): SimResult {
  const rng = createRng(`lazy/${base.day}/${base.flier}/${base.power}/${base.angle}`);
  const plain = simulate(base, field);
  const end = Math.max(LAZY.from + 0.5, plain.ticks * DT * LAZY.share);
  const k = nextFloat(rng) < 0.5 ? 2 : 3;
  const times = Array.from({ length: k }, () => LAZY.from + nextFloat(rng) * (end - LAZY.from)).sort((a, b) => a - b);
  const s = createState(base, field);
  const inputs: { tick: number; kind: InputKind }[] = [];
  let next = 0;
  while (!s.atRest) {
    let input: InputKind | null = null;
    const due = times[next];
    if (due !== undefined && s.tick * DT >= due && canPush(s) && inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS) input = 'flap';
    if (input !== null) inputs.push({ tick: s.tick + 1, kind: input });
    const before = s.events.length;
    step(s, { input });
    if (input !== null) {
      if (s.events.slice(before).some((e) => e.type === 'tap')) next++;
      else inputs.pop();
    }
  }
  return simulate({ ...base, inputs }, field);
}

/**
 * "When it looks slow" (REVIEW-11): a BOOST each time his speed drops under SLOW_TAP.speed while he is not rising,
 * at most one per SLOW_TAP.gap seconds, while charges last.
 */
export const SLOW_TAP = { speed: 22, gap: 1 } as const;

export function playWhenSlow(base: ThrowRecord, field: Field): SimResult {
  const s = createState(base, field);
  const inputs: { tick: number; kind: InputKind }[] = [];
  let last = -1e9;
  const gap = Math.round(SLOW_TAP.gap / DT);
  while (!s.atRest) {
    let input: InputKind | null = null;
    const v = Math.hypot(s.vx, s.vy);
    if (s.tick * DT >= 0.6 && s.tick - last >= gap && v < SLOW_TAP.speed && v > 0.3 && (s.grounded || s.vy <= 0) && canPush(s) && inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS) input = 'flap';
    if (input !== null) inputs.push({ tick: s.tick + 1, kind: input });
    const before = s.events.length;
    step(s, { input });
    if (input !== null) {
      if (s.events.slice(before).some((e) => e.type === 'tap')) last = s.tick;
      else inputs.pop();
    }
  }
  return simulate({ ...base, inputs }, field);
}
