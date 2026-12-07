/**
 * The first-play tutorial (player feedback, 2026-11-16: "needs a little tutorial maybe, where it shows you how boosts
 * and bombs work"). Presentation only: the throw is a normal throw and counts as one; the sim never sees the tutorial.
 * It only changes the labels on screen and how fast the sim clock runs (slow motion, like the comedy's hold).
 *
 * The first throw ever (and a replay from How to play), learned by doing, in about 20 s:
 * 1. Aim: "Tap to set the angle", then "Tap to strike!", above the catapult (the stage's glove taps beside it).
 * 2. The first bomb ahead: a ring circles the bomb, "Bombs launch you further!", and a short slow motion.
 * 3. The first descent toward the ground with a charge (REVIEW-8, R8-3: it came during the fast climb): an arrow down
 *    to BOOST, "Falling? Tap BOOST!" (the words of the first throws' label and the end card), and a short slow motion that ends at
 *    once on the push (the label stays until the push or the ground).
 * The throw flies at the normal pace (user, 2026-11-18: a slow first throw read as lag). Each slow moment lasts about
 * 0.9 s of real time, eased in and out, under a soft vignette with letterbox bars, so it reads as deliberate.
 * 4. The end card: one line about combos (result.ts reads endCardTip).
 * A small Skip ends it at any step. Reduced motion: no slow motion; the labels stay. Done is kept in local storage,
 * and a player the server already knows (a throw today, a streak, or a best on any day) is past it: the Reddit webview
 * may not keep local storage between opens.
 *
 * Dev: `window.__tutorial.state()`, `?tutorial` forces it on the next throw.
 */
import * as Phaser from 'phaser';
import type { SimEvent } from '../../shared/sim/types';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { PIVOT_X } from './shared';
import { setKeepBox, setLessonHold, stackLastFrame } from './hudStack';
import { heroScreenBoxes } from './heroes';
import { liftOverBoards } from './signs';
import { stx, sty } from './stage';
import { uiIcon } from './uiArt';
import './tutorial.css';

export const TUTORIAL = {
  /** Sim speed in the slow moments of the bomb and BOOST steps. */
  slow: 0.4,
  /** Real seconds a slow moment holds before it eases out: with the eases, about 0.9 s in all. */
  slowHold: 0.5,
  /** Rate (1/s) of the ease into and out of slow motion, and out of it on the player's push. */
  easeIn: 12,
  easeOut: 7,
  easeOnPush: 20,
  /** The bomb step starts when the forecast blast is this close (sim seconds). */
  bombLead: 0.5,
  /** Another launch (a creature, a goose) teaches the lesson only after this long in flight (sim s)... */
  otherAfter: 1.2,
  /** ...and only when no bomb comes within this long after it (sim s): else the bomb teaches it. */
  otherWait: 4,
  /** The bomb step lets go after this long (real s) even without the blast (the player changed course). */
  bombMax: 3,
  /** The bomb label stays this long (real ms) after the blast: the step itself is under 1 s, too short to read. */
  bombLinger: 1300,
  /** A label above a point never rises over this line (CSS px): the distance readout lives above it. */
  readoutClear: 130,
  /** The BOOST step starts on the way down: falling faster than boostFall m/s, under boostBelow m over the ground. */
  boostFall: 6,
  boostBelow: 22,
  /** The BOOST step waits while a blast is this close (sim s): the bomb comes first. */
  boostWait: 1.4,
  /** The BOOST step's label stays at most this long (real s), until the push or the ground. */
  boostMax: 7,
} as const;

const KEY = 'moe:tutorial';

/** The one BOOST lesson (REVIEW-8, R8-3): the tutorial, the first throws' label and the end card's tip use these words. */
export function boostWords(keyboard: boolean): string {
  return keyboard ? 'Falling? Press SPACE!' : 'Falling? Tap BOOST!';
}
/** A hop under this height (m) over the ground, rising or falling slower than HOP_SKIM_VY (m/s), is a skim: "Tap: hop!". */
export const HOP_SKIM_M = 4;
export const HOP_SKIM_VY = 8;

/** What BOOST does on the ground (and in a low skim over it): the words finale.ts also uses. */
export function hopWords(keyboard: boolean): string {
  return keyboard ? 'Space: hop!' : 'Tap: hop!';
}
/**
 * Every launch the lesson can meet first (REVIEW-14 #6: on a field with creatures first, "Bombs launch you further!"
 * came at 847 m, after six creature launches): bombs and everything else that sends him on.
 */
