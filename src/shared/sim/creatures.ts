/**
 * Zone creatures (tuning CREATURES; user, 2026-11-16): one themed creature
 * per biome stands in each zone's stretch of the field. Each has one funny
 * rule that launches the knight further, and none ever slows him. This file
 * places the day's creatures, tests the touch, and applies the launch; sim.ts
 * calls it through three small hooks (creatureState, holdTick, touchCreature).
 * Pure: seeded by the day only, + and * only.
 */
import { sweepBox } from './collide';
import { canRide, mountRide } from './rides';
import { dailyRng, nextFloat } from './rng';
import { heightAt, profileHeight, type Terrain } from './terrain';
import { ARMED, CREATURES, CRIDES, EARLY, FLIER_RADIUS, FLIERS, MAX_TICKS } from './tuning';
import { ZONES6_SINCE, dayZones, tierAt, BEYOND_TIER } from './zones';
import type { BiomeId } from './zones';
import type { Creature, CreatureKind, Field, FieldObject, Lava } from './types';
import type { SimState } from './sim';
import { isSky } from './sky';

export const CREATURE_KINDS = Object.keys(CREATURES.kinds) as CreatureKind[];

/** The creature that lives in a biome, or undefined for a biome with none yet. */
export function creatureOf(biome: BiomeId): CreatureKind | undefined {
  return CREATURE_KINDS.find((k) => CREATURES.kinds[k].biome === biome);
}

/** Per-throw creature state: which creatures have acted, and the catcher holding him (ticks left, index, his forward speed coming in). */
export type CreatureState = { used: boolean[]; hold: number; by: number; vin: number };

export function creatureState(field: Field): CreatureState {
  return { used: (field.creatures ?? []).map(() => false), hold: 0, by: -1, vin: 0 };
}

/**
 * The day's creatures, sorted by x. For each zone of the day with a creature
 * (creatureOf its biome), a seeded roll gives a first one and maybe a second
 * (fewer in the loops past the Edge: rarer far out). Each starts at a seeded
 * place in the zone's middle and moves forward until it stands on near-level
 * ground, clear of every object that is not a sky bomb, of lava, and of the
 * other creatures. With no clear place it is left out. Its own seed, so it
 * never moves another item.
 */
