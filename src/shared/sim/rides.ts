/**
 * Creature rides (user, 2026-11-18: "a special creature you can ride, per zone"). A zone creature with a ride carries
 * the knight for a few seconds instead of flinging him at once, on the dragon ride's pattern: touch to mount, one
 * BOOST action during the ride (free, a `tap` on the record, so the server replay verifies it), then a toss forward
 * that is never weaker than a slow bomb relaunch and keeps a share of the ride's speed. Rides only help.
 *
 * | Creature | Mode   | Ride rule                                                   | BOOST action                 | Ride  | Toss       |
 * |----------|--------|-------------------------------------------------------------|------------------------------|-------|------------|
 * | goat     | run    | charges along the ground, headbutting through every bomb    | a jump (whenever on ground)  | 3.6 s | ~45 deg    |
 * | cow      | run    | gallops, faster each second                                 | one big bounding leap        | 3.8 s | buck ~60   |
 * | rooster  | glide  | flutters on, gliding slowly down                            | a flap hop (up to 3)         | 3 s   | ~35 deg    |
 * | bear     | roll   | rolls as a ball, faster downhill, bounces off every bomb    | a big bounce (up to 3)       | 3.4 s | ~50 deg    |
 * | frog     | hop    | hops on in big arcs by itself                               | one mega hop                 | 3.2 s | ~42 deg    |
 * | pony     | run    | a fast trot                                                 | one dash (a burst of speed)  | 3.6 s | kick ~39   |
 * | whale    | skim   | skims the ground on a wave, much faster on slick patches    | one spout up                 | 3.2 s | ~54 deg    |
 * | worm     | burrow | tunnels under the ground and pops up under bombs ahead      | a surface jump (up to 2)     | 3.4 s | ~48 deg    |
 * | puffball | glide  | floats like a balloon, barely sinking                       | a spore jet forward (2)      | 3 s   | ~45 deg    |
 * | yeti     | slide  | belly-slides with no friction, gaining speed downhill       | one push-off shove           | 3.8 s | ~31 deg    |
 * | golem    | run    | strides with heavy steps, punching through bombs            | one stomp leap               | 3.6 s | punch ~45  |
 * | cat      | pounce | a wiggle, then one huge pounce arc; it ends where it lands  | a paw swipe forward (in air) | 4 s   | ~42 deg    |
 * | monkey   | swing  | three vine swings, each higher; it lets go after the third  | a harder swing               | 4.4 s | ~39 deg    |
 *
 * Each toss is aimed like a slow relaunch at the next thing in reach (sim.ts slowAimTan) when one fits, else its own
 * line; its speed is the ride's toss plus CRIDES.tossCarry x his speed when he mounted, and never under that speed.
 * Tuning: CRIDES in tuning.ts. Presentation: src/client/scene/creatureRides.ts.
 */
import { ARMED, CRIDE_ARCS, CRIDES, DT, FLIER_RADIUS, GRAVITY, POT } from './tuning';
import { heightAt, slopeAt } from './terrain';
import { isSky } from './sky';
import { tierAt } from './zones';
import type { CreatureKind } from './types';
import type { SimState } from './sim';

export type RideKind = keyof typeof CRIDES.kinds;

/** Whether a creature kind carries the knight (it has a ride in CRIDES). */
export function rideable(kind: CreatureKind): kind is CreatureKind & RideKind {
  return kind in CRIDES.kinds;
}

/** Whether he can mount a ride now: CRIDES.perThrow rides a throw; a later creature flings him as before. */
export function canRide(state: SimState, kind: CreatureKind): kind is CreatureKind & RideKind {
  return rideable(kind) && state.cride.count < CRIDES.perThrow;
}

/** The ride state on SimState (sim.ts): ticks left, which creature, actions used, the vertical speed of a jump; arcs: an arc ride's arcs so far (CRIDE_ARCS), t: ticks ridden. */
export type RideState = { left: number; kind: RideKind | null; creature: number; acts: number; vy: number; speed: number; vin: number; count: number; arcs: number; t: number };