const LAUNCHES: ReadonlySet<SimEvent['type']> = new Set([
  'blast', 'jackpot', 'clusterPop', 'hero', 'creature', 'creatureGrab', 'creatureRide', 'lava', 'vent', 'mirror', 'spring', 'padBounce',
  'rocketStart', 'cannonIn', 'bellRing', 'windmill', 'towerRing', 'piston', 'spoon', 'idol', 'formStart', 'dragonBoard', 'bounce', 'lift',
]);

/** The launches that are bombs: the lesson says "Bombs launch you further!" at them. */
const BOMBS: ReadonlySet<SimEvent['type']> = new Set(['blast', 'jackpot', 'clusterPop']);

/** The lesson's words: the bomb's, or the same lesson for any other launch. */
function launchWords(bomb: boolean): string {
  return bomb ? 'Bombs launch you further!' : 'Hit things to fly further!';
}

/** One launch's identity across forecasts (a push re-forecasts and shifts its tick). */
function hitKey(e: SimEvent): string {
  if ('object' in e) return `o${e.object}`;
  if ('creature' in e) return `c${e.creature}`;
  if ('hero' in e) return `h${e.hero}`;
  if ('lava' in e) return `l${e.lava}`;
  if ('vent' in e) return `v${e.vent}`;
  if ('mirror' in e) return `m${e.mirror}`;
  return e.type;
}

type Step = 'aim' | 'bomb' | 'boost' | null;

function readDone(): boolean {
  try {
    return localStorage.getItem(KEY) === 'done';
  } catch {
    return false;
  }
}