export function generateCreatures(day: string, objects: readonly FieldObject[], lavas: readonly Lava[], terrain: Terrain, length: number, landings: readonly number[] = [], cover?: readonly (readonly number[])[]): Creature[] {
  const rng = dailyRng(day, 'creatures');
  const ground = objects.filter((o) => !isSky(o)).map((o) => o.x);
  const out: Creature[] = [];
  const zones = dayZones(day, length);
  zones.forEach((z, zi) => {
    const rolls = [nextFloat(rng), nextFloat(rng), nextFloat(rng), nextFloat(rng)];
    const kind = creatureOf(z.id);
    if (kind === undefined) return;
    const loop = zi > BEYOND_TIER;
    const shares = loop ? [CREATURES.loopFirst, CREATURES.loopSecond] : [CREATURES.first, CREATURES.second];
    // Days before ZONES6_SINCE place over the whole zone, as next12 did.
    const span = day < ZONES6_SINCE ? z.endM - z.startM : Math.min(z.endM - z.startM, CREATURES.placeSpan);
    const count = (rolls[0] ?? 1) < (shares[0] ?? 0) ? ((rolls[1] ?? 1) < (shares[1] ?? 0) ? 2 : 1) : 0;
    const lo0 = z.startM + CREATURES.placeMin * span;
    const hi0 = z.startM + CREATURES.placeMax * span;
    const mid = (lo0 + hi0) / 2;
    const early = cover !== undefined && zi >= (EARLY.slots[0] ?? 1) && zi <= (EARLY.slots[1] ?? 3);
    // An early zone where no sample passes low keeps the plain placement below (with the leap).
    if (early && placeEarly(kind, z.startM + EARLY.placeMin * (z.endM - z.startM), z.startM + EARLY.placeMax * (z.endM - z.startM), cover, out, (at) => {
        if (at >= length - 20) return false;
        const hs = [-CREATURES.footing, 0, CREATURES.footing].map((d) => profileHeight(terrain, at + d));
        if (Math.max(...hs) - Math.min(...hs) > CREATURES.maxRise) return false;
        if (ground.some((g) => Math.abs(g - at) < CREATURES.clear)) return false;
        if (lavas.some((l) => at > l.x0 - CREATURES.lavaClear && at < l.x1 + CREATURES.lavaClear)) return false;
        return out.every((c) => Math.abs(c.x - at) >= CREATURES.apart);
      }) > 0)
      return;
    for (let n = 0; n < count; n++) {
      // Two in one zone: the first in the near half, the second in the far half.
      const lo = Math.max(CREATURES.from, count === 2 && n === 1 ? mid : lo0);
      const hi = count === 2 && n === 0 ? mid : hi0;
      if (hi <= lo) continue;
      // Where throws really land (the field's sample throws' ground hits, CREATURES.afterLanding m on, so the slide
      // or the next hop meets it): a seeded pick among the landings in range; else anywhere in range.
      const here = landings.filter((l) => l + CREATURES.afterLanding >= lo && l + CREATURES.afterLanding <= hi).sort((a, b) => a - b);
      let x = here.length > 0 ? (here[Math.min(here.length - 1, Math.floor((rolls[2 + n] ?? 0) * here.length))] ?? lo) + CREATURES.afterLanding : lo + (rolls[2 + n] ?? 0) * (hi - lo);
      const fits = (at: number): boolean => {
        if (at > hi + CREATURES.tryStep * CREATURES.tries || at >= length - 20) return false;
        const hs = [-CREATURES.footing, 0, CREATURES.footing].map((d) => profileHeight(terrain, at + d));
        if (Math.max(...hs) - Math.min(...hs) > CREATURES.maxRise) return false;
        if (ground.some((g) => Math.abs(g - at) < CREATURES.clear)) return false;
        if (lavas.some((l) => at > l.x0 - CREATURES.lavaClear && at < l.x1 + CREATURES.lavaClear)) return false;
        return out.every((c) => Math.abs(c.x - at) >= CREATURES.apart);
      };
      let k = 0;
      while (!fits(x) && k < CREATURES.tries) {
        x += CREATURES.tryStep;
        k++;
      }
      if (fits(x)) out.push({ kind, x: Math.round(x * 10) / 10, ...(early ? { leap: EARLY.leap } : {}) });
    }
  });
  // Rides in the opening (CRIDES.early windows): a casual throw meets one in its first seconds, every day; the second
  // window catches the throws that a BOOST lifted over the first (ARMED retune, 2026-11-19).
  for (const [lo, hi] of CRIDES.early) {
    if (out.some((c) => c.x >= lo && c.x <= hi)) continue;
    // Anywhere in the window, not at a typical landing: about 60% of casual throws meet it (a landing spot made it 92%).
    let x = lo + nextFloat(rng) * (hi - lo);
    const ok = (at: number): boolean =>
      at <= hi + CREATURES.tryStep * CREATURES.tries &&
      !ground.some((g) => Math.abs(g - at) < CREATURES.clear) &&
      !lavas.some((l) => at > l.x0 - CREATURES.lavaClear && at < l.x1 + CREATURES.lavaClear) &&
      out.every((c) => Math.abs(c.x - at) >= CREATURES.apart);
    for (let k = 0; k < CREATURES.tries && !ok(x); k++) x += CREATURES.tryStep;
    const zone = zones.find((z) => x >= z.startM && x < z.endM);
    const kind = zone === undefined ? undefined : creatureOf(zone.id);
    if (kind !== undefined && ok(x)) out.push({ kind, x: Math.round(x * 10) / 10 });
  }
  return out.sort((a, b) => a.x - b.x);
}

