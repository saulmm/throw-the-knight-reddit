/**
 * The comedy pass (docs/fun-roadmap.md, part 1): slapstick with a straight
 * face. Presentation only: it reads the sim through the scene bus and the
 * runner state, never changes the sim, and picks poses for the knight.
 *
 * - The knight's feelings: a salute in the bucket at each aim, dazed after a
 *   face-plant, a thumbs-up when he stops inside a crater, a dance for a new
 *   best (the scream, the panic dive, and the smug combo stay in flight.ts).
 * - Landing gags by impact, at most one per throw: a steep hard landing
 *   sticks his head in the ground (the scene holds about 1 s while his legs
 *   kick, then he pops out, dazed); a very hard landing flattens him into a
 *   pancake that boings back; a long shallow slide ends with a grass
 *   moustache. A hold freezes only the presentation clock that feeds the
 *   sim (like the blast hit-stop): the throw's result never changes.
 * - The commander's reaction to the last throw, as the camera returns for the
 *   next aim: he cheers wildly past 500 m, faints at a new record, facepalms
 *   at a dud under 100 m (the shortest throws land about 57 m out, past his
 *   view, so it plays here), or shrugs.
 *   After a PERFECT launch he chased the knight off screen: as the view
 *   returns he jogs back to the crank first. It all ends about 1.2 s past the
 *   camera's arrival, never delays the sweep, and any tap clears it.
 * - Aim idle life (IDLE_ORDER): if the player waits more than 5 s, the knight
 *   and the commander take turns with one small loop each.
 * - The commander: throws
 *   his helmet up on a new best (cover-eyes on a LOW launch stays in
 *   stage.ts), and once a day, chosen by the day's seed, does something
 *   silly during an aim: a sneeze or a little dusting of the catapult.
 *
 * Dev (captures): `?gag=<name>[,<name>]` forces a gag on the next chance,
 * and `window.__comedy.pauseOn(name, ms)` pauses the scene `ms` after that
 * gag starts. Names: faceplant, stuck, pancake, crater, moustache, sneeze, dust, faint, cheer
 * (faint and cheer force the commander's reaction at the next aim).
 */
import * as Phaser from 'phaser';
import { MAX_FRAME_SECONDS } from '../tuning';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';

type Frame = { sheet: string; key: string };

/** A face-plant: a ground contact steeper than this (degrees below the horizontal) and at least this hard (0..1, |vy| / 90). */
const FACEPLANT_ANGLE = 64;
const FACEPLANT_IMPACT = 0.95;
/** Dazed in flight after a face-plant (s), and still dizzy at rest when he stops within this long of it (s). */
const DAZE_SECONDS = 1.3;
const DIZZY_REST_SECONDS = 5;
/** A pancake: a contact at least this hard and steeper than this (degrees). */
const PANCAKE_IMPACT = 0.99;
const PANCAKE_ANGLE = 30;
/** The holds (s): head stuck with legs kicking, and flat as a pancake. Reduced motion shortens them. */
const STUCK_HOLD = 1.0;
/** The end beat (onStopped): legs in a mound after a drop steeper than this (deg) with less slide than this (m); a daze after one steeper than DAZE_REST_ANGLE; else a shrug. */
const STUCK_REST_ANGLE = 55;
const STUCK_REST_SLIDE = 4;
const DAZE_REST_ANGLE = 30;
const PANCAKE_HOLD = 0.33;
/** After the stuck hold: popping out (s). After the pancake hold: the boing back to shape (s). */
const POP_SECONDS = 0.2;
const BOING_SECONDS = 0.32;
/**
 * Aim idle life: after IDLE_FROM seconds of a live aim with no tap, one small loop plays at a time, every IDLE_SLOT
 * seconds, in this order: the knight yawns, the commander checks a watch, the knight waves, the commander taps his
 * foot, the knight peeks over the bucket's rim; then the order repeats. Any tap ends the aim's wait, and the loop.
 */
