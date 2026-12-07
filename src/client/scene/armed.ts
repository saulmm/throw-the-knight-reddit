/**
 * Armed on screen (sim ARMED, REVIEW-9: a BOOST arms the knight until his next blast or ride toss; an armed blast is
 * today's blast plus a wide aim and a harder kick). While armed the knight's light rim turns gold (flight.ts reads
 * `armedNow`) and the BOOST button wears a gold ring (armed.css). On an armed (aimed) blast or toss: a dotted gold line
 * from the bomb to the thing it aims at, through the hit-stop and held ARMED_FX.holdMs after he leaves, and the first
 * few times each session a small "AIMED!". Nothing is drawn over the knight: a player read a square sight there as a
 * glitch (2026-11-19). Presentation only; it never changes the throw.
 *
 * REVIEW-12 #1 (the set pieces' arm, sim ARMED.plain: unarmed, a set piece or creature kicks at half): flight.ts draws a
 * gold glint trail behind him while armed; an armed set piece's kick says a small "FULL POWER!" and, on the first
 * throws, an unarmed one says once "BOOST first: next hit full power!". Both are small sub-words under the big word in the lane
 * (hudStack.ts laneSubAlpha): they leave when a later big word takes the lane. "AIMED!" is a big word in the lane of its
 * own (laneAlpha), the lowest rank: one big word at a time, the newest wins.
 */
import * as Phaser from 'phaser';
import type { SimEvent } from '../../shared/sim/types';
import { skyOffset } from '../../shared/sim/sky';
import { TICKS_PER_SECOND } from '../../shared/sim/tuning';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';
import { bigComboWord } from './hudFlight';
import { gaugeFit, laneAlpha, laneDepth, laneSubAlpha, laneTop, stackBelow, stackClaim, stackClaimObject, stackLastFrame, type StackBox } from './hudStack';
import { fillDisc } from './shared';
import { tutorialSpeaking } from './tutorial';
import './armed.css';

export const ARMED_FX = {
  /** The aim line: through the blast's hit-stop, then held holdMs after he leaves (maxMs in all at most). */
  holdMs: 300,
  maxMs: 1600,
  /** At most this much of the line (m) from the bomb, and the spacing of its dots (m). */
  most: 60,
  /** Dot spacing on screen (HUD texels): close, so the line reads as one line. */
  dotGap: 6,
  /** A dot's disc radius at the bomb and at the target (HUD texels), and its opacity at the target (it shrinks and fades on). */
  dotR0: 2,
  dotR1: 1.2,
  fadeTo: 0.8,
  /** The arrow head at the target: its length and half width (HUD texels). */
  headLen: 5,
  headHalf: 3.5,
  /** "AIMED!": how many times a session, its life (ms) and height (HUD texels). */
  words: 3,
  wordMs: 900,
  wordSize: 11,
  /** The line's layer: above the blast images (1.1) and the knight, under the HUD. */
  depth: 1.4,
} as const;

/**
 * The set-piece words: their life (ms), height (HUD texels), and the throws (moe:throws) that may show the hint.
 * perfectTicks: an armed kick this soon after the BOOST that armed him says "PERFECT! FULL POWER!" (REVIEW-13 #3).
 */
const KICK_FX = { wordMs: 1100, size: 9, hintMs: 2400, hintThrows: 4, hintsPerSession: 2, perfectTicks: Math.round(1.2 * TICKS_PER_SECOND) } as const;

/** Events whose kick the sim scales by the arm (sim.ts kickScale, creatures.ts scaleOf, rides.ts toss). */
const SET_PIECES: ReadonlySet<SimEvent['type']> = new Set(['hero', 'vent', 'mirror', 'lava', 'windmill', 'towerRing', 'piston', 'spoon', 'idol', 'jelly', 'padBounce', 'clusterPop', 'bellRing', 'cannonFire', 'creature', 'creatureToss']);
/** Sky things that report a 'blast' but kick through kickScale and do not spend the arm. */
const SKY_KICKS: ReadonlySet<string> = new Set(['puff', 'geese', 'cloud']);