function storeDone(): void {
  try {
    localStorage.setItem(KEY, 'done');
  } catch {
    // No storage: the first throw count (moe:throws) still keeps it to the first throw.
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

class Tutorial {
  private readonly gs: GameScene;
  private readonly hud: HTMLElement;
  /** Whether the coming (or current) aim runs the tutorial. */
  private armed: boolean;
  /** The tutorial runs now: from its aim to the end card of its throw. */
  private on = false;
  /** The tutorial's throw, once launched. */
  private runner: ThrowRunner | null = null;
  private step: Step = null;
  private stepAt = 0;
  private bombDone = false;
  /** The launch the lesson points at (hitKey), its world point, and whether it is a bomb. */
  private bombKey = '';
  private bombWorld = { x: 0, y: 0 };
  private bombIsBomb = true;
  /** He touched the ground during the BOOST step: the HUD's "Tap: hop!" speaks from then on, not "Falling?". */
  private boostGrounded = false;
  /** The bomb label after the blast: until when (scene ms), and where it was last. */
  private bombLingerUntil = 0;
  private bombAt: { x: number; y: number; below: boolean; alt: { x: number; y: number } } | null = null;
  private boostDone = false;
  /** The end card of the tutorial's throw shows the combo line. */
  private tipFor: ThrowRunner | null = null;
  /** The sim speed now and the one it eases to. */
  private scale = 1;
  private want = 1;
  /** The BOOST step ended on the player's push: the slow motion lets go at once. */
  private pushedOut = false;
  /** The vignette and letterbox bars over a slow moment, faded with the slow motion. */
  private readonly veil: HTMLDivElement;
  private readonly label: HTMLDivElement;
  private readonly text: HTMLSpanElement;
  private readonly skip: HTMLButtonElement;
  private shown = '';

  constructor(gs: GameScene) {
    this.gs = gs;
    const hud = document.getElementById('hud');
    if (hud === null) throw new Error('missing #hud element');
    this.hud = hud;
    const force = import.meta.env.DEV && new URLSearchParams(location.search).has('tutorial');
    // A player the server knows is past the tutorial, whatever this device's storage says.
    const init = gs.net.start?.init;
    const known = init !== undefined && (init.throws.length > 0 || init.streak > 0 || (init.personalBest ?? 0) > 0);
    if (known) storeDone();
    this.armed = force || (!readDone() && !known && gs.throwsSeen === 0);
    this.veil = el('div', 'tut-veil');
    this.text = el('span', 'tut-text');
    this.label = el('div', 'tut-label', this.text);
    this.label.hidden = true;
    this.skip = el('button', 'tut-skip', 'Skip tutorial');
    this.skip.type = 'button';
    this.skip.hidden = true;
    this.skip.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.skip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.end(true);
    });
    hud.append(this.veil, this.label, this.skip);
    gs.events.on(Phaser.Scenes.Events.POST_UPDATE, (_t: number, dt: number) => this.update(dt / 1000));
    gs.bus.on('sim', (e) => this.onSim(e));
    window.addEventListener('keydown', (e) => {
      if (this.on && e.key === 'Escape') this.end(true);
    });
  }

  /** Replay tutorial (How to play): the next aim, or this one if it has not launched yet, runs it again. */
  replay(): void {
    this.armed = true;
    this.on = false;
    this.runner = null;
  }

  timeScale(): number {
    return this.scale;
  }

  /** The combo line for the tutorial throw's end card, or null. */
  endTip(): HTMLDivElement | null {
    const p = this.gs.phase;
    if (this.tipFor === null || (p.kind !== 'flight' && p.kind !== 'landed') || p.runner !== this.tipFor) return null;
    const runner = this.tipFor;
    this.tipFor = null;
    // Only when it applies (review 7, R7-10: the combo tip showed after an x16 throw): no chain of 3 yet.
    let best = 0;
    for (const e of runner.state.events) if ('combo' in e && e.combo > best) best = e.combo;
    if (best >= 3) return null;
    return el('div', 'ue-tip tut-tip', uiIcon('bomb', 2, 0, 'ui-art'), el('span', '', 'Hit bomb after bomb without touching the ground. Long chains pay big!'));
  }

  /** Whether the stage's aim glove should show (the first throws show it anyway). */
  aimHand(): boolean {
    return this.on && this.runner === null;
  }

  /** Whether the stage's flight hints (the BOOST ring and ghost arc) should show. */
  flightHints(): boolean {
    return this.on && this.runner !== null;
  }

  private end(skipped: boolean): void {
    if (skipped) this.tipFor = null;
    this.on = false;
    this.armed = false;
    this.runner = null;
    this.setStep(null);
    storeDone();
  }

  private setStep(s: Step, keepLabel = false): void {
    this.step = s;
    this.stepAt = this.gs.time.now;
    if (s !== null) this.pushedOut = false;
    if (s === 'boost') this.boostGrounded = false;
    // The BOOST button pulses hard while the BOOST step waits for the tap (tutorial.css).
    this.hud.classList.toggle('tut-boost', s === 'boost');
    if (s === null && !keepLabel) this.say('', null);
  }

  private onSim(e: SimEvent): void {
    if (this.step === 'bomb' && LAUNCHES.has(e.type) && e.type !== 'hero') {
      this.bombDone = true;
      this.bombLingerUntil = this.gs.time.now + TUTORIAL.bombLinger;
      // The step ends but its label stays (no hide and pop again): flight() keeps it until bombLingerUntil.
      this.setStep(null, true);
    }
  }

  private update(dt: number): void {
    const gs = this.gs;
    setKeepBox('tutorial', null);
    // The bomb lesson (its step and the label's linger after the blast) holds the other words (hudStack.ts).
    setLessonHold(this.on && (this.step === 'bomb' || (this.bombAt !== null && gs.time.now < this.bombLingerUntil)));
    const p = gs.phase;
    const aiming = p.kind === 'angle' || p.kind === 'lock' || p.kind === 'power' || p.kind === 'fire';
    // A new throw: arm the run at its aim; a throw that is not the tutorial's ends it.
    if (!this.on && this.armed && aiming && gs.demo === null && !gs.held) {
      this.on = true;
      this.runner = null;
      this.bombDone = this.boostDone = false;
      this.bombAt = null;
      this.setStep(null);
    }
    if (this.on && (p.kind === 'flight' || p.kind === 'landed')) {
      if (this.runner === null) {
        this.runner = p.runner;
        this.tipFor = p.runner;
        this.armed = false;
        storeDone();
      } else if (p.runner !== this.runner) this.end(false);
    }
    if (this.on && (gs.demo !== null || p.kind === 'landed' || p.kind === 'result')) {
      this.on = false;
      this.runner = null;
      this.setStep(null);
    }
    this.hud.classList.toggle('tut-on', this.on);
    // The twist's rule waits while the tutorial's aim labels show (armed covers the frame before it turns on).
    gs.hud.holdTwistRule((this.on || this.armed) && this.runner === null && gs.demo === null);
    this.skip.hidden = !this.on || gs.held;
    if (this.on) {
      if (this.runner === null) this.aim();
      else if (p.kind === 'flight') this.flight(p.runner, p.t);
    }
    // The slow motion eases in and out; reduced motion has none.
    this.want = this.on && !gs.fx.reducedMotion && this.slowNow() ? TUTORIAL.slow : 1;
    const rate = this.want < this.scale ? TUTORIAL.easeIn : this.pushedOut ? TUTORIAL.easeOnPush : TUTORIAL.easeOut;
    this.scale += (this.want - this.scale) * (1 - Math.exp(-dt * rate));
    if (Math.abs(this.scale - this.want) < 0.002) this.scale = this.want;
    const veil = (1 - this.scale) / (1 - TUTORIAL.slow);
    const op = veil < 0.01 ? '0' : veil.toFixed(2);
    if (this.veil.style.opacity !== op) this.veil.style.opacity = op;
  }

  /** A slow moment: the first slowHold real seconds of the bomb step and of the BOOST step (until the push). */
  private slowNow(): boolean {
    const young = this.gs.time.now - this.stepAt < TUTORIAL.slowHold * 1000;
    return young && (this.step === 'bomb' || this.step === 'boost');
  }

  // ------------------------------------------------------------ steps
  private aim(): void {
    const gs = this.gs;
    const p = gs.phase;
    const live = gs.time.now >= gs.aimReadyAt;
    const words = p.kind === 'angle' && live ? (gs.keyboard ? 'SPACE to set the angle' : 'Tap to set the angle') : p.kind === 'power' ? (gs.keyboard ? 'SPACE to strike!' : 'Tap to strike!') : '';
    if (words === '') {
      this.say('', null);
      return;
    }
    // Under the glove the stage draws right of the catapult (stage.ts drawHints), on the earth band, pointing up at it:
    // clear of the sweeping arm and the aim arc.
    const T = gs.worldT();
    const [px] = gs.point('launcher', 'pivot');
    const x = stx(gs, PIVOT_X) + (76 - px + 10 + (gs.keyboard ? 14 : 0)) * T;
    const y = sty(gs, 0) + 4 * T;
    this.say(words, this.css(x, y), 'aim', 0.5, true);
  }

  private flight(runner: ThrowRunner, t: number): void {
    const gs = this.gs;
    const s = runner.state;
    const age = (): number => (gs.time.now - this.stepAt) / 1000;
    const ins = runner.finalRecord.inputs;
    const pushed = ins.some((i) => i.kind === 'flap');
    const next = this.nextHit(runner);
    // The bomb: the first blast close ahead.
    // A bomb teaches the lesson when one comes soon; another launch teaches it when no bomb is near behind it (a goose in
    // the climb before the first bomb leaves the lesson to the bomb), never in the first second of the climb.
    const lesson = next !== null && (next.bomb || (t > TUTORIAL.otherAfter && (next.bombIn === null || next.bombIn - next.in > TUTORIAL.otherWait)));
    if (!this.bombDone && (this.step === null || this.step === 'boost') && next !== null && lesson && next.in <= TUTORIAL.bombLead) {
      // A launch first: the BOOST step comes back after it (it is not done until he boosts or it times out).
      const o = next.object !== null ? gs.field.objects[next.object] : undefined;
      const world = o !== undefined ? { x: o.x, y: o.y } : { x: next.x, y: next.y };
      // Only a launch he can see (first1, 1440x900: a sky bomb over the top edge put the label on the sound button and
      // Skip, with no ring in view): one off screen leaves the lesson to a later one.
      const sx = gs.camera.sx(world.x);
      const sy = gs.camera.sy(world.y);
      if (sx >= 0 && sx <= gs.scale.width && sy >= 0 && sy <= gs.scale.height) {
        this.bombKey = next.key;
        this.bombIsBomb = next.bomb;
        this.bombWorld = world;
        this.setStep('bomb');
      }
    }
    if (this.step === 'bomb') {
      if (age() > TUTORIAL.bombMax || next === null || next.key !== this.bombKey) {
        this.bombDone = true;
        this.setStep(null);
      } else {
        const o = this.bombWorld;
        {
          const T = gs.worldT();
          const cx = gs.camera.sx(o.x);
          const cy = gs.camera.sy(o.y);
          this.ring(cx, cy, 16 * T, age());
          // Away from the knight: under the bomb while he comes from above (a ground bomb: over the earth), else over it.
          // Never over the distance readout: a bomb high on screen gets its label under it.
          const top = this.css(cx, cy - 22 * T);
          const h = this.size.h || 34;
          const clearsReadout = top.y - h - 14 >= TUTORIAL.readoutClear;
          let below = gs.camera.sy(s.y) < cy || !clearsReadout;
          const under = this.css(cx, cy + 22 * T);
          // Never on the BOOST button: a bomb low on a wide screen put the label under it, over the button.
          const boost = gs.hud.boostRect();
          if (below && clearsReadout && under.y + 14 + h > (boost?.top ?? window.innerHeight) - 6) below = false;
          // Never over a big word (a theme ribbon, a ride's word; first1: the label sat on "LAVA DAY!" on desktop): the
          // other side when that one is clear.
          if (this.onWord(below ? under : top, below) && !this.onWord(below ? top : under, !below) && (below ? clearsReadout : true)) below = !below;
          const at = below ? under : top;
          this.bombAt = { ...at, below, alt: below ? top : under };
          this.say(launchWords(this.bombIsBomb), at, 'bomb', 0.5, below);
          this.keep(at, below, { l: cx - 22 * T, t: cy - 22 * T, b: cy + 22 * T, r: cx + 22 * T });
        }
        return;
      }
    }
    // BOOST: the first fall with a charge, once no blast is just ahead.
    // Falling toward the ground, low enough that a boost visibly saves the flight, with nothing to hit just ahead.
    const low = s.y - gs.groundH(s.x) < TUTORIAL.boostBelow;
    if (!this.boostDone && this.step === null && !s.grounded && s.vy < -TUTORIAL.boostFall && low && t > 0.8 && s.charges > 0 && s.mount === 0 && s.cride.left <= 0 && !pushed && (next === null || next.in > TUTORIAL.boostWait)) this.setStep('boost');
    // A ride turns BOOST into its own button (JUMP, FLAP, BOUNCE...): the lesson waits and comes back after it (first1:
    // "Falling? Tap BOOST!" showed while he rode the bear, over its BOUNCE button).
    if (this.step === 'boost' && (s.mount !== 0 || s.cride.left > 0) && !pushed) this.setStep(null);
    if (this.step === 'boost') {
      // A push on the ground hops him on too (the sim's ground hop): the step stays through the slide, until he rests.
      if (pushed || s.atRest || age() > TUTORIAL.boostMax) {
        this.pushedOut = pushed;
        this.boostDone = true;
        this.setStep(null);
      } else {
        // "Falling?" only in the air (REVIEW-14 #6: it showed while he ran on the ground). Once he touches the ground
        // the HUD's own "Tap: hop!" says what BOOST does there (finale.ts); the button keeps its pulse.
        // A low skim over the ground is the ground too (REVIEW-15 #4).
        if (s.grounded || (s.y - gs.groundH(s.x) < HOP_SKIM_M && s.vy > -HOP_SKIM_VY)) this.boostGrounded = true;
        const c = gs.hud.pushCentre();
        this.say(this.boostGrounded ? '' : boostWords(gs.keyboard), c === null ? null : { x: c.x, y: c.y - 32 }, 'boost');
        return;
      }
    }
    // The bomb label stays a moment after the blast, where it was, so a first-timer can read it.
    if (this.step === null && this.bombAt !== null) {
      // Never over the big word the launch brings (judge1: the label hid "LAVA BLAST!"): it goes to the bomb's other
      // side, or ends early when that side meets a word too.
      const b = this.bombAt;
      if (gs.time.now < this.bombLingerUntil && this.onWord(b, b.below)) {
        if (this.onWord(b.alt, !b.below)) this.bombLingerUntil = 0;
        else this.bombAt = { ...b.alt, below: !b.below, alt: { x: b.x, y: b.y } };
      }
      if (gs.time.now < this.bombLingerUntil) {
        this.say(launchWords(this.bombIsBomb), this.bombAt, 'bomb', 0.5, this.bombAt.below);
        this.keep(this.bombAt, this.bombAt.below, null);
      }
      else {
        this.bombAt = null;
        this.say('', null);
      }
    }
  }

  /**
   * The next launch in the forecast: its key, object (or null), world point, kind, how far ahead (sim s), and how far
   * ahead the next bomb is (sim s, null when none), or null.
   */
  private nextHit(runner: ThrowRunner): { key: string; object: number | null; x: number; y: number; bomb: boolean; in: number; bombIn: number | null } | null {
    const now = runner.state.tick;
    const evs = runner.forecast().events;
    // The day's hero thing never teaches the lesson (first1: "Hit things to fly further!" sat on the Cannon tower and
    // over its word at 300 m): it has its own big word, and the label and the slow moment would hide the payoff.
    const e = evs.find((v) => v.tick > now && LAUNCHES.has(v.type) && v.type !== 'hero');
    if (e === undefined) return null;
    const b = evs.find((v) => v.tick > now && BOMBS.has(v.type));
    return { key: hitKey(e), object: 'object' in e ? e.object : null, x: e.x, y: e.y, bomb: BOMBS.has(e.type), in: (e.tick - now) / 120, bombIn: b === undefined ? null : (b.tick - now) / 120 };
  }

  // ------------------------------------------------------------ drawing
  /** Canvas pixels to CSS pixels in the page. */
  private css(x: number, y: number): { x: number; y: number } {
    const r = this.gs.canvasRect();
    return { x: r.left + (x * r.width) / this.gs.scale.width, y: r.top + (y * r.height) / this.gs.scale.height };
  }

  /**
   * The label with its pointer at `at` (CSS px): the label over the point (or under it with `below`), the pointer at
   * `anchor` of its width, pushed in from the edges of the view; '' hides it.
   */
  /** The label's measured size, the text and side it was measured for, and its last position written. */
  private size = { w: 0, h: 0 };
  private sizeKey = '';
  private pos = '';
  /** The BOOST label's rise over a board (CSS px). */
  private lift = 0;

  speaking(): boolean {
    return this.shown !== '';
  }

  private say(words: string, at: { x: number; y: number } | null, kind = '', anchor = 0.5, below = false): void {
    const l = this.label;
    if (words === '' || at === null) {
      if (!l.hidden) l.hidden = true;
      if (this.lift !== 0) {
        this.lift = 0;
        l.style.translate = '';
        l.classList.remove('tut-lifted');
      }
      this.shown = '';
      this.sizeKey = '';
      this.pos = '';
      return;
    }
    if (this.shown !== words) {
      this.shown = words;
      this.text.textContent = words;
      l.hidden = false;
      // The pop: restart the entrance each new step.
      l.className = `tut-label tut-${kind}`;
      this.lift = -1; // re-apply the rise's class below
      void l.offsetWidth;
      l.classList.add('tut-pop');
      this.sizeKey = '';
    }
    // Measured once per text and side (perf 4: reading the size each frame forced a layout every frame).
    const sizeKey = `${words}|${below ? 1 : 0}|${window.innerWidth}`;
    if (this.sizeKey !== sizeKey) {
      l.classList.toggle('tut-below', below);
      this.sizeKey = sizeKey;
      this.size = { w: l.offsetWidth, h: l.offsetHeight };
    }
    const { w, h } = this.size;
    const left = Math.round(Math.max(8, Math.min(window.innerWidth - 8 - w, at.x - w * anchor)));
    const top = below ? at.y + 14 : at.y - h - 14;
    const pos = `${left}|${Math.round(Math.max(48, Math.min(window.innerHeight - h - 8, top)))}|${Math.round(Math.max(14, Math.min(w - 14, at.x - left)))}`;
    // The BOOST words rise over a name sign or a post board under them (eased by CSS), never sit on one.
    if (kind === 'boost') {
      const y0 = Number(pos.split('|')[1]);
      const lift = Math.min(window.innerHeight * 0.4, liftOverBoards(this.gs, { left, right: left + w, top: y0, bottom: y0 + h }));
      if (lift !== this.lift) {
        // It rises at once (never slides over a board coming in, nor a new label), and eases back down (CSS).
        l.style.transition = this.lift === -1 || lift > this.lift ? 'none' : '';
        this.lift = lift;
        l.style.translate = lift === 0 ? '' : `0 ${-lift}px`;
        l.classList.toggle('tut-lifted', lift > 0);
      }
    } else if (this.lift !== 0) {
      this.lift = 0;
      l.style.translate = '';
      l.classList.remove('tut-lifted');
    }
    if (pos === this.pos) return;
    this.pos = pos;
    const [, t, tip] = pos.split('|');
    l.style.left = `${left}px`;
    l.style.top = `${t}px`;
    // The pointer stays over the thing it points at even when the label is pushed in from an edge.
    l.style.setProperty('--tut-tip', `${tip}px`);
  }

  /**
   * Whether the label pointing at `at` (CSS px) from `below` or above would meet a big word of the last frame or one of
   * the day's hero things on screen (the payoff is never hidden under the lesson).
   */
  private onWord(at: { x: number; y: number }, below: boolean): boolean {
    const { w, h } = this.size;
    if (w === 0) return false;
    const left = Math.max(8, Math.min(window.innerWidth - 8 - w, at.x - w * 0.5));
    const top = below ? at.y + 14 : at.y - h - 14;
    const r = this.gs.canvasRect();
    const k = r.width / this.gs.scale.width;
    const p = this.gs.phase;
    const heroes = heroScreenBoxes(this.gs, p.kind === 'flight' ? p.runner : null);
    return [...stackLastFrame(this.gs), ...heroes].some((b) => left < r.left + b.r * k && left + w > r.left + b.l * k && top < r.top + b.b * k && top + h > r.top + b.t * k);
  }

  /** The label's box (from `at`, CSS px, as onWord places it) with the ring's (device px), for the big words (hudStack.ts). */
  private keep(at: { x: number; y: number }, below: boolean, ring: { l: number; t: number; b: number; r: number } | null): void {
    const { w, h } = this.size;
    const r = this.gs.canvasRect();
    const k = this.gs.scale.width / r.width;
    const left = Math.max(8, Math.min(window.innerWidth - 8 - w, at.x - w * 0.5));
    const top = below ? at.y + 14 : at.y - h - 14;
    const lb = { l: (left - r.left) * k, t: (top - r.top) * k, b: (top + h - r.top) * k, r: (left + w - r.left) * k };
    setKeepBox('tutorial', ring === null ? lb : { l: Math.min(lb.l, ring.l), t: Math.min(lb.t, ring.t), b: Math.max(lb.b, ring.b), r: Math.max(lb.r, ring.r) });
  }

  /** A gold ring around the bomb with a soft pulse (reduced motion: a still ring). */
  private ring(x: number, y: number, r: number, age: number): void {
    const g = this.gs.ui;
    const T = this.gs.hudT();
    const pulse = this.gs.fx.reducedMotion ? 0 : 0.12 * Math.sin(age * 7);
    const rr = r * (1 + pulse) + (1 - Math.min(1, age / 0.25)) * r * 0.6;
    g.lineStyle(5 * T, 0x1b192e, 0.9).strokeCircle(x, y, rr);
    g.lineStyle(3 * T, 0xfff58c, 1).strokeCircle(x, y, rr);
  }
}