const IDLE_FROM = 5;
const IDLE_SLOT = 2.5;
const IDLE_ORDER: readonly { who: 'knight' | 'commander'; anim: string; seconds?: number }[] = [
  { who: 'knight', anim: 'yawn' },
  { who: 'commander', anim: 'watch' },
  { who: 'knight', anim: 'wave' },
  { who: 'commander', anim: 'tap', seconds: 2 },
  { who: 'knight', anim: 'peek' },
];
/** The daily silly moment starts this far into an aim (s). */
const SILLY_AT = 1.3;
const SILLY_KEY = 'moe:silly';
/** The reaction at the next aim: a throw this long (m) or more makes him cheer wildly; one shorter than FACEPALM_UNDER, a facepalm. */
const CHEER_FROM = 500;
const FACEPALM_UNDER = 100;
/** How long the reaction stays after the camera arrives at the catapult (s), and the get-up at the end of the faint (s). */
const REACT_AFTER = 1.2;
const GET_UP = 0.18;
/** The jog back after a PERFECT launch: from this far right of the crank (m), for this long (s). */
export const RUN_METRES = 3;
const RUN_BACK = 0.9;

/** A small stable hash of a string (FNV-1a), for the day's silly moment. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** A slide this long (m) after the last landing ends with the grass moustache... */
const MOUSTACHE_SLIDE = 25;
/** ...after a landing shallower than this (degrees). */
const MOUSTACHE_ANGLE = 25;

export class Comedy {
  /** Presentation clock (s): runs with the scene, stands still while a dev capture is paused. */
  clock = 0;
  /** Gags forced by ?gag= or the dev hook, used once each. */
  private readonly forced = new Set<string>();
  private pauseWant: { name: string; ms: number; at: number } | null = null;
  /** The knight's flight clock (p.t) at the last face-plant, or null. */
  private faceplantAt: number | null = null;
  /** The pose at rest, chosen once when he stops. */
  private restGag: { anim: string; at: number } | null = null;
  /** This throw's landing gag: its kind, its start on the comedy clock, and its hold (s). */
  private gag: { kind: 'stuck' | 'pancake'; at: number; hold: number } | null = null;
  /** The daily silly moment while it plays: its animation and start on the comedy clock. */
  private silly: { anim: 'sneeze' | 'dust'; at: number } | null = null;
  /** The reaction the last throw earned, waiting for the next aim; and the one playing (comedy clock start and end). */
  private nextReact: 'cheer-wild' | 'faint' | 'shrug' | 'facepalm' | null = null;
  /** at: the reaction's start; until: its end; run: the jog back's end (all on the comedy clock). */
  private aimReact: { anim: 'cheer-wild' | 'faint' | 'shrug' | 'facepalm' | 'none'; at: number; until: number; run: number } | null = null;
  /** The last launch was PERFECT: he ran after the knight. */
  private chased = false;
  /** Where the last ground contact was (m), for the slide's length. */
  private lastLandX = 0;
  private lastLandAngle = 90;
  /** Whether this throw already showed its one funny word (the trait words THUD!, BOING!, WHEE! and any later gag word). */
  private wordUsed = false;

  constructor(private readonly gs: GameScene) {
    const q = new URLSearchParams(window.location.search).get('gag');
    if (q !== null && import.meta.env.DEV) for (const g of q.split(',')) this.forced.add(g);
    gs.bus.on('phaseChanged', (e) => {
      if (e.to === 'angle') this.reset();
    });
    gs.bus.on('landed', (e) => this.onLanded(e.speed, e.angle));
    gs.bus.on('throwStopped', (e) => this.onStopped(e.distance, e.practice));
    gs.bus.on('throwEnded', (e) => {
      const forced = this.force('faint') ? 'faint' : this.force('cheer') ? 'cheer-wild' : null;
      // No faint on the first throw ever: every first throw is a record.
      this.chased = gs.verdict.text === 'PERFECT' && !gs.fx.reducedMotion;
      this.nextReact = forced ?? (e.newRecord && gs.throwsSeen > 1 ? 'faint' : e.distance >= CHEER_FROM ? 'cheer-wild' : e.distance >= FACEPALM_UNDER ? 'shrug' : 'facepalm');
    });
  }

  private reset(): void {
    // The camera is on its way back: he is mid-reaction as the view arrives, until a moment after.
    const r = this.nextReact;
    const wait = Math.max(0, Math.min(3, (this.gs.aimReadyAt - this.gs.time.now) / 1000));
    // The jog starts once the view is back (a far return fades for about 0.4 s first).
    const run0 = this.clock + (this.chased ? Math.min(wait, 0.4) : 0);
    const run = this.chased ? run0 + RUN_BACK : this.clock;
    this.nextReact = null;
    this.chased = false;
    const hold = r === 'faint' ? 1.7 : r === null ? 0 : 1;
    this.aimReact = (r === null && run === this.clock) || this.gs.demo !== null ? null : { anim: r ?? 'none', at: run, until: Math.max(this.clock + wait + REACT_AFTER, run + hold), run };
    if (r !== null) this.started(r);
    this.wordUsed = false;
    this.silly = null;
    this.faceplantAt = null;
    this.restGag = null;
    this.gag = null;
  }

