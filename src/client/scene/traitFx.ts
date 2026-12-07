/**
 * Each flier's trait, felt the first time it acts in a throw (cast feel pass): a small puff in the flier's own
 * language, once per throw. Presentation only.
 * - glide (dragon, light): a feather trail for about a second on the first fall;
 * - boost (wizard): a sparkle burst on the first boost;
 * - bounce (jester): a big squash and a star ring on the first bounce;
 * - heavy (pig, heavy): a big squash and a dust thump on the first ground hit;
 * - slide (monk): a shine of streaks along the ground on the first slide;
 * - float (priest): a halo of light on the first blast;
 * - blast (king): a gold crown ring on the first blast.
 * On the player's first two throws the heavy, bounce and slide puffs also pop a word over him (THUD!, BOING!, WHEE!),
 * unless the throw already showed its one funny word (Comedy.claimWord).
 */
import * as Phaser from 'phaser';
import type { SimEvent } from '../../shared/sim/types';
import { TRAIT, type Trait } from '../../shared/sim/fliers';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { spawnDust } from './pickups';
import { slotAlpha } from './hudStack';

type Puff = { kind: Trait; x: number; y: number; t0: number };

let owner: ThrowRunner | null = null;
let done = false;
let puffs: Puff[] = [];
let glideUntil = 0;

/** The trait words, their fill and outline colours, on the player's first WORD_THROWS throws. */
const WORDS: Partial<Record<Trait, { text: string; fill: string; stroke: string }>> = {
  heavy: { text: 'THUD!', fill: '#ffb726', stroke: '#5c2a14' },
  bounce: { text: 'BOING!', fill: '#fff58c', stroke: '#943b1e' },
  slide: { text: 'WHEE!', fill: '#bdf2ff', stroke: '#1f3f78' },
};
const WORD_THROWS = 2;
/** The word's life (ms) and the time it fades out over at the end (ms). */
const WORD_LIFE = 900;
const WORD_FADE = 250;
let word: Phaser.GameObjects.Text | null = null;
let wordAt = -1e9;

/** Dev: the trait that fired this throw, and when (sim metres x). */
export let lastFired: { kind: Trait; x: number } | null = null;