/** White-gold, not flat yellow (2026-11-20: the square yellow dots read as squares). */
const GOLD = 0xffe48a;
/** The dots' outline: the UI's dark ink. */
const OUTLINE = 0x1b192e;

type Shot = { x0: number; y0: number; x1: number; y1: number; born: number; left: number | null };
type View = {
  gfx: Phaser.GameObjects.Graphics;
  word: Phaser.GameObjects.Text;
  shots: Shot[];
  wordAt: number;
  meter: HTMLElement | null;
  shown: boolean;
  /** The arm at the end of the last frame's steps: the walk through the next frame's events starts from it. */
  armedBefore: boolean;
  /** "FULL POWER!" (full) or "BOOST first: next hit full power!" (hint): the word, when it began, and which. */
  kick: Phaser.GameObjects.Text;
  kickAt: number;
  kickHint: boolean;
  /** The hint showed this throw. */
  hintDone: boolean;
  /** The word's box last claimed (skipped when it reads last frame's boxes). */
  kickBox: StackBox | null;
  /** The sim tick of the last BOOST, and whether the armed kick now on screen is PERFECT! (REVIEW-13 #3). */
  tapTick: number;
  kickPerfect: boolean;
};

const views = new WeakMap<GameScene, View>();
/** "AIMED!" words shown this session (page). */
let wordsShown = 0;
/** "BOOST first: next hit full power!" hints shown this session (page). */
let hintsShown = 0;

function viewOf(gs: GameScene): View {
  let v = views.get(gs);
  if (v === undefined) {
    const word = gs.add
      .text(0, 0, 'AIMED!', { fontFamily: '"Pixelify Sans", monospace', fontSize: '40px', fontStyle: '700', color: '#ffd75a', stroke: '#1b192e', strokeThickness: 9 })
      .setOrigin(0.5, 0)
      .setDepth(4.4)
      .setVisible(false);
    const kick = gs.add
      .text(0, 0, 'FULL POWER!', { fontFamily: '"Pixelify Sans", monospace', fontSize: '40px', fontStyle: '700', color: '#ffd75a', stroke: '#1b192e', strokeThickness: 9 })
      .setOrigin(0.5, 0)
      .setDepth(3.03)
      .setVisible(false);
    v = { gfx: gs.add.graphics().setDepth(ARMED_FX.depth), word, shots: [], wordAt: -1e9, meter: null, shown: false, armedBefore: false, kick, kickAt: -1e9, kickHint: false, hintDone: false, kickBox: null, tapTick: -1e9, kickPerfect: false };
    views.set(gs, v);
  }
  return v;
}

/** Whether the knight is armed now (flight.ts tints his rim gold). Not in FRENZY, whose boosts have their own gold. */
export function armedNow(gs: GameScene, runner: ThrowRunner | null): boolean {
  return runner !== null && gs.phase.kind === 'flight' && runner.state.armed && runner.state.frenzyLeft === 0;
}

const AIMED: ReadonlySet<SimEvent['type']> = new Set(['blast', 'creatureToss', 'dragonToss']);

/** One frame's sim events: an aimed blast or toss draws its line and maybe the word. */
export function onArmedEvents(gs: GameScene, runner: ThrowRunner, events: readonly SimEvent[]): void {
  const v = viewOf(gs);
  onKicks(gs, v, runner, events);
  for (const e of events) {
    if (!AIMED.has(e.type) || !('aimed' in e) || e.aimed !== true || e.target === undefined) continue;
    const o = runner.state.field.objects[e.target];
    if (o === undefined) continue;
    v.shots.push({ x0: e.x, y0: e.y, x1: o.x, y1: o.y + skyOffset(o, e.tick), born: gs.time.now, left: null });
    // Not over a big combo word (REVIEW-10: "INSANE!" with "AIMED!" and a ring): the line alone says it then.
    if (wordsShown < ARMED_FX.words && !bigComboWord(gs)) {
      wordsShown++;
      v.wordAt = gs.time.now;
    }
  }
}