  /**
   * At most one funny word per throw: true once, the first time a word asks, then false until the next aim.
   * Every funny word pop (traitFx.ts, and any OOF, WHEEE or NOPE word) asks here before it shows.
   */
  claimWord(): boolean {
    if (this.wordUsed) return false;
    this.wordUsed = true;
    return true;
  }

  /** The clock time of the last faceplant, for the close-up. */
  private faceplantClock = -1e9;

  /**
   * Whether the camera should close in to zoom 1.0 on him now: during a stuck or pancake hold and a beat after it,
   * and for a moment after a faceplant (review: at the flight zoom the gags were too small to be funny).
   */
  closeUp(): boolean {
    const g = this.gag;
    if (g !== null && this.clock < g.at + g.hold + 0.3) return true;
    return this.clock - this.faceplantClock < 0.7;
  }

  /** The share of real time the sim runs now: 0 during a landing hold. */
  timeScale(): number {
    const g = this.gag;
    return g !== null && this.clock < g.at + g.hold ? 0 : 1;
  }

  /** A forced gag (dev): true once, then cleared. */
  private force(name: string): boolean {
    if (!this.forced.has(name)) return false;
    this.forced.delete(name);
    return true;
  }

  /** A gag starts: the dev hook may pause on it. */
  private started(name: string): void {
    if (this.pauseWant !== null && this.pauseWant.name === name) this.pauseWant.at = this.clock;
  }

  private onLanded(speed: number, angle: number): void {
    const p = this.gs.phase;
    if (p.kind !== 'flight') return;
    const s = p.runner.state;
    this.lastLandX = s.x;
    this.lastLandAngle = angle;
    if (s.atRest || s.ride > 0) return;
    const impact = Math.min(1, Math.abs(speed * Math.sin((angle * Math.PI) / 180)) / 90);
    const steep = angle > FACEPLANT_ANGLE && impact >= FACEPLANT_IMPACT;
    const short = this.gs.fx.reducedMotion ? 0.6 : 1;
    if (this.gag === null && ((steep && !this.forced.has('pancake')) || (impact > 0.3 && this.force('stuck')))) {
      this.gag = { kind: 'stuck', at: this.clock, hold: STUCK_HOLD * short };
      this.faceplantAt = p.t;
      this.faceplantClock = this.clock;
      this.started('stuck');
      return;
    }
    if (this.gag === null && ((impact >= PANCAKE_IMPACT && angle > PANCAKE_ANGLE) || (impact > 0.3 && this.force('pancake')))) {
      this.gag = { kind: 'pancake', at: this.clock, hold: PANCAKE_HOLD * short };
      this.started('pancake');
      return;
    }
    if (steep || (impact > 0.3 && this.force('faceplant'))) {
      this.faceplantAt = p.t;
      this.faceplantClock = this.clock;
      this.started('faceplant');
    }
  }

  private onStopped(distance: number, practice: boolean): void {
    const gs = this.gs;
    void distance;
    const p = gs.phase;
    if (p.kind !== 'flight') return;
    const s = p.runner.state;
    const t = p.t;
    const earlier = gs.distances.slice(0, -1);
    const last = gs.distances[gs.distances.length - 1] ?? 0;
    const newBest = !practice && earlier.length > 0 && last > Math.max(...earlier);
    // Stopped inside a crater (a bowl from a blast of this throw or an earlier one): a thumbs-up from the hole.
    const inCrater = s.craters.some((c) => Math.abs(s.x - c.x) < c.half * 0.8) || this.force('crater');
    let anim: string;
    if (newBest) anim = 'dance';
    else if (inCrater) anim = 'thumbs';
    else if (this.faceplantAt !== null && t - this.faceplantAt < DIZZY_REST_SECONDS) anim = 'dizzy';
    else if ((this.lastLandAngle < MOUSTACHE_ANGLE && s.x - this.lastLandX >= MOUSTACHE_SLIDE) || this.force('moustache')) anim = 'slide';
    // Every stop gets one short comic beat (review 4, the first landing read "nice", not "again!"), chosen by how it
    // ended: a steep drop with a short slide plants him in a mound with only his legs showing; a hard landing leaves
    // him dazed with circling stars; a long easy slide ends in a shrug.
    else if ((this.lastLandAngle >= STUCK_REST_ANGLE && s.x - this.lastLandX < STUCK_REST_SLIDE) || this.force('legs')) anim = 'stuck';
    else if (this.lastLandAngle >= DAZE_REST_ANGLE || this.force('daze')) anim = 'daze';
    else anim = 'smug';
    this.restGag = { anim, at: this.clock };
    this.started(anim);
  }