let tut: Tutorial | null = null;

export function installTutorial(gs: GameScene): void {
  tut = new Tutorial(gs);
  if (import.meta.env.DEV) {
    const t = tut as unknown as Record<string, unknown>;
    (window as unknown as { __tutorial: unknown }).__tutorial = {
      state: () => ({ on: t['on'], armed: t['armed'], step: t['step'], scale: t['scale'], bombDone: t['bombDone'], boostDone: t['boostDone'] }),
    };
  }
}

/** Whether a tutorial callout is on screen now: other flight hints wait (review 7, R7-7). */
export function tutorialSpeaking(): boolean {
  return tut?.speaking() ?? false;
}

/** The sim speed factor the tutorial wants now (1 outside its slow steps). */
export function tutorialTimeScale(): number {
  return tut?.timeScale() ?? 1;
}

/** Whether the aim glove shows for the tutorial (a replay, after the first throws). */
export function tutorialAimHand(): boolean {
  return tut?.aimHand() ?? false;
}

/** Whether the first throws' flight hints show for the tutorial (a replay). */
export function tutorialFlightHints(): boolean {
  return tut?.flightHints() ?? false;
}

/** The combo line for the tutorial throw's end card (result.ts), or null. */
export function tutorialEndTip(): HTMLDivElement | null {
  return tut?.endTip() ?? null;
}

/** Replay tutorial, from How to play: a small button that arms it and calls `go` (close the sheet, maybe start). */
export function replayTutorialButton(go: () => void): HTMLButtonElement {
  const b = el('button', 'tut-replay', 'Replay tutorial');
  b.type = 'button';
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    tut?.replay();
    go();
  });
  return b;
}