export function rideState(): RideState {
  return { left: 0, kind: null, creature: -1, acts: 0, vy: 0, speed: 0, vin: 0, count: 0, arcs: 0, t: 0 };
}

/** Mounts the creature: the ride starts at the larger of its own speed and his forward speed. */
export function mountRide(state: SimState, creature: number, kind: RideKind, tick: number): void {
  const r = CRIDES.kinds[kind];
  const s = state.cride;
  s.left = Math.round(r.seconds / DT);
  s.count++;
  s.kind = kind;
  s.creature = creature;
  s.acts = 0;
  s.vy = 0;
  s.arcs = 0;
  s.t = 0;
  s.speed = Math.max(r.speed, Math.max(0, state.vx) * CRIDES.keep);
  s.vin = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
  state.diving = false;
  state.bounces = 0;
  state.comboGrace = 0;
  state.events.push({ type: 'creatureRide', tick, x: state.x, y: state.y, tier: tierAt(state.x), creature, kind });
}

/**
 * Where a ride's feet stand (m), for the drawing (user, 2026-11-18: "the rides on floor were going under the floor"): on
 * the higher ground under its front and back feet (`half` m either side of him), lifted by however high he is off the
 * ground (a jump). `h` is the ground height with craters (the client's groundH, or terrain heightAt).
 */
export function rideFeetY(h: (x: number) => number, x: number, y: number, half: number): number {
  const floor = Math.max(h(x - half), h(x), h(x + half));
  return floor + Math.max(0, y - (h(x) + FLIER_RADIUS));
}

/** BOOST on a ride: the ride's one action, free. True when it acted (the caller logs the tap). */
export function rideAction(state: SimState, tick: number): boolean {
  const s = state.cride;
  if (s.left <= 0 || s.kind === null) return false;
  const r = CRIDES.kinds[s.kind];
  const gh = heightAt(state.field.terrain, state.craters, state.x) + FLIER_RADIUS;
  const onGround = state.y <= gh + 0.05;
  if (s.acts >= r.acts || (r.needsGround && !onGround)) return false;
  s.acts++;
  s.vy = Math.max(s.vy, 0) + r.actUp;
  s.speed += r.actForward;
  state.events.push({ type: 'creatureAct', tick, x: state.x, y: state.y, tier: tierAt(state.x), kind: s.kind });
  return true;
}

/**
 * One tick of the ride: sets his velocity for the step (ground riders follow the ground, the rooster glides). Returns
 * true while riding. On the last tick the toss: `aim` is sim.ts slowAimTan.
 */
export function rideStep(state: SimState, tick: number, aim: (v: number) => number | null): boolean {
  const s = state.cride;
  if (s.left <= 0 || s.kind === null) return false;
  const r = CRIDES.kinds[s.kind];
  s.left--;
  s.t++;
  const arc = CRIDE_ARCS[s.kind];
  // The cat's wiggle before its pounce: it stands still for its crouch.
  const crouching = arc !== undefined && s.arcs === 0 && s.t <= Math.round(arc.crouch / DT);
  s.speed = Math.min(CRIDES.top, s.speed + r.accel * DT);
  const gh = heightAt(state.field.terrain, state.craters, state.x) + FLIER_RADIUS;
  const ghNext = heightAt(state.field.terrain, state.craters, state.x + s.speed * DT) + FLIER_RADIUS;
  const onGround = s.vy <= 0 && state.y <= gh + 0.05;
  // Modes on the ground: a roll or a slide feels the slope; a skim speeds up on slick ground; a burrow pops up under a
  // bomb just ahead; a hop springs again by itself.
  if (onGround) {
    if (r.slope > 0) {
      const sl = slopeAt(state.field.terrain, state.craters, state.x);
      s.speed = Math.max(r.speed * 0.6, Math.min(CRIDES.top, s.speed - GRAVITY * sl * r.slope * DT));
    }
    if (r.mode === 'skim' && state.field.slicks.some((p) => state.x >= p.x0 && state.x <= p.x1)) s.speed = Math.min(CRIDES.top, s.speed + CRIDES.skimSlick * DT);
    if (r.mode === 'hop') s.vy = r.hop;
    if (r.mode === 'burrow' && bombAhead(state, CRIDES.burrowReach)) s.vy = r.hop;
    if (arc !== undefined && !crouching) {
      // An arc ride: the last arc has landed, so the ride ends here (the toss); else the next arc, higher by growth.
      if (s.arcs >= arc.count) s.left = 0;
      else {
        s.vy = r.hop * (1 + arc.growth * s.arcs);
        s.arcs++;
      }
    }
  }
  if (r.glide) {
    // The rooster: a slow glide down, hops on BOOST, never below the ground.
    s.vy = Math.max(-r.sink, s.vy - GRAVITY * r.gravity * DT);
    state.vy = s.vy;
    if (state.y + s.vy * DT < ghNext) state.vy = (ghNext - state.y) / DT;
  } else if (s.vy > 0 || state.y > gh + 0.05) {
    // A ground rider in a jump: up and back down under gravity, landing on the run.
    s.vy -= GRAVITY * r.gravity * DT;
    state.vy = s.vy;
    if (state.y + s.vy * DT <= ghNext) {
      state.vy = (ghNext - state.y) / DT;
      s.vy = 0;
    }
  } else {
    // On the run: along the ground.
    s.vy = 0;
    state.vy = (ghNext - state.y) / DT;
  }
  state.vx = crouching ? Math.min(state.vx, s.speed * 0.25) : s.speed;
  state.grounded = false;
  if (s.left === 0) toss(state, r, tick, aim);
  return true;
}