  /** The knight's comic frame now, or null for the normal pose (flight.ts knightFrame). */
  knight(runner: ThrowRunner | null): Frame | null {
    const gs = this.gs;
    const p = gs.phase;
    const gags = `gags-${gs.flier}`;
    const G = (anim: string, sec: number, loop = true): Frame => ({ sheet: gags, key: gs.art.frame(gags, anim, sec * 60, loop) });
    // A smart salute in the bucket as each aim begins; then, if the player waits, the idle loops.
    if (runner === null) {
      if (p.kind !== 'angle') return null;
      if (p.t < gs.art.length(gags, 'salute') / 60) return G('salute', p.t, false);
      const idle = this.idleNow('knight', gags);
      return idle === null ? null : G(idle.anim, idle.t, false);
    }
    const s = runner.state;
    if (s.atRest) {
      const r = this.restGag;
      if (r === null) return null;
      // Dizzy sits in the knight sheet; the other rest gags in the gags sheet.
      if (r.anim === 'dizzy') return { sheet: `knight-${gs.flier}`, key: gs.art.frame(`knight-${gs.flier}`, 'dizzy', (this.clock - r.at) * 60) };
      // The new end beats play once and hold (about 0.4 s each: calm, never in the end card's way); daze keeps its stars.
      const once = r.anim === 'stuck' || r.anim === 'smug';
      return G(r.anim, this.clock - r.at, !once);
    }
    // The landing gag: held, then popping out (stuck) or boinging back (pancake).
    const g = this.gag;
    if (p.kind === 'flight' && g !== null) {
      const since = this.clock - g.at;
      const after = since - g.hold;
      if (g.kind === 'stuck') {
        if (after < 0) return G('stuck', since);
        if (after < POP_SECONDS) return G('pop', after, false);
      } else {
        // Frames 0-1 (20 ticks) are the flat pancake; 2-4 the boing.
        if (after < 0) return G('pancake', Math.min(since, 0.32), false);
        if (after < BOING_SECONDS) return G('pancake', 0.34 + after, false);
      }
    }
    if (p.kind === 'flight' && this.faceplantAt !== null) {
      const since = p.t - this.faceplantAt;
      if (since > 0.12 && since < DAZE_SECONDS + (g?.kind === 'stuck' ? g.hold + POP_SECONDS : 0) && !s.grounded) return G('daze', since);
    }
    return null;
  }

  /** The jog back to the crank after a PERFECT launch: the share of the way still to go (1 far right, 0 at the crank). */
  runBack(): number {
    const r = this.aimReact;
    if (r === null || this.gs.phase.kind !== 'angle' || this.clock >= r.run) return 0;
    const u = Math.min(1, (r.run - this.clock) / RUN_BACK);
    // A smooth start and a smooth arrival at the crank.
    return u * u * (3 - 2 * u);
  }

  /** The idle loop playing now at the aim for `who` (its animation and its time in s), or null between loops. */
  private idleNow(who: 'knight' | 'commander', sheet: string): { anim: string; t: number } | null {
    const p = this.gs.phase;
    if (p.kind !== 'angle' || p.t < IDLE_FROM || this.gs.demo !== null) return null;
    const since = p.t - IDLE_FROM;
    const slot = IDLE_ORDER[Math.floor(since / IDLE_SLOT) % IDLE_ORDER.length];
    const t = since % IDLE_SLOT;
    if (slot === undefined || slot.who !== who) return null;
    return t < (slot.seconds ?? this.gs.art.length(sheet, slot.anim) / 60) ? { anim: slot.anim, t } : null;
  }

  /** A tap at the aim: the reaction to the last throw ends at once. */
  clearAimReaction(): void {
    this.aimReact = null;
  }