/**
 * The early creatures (EARLY, from EARLY_SINCE): up to EARLY.count of `kind` between lo and hi, each at the clear metre
 * that the most casual samples not yet met pass low over (lower than its touch box's top plus EARLY.leap, within its
 * half width): each new one catches the throws the earlier ones miss (counting each zone on its own was better than
 * leaving out the samples an earlier zone's creature caught: 26 to 40% against 20 to 35%). The first metre wins a
 * tie. None where no sample passes low. Returns how many it placed.
 */
function placeEarly(kind: CreatureKind, lo: number, hi: number, cover: readonly (readonly number[])[], out: Creature[], fits: (at: number) => boolean): number {
  const t = CREATURES.kinds[kind];
  const top = 2 * t.hh * CREATURES.reach + FLIER_RADIUS + EARLY.leap;
  const half = Math.floor(t.hw * CREATURES.reach + FLIER_RADIUS + EARLY.lunge);
  const met = cover.map(() => false);
  const passes = (path: readonly number[], at: number): boolean => {
    const c = at + Math.round(t.ox);
    for (let m = c - half; m <= c + half; m++) if ((path[m] ?? Infinity) < top) return true;
    return false;
  };
  for (let n = 0; n < EARLY.count; n++) {
    let best = 0;
    let x = -1;
    for (let at = Math.max(CREATURES.from, Math.ceil(lo)); at <= hi; at++) {
      let gain = 0;
      cover.forEach((path, i) => {
        if (!met[i] && passes(path, at)) gain++;
      });
      if (gain > best && fits(at)) {
        best = gain;
        x = at;
      }
    }
    if (x < 0) return n;
    cover.forEach((path, i) => {
      if (!met[i] && passes(path, x)) met[i] = true;
    });
    out.push({ kind, x, leap: EARLY.leap });
  }
  return EARLY.count;
}

/** The ground under a creature's feet, with the throw's craters. */
export function creatureGround(field: Field, craters: SimState['craters'], c: Creature): number {
  return heightAt(field.terrain, craters, c.x);
}

/** The touch box of a creature: centre and half sizes, grown by the flier's radius. */
export function creatureBox(field: Field, craters: SimState['craters'], c: Creature): { cx: number; cy: number; hw: number; hh: number } {
  const t = CREATURES.kinds[c.kind];
  // A little more reach than the body (CREATURES.reach): they lunge at a knight passing close.
  const hw = t.hw * CREATURES.reach;
  const hh = t.hh * CREATURES.reach;
  // A leaper (EARLY) reaches c.leap m higher, and lunges EARLY.lunge m to each side.
  const up = (c.leap ?? 0) / 2;
  const lunge = c.leap === undefined ? 0 : EARLY.lunge;
  return { cx: c.x + t.ox, cy: creatureGround(field, craters, c) + hh + up, hw: hw + FLIER_RADIUS + lunge, hh: hh + FLIER_RADIUS + up };
}

/** The kick's scale: per flier like a spring pad, the launch's drive, the tier, and the arm (ARMED.plain unarmed). */
function scaleOf(state: SimState, c: Creature): number {
  const arm = ARMED.on && !state.armed ? ARMED.plain : 1;
  return (FLIERS[state.flier].pushScale / FLIERS.balanced.pushScale) * state.drive * (1 + CREATURES.perTier * tierAt(c.x)) * arm;
}

/**
 * The launch (review 6, defect 3: a creature must never cost distance): on
 * along the bomb band, never a high pop over it. Forward at least `forward`,
 * or his own forward speed times CREATURES.keep, plus `add`; up `up`, at most
 * maxTan of the forward speed and at most maxUp (a trampoline: bounceMax).
 * A dive ends; the combo stays.
 */