/**
 * The frame's set-piece kicks, armed or not: the arm is walked through the events in order (a tap arms him, a bomb
 * blast or a toss spends it), from the arm the last frame ended with. FULL POWER! for an armed kick; the hint for an
 * unarmed one on the first throws. Not in FRENZY (its own gold) and not in the demo.
 */
function onKicks(gs: GameScene, v: View, runner: ThrowRunner, events: readonly SimEvent[]): void {
  const s = runner.state;
  let armed = v.armedBefore;
  v.armedBefore = s.armed;
  if (gs.demo !== null || s.frenzyLeft > 0) return;
  for (const e of events) {
    if (e.type === 'tap') {
      v.tapTick = e.tick;
      // The arm starts (the gold trail): a faint glint over the flap. Not on a boost that keeps an arm he has.
      if (!armed) gs.sfxMap.armed();
      armed = true;
      continue;
    }
    const sky = e.type === 'blast' && SKY_KICKS.has(s.field.objects[e.object]?.kind ?? '');
    // The cluster's small bombs pop one after another: only the first says it.
    const kick = (SET_PIECES.has(e.type) && !(e.type === 'clusterPop' && e.index > 0)) || sky;
    if (kick) {
      if (armed) {
        v.kickAt = gs.time.now;
        v.kickHint = false;
        // PERFECT!: the BOOST that armed him came just before this kick, so it was aimed at a target ahead.
        v.kickPerfect = e.tick - v.tapTick <= KICK_FX.perfectTicks;
        gs.sfxMap.fullPower();
      } else if (!v.hintDone && hintsShown < KICK_FX.hintsPerSession && gs.throwsSeen <= KICK_FX.hintThrows && !tutorialSpeaking()) {
        v.hintDone = true;
        hintsShown++;
        v.kickAt = gs.time.now;
        v.kickHint = true;
        gs.sfxMap.kickHint();
      }
    }
    // A bomb blast (not on a ride) or a toss spends the arm.
    if ((e.type === 'blast' && !sky && s.cride.left <= 0 && s.mount <= 0) || e.type === 'creatureToss' || e.type === 'dragonToss') armed = false;
  }
}

/** The set-piece word under the big word in the lane: a small pop, then a fade. */
function drawKick(gs: GameScene, v: View): void {
  const life = v.kickHint ? KICK_FX.hintMs : KICK_FX.wordMs;
  const age = gs.time.now - v.kickAt;
  const w = v.kick;
  if (age < 0 || age > life || gs.phase.kind !== 'flight') {
    w.setVisible(false);
    return;
  }
  const text = v.kickHint ? 'BOOST first: next hit full power!' : v.kickPerfect ? 'PERFECT! FULL POWER!' : 'FULL POWER!';
  if (w.text !== text) w.setText(text).setColor(v.kickHint ? '#fffae6' : '#ffd75a');
  const H = gs.hudT();
  const W = gs.scale.width;
  const pop = gs.fx.reducedMotion ? 1 : 1 + 0.18 * Math.sin(Math.min(1, age / 200) * Math.PI);
  const base = (KICK_FX.size * H) / Math.max(1, w.height);
  const scale = Math.min(base, (W - 16 * H) / Math.max(1, w.width)) * pop;
  const ww = w.width * scale;
  const hh = w.height * scale;
  const cx = W / 2;
  // Under every word placed this frame or the last in its columns (the ribbons draw after this), else the lane's top.
  let y = laneTop(gs, hh, ww, cx);
  const l = cx - ww / 2;
  const r = cx + ww / 2;
  y = Math.max(y, stackBelow(gs, l, r, 2 * H));
  const own = v.kickBox;
  const prev = stackLastFrame(gs)
    .filter((b) => b.r > l && b.l < r && !(own !== null && b.l === own.l && b.t === own.t && b.r === own.r && b.b === own.b))
    .sort((a, b) => a.t - b.t);
  // Under its set piece's word: below every word box in its columns (the ribbon may sit under the knight).
  for (const b of prev) y = Math.max(y, b.b + 2 * H);
  const fade = Math.min(1, age / 100, (life - age) / 250) * laneSubAlpha(gs, v.kickAt);
  if (fade <= 0) {
    w.setVisible(false);
    v.kickBox = null;
    return;
  }
  // Centred, it narrows to clear the altitude gauge at the left edge.
  const k = gaugeFit(gs, w, y, y + hh, ww);
  w.setVisible(true).setScale(scale * k).setPosition(Math.round(cx), Math.round(y)).setAlpha(fade);
  const bb = w.getBounds();
  v.kickBox = { l: bb.left, r: bb.right, t: bb.top, b: bb.bottom };
  stackClaim(gs, v.kickBox);
}