  /** The commander's comic frame now, or null for his normal one (stage.ts monkFrame). */
  commander(): Frame | null {
    const gs = this.gs;
    const p = gs.phase;
    const X = (anim: string, sec: number, loop = true): Frame => ({ sheet: 'commander-extra', key: gs.art.frame('commander-extra', anim, sec * 60, loop) });
    const r = this.aimReact;
    if (p.kind === 'angle' && r !== null && this.clock < r.until) {
      if (this.clock < r.run) return X('run', this.clock);
      const t = this.clock - r.at;
      if (r.anim === 'none') return null;
      if (r.anim === 'facepalm') return { sheet: 'monk', key: gs.art.index('monk', 'facepalm', 0) };
      if (r.anim !== 'faint') return X(r.anim, t);
      // The faint: down, stars, and a quick crouch back up at the end.
      if (r.until - this.clock < GET_UP) return { sheet: 'commander-extra', key: gs.art.index('commander-extra', 'faint', 3) };
      const down = gs.art.length('commander-extra', 'faint') / 60;
      return t < down ? X('faint', t, false) : X('faint-lie', t - down);
    }
    if (p.kind === 'angle') {
      const sl = this.silly;
      if (sl !== null && this.clock - sl.at < gs.art.length('commander-extra', sl.anim) / 60) return X(sl.anim, this.clock - sl.at, false);
      // The player waits: his turn in the idle loops (a watch check, a foot tap).
      const idle = this.idleNow('commander', 'commander-extra');
      return idle === null ? null : X(idle.anim, idle.t, idle.anim === 'tap');
    }
    if (p.kind === 'landed') {
      // A new best: he throws his helmet in the air and catches it.
      const r = this.restGag;
      if (r !== null && r.anim === 'dance') return X('helmet-toss', p.t, false);
    }
    return null;
  }

  /** The daily silly moment: once a day on this device, on the aim the day's seed picks (or the next one after it). */
  private maybeSilly(): void {
    const gs = this.gs;
    const p = gs.phase;
    if (p.kind !== 'angle' || this.silly !== null || gs.held || p.t < SILLY_AT) return;
    const h = hash(gs.field.day);
    const anim = this.force('sneeze') ? 'sneeze' : this.force('dust') ? 'dust' : null;
    if (anim === null) {
      if (gs.demo !== null || gs.watch !== null) return;
      let shown: string;
      try {
        shown = localStorage.getItem(SILLY_KEY) ?? '';
      } catch {
        shown = '';
      }
      if (shown === gs.field.day || gs.distances.length < h % 3) return;
    }
    this.silly = { anim: anim ?? ((h >>> 2) % 2 === 0 ? 'sneeze' : 'dust'), at: this.clock };
    this.started(this.silly.anim);
    try {
      localStorage.setItem(SILLY_KEY, gs.field.day);
    } catch {
      // No storage: the moment may come again on a later visit today, which does no harm.
    }
  }

  update(dt: number): void {
    this.clock += dt;
    this.maybeSilly();
    const w = this.pauseWant;
    if (w !== null && w.at >= 0 && (this.clock - w.at) * 1000 >= w.ms) {
      this.pauseWant = null;
      this.gs.moePaused = true;
      this.gs.moeSteps = 0;
    }
  }

  /** DEV: pause `ms` after the named gag starts; force a gag. */
  devHook(): void {
    Object.assign(window, {
      __comedy: {
        pauseOn: (name: string, ms = 0) => (this.pauseWant = { name, ms, at: -1 }),
        force: (name: string) => this.forced.add(name),
        clock: () => this.clock,
        // The screen centre (CSS px) of the knight or the commander, for crops.
        box: (f: string) => {
          const spr = f === 'commander' ? this.gs.sMonk : this.gs.sKnight;
          const b = spr.getBounds();
          const r = this.gs.game.canvas.getBoundingClientRect();
          return [r.left + (b.centerX * r.width) / this.gs.scale.width, r.top + (b.centerY * r.height) / this.gs.scale.height];
        },
      },
    });
  }
}

/** Creates the comedy layer and runs its clock after each scene update (the dev pause stops it). */
export function installComedy(gs: GameScene): Comedy {
  const c = new Comedy(gs);
  let pausedBefore = false;
  let stepsBefore = 0;
  gs.events.on(Phaser.Scenes.Events.PRE_UPDATE, () => {
    pausedBefore = gs.moePaused;
    stepsBefore = gs.moeSteps;
  });
  gs.events.on(Phaser.Scenes.Events.POST_UPDATE, (_t: number, frameMs: number) => {
    let dt = Math.min(frameMs / 1000, MAX_FRAME_SECONDS);
    if (pausedBefore) {
      if (stepsBefore <= 0) return;
      dt = 1 / 60;
    }
    c.update(dt);
  });
  if (import.meta.env.DEV) c.devHook();
  return c;
}