function launch(state: SimState, i: number, c: Creature, vxIn: number, fall: number, tick: number): void {
  const t = CREATURES.kinds[c.kind];
  const k = scaleOf(state, c);
  const ku = k * CREATURES.upScale;
  const kf = k * CREATURES.forwardScale;
  let up = t.up * ku;
  // The arrival speed always carries on (review 7, R7-1): a fixed kick sent every slow arrival to the same rest point.
  const vin = vxIn > 0 ? vxIn : 0;
  let vx = Math.max(t.forward * kf + vin * CREATURES.carry, vin * CREATURES.keep) + t.add * kf;
  let top = CREATURES.maxUp * k;
  let bounced = 0;
  if (t.bounce > 0) {
    // A trampoline (the rooster): a harder fall throws him higher and further, up to bounceMax.
    const extra = Math.min(t.bounceMax * ku, fall * t.bounce);
    up = Math.max(up, extra);
    vx += extra * CREATURES.bounceForward;
    top = t.bounceMax * ku;
    bounced = extra;
  }
  // The trampoline's bounce may rise over the low band: a harder fall always goes higher.
  state.vy = Math.min(up, Math.max(vx * CREATURES.maxTan, bounced), top);
  state.vx = vx;
  state.grounded = false;
  state.diving = false;
  state.bounces = 0;
  state.comboGrace = 0;
  const gh = creatureGround(state.field, state.craters, c) + FLIER_RADIUS;
  if (state.y < gh) state.y = gh;
  state.events.push({ type: 'creature', tick, x: state.x, y: state.y, tier: tierAt(state.x), creature: i, kind: c.kind });
}

/**
 * A catcher holding him: still until its hold runs out, then the fling.
 * Returns true while he is held (the step does nothing else), false once he
 * is free (the fling has set his speed and the step goes on).
 */
export function holdTick(state: SimState, tick: number): boolean {
  const cs = state.crit;
  if (cs.hold <= 0) return false;
  if (--cs.hold > 0) {
    if (tick >= MAX_TICKS) {
      state.atRest = true;
      state.events.push({ type: 'rest', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
      return true;
    }
    return true;
  }
  const c = state.field.creatures?.[cs.by];
  if (c !== undefined) launch(state, cs.by, c, cs.vin, 0, tick);
  return false;
}

/**
 * Tests this step's path (from x0, y0 to his place now) against the unused
 * creatures near him. On a touch he is moved to the touch point and either
 * launched at once or caught (a catcher: held still, then flung by holdTick).
 * Returns true on a touch: the step's ground handling is skipped this tick.
 */
export function touchCreature(state: SimState, x0: number, y0: number, tick: number): boolean {
  const list = state.field.creatures;
  if (list === undefined || list.length === 0 || state.crit.hold > 0) return false;
  const dx = state.x - x0;
  const dy = state.y - y0;
  const lo = Math.min(x0, state.x) - 8;
  const hi = Math.max(x0, state.x) + 8;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === undefined || c.x < lo) continue;
    if (c.x > hi) break;
    if (state.crit.used[i]) continue;
    const b = creatureBox(state.field, state.craters, c);
    const t = sweepBox(x0, y0, dx, dy, b.cx, b.cy, b.hw, b.hh);
    if (t < 0) continue;
    state.crit.used[i] = true;
    state.x = x0 + t * dx;
    state.y = y0 + t * dy;
    // Never inside the ground where he is (the path's point can round below it on a slope).
    const under = heightAt(state.field.terrain, state.craters, state.x) + FLIER_RADIUS;
    if (state.y < under) state.y = under;
    const fall = state.vy < 0 ? -state.vy : 0;
    const kind = CREATURES.kinds[c.kind];
    // A creature with a ride carries him (rides.ts) instead of flinging him.
    if (canRide(state, c.kind)) {
      mountRide(state, i, c.kind, tick);
      return true;
    }
    if (kind.hold > 0) {
      state.crit.hold = kind.hold;
      state.crit.by = i;
      state.crit.vin = state.vx;
      state.vx = 0;
      state.vy = 0;
      state.grounded = false;
      state.diving = false;
      const gh = creatureGround(state.field, state.craters, c) + FLIER_RADIUS;
      if (state.y < gh) state.y = gh;
      state.events.push({ type: 'creatureGrab', tick, x: state.x, y: state.y, tier: tierAt(state.x), creature: i, kind: c.kind });
    } else launch(state, i, c, state.vx, fall, tick);
    return true;
  }
  return false;
}
