/**
 * The end of every throw (user, 2026-11-16: "when the knight is slowing down and is about to finish, the game should
 * get dramatic"). Presentation only: it reads the runner's forecast and never changes the sim.
 *
 * - Tension build: on the ground, slow, with the end predicted under FINALE.startSeconds away (the forecast's next
 *   boost or rest tick, in real time), a slow eased zoom in toward zoom 1.0, a closing vignette and letterbox, the DOM
 *   HUD dimmed (the canvas distance readout stays), a heartbeat that speeds up, and muffled world sounds. With a bomb
 *   or lava within reach of the end, the view frames both (the gap label in flight.ts counts down) and a tick joins.
 * - Slow-motion creep: in the last metre the sim's time eases down to FINALE.slowTarget (near a bomb) or
 *   FINALE.slowPlain, through the scene's slideSlow.
 * - Payoff A, CLUTCH!: he touches a bomb while still creeping (under FINALE.clutchSpeed). A short extra hit-stop, a
 *   bigger blast, a cheer, and the word CLUTCH! (LAST GASP! when he barely moved); the tension resets at once.
 * - Payoff B, near miss: the stop just short (flight.ts and blasts.ts draw the bomb's relief and taunt); the bomb sighs.
 * - Payoff C, plain stop: the tension eases out over the comedy end beat; the end card is not delayed.
 * - The decision (gameplay review 1, G1-1): while the tension builds toward a plain stop with charges left, the BOOST
 *   button stays bright (the rest of the HUD dims), grows a little, beats with the heartbeat, and "TAP!" pops over
 *   the knight (the button keeps its word BOOST): one ground push may reach the next bomb. It goes when he hops, stops, or the forecast already reaches a boost.
 * Reduced motion: no zoom change, no slow motion, no letterbox growth, no SAVE! beat; the vignette and the sounds stay.
 *
 * Dev: `window.__finale.find(kind)` lists inputs whose throw ends in that case ('near', 'clutch', 'plain'),
 * `window.__finale.state()` shows the live state, and `?ending=<kind>` plays the first one found on each aim.
 */
import * as Phaser from 'phaser';
import { CAMERA } from '../tuning';
import { LAUNCH, OBJECTS, POST_GOAL, TICKS_PER_SECOND } from '../../shared/sim/tuning';
import { createState, step as simStep } from '../../shared/sim/sim';
import type { SimEvent } from '../../shared/sim/types';
import type { CameraTarget } from './camera';
import { flightTarget } from './follow';
import { gapAhead } from './flight';
import { spawnDust } from './pickups';
import { SHORT_GAP, almostWidth } from './shared';
import { laneAlpha, laneDepth, laneTop, slotAlpha, stackClaimObject } from './hudStack';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';
import './finale.css';
import { groupInt } from '../../shared/format';

export const FINALE = {
  /**
   * The tension starts when the end is predicted this many real seconds away, with a target near / with none, and
   * only below startSpeed (m/s). The plain ending and the speed gate were raised after balance 6's harder empty-slide
   * brake (1.9 s and 16 m/s left SAVE! on screen for about 0.65 s; now 0.8 to 2.4 s, so a tap 0.7 s in still lands).
   * With the long soft glide (2026-11-19) it starts in the glide itself: under startSpeed (about 8 m/s) and at most
   * startSeconds before the stop, never at the first touch of a fast slide.
   */
  startSeconds: 3.6,
  startSecondsPlain: 3.6,
  startSpeed: 8.5,
  /** A bomb or lava this close past the predicted stop (m) is framed with him. */
  reach: 8,
  /** The slow motion: its floor near a bomb and on a plain stop, and the metres before the end where it eases in. */
  slowTarget: 0.45,
  slowPlain: 0.75,
  slowFrom: 1.3,
  slowSpan: 0.6,
  /** A blast reached slower than this (m/s) on the ground with the tension on is a CLUTCH!; under lastGasp, LAST GASP!. */
  clutchSpeed: 4.5,
  lastGasp: 1.5,
  /** CLUTCH!'s extra hit-stop (s) and its word's life (ms). */
  clutchHold: 0.14,
  wordLife: 1100,
  /** The plain stop's strength against a framed target's (vignette, muffle, HUD dim). */
  plainStrength: 0.65,
  /**
   * The camera closes in faster than the rest of the tension builds (review 6, R6-5): an ease-out over this many
   * seconds (or the whole ramp if shorter), at up to zoomRate (log scale per second), so the knight is close for most
   * of SAVE!'s window.
   */
  zoomSeconds: 0.65,
  zoomRate: 1.8,
  /**
   * The framing leads the tension: with a bomb, lava or goal post in reach of the forecast end, the camera starts to
   * ease toward the pair up to leadSeconds before the tension would start, below leadSpeed (m/s, forward), so the target is
   * fully on screen from the tension's first frame (it used to pan in over about 0.5 s with the bomb cut at the edge).
   */
  leadSeconds: 2,
  leadSpeed: 14,
  /** The lead-in starts and holds only while he is this low over the ground (m). */
  leadHeight: 6,
} as const;

/** SAVE! shows only when the forecast stops him within this many real seconds, in at most SAVE_MAX endings a throw. */
const SAVE_SECONDS = 3;
const SAVE_MAX = 2;
/**
 * The ending camera's widest share for the span from the knight to the framed target's far side: the camera keeps him
 * at least CAMERA.sideSafe plus softMargin from the left edge, and this leaves the same room at the right.
 */