/** A new throw: no lines, no word, the button plain. */
export function resetArmed(gs: GameScene): void {
  const v = viewOf(gs);
  v.armedBefore = false;
  v.kickAt = -1e9;
  v.tapTick = -1e9;
  v.kickPerfect = false;
  v.hintDone = false;
  v.kick.setVisible(false);
  v.shots = [];
  v.wordAt = -1e9;
  v.word.setVisible(false);
  v.gfx.clear();
  setButton(v, false);
}

function setButton(v: View, on: boolean): void {
  if (v.meter === null || !v.meter.isConnected) v.meter = document.querySelector<HTMLElement>('#hud .push-meter');
  const m = v.meter;
  if (m === null || on === v.shown) return;
  m.classList.toggle('armed', on);
  v.shown = on;
}

/** Each frame: the button's gold ring, the aim lines and the word. */
export function drawArmed(gs: GameScene, runner: ThrowRunner | null): void {
  const v = viewOf(gs);
  setButton(v, armedNow(gs, runner));
  const g = v.gfx;
  g.clear();
  const now = gs.time.now;
  // He leaves when the hit-stop lets go; the line holds holdMs more.
  for (const s of v.shots) if (s.left === null && !gs.fx.held) s.left = now;
  const lineAge = (s: Shot): number => (s.left === null ? 0 : now - s.left);
  v.shots = v.shots.filter((s) => now - s.born < ARMED_FX.maxMs && lineAge(s) < ARMED_FX.holdMs);
  if (v.shots.length > 0) {
    const c = gs.camera;
    const H = gs.hudT();
    const ring = Math.max(1, 0.6 * H);
    for (const s of v.shots) {
      const la = lineAge(s);
      const fade = la < ARMED_FX.holdMs - 120 ? 1 : (ARMED_FX.holdMs - la) / 120;
      const dx = s.x1 - s.x0;
      const dy = s.y1 - s.y0;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      // In screen pixels from the bomb: the line starts at the fireball's edge (the blast drawn there now), not under it.
      const bx = c.sx(s.x0) + gs.shake.x;
      const by = c.sy(s.y0) + gs.shake.y;
      const boom = gs.booms.find((b) => b.img.visible && Math.abs(b.x - s.x0) < 1.5);
      const edge = boom === undefined ? 0 : 0.42 * Math.max(boom.img.displayWidth, boom.img.displayHeight);
      const show = Math.min(len - 2, ARMED_FX.most);
      // Small round dots, each with a dark outline so it reads over fire, sky and ground; they shrink and fade toward the
      // target (never squares: a player read a square mark as a glitch, 2026-11-19).
      // The spacing in metres that gives dotGap HUD texels on screen at this zoom.
      const pxPerM = Math.hypot(c.sx(s.x0 + dx / len) - c.sx(s.x0), c.sy(s.y0 + dy / len) - c.sy(s.y0));
      const stepM = (ARMED_FX.dotGap * H) / Math.max(1e-6, pxPerM);
      for (let d = 2.4; d <= show; d += stepM) {
        const t = d / len;
        const x = c.sx(s.x0 + dx * t) + gs.shake.x;
        const y = c.sy(s.y0 + dy * t) + gs.shake.y;
        if ((x - bx) * (x - bx) + (y - by) * (y - by) < edge * edge) continue;
        const u = d / Math.max(1e-6, show);
        const r = (ARMED_FX.dotR0 + (ARMED_FX.dotR1 - ARMED_FX.dotR0) * u) * H;
        const a = fade * (1 + (ARMED_FX.fadeTo - 1) * u);
        fillDisc(g.fillStyle(OUTLINE, a), x, y, r + ring, 8);
        fillDisc(g.fillStyle(GOLD, a), x, y, r, 8);
      }
      // A small arrow head where the line meets its target (when the line reaches it).
      if (show >= len - 2 - 1e-6) {
        const ex = c.sx(s.x0 + dx * (show / len)) + gs.shake.x;
        const ey = c.sy(s.y0 + dy * (show / len)) + gs.shake.y;
        const sx = c.sx(s.x0 + dx) - c.sx(s.x0);
        const sy = c.sy(s.y0 + dy) - c.sy(s.y0);
        const sl = Math.sqrt(sx * sx + sy * sy);
        if (sl > 1) {
          const ux = sx / sl;
          const uy = sy / sl;
          const L = ARMED_FX.headLen * H;
          const W = ARMED_FX.headHalf * H;
          const tip = { x: ex + ux * L * 0.5, y: ey + uy * L * 0.5 };
          const back = { x: ex - ux * L * 0.5, y: ey - uy * L * 0.5 };
          const a = fade;
          const tri = (grow: number, color: number): void => {
            g.fillStyle(color, a).fillTriangle(tip.x + ux * grow, tip.y + uy * grow, back.x - uy * (W + grow) - ux * grow, back.y + ux * (W + grow) - uy * grow, back.x + uy * (W + grow) - ux * grow, back.y - ux * (W + grow) - uy * grow);
          };
          tri(ring * 1.4, OUTLINE);
          tri(0, GOLD);
        }
      }
    }
  }
  drawWord(gs, v);
  drawKick(gs, v);
}