/** The toss at the end of a ride: never weaker than the slow bomb relaunch, aimed at the next thing when one fits. */
function toss(state: SimState, r: (typeof CRIDES.kinds)[RideKind], tick: number, aim: (v: number) => number | null): void {
  const s = state.cride;
  // Never slower than he came (rides only help), else the ride's own toss with a share of his arrival speed. Not the
  // slow bomb relaunch's floor: with it every ride was a free bomb on top of the ride (balance, rides3).
  // Unarmed (no BOOST before or during the ride), the toss's own kick is ARMED.plain of it, never under his arrival.
  const arm = ARMED.on && !state.armed ? ARMED.plain : 1;
  const sp0 = Math.min(POT.topSpeed, Math.max(s.vin, (r.toss + CRIDES.tossCarry * s.vin) * arm));
  const tan = CRIDES.aimToss ? (aim(sp0 * POT.slowAimSpeed) ?? r.tossTan) : r.tossTan;
  const n = Math.sqrt(1 + tan * tan);
  // A steep toss still keeps CRIDES.forwardKeep of his arrival speed going forward.
  const sp = Math.min(POT.topSpeed, Math.max(sp0, CRIDES.forwardKeep * s.vin * n));
  state.vx = sp / n;
  state.vy = (sp * tan) / n;
  state.grounded = false;
  state.events.push({ type: 'creatureToss', tick, x: state.x, y: state.y, tier: tierAt(state.x), kind: s.kind ?? 'goat' });
  s.kind = null;
  s.left = 0;
}

/** After a hit during a ride (a bomb in its path): the ride goes on at its own speed; the blast is a combo step only. A rolling ride bounces off it. */
export function rideKeep(state: SimState, vx: number, vy: number, charges: number): void {
  const s = state.cride;
  if (s.left <= 0 || s.kind === null) return;
  const r = CRIDES.kinds[s.kind];
  state.vx = vx;
  state.vy = vy;
  // A combo step only: no BOOST charge back (the ride's own BOOST action is free already).
  state.charges = charges;
  if (r.mode === 'roll') {
    s.vy = Math.max(s.vy, r.hop);
    state.vy = s.vy;
  }
  state.grounded = false;
}

/** A ground bomb (not yet met) within reach m ahead of him. */
function bombAhead(state: SimState, reach: number): boolean {
  const objects = state.field.objects;
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    if (o === undefined || o.x < state.x + 2) continue;
    if (o.x > state.x + reach) break;
    if (state.consumed[i] === true || isSky(o)) continue;
    if (o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg') return true;
  }
  return false;
}