const FRAME_SPAN = 0.72;

/** "TAP!" over the knight at the first SAVE! of a throw: its longest life (ms). */
const TAP_MS = 1500;

/** The payoff words when he reaches a bomb at the last moment (user, 2026-11-16: "Almost! Saved!"). */
const SAVED_WORDS = ['SAVED!', 'JUST IN TIME!', 'CLUTCH!', 'BY A HAIR!', 'PHEW!'] as const;
/** The same, when he barely crept onto it. */
const SAVED_SLOW = ['ALMOST… SAVED!', 'LAST GASP!', 'WHEW!!', 'NOT TODAY!'] as const;

/** The forecast events that end the slide with a new boost. */
const BOOSTS: ReadonlySet<SimEvent['type']> = new Set(['blast', 'jackpot', 'spring', 'rocketStart', 'cannonIn', 'padBounce', 'clusterPop', 'formStart', 'lava', 'bounce', 'lift']);

/** The forecast boosts the ending camera may lead into: the ones its target frames (a bomb, the golden bomb, lava). */
const LEAD_BOOSTS: ReadonlySet<SimEvent['type']> = new Set(['blast', 'jackpot', 'lava']);

/** The ending's target: a bomb or lava edge, or the next distance post (`post`, its metre mark) in a plain glide. */
/** A stop within this many metres short of the goal post is a near miss at the post. */
const POST_NEAR = 3;

type Target = { x: number; edge: number; lava: boolean; post?: number };
export type FinaleKind = 'near' | 'clutch' | 'plain';