function fire(gs: GameScene, runner: ThrowRunner, kind: Trait, x: number, y: number): void {
  done = true;
  lastFired = { kind, x };
  puffs.push({ kind, x, y, t0: gs.time.now });
  if (kind === 'bounce' || kind === 'heavy') gs.fx.squashKick(kind === 'heavy' ? 9 : 8);
  if (kind === 'heavy') {
    spawnDust(gs, x - 1.2, 1.5);
    spawnDust(gs, x + 1.2, 1.5);
  }
  if (kind === 'glide') glideUntil = gs.time.now + 1400;
  const w = WORDS[kind];
  if (w !== undefined && gs.throwsSeen <= WORD_THROWS && gs.demo === null && gs.comedy.claimWord()) {
    if (word === null || word.scene !== gs)
      word = gs.add
        .text(0, 0, '', { fontSize: `${Math.round(40 * gs.u)}px`, fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', strokeThickness: 8 })
        .setOrigin(0.5, 0.5)
        .setDepth(3.4)
        .setVisible(false);
    word.setText(w.text).setColor(w.fill).setStroke(w.stroke, 8);
    wordAt = gs.time.now;
  }
  void runner;
}

/** A puff never shows within this many ticks (0.4 s) of a blast, before or after, so the blast never hides it. */
const CLEAR_TICKS = 48;
/** The blast and float traits act on a blast: their puff waits until the blast has cleared. */
let pendingAt = -1;

/** Whether a blast lands within CLEAR_TICKS of this tick (the runner's forecast knows the ones still to come). */
function nearBlast(runner: ThrowRunner, tick: number): boolean {
  return runner.forecast().events.some((e) => (e.type === 'blast' || e.type === 'jackpot') && Math.abs(e.tick - tick) <= CLEAR_TICKS);
}

/** Call with the events of the ticks just simulated. */
export function traitEvents(gs: GameScene, runner: ThrowRunner, events: readonly SimEvent[]): void {
  if (runner !== owner) {
    owner = runner;
    done = false;
    puffs = [];
    glideUntil = 0;
    lastFired = null;
    pendingAt = -1;
    wordAt = -1e9;
  }
  if (done) return;
  const trait = TRAIT[gs.flier];
  const s = runner.state;
  if (pendingAt >= 0 && s.tick >= pendingAt) return fire(gs, runner, trait, s.x, s.y);
  for (const e of events) {
    if ((trait === 'float' || trait === 'blast') && e.type === 'blast' && pendingAt < 0) pendingAt = e.tick + CLEAR_TICKS;
    const acts =
      (trait === 'boost' && e.type === 'tap') ||
      (trait === 'bounce' && (e.type === 'bounce' || e.type === 'groundHit')) ||
      (trait === 'heavy' && (e.type === 'groundHit' || e.type === 'bounce'));
    if (acts && !nearBlast(runner, e.tick)) return fire(gs, runner, trait, e.x, e.y);
  }
  if (trait === 'glide' && !s.grounded && s.vy < -2 && s.y - gs.groundH(s.x) > 3 && !nearBlast(runner, s.tick)) fire(gs, runner, trait, s.x, s.y);
  if (trait === 'slide' && s.grounded && Math.abs(s.vx) > 10 && !nearBlast(runner, s.tick)) fire(gs, runner, trait, s.x, s.y);
}

export function drawTraitFx(gs: GameScene, runner: ThrowRunner | null): void {
  const wa = gs.time.now - wordAt;
  if (word !== null && (runner === null || runner !== owner || wa >= WORD_LIFE)) word.setVisible(false);
  if (runner === null || runner !== owner) return;
  if (word !== null && wa < WORD_LIFE) {
    // Over his sprite's box with a gap, like LINE!: a small pop in, a slow rise, a fade at the end.
    const T = gs.worldT();
    const kb = gs.sKnight.getBounds();
    const pop = gs.fx.reducedMotion ? 1 : 1 + 0.18 * Math.sin(Math.min(1, wa / 200) * Math.PI);
    const sc = ((14 * T) / Math.max(1, word.height)) * pop;
    const rise = gs.fx.reducedMotion ? 0 : (wa / WORD_LIFE) * 6 * T;
    word
      .setVisible(true)
      .setAlpha((wa > WORD_LIFE - WORD_FADE ? 1 - (wa - (WORD_LIFE - WORD_FADE)) / WORD_FADE : 1) * slotAlpha(gs, 'trait', wordAt))
      .setScale(sc)
      .setPosition(kb.centerX, kb.top - 4 * T - (word.height * sc) / 2 - rise);
  }
  const c = gs.camera;
  const T = gs.worldT() * 1.5;
  const g = gs.gfx;
  const pos = runner.position();
  const kx = c.sx(pos.x) + gs.shake.x;
  const ky = c.sy(pos.y) + gs.shake.y;
  // The glide: white feathers shed behind him, drifting down.
  if (gs.time.now < glideUntil && !gs.fx.reducedMotion) {
    for (let i = 0; i < 6; i++) {
      const ph = ((gs.time.now / 500 + i / 6) % 1);
      const fx = Math.round(kx - (8 + 28 * ph) * T);
      const fy = Math.round(ky + (2 + 12 * ph + Math.sin(ph * 9 + i) * 3) * T);
      const a = (1 - ph) * Math.min(1, (glideUntil - gs.time.now) / 300);
      const tilt = Math.sin(ph * 12 + i) > 0 ? 1 : -1;
      g.fillStyle(0x3f3f61, a).fillRect(fx - 2 * T, fy - T, 5 * T, 2 * T);
      g.fillStyle(0xffffff, a).fillRect(fx - T - tilt * 0.5 * T, fy - 0.5 * T, 3 * T, T);
    }
  }
  puffs = puffs.filter((p) => gs.time.now - p.t0 < 900);
  for (const p of puffs) {
    const t = (gs.time.now - p.t0) / 900;
    const e = 1 - (1 - t) * (1 - t);
    const a = 1 - t;
    const px = p.kind === 'float' || p.kind === 'blast' || p.kind === 'boost' ? kx : c.sx(p.x) + gs.shake.x;
    const py = p.kind === 'float' || p.kind === 'blast' || p.kind === 'boost' ? ky : c.sy(p.y) + gs.shake.y;
    const sq = (x: number, y: number, s: number, col: number): void => {
      g.fillStyle(col, a).fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.ceil(s), Math.ceil(s));
    };
    switch (p.kind) {
      case 'boost':
        // Wizard: a burst of four-point sparkles in violet and gold.
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + t;
          const d = (6 + 22 * e) * T;
          const x = px + Math.cos(ang) * d;
          const y = py + Math.sin(ang) * d;
          const col = i % 2 === 0 ? 0xc05cd6 : 0xfac832;
          sq(x, y, 2 * T, col);
          sq(x - 2 * T, y, T, col);
          sq(x + 2 * T, y, T, col);
          sq(x, y - 2 * T, T, col);
          sq(x, y + 2 * T, T, col);
        }
        break;
      case 'bounce':
        // Jester: a ring of little stars round the bounce.
        for (let i = 0; i < 8; i++) {
          const ang = Math.PI + (i / 7) * Math.PI;
          const d = (10 + 36 * e) * T;
          sq(px + Math.cos(ang) * d, py + Math.sin(ang) * d * 0.7, 6 * T, i % 2 === 0 ? 0xfac832 : 0xffffff);
        }
        break;
      case 'heavy':
        // Pig: shock lines out flat along the ground.
        for (const side of [-1, 1])
          for (let i = 0; i < 3; i++) sq(px + side * (16 + 40 * e + i * 8) * T, py - i * 4 * T, 4 * T, 0x8a5a34);
        break;
      case 'slide':
        // Monk: a shine of white streaks along the ground behind him.
        for (let i = 0; i < 4; i++) g.fillStyle(0xffffff, a * 0.9).fillRect(Math.round(kx - (20 + 32 * e + i * 12) * T), Math.round(c.sy(gs.groundH(pos.x)) - (2 + (i % 2) * 2) * T), Math.round((12 + 12 * e) * T), Math.max(1, Math.round(2 * T)));
        break;
      case 'float':
        // Priest: a soft halo that widens and fades.
        g.lineStyle(2 * T, 0xfff58c, a).strokeEllipse(px, py - 10 * T, (10 + 8 * e) * T, (4 + 3 * e) * T);
        break;
      case 'blast':
        // King: a gold ring with crown points.
        for (let i = 0; i < 5; i++) {
          const ang = -Math.PI / 2 + ((i - 2) / 4) * 1.2;
          const d = (10 + 14 * e) * T;
          sq(px + Math.cos(ang) * d, py + Math.sin(ang) * d, 3 * T, 0xfac832);
        }
        g.lineStyle(2 * T, 0xfac832, a).strokeCircle(px, py, (8 + 16 * e) * T);
        break;
      default:
        break;
    }
  }
}