/**
 * "AIMED!" in the big-word lane under the readout (hudStack.ts; REVIEW-12 #8: it floated over the blast on top of the
 * other words): a small pop, then a fade; one big word at a time, so a newer word sends it out.
 */
function drawWord(gs: GameScene, v: View): void {
  const age = gs.time.now - v.wordAt;
  if (age < 0 || age > ARMED_FX.wordMs || gs.phase.kind !== 'flight') {
    v.word.setVisible(false);
    return;
  }
  const lane = laneAlpha(gs, 'aimed', v.wordAt);
  if (lane <= 0) {
    v.word.setVisible(false);
    return;
  }
  const H = gs.hudT();
  const pop = gs.fx.reducedMotion ? 1 : 1 + 0.2 * Math.sin(Math.min(1, age / 220) * Math.PI);
  const scale = ((ARMED_FX.wordSize * H) / Math.max(1, v.word.height)) * pop;
  const cx = gs.scale.width / 2;
  const fade = age > ARMED_FX.wordMs - 250 ? (ARMED_FX.wordMs - age) / 250 : 1;
  const y = laneTop(gs, v.word.height * scale, v.word.width * scale, cx);
  v.word.setVisible(true).setScale(scale).setDepth(laneDepth(4.4, lane)).setPosition(Math.round(cx), Math.round(y)).setAlpha(Math.max(0, fade) * lane);
  stackClaimObject(gs, v.word);
}