function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export class Finale {
  /** Whether the tension is building now (latched until the stop, a boost, or a new hop). */
  active = false;
  /** The eased tension level 0..1 (the drawn vignette, the HUD dim, the muffle). */
  k = 0;
  /** The framed bomb or lava, or null for a plain ending. */
  target: Target | null = null;
  /** Metres left to the end point (the predicted stop, or the trigger edge of the next boost). */
  private remM = Infinity;
  private startAt = 0;
  private ramp = 1;
  /** The ending camera is live (the tension, or its lead-in before it): since when, over how long it eases in. */
  private camOn = false;
  private camAt = 0;
  private camDur = 1;
  /** The target the ending camera frames (also during the lead-in, before the tension sets `target`). */
  private camTarget: Target | null = null;
  /** DEV: the camera's lead-in can be turned off with ?endcam=0, for before-and-after captures. */
  private leadOn = true;
  /** The visible width (m) and the scale (px/m) when the tension started: the zoom eases from them. */
  private w0 = 30;
  private s0 = 1;
  private airborne = 0;
  private lastBeat = -1e9;
  private lastTick = -1e9;
  private rate = 1;
  private hudEl: HTMLElement | null = null;
  /** The last applied dim and the HUD's child count (applyHud skips an unchanged frame). */
  private hudKey = '';
  /** The BOOST button while it reads SAVE! (null when it does not). */
  private saveEl: HTMLElement | null = null;
  private word: Phaser.GameObjects.Text | null = null;
  private wordAt = -1e9;
  /** Last-moment saves this session: picks the next payoff word. */
  private saves = 0;
  /** How the last throw ended, for the dev hook and the landed beats. */
  payoff: FinaleKind | null = null;
  private sighDone = false;
  private demoKind: FinaleKind | null = null;

  constructor(private readonly gs: GameScene) {
    gs.bus.on('phaseChanged', (e) => {
      if (e.to === 'angle') this.reset();
    });
    this.hudEl = document.getElementById('hud');
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(location.search).get('ending');
      if (q === 'near' || q === 'clutch' || q === 'plain') this.demoKind = q;
      this.leadOn = new URLSearchParams(location.search).get('endcam') !== '0';
      this.devHook();
    }
  }

  /** Endings this throw that showed SAVE!, and whether the ending now running has (REVIEW-13 #10). */
  private saveCount = 0;
  private saveEpisode = false;

  private reset(): void {
    this.saveCount = 0;
    this.saveEpisode = false;
    this.tapAt = -1;
    this.tapWord?.setVisible(false);
    this.active = false;
    this.camOn = false;
    this.camTarget = null;
    this.k = 0;
    this.target = null;
    this.madePost = null;
    this.aimedPost = null;
    this.postShort = null;
    this.payoff = null;
    this.sighDone = false;
    this.wordAt = -1e9;
    this.applyOut();
    if (this.demoKind !== null) {
      const hit = this.find(this.demoKind, 1)[0];
      if (hit !== undefined) this.gs.moeInput = { power: hit.power, angle: hit.angle };
    }
  }

  private strength(): number {
    return this.target !== null ? 1 : FINALE.plainStrength;
  }

  /** The next end point from the forecast: the next boost's tick or the rest tick. */
  private predict(runner: ThrowRunner): { tick: number; x: number; boost: SimEvent | null } {
    const f = runner.forecast();
    const now = runner.state.tick;
    for (const e of f.events) {
      if (e.tick <= now) continue;
      if (BOOSTS.has(e.type)) return { tick: e.tick, x: e.x, boost: e };
      if (e.type === 'rest') return { tick: e.tick, x: e.x, boost: null };
    }
    return { tick: f.ticks, x: LAUNCH.x + f.distance, boost: null };
  }

  /** The bomb or lava to frame with him, if one lies within reach of the end point. */
  private findTarget(runner: ThrowRunner, endX: number, boost: SimEvent | null): Target | null {
    const gs = this.gs;
    const s = runner.state;
    if (boost !== null && boost.type === 'lava') {
      const l = gs.field.lavas?.[boost.lava];
      return l !== undefined ? { x: l.x0 + 1.5, edge: l.x0, lava: true } : null;
    }
    const g = gapAhead(gs, runner);
    if (g !== null && g.x - endX < FINALE.reach) {
      const o = gs.field.objects[g.i];
      if (o !== undefined) {
        const sh = OBJECTS[o.kind];
        return { x: o.x + (sh.shape === 'circle' ? sh.r : 1), edge: g.x, lava: false };
      }
    }
    const lava = (gs.field.lavas ?? []).find((l) => l.x0 > s.x && l.x0 - endX < FINALE.reach);
    if (lava !== undefined) return { x: lava.x0 + 1.5, edge: lava.x0, lava: true };
    // Nothing that launches in reach: the next distance post is the glide's goal (POST_GOAL; a bomb outranks it).
    const next = (Math.floor((s.x - LAUNCH.x) / POST_GOAL.every) + 1) * POST_GOAL.every;
    const px = LAUNCH.x + next;
    if (px - endX < FINALE.reach) return { x: px, edge: px, lava: false, post: next };
    return null;
  }

  /** The metre mark of a post he slid past in this glide (POST_GOAL), for the end card; null with none. */
  madePost: number | null = null;
  /** The last goal post the glide aimed at (a hop may carry him past it in the air, with no sim postPass). */
  aimedPost: number | null = null;
  /** Metres short of the goal post at the stop (under POST_NEAR), and its mark; null otherwise. */
  postShort: { gap: number; post: number } | null = null;
  private goalLabel: Phaser.GameObjects.Text | null = null;
  /** The post the countdown shows and when it began (the ending's label slot, hudStack.ts slotAlpha). */
  private goalShownPost: number | null = null;
  private goalBorn = -1e9;

  /**
   * Metres short of the goal post for a stop at `x` (under POST_NEAR), with its mark, or null: the end card asks this
   * when it is built, before onStop runs.
   */
  postGapAt(x: number): { gap: number; post: number } | null {
    const t = this.target;
    if (t === null || t.post === undefined) return null;
    const gap = t.edge - Math.floor(x * 10) / 10;
    return gap > 0 && gap < POST_NEAR ? { gap, post: t.post } : null;
  }

  /**
   * The post the end card may say he just made for a stop at `distance` m: the last post before the stop, and only when
   * this glide passed it (sim postPass) or aimed at it (a hop over it). Never an older post (REVIEW-9: "Just made 550 m"
   * at 730.9 m).
   */
  madeFor(distance: number): number | null {
    const last = Math.floor(distance / POST_GOAL.every) * POST_GOAL.every;
    return last > 0 && (this.madePost === last || this.aimedPost === last) ? last : null;
  }

  /** He slid past a distance post in the glide (sim postPass): PAST 900!, a chime; the end card remembers it. */
  onPostPass(post: number, _x: number, _y: number): void {
    this.madePost = post;
    this.madeAt = this.gs.time.now;
    this.showWord(`PAST ${groupInt(post)}!`);
    this.gs.sfxMap.clutch();
  }

  /** The goal post's metre mark while the glide aims at it (flags.ts draws it bright, with its arrow), else null. */
  goalPost(): number | null {
    return this.active && this.target !== null && this.target.post !== undefined ? this.target.post : null;
  }

  /** A post's reaction (flags.ts): `pass` (ring and wobble) or `near` (droop and head-shake), and its age (ms). */
  postFx(m: number): { kind: 'pass' | 'near'; age: number } | null {
    const now = this.gs.time.now;
    if (this.madePost === m && now - this.madeAt < 1400) return { kind: 'pass', age: now - this.madeAt };
    if (this.postShort !== null && this.postShort.post === m) return { kind: 'near', age: now - this.shortAt };
    return null;
  }

  private madeAt = -1e9;
  private shortAt = -1e9;

  /** The countdown to the goal post over it while the tension is on ("12 m to 900"): HUD numerals, bold. */
  private drawGoal(x: number, charges: number, grounded: boolean): void {
    const gs = this.gs;
    const t = this.target;
    if (this.goalLabel === null || this.goalLabel.scene !== gs)
      this.goalLabel = gs.add.text(0, 0, '', { fontSize: `${Math.round(30 * gs.u)}px`, fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: '#ffe14d', stroke: '#1b192e', strokeThickness: 9 }).setOrigin(0.5, 1).setDepth(3.4);
    const goal = this.active && t !== null && t.post !== undefined;
    // The BOOST label says what a tap does now: a hop past the post (only with a charge left).
    // On the ground with a charge left it says so at any time (advisor, 2026-11-19): BOOST there is a hop.
    gs.hud.boostLabel(charges > 0 && grounded ? (goal && t?.post !== undefined ? `${gs.keyboard ? 'Space' : 'Tap'}: hop past ${groupInt(t.post)}!` : gs.keyboard ? 'Space: hop!' : 'Tap: hop!') : null);
    if (!goal || t === null || t.post === undefined) {
      this.goalLabel.setVisible(false);
      this.goalShownPost = null;
      return;
    }
    if (this.goalShownPost !== t.post) {
      this.goalShownPost = t.post;
      this.goalBorn = gs.time.now;
    }
    const slotA = slotAlpha(gs, 'goal', this.goalBorn);
    if (slotA <= 0) {
      this.goalLabel.setVisible(false);
      return;
    }
    const left = Math.max(0, t.edge - x);
    this.goalLabel
      .setVisible(true)
      .setAlpha(slotA)
      .setText(`${left < 10 ? left.toFixed(1) : groupInt(Math.round(left))} m to ${groupInt(t.post)}`)
      .setPosition(Math.round(gs.camera.sx(t.x) + gs.shake.x), Math.round(gs.camera.sy(gs.groundH(t.x) + 9) + gs.shake.y));
    this.fitText(this.goalLabel);
  }

  /** Keeps a world label inside the screen with 12 CSS px margins: scaled down if too wide, slid in from the edge. */
  private fitText(w: Phaser.GameObjects.Text): void {
    const gs = this.gs;
    const W = gs.scale.width;
    const m = 12 * (W / Math.max(1, gs.canvasRect().width));
    const fit = Math.min(1, (W - 2 * m) / Math.max(1, w.width));
    w.setScale(fit);
    const half = (w.width * fit) / 2;
    w.setX(Math.max(m + half, Math.min(W - m - half, w.x)));
  }

  /** Each flight frame, after the sim advanced: starts, builds, or releases the tension. */
  update(dt: number, runner: ThrowRunner): void {
    const gs = this.gs;
    const s = runner.state;
    if (dt > 0 && gs.lastTimeScale > 0.05) this.rate += (gs.lastTimeScale - this.rate) * (1 - Math.exp(-dt * 12));
    const speed = Math.hypot(s.vx, s.vy);
    if (s.grounded) this.airborne = 0;
    else this.airborne += dt;
    let want = 0;
    // The ending reads the forecast's rest: only once the look-ahead has reached it (runner.pumpForecast).
    if (!s.atRest && s.ride <= 0 && runner.forecastDone()) {
      const end = this.predict(runner);
      const realLeft = (end.tick - s.tick) / TICKS_PER_SECOND / Math.max(0.3, this.rate);
      const target = this.findTarget(runner, end.x, end.boost);
      // The lead-in may start in his last low hop too (a ride or a blast that drops him just before the glide).
      const low = s.y - gs.groundH(s.x) < FINALE.leadHeight;
      // Not while a cannon or ballista holds him (still, about to fire), nor toward a set piece that will catch or
      // throw him (a cannon, a spring): the forecast's next bomb is then not an ending.
      const held = s.held > 0;
      const endsHere = end.boost === null || LEAD_BOOSTS.has(end.boost.type);
      const leadIn = this.leadOn && target !== null && low && !held && endsHere && Math.abs(s.vx) < FINALE.leadSpeed && realLeft < FINALE.startSeconds + FINALE.leadSeconds;
      const starts = !this.active && s.grounded && speed < FINALE.startSpeed && realLeft < (target !== null ? FINALE.startSeconds : FINALE.startSecondsPlain);
      if (starts) {
        this.active = true;
        this.startAt = gs.time.now;
        this.ramp = Math.max(0.8, Math.min(2.4, realLeft * 0.95));
      }
      // The camera starts with the tension or before it (the lead-in), and eases in from the view it found then: over
      // the time left to the tension's start plus FINALE.zoomSeconds, so the pan and the zoom keep one gentle curve.
      if (!this.camOn && (starts || leadIn)) {
        this.camOn = true;
        this.camAt = gs.time.now;
        this.camDur = starts ? Math.min(this.ramp, FINALE.zoomSeconds) : FINALE.zoomSeconds + 0.5 * Math.max(0, Math.min(FINALE.leadSeconds, realLeft - FINALE.startSeconds));
        this.s0 = gs.camera.scale;
        this.w0 = gs.scale.width / Math.max(1e-6, gs.camera.scale);
      }
      // A push on the ground (a new hop) or a crest that throws him up releases it; it may start again later.
      if (this.active && (this.airborne > 0.2 || realLeft > FINALE.startSeconds + 1.2)) this.active = false;
      // The lead-in lets go the same way, or when the target goes (the tension's own framing keeps it when on).
      if (this.camOn && !this.active && (!low || held || target === null || realLeft > FINALE.startSeconds + FINALE.leadSeconds + 1.2)) this.camOn = false;
      this.camTarget = target;
      // SAVE!: only when the forecast ends in a plain stop (a push is then the one way on) and a charge is left.
      // Never in FRENZY (review 7, R7-4): its gold infinity button stays, the free boosts need no SAVE!.
      // REVIEW-13 #10 (SAVE! fired 4-6 times a throw, the first at 89 m): only when the forecast stops him within
      // SAVE_SECONDS, and in at most SAVE_MAX endings a throw (an ending that already showed it may show it again).
      const may = this.saveEpisode || this.saveCount < SAVE_MAX;
      this.setSave(this.active && end.boost === null && s.charges > 0 && s.grounded && s.frenzyLeft <= 0 && realLeft < SAVE_SECONDS && may);
      if (this.active) {
        this.target = target;
        if (target?.post !== undefined) this.aimedPost = target.post;
        this.remM = target !== null && end.boost !== null ? Math.max(0, target.edge - s.x) : Math.max(0, end.x - s.x);
        want = this.strength() * this.e();
      }
    } else {
      this.active = false;
      this.camOn = false;
    }
    if (!this.active) {
      this.remM = Infinity;
      this.setSave(false);
      this.saveEpisode = false;
    }
    this.k += (want - this.k) * (1 - Math.exp(-dt * (want > this.k ? 6 : 5)));
    this.lastX = s.x;
    this.drawGoal(s.x, s.charges, s.grounded && !s.atRest);
    this.drawTap();
    this.sounds();
    this.applyHud();
  }

  private lastX = 0;

  /** The eased build 0..1 since the tension started. */
  private e(): number {
    return this.active ? smooth((this.gs.time.now - this.startAt) / 1000 / this.ramp) : 0;
  }

  /**
   * The camera's ease 0..1: an ease-out, quicker than e(), so the close view comes early in the window. With a lead-in
   * it starts before the tension and ends FINALE.zoomSeconds after the tension's predicted start.
   */
  private zoomE(): number {
    if (!this.camOn) return 0;
    const u = Math.min(1, (this.gs.time.now - this.camAt) / 1000 / Math.max(1e-3, this.camDur));
    return 1 - (1 - u) * (1 - u) * (1 - u);
  }

  /** Whether the lead-in frames the target now, before the tension (dev hook). */
  private get lead(): boolean {
    return this.camOn && !this.active;
  }

  /** The time scale the last metre wants (the scene eases slideSlow toward it). */
  slowWant(): number {
    if (!this.active || this.gs.fx.reducedMotion || this.remM > FINALE.slowFrom) return 1;
    const floor = this.target !== null ? FINALE.slowTarget : FINALE.slowPlain;
    return 1 - (1 - floor) * smooth((FINALE.slowFrom - this.remM) / FINALE.slowSpan);
  }

  /** The tension's camera target, or null to leave the view to the other rules. */
  camera(pos: { x: number; y: number }, runner: ThrowRunner): CameraTarget | null {
    const gs = this.gs;
    if (!this.camOn || gs.fx.reducedMotion) return null;
    const e = this.zoomE();
    const half = 21 * gs.worldT();
    const t = this.camTarget;
    if (t !== null) {
      // Both in frame, the pair centred and lifted (as the old "almost!" camera), the width easing from where it was.
      // A far target widens the view (never past the camera's furthest zoom): the span from him to the bomb's far side
      // fills at most FRAME_SPAN of the width, so the bomb is never cut at the right edge.
      const close = Math.max(almostWidth(t.edge - pos.x), (t.x - pos.x + 1.5) / FRAME_SPAN);
      const mid = (pos.x + t.x) / 2;
      const shift = ((0.5 - CAMERA.anchorScreenX) * gs.scale.width) / Math.max(1e-6, gs.camera.scale);
      const width = Math.exp(Math.log(this.w0) + (Math.log(close) - Math.log(this.w0)) * e);
      // vx is his on-screen speed (sim speed times the time scale): the camera's hard limit hands the view back at it.
      const vx = runner.state.vx * this.rate;
      return { x: mid - shift, y: gs.groundH(mid), ground: gs.groundH(mid), vx, vy: 0, width, height: 6, groundFrac: CAMERA.endGround, zoomRateMax: FINALE.zoomRate, halfWidthPx: half, kx: pos.x, ky: pos.y };
    }
    // A plain ending: on him, closing in to zoom 1.0 (the camera clamps the scale there), in log space.
    const base = flightTarget(gs, pos, runner);
    const s1 = gs.zoomOneScale() * 4;
    const scale = Math.exp(Math.log(this.s0) + (Math.log(s1) - Math.log(this.s0)) * e);
    return { ...base, vx: base.vx * this.rate, scale, zoomRateMax: FINALE.zoomRate, groundFrac: CAMERA.endGround };
  }

  /** A blast or jackpot this frame; true when it is a CLUTCH! (the caller draws the bigger blast). */
  onBoom(x: number, _y: number, speedBefore: number): boolean {
    const gs = this.gs;
    const clutch = this.active && this.target !== null && !this.target.lava && speedBefore < FINALE.clutchSpeed;
    this.active = false;
    this.camOn = false;
    this.remM = Infinity;
    if (!clutch) return false;
    this.payoff = 'clutch';
    gs.fx.hold(FINALE.clutchHold);
    gs.fx.shake(0.6);
    spawnDust(gs, x - 6, 1.0);
    spawnDust(gs, x + 6, 1.0);
    gs.sfxMap.clutch();
    // The words rotate so the moment stays fresh: the slowest saves get the biggest relief.
    const words = speedBefore < FINALE.lastGasp ? SAVED_SLOW : SAVED_WORDS;
    this.saves += 1;
    this.showWord(words[(this.saves + Math.floor(x)) % words.length] ?? 'SAVED!');
    // The tension snaps back fast but smoothly: the level eases out from here (update), the slow motion with it.
    return true;
  }

  private showWord(text: string): void {
    const gs = this.gs;
    if (this.word === null || this.word.scene !== gs)
      this.word = gs.add
        .text(0, 0, '', { fontSize: `${Math.round(48 * gs.u)}px`, fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', strokeThickness: 10 })
        .setOrigin(0.5, 0.5)
        .setDepth(3.45)
        .setVisible(false);
    this.word.setText(text).setColor('#ffe14d').setStroke('#7a1f12', 10);
    this.wordAt = gs.time.now;
  }

  /** The throw stopped: which payoff it is. */
  onStop(shortGap: number): void {
    const t = this.target;
    // A stop just short of the goal post: the near miss at a post (a bomb's near miss outranks it).
    // Measured like the distance readout (floored to 0.1 m), so the word and the end card agree.
    const postGap = t !== null && t.post !== undefined ? t.edge - Math.floor(this.lastX * 10) / 10 : Infinity;
    this.postShort = postGap > 0 && postGap < POST_NEAR && !(shortGap >= 0 && shortGap < SHORT_GAP) ? { gap: postGap, post: t?.post ?? 0 } : null;
    if (this.postShort !== null) this.shortAt = this.gs.time.now;
    if (this.postShort !== null) this.showWord(`${this.postShort.gap.toFixed(1)} m short!`);
    this.active = false;
    this.camOn = false;
    this.setSave(false);
    this.remM = Infinity;
    this.goalLabel?.setVisible(false);
    this.gs.hud.boostLabel(null);
    this.payoff = (shortGap >= 0 && shortGap < SHORT_GAP) || this.postShort !== null ? 'near' : 'plain';
    this.sighDone = false;
  }

  /** Each landed frame: the tension eases out (slower after a near miss), the near miss's bomb sighs. */
  updateLanded(dt: number, t: number): void {
    this.k += (0 - this.k) * (1 - Math.exp(-dt * (this.payoff === 'near' ? 2.2 : 4)));
    if (this.payoff === 'near' && !this.sighDone && t > 0.2) {
      this.sighDone = true;
      this.gs.sfxMap.bombSigh();
    }
    this.gs.sfxMap.tension(this.k);
    this.applyHud();
  }

  private sounds(): void {
    const gs = this.gs;
    gs.sfxMap.tension(this.k * 0.9);
    if (!this.active) return;
    const now = gs.time.now;
    const e = this.e();
    // The heartbeat speeds up as the end comes (about 77 to 160 beats a minute).
    if (now - this.lastBeat > 780 - 400 * e) {
      this.lastBeat = now;
      gs.sfxMap.finaleBeat(this.target !== null ? 0.95 : 0.6);
      // SAVE! beats with the heart (restarting its CSS beat).
      const b = this.saveEl;
      if (b !== null && !gs.fx.reducedMotion) {
        b.classList.remove('save-beat');
        void b.offsetWidth;
        b.classList.add('save-beat');
      }
    }
    // With a bomb ahead a clock ticks between the beats, faster too.
    if (this.target !== null && now - this.lastTick > 360 - 220 * e) {
      this.lastTick = now;
      gs.sfxMap.finaleTick(e);
    }
  }

  /**
   * The DOM HUD dims with the tension. The BOOST button never dims: it is the live control in the ending, and a dimmed
   * button over the vignette read as empty gems with charges left (review: a record throw on desktop, 2026-11-17).
   */
  private applyHud(): void {
    const el = this.hudEl;
    if (el === null) return;
    // Two decimals: the dim changes in small steps, and an unchanged value touches no element (it ran every frame).
    const v = this.k < 0.01 ? '' : (1 - 0.45 * this.k).toFixed(2);
    const key = `${v}|${el.childElementCount}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    for (const c of el.children) {
      if (!(c instanceof HTMLElement)) continue;
      const want = c === this.saveEl || c.classList.contains('push-meter') ? '' : v;
      if (c.style.opacity !== want) c.style.opacity = want;
    }
  }

  private applyOut(): void {
    this.gs.sfxMap.tension(0);
    this.setSave(false);
    this.hudKey = '';
    if (this.hudEl !== null) for (const c of this.hudEl.children) if (c instanceof HTMLElement) c.style.opacity = '';
  }

  /** The BOOST button as SAVE! (on) or as itself (off). */
  private setSave(on: boolean): void {
    if (on === (this.saveEl !== null)) return;
    const b = on ? document.querySelector<HTMLElement>('#hud .push-meter') : this.saveEl;
    if (b === null) return;
    b.classList.toggle('save', on);
    if (!on) b.classList.remove('save-beat');
    // The button keeps its word BOOST (REVIEW-11/12: a renamed button read as a new action); the call to act is the
    // ring pulse and "TAP!" over the knight (drawTap), each time the button lights up.
    this.saveEl = on ? b : null;
    if (on && !this.saveEpisode) {
      this.saveEpisode = true;
      this.saveCount += 1;
    }
    if (on && this.gs.demo === null) {
      this.tapAt = this.gs.time.now;
      this.gs.hud.pulseBoost();
      this.gs.sfxMap.tapCall();
    }
  }

  /** "TAP!" over the knight: when it first showed this throw (scene ms), or -1 before. */
  private tapAt = -1;
  private tapWord: Phaser.GameObjects.Text | null = null;

  /**
   * REVIEW-12 #2 (throws ended with boosts in reach): the first SAVE! of a throw also pulses a ring round the button and
   * pops a small "TAP!" over the knight for TAP_MS; it goes at once when SAVE! goes (he hopped or stopped).
   */
  private drawTap(): void {
    const gs = this.gs;
    if (this.tapWord === null || this.tapWord.scene !== gs)
      this.tapWord = gs.add.text(0, 0, 'TAP!', { fontSize: '40px', fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: '#fff58c', stroke: '#1b192e', strokeThickness: 9 }).setOrigin(0.5, 1).setDepth(3.41).setVisible(false);
    const w = this.tapWord;
    const word = gs.keyboard ? 'SPACE!' : 'TAP!';
    if (w.text !== word) w.setText(word);
    const age = gs.time.now - this.tapAt;
    if (this.tapAt < 0 || age > TAP_MS || this.saveEl === null || !gs.sKnight.visible) {
      w.setVisible(false);
      return;
    }
    const slotA = slotAlpha(gs, 'tap', this.tapAt);
    if (slotA <= 0) {
      w.setVisible(false);
      return;
    }
    const T = gs.hudT();
    const reduced = gs.fx.reducedMotion;
    // A small pop in (calm: 20% over 220 ms), a gentle bob, a fade at the end. Reduced motion: still.
    const pop = reduced ? 1 : 1 + 0.2 * Math.sin(Math.min(1, age / 220) * Math.PI);
    const bob = reduced ? 0 : Math.sin(age / 160) * 1.2 * T;
    const fade = Math.min(1, age / 100, (TAP_MS - age) / 250);
    const kb = gs.sKnight.getBounds();
    w.setVisible(true).setScale(((10 * T) / Math.max(1, w.height)) * pop).setAlpha(Math.max(0, fade) * slotA);
    const half = w.displayWidth / 2 + 6 * T;
    const x = Math.max(half, Math.min(gs.scale.width - half, kb.centerX));
    // Over the slide's gap numerals when they rise over his head (they read "TAP!3.7m" side by side otherwise).
    let bottom = kb.top - 3 * T;
    const gr = gs.gapRect;
    if (gr !== null && gr.x < x + half && gr.x + gr.w > x - half) bottom = Math.min(bottom, gr.y - 2 * T);
    // Never on a post's numerals or a name sign (first-run walk: "TAP!" sat on the 800 m post): step up over the board.
    const hgt = w.displayHeight;
    for (let i = 0; i < 4; i++) {
      const b = bottom;
      const s = gs.signRects.find((r) => r.l < x + half && r.r > x - half && r.t < b + 2 * T && r.b > b - hgt - 2 * T);
      if (s === undefined) break;
      bottom = s.t - 3 * T;
    }
    w.setPosition(Math.round(x), Math.round(Math.max(w.displayHeight + 4 * T, bottom + bob)));
  }

  /** Whether the BOOST button reads SAVE! now (dev hook and captures). */
  saving(): boolean {
    return this.saveEl !== null;
  }

  /** The screen band (device px) that marks and gates keep clear of: the knight and the framed bomb, or null. */
  clearBand(): { l: number; r: number } | null {
    const gs = this.gs;
    const p = gs.phase;
    if (p.kind !== 'flight' && p.kind !== 'landed') return null;
    const pos = p.runner.position();
    let tx: number | null = null;
    if (p.kind === 'flight' && this.active && this.target !== null) tx = this.target.x;
    else if (p.kind === 'landed' && this.payoff === 'near') {
      const o = gs.field.objects[gs.almostBomb];
      if (o !== undefined) tx = o.x + 1.5;
    }
    if (tx === null) return null;
    const pad = 40 * gs.worldT();
    return { l: gs.camera.sx(pos.x) - pad, r: gs.camera.sx(tx) + pad };
  }

  /** The vignette and the letterbox, drawn into the HUD graphics (hudFlight.ts drawUi). True when it drew. */
  drawUi(g: Phaser.GameObjects.Graphics, W: number, H: number): boolean {
    const k = this.k;
    if (k < 0.01) return false;
    const ink = 0x1b192e;
    const a = 0.42 * k;
    const band = Math.min(W, H) * (0.12 + 0.18 * k);
    g.fillGradientStyle(ink, ink, ink, ink, a, a, 0, 0).fillRect(0, 0, W, band);
    g.fillGradientStyle(ink, ink, ink, ink, 0, 0, a, a).fillRect(0, H - band, W, band);
    g.fillGradientStyle(ink, ink, ink, ink, a, 0, a, 0).fillRect(0, 0, band, H);
    g.fillGradientStyle(ink, ink, ink, ink, 0, a, 0, a).fillRect(W - band, 0, band, H);
    // The letterbox: thin bars closing in from the top and bottom (a fade only under reduced motion).
    const still = this.gs.fx.reducedMotion;
    const bar = H * 0.055 * (still ? 1 : k);
    const ba = still ? 0.85 * k : 0.85;
    g.fillStyle(ink, ba).fillRect(0, 0, W, bar).fillRect(0, H - bar, W, bar);
    return true;
  }

  /** The CLUTCH! word over the blast (after the world is drawn). */
  draw(): void {
    const gs = this.gs;
    const w = this.word;
    if (w === null) return;
    const age = gs.time.now - this.wordAt;
    // In flight, and after the stop for a near miss at a post ("0.6 m short of 500!").
    if (age >= FINALE.wordLife || (gs.phase.kind !== 'flight' && !(gs.phase.kind === 'landed' && this.postShort !== null))) {
      w.setVisible(false);
      return;
    }
    const T = Math.max(gs.worldT(), gs.hudT() * 0.8);
    const still = gs.fx.reducedMotion;
    const pop = still ? 1 : 1 + 0.35 * Math.sin(Math.min(1, age / 180) * Math.PI) * (age < 180 ? 1 : 0.4);
    // Every word fits the width with 12 CSS px margins ("12.4 m short of 1500!" on a 390 px screen).
    const margin = 12 * (gs.scale.width / Math.max(1, gs.canvasRect().width));
    const sc = Math.min(((18 * T) / Math.max(1, w.height)) * pop, (gs.scale.width - 2 * margin) / Math.max(1, w.width));
    const fade = FINALE.wordLife - age < 280 ? (FINALE.wordLife - age) / 280 : 1;
    // A big word: one at a time in the lane under the readout (hudStack.ts; REVIEW-11 #6), the newest wins.
    const x = gs.scale.width / 2;
    const h = w.height * sc;
    const y = laneTop(gs, h, w.width * sc, x) + h / 2;
    // Also the ending's one label slot (REVIEW-13 #4): "PAST 1,300!" and "40 m to 1,350" never show together.
    const lane = laneAlpha(gs, 'finale', this.wordAt) * slotAlpha(gs, 'finale', this.wordAt);
    w.setVisible(lane > 0).setDepth(laneDepth(3.45, lane)).setAlpha(fade * lane).setScale(sc).setPosition(Math.round(x), Math.round(y));
    if (lane > 0) stackClaimObject(gs, w);
  }

  /** DEV: inputs (power, angle) on today's field whose throw ends in `kind`. */
  find(kind: FinaleKind, max = 3, from = 0): { power: number; angle: number; gap: number }[] {
    const gs = this.gs;
    const out: { power: number; angle: number; gap: number }[] = [];
    // A plain ending from a real throw, not a dribble off the catapult.
    for (let power = Math.max(from, kind === 'plain' ? 320 : 40); power <= 1000 && out.length < max; power += 6)
      for (const angle of [250, 330, 420, 500, 600]) {
        if (out.length >= max) break;
        const st = createState({ day: gs.field.day, flier: gs.flier, power, angle, inputs: [] }, gs.field, gs.dayCraters);
        let clutch = false;
        let lastClutchTick = -1;
        while (!st.atRest) {
          const n = st.events.length;
          const grounded = st.grounded;
          const sp = Math.hypot(st.vx, st.vy);
          simStep(st, { input: null });
          for (let i = n; i < st.events.length; i++) {
            const ev = st.events[i];
            if (ev !== undefined && (ev.type === 'blast' || ev.type === 'jackpot') && grounded && sp < FINALE.clutchSpeed - 0.5) {
              clutch = true;
              lastClutchTick = ev.tick;
            }
          }
        }
        // A clutch counts when it was the throw's last boost (the payoff then leads to the final arc).
        const g = gapAhead(gs, { state: st } as ThrowRunner);
        const gap = g?.gap ?? Infinity;
        const ok = kind === 'clutch' ? clutch && st.tick - lastClutchTick < TICKS_PER_SECOND * 12 : kind === 'near' ? gap < SHORT_GAP && !clutch : gap > 20 && !clutch;
        if (ok) out.push({ power, angle, gap });
      }
    return out;
  }

  private devHook(): void {
    Object.assign(window, {
      __finale: {
        state: () => ({ active: this.active, zoom: this.gs.camera.scale / this.gs.zoomOneScale(), k: this.k, rem: this.remM, target: this.target, payoff: this.payoff, slow: this.slowWant(), save: this.saving(), madePost: this.madePost, postShort: this.postShort, wordAge: this.gs.time.now - this.wordAt, wordVisible: this.word?.visible ?? null, wordText: this.word?.text ?? null }),
        find: (kind: FinaleKind, max = 3, from = 0) => this.find(kind, max, from),
        /** The bomb ahead's right edge and the knight as shares of the screen width, the tension and the lead-in. */
        view: () => {
          const gs = this.gs;
          const p = gs.phase;
          if (p.kind !== 'flight') return null;
          const r = p.runner;
          const g = gapAhead(gs, r);
          const o = g !== null ? gs.field.objects[g.i] : undefined;
          const sh = o !== undefined ? OBJECTS[o.kind] : undefined;
          const right = o !== undefined && sh !== undefined ? o.x + (sh.shape === 'circle' ? sh.r : 1) : null;
          const W = gs.scale.width;
          return { active: this.active, lead: this.lead, grounded: r.state.grounded, speed: Math.hypot(r.state.vx, r.state.vy), gap: g?.gap ?? null, bomb: right === null ? null : gs.camera.sx(right) / W, knight: gs.camera.sx(r.state.x) / W, zoom: gs.camera.scale / gs.zoomOneScale() };
        },
        /** Plays `kind` from the next aim on (null stops). */
        demo: (kind: FinaleKind | null) => {
          this.demoKind = kind;
          if (kind !== null && this.gs.phase.kind === 'angle') this.reset();
        },
      },
    });
  }
}
