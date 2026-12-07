/**
 * FRENZY on screen (sim FRENZY, from combo x10: free boosts for a few
 * seconds). The BOOST button turns gold with an infinity badge whose ring
 * drains with the time left, and it pulses softly in the last second. A
 * "FRENZY!" word pops once above the button at the start, and each free push
 * throws a gold burst. Sounds are in sounds.ts (frenzyStart, frenzyPush).
 * Reduced motion keeps the colours and drops the pulse and the pop.
 */
import * as Phaser from 'phaser';
import { FRENZY } from '../../shared/sim/tuning';
import type { SimEvent } from '../../shared/sim/types';
import { pixelIcon } from './hud';
import { spawnFx } from './pickups';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';
import './frenzy.css';

/** The infinity mark on the badge, typed by hand. */
const INFINITY = ['.##...##.', '#..#.#..#', '#...#...#', '#..#.#..#', '.##...##.'];
/** The FRENZY! word's life (s) and its height in HUD texels. */
const WORD_LIFE = 1.5;
/** The word waits this long (ms) after FRENZY starts, so the x10 rung's UNREAL! shows first. */
const WORD_DELAY = 600;
const WORD_SIZE = 15;
/** A free push's gold burst: its life (ms) and the number of sparks. */
const BURST_MS = 520;
const BURST_SPARKS = 12;
/** The last second of FRENZY in sim ticks: the button pulses. */
const LAST_TICKS = 120;
const GOLD = 0xffd75a;
const GOLD_LIGHT = 0xfff6b0;
/** The dark warm outline of the bursts (the button's border colour). */
const INK = 0x7a3d00;

type Burst = { x: number; y: number; t0: number };

/** The view's state per scene: the word, the bursts, and the button's decoration. */
type View = {
  word: Phaser.GameObjects.Text;
  /** The bursts' layer: over the knight and his x10 aura, under the HUD. */
  gfx: Phaser.GameObjects.Graphics;
  wordAt: number;
  bursts: Burst[];
  badge: HTMLElement | null;
  meter: HTMLElement | null;
  on: boolean;
  last: boolean;
};

const views = new WeakMap<GameScene, View>();

function viewOf(gs: GameScene): View {
  let v = views.get(gs);
  if (v === undefined) {
    const word = gs.add
      .text(0, 0, 'FRENZY!', { fontFamily: '"Pixelify Sans", monospace', fontSize: '48px', fontStyle: '700', color: '#ffd75a', stroke: '#1b192e', strokeThickness: 10 })
      .setOrigin(0.5, 1)
      .setDepth(4.45)
      .setVisible(false);
    // Over the knight and every x10 layer (mythic.ts: aura 1.165, halo 1.215, star shower 1.22).
    const gfx = gs.add.graphics().setDepth(1.3);
    v = { word, gfx, wordAt: -1e9, bursts: [], badge: null, meter: null, on: false, last: false };
    views.set(gs, v);
  }
  return v;
}

/** The BOOST button and its badge, made once. */
function meterOf(v: View): HTMLElement | null {
  if (v.meter !== null && v.meter.isConnected) return v.meter;
  v.meter = document.querySelector<HTMLElement>('#hud .push-meter');
  if (v.meter === null) return null;
  const badge = document.createElement('span');
  badge.className = 'frenzy-badge';
  badge.setAttribute('aria-hidden', 'true');
  const disc = document.createElement('span');
  disc.className = 'frenzy-disc';
  disc.append(pixelIcon(INFINITY, '#5a2a00', 3));
  badge.append(disc);
  v.meter.append(badge);
  v.badge = badge;
  return v.meter;
}

/** Reacts to the sim events of one frame: the word at the start, a gold burst on each free push. */
export function onFrenzyEvents(gs: GameScene, events: readonly SimEvent[]): void {
  const v = viewOf(gs);
  for (const e of events) {
    if (e.type === 'frenzyStart') v.wordAt = gs.time.now + WORD_DELAY;
    if (e.type === 'tap' && e.frenzy === true) {
      // Timed in the scene's effect ticks, as the push burst is (flight.ts): it holds in a hit-stop.
      v.bursts.push({ x: e.x, y: e.y, t0: gs.boomTicks });
      spawnFx(gs, 'star-burst', e.x, e.y);
    }
  }
}

/** Clears everything FRENZY shows: a new throw, or the throw is over. */
export function resetFrenzy(gs: GameScene): void {
  const v = viewOf(gs);
  v.wordAt = -1e9;
  v.bursts = [];
  v.word.setVisible(false);
  setButton(v, null, false);
}

function setButton(v: View, share: number | null, last: boolean): void {
  const m = meterOf(v);
  if (m === null) return;
  const on = share !== null;
  if (on !== v.on) {
    m.classList.toggle('frenzy', on);
    m.setAttribute('aria-label', on ? 'Boost, unlimited' : 'Boost');
    v.on = on;
  }
  if (last !== v.last) {
    m.classList.toggle('frenzy-last', last);
    v.last = last;
  }
  if (share !== null) m.style.setProperty('--frenzy-left', share.toFixed(3));
}

/** Each frame: the button, the word, and the bursts. */
export function drawFrenzy(gs: GameScene, runner: ThrowRunner | null): void {
  const v = viewOf(gs);
  const flight = runner !== null && gs.phase.kind === 'flight';
  const left = flight ? runner.state.frenzyLeft : 0;
  if (left > 0) {
    // The ring is full for FRENZY.ticks or more left, and drains over the last FRENZY.ticks.
    setButton(v, Math.min(1, left / FRENZY.ticks), left <= LAST_TICKS && !gs.fx.reducedMotion);
  } else if (v.on) setButton(v, null, false);
  drawWord(gs, v, flight);
  drawBursts(gs, v);
}

/** FRENZY! pops once above the BOOST button, in the combo word's style, then fades. */
function drawWord(gs: GameScene, v: View, flight: boolean): void {
  const age = (gs.time.now - v.wordAt) / 1000;
  const m = v.meter;
  if (!flight || age < 0 || age > WORD_LIFE || m === null || m.hidden) {
    v.word.setVisible(false);
    return;
  }
  const canvas = gs.game.canvas.getBoundingClientRect();
  const r = m.getBoundingClientRect();
  const k = gs.scale.width / Math.max(1, canvas.width);
  const H = gs.hudT();
  const pop = gs.fx.reducedMotion ? 1 : 1 + 0.18 * Math.sin(Math.min(1, age / 0.3) * Math.PI);
  const scale = ((WORD_SIZE * H) / Math.max(1, v.word.height)) * pop;
  const w = v.word.width * scale;
  // Over the button's left part, so its right end stays clear of the edge markers at the screen's right edge.
  const cx = Math.max(w / 2 + 6 * H, (r.left + 24 - canvas.left) * k);
  // Above the infinity badge, which sits on the button's top-left corner (frenzy.css, 20 px over its top).
  const y = (r.top - 20 - canvas.top) * k - 8 * H;
  const fade = age > WORD_LIFE - 0.35 ? (WORD_LIFE - age) / 0.35 : 1;
  v.word.setVisible(true).setScale(scale).setAlpha(Math.max(0, fade)).setPosition(cx, y);
  if (Phaser.Geom.Rectangle.Overlaps(v.word.getBounds(), gs.sKnight.getBounds())) v.word.setAlpha(Math.min(v.word.alpha, 0.3));
}

/** A free push's gold burst: sparks thrown out in a ring, and a gold ring that grows and fades. */
function drawBursts(gs: GameScene, v: View): void {
  const g = v.gfx;
  g.clear();
  if (v.bursts.length === 0) return;
  const c = gs.camera;
  const T = gs.worldT();
  const ms = (b: Burst): number => ((gs.boomTicks - b.t0) * 1000) / 60;
  v.bursts = v.bursts.filter((b) => ms(b) < BURST_MS);
  for (const b of v.bursts) {
    const a = ms(b) / BURST_MS;
    const ease = 1 - (1 - a) * (1 - a);
    const cx = c.sx(b.x) + gs.shake.x;
    const cy = c.sy(b.y) + gs.shake.y;
    // A hot core for the first 90 ms, then a gold ring that grows and thins.
    if (a < 0.18) g.fillStyle(GOLD_LIGHT, 0.9 * (1 - a / 0.18)).fillCircle(cx, cy, (6 + 10 * a) * T);
    const R = (6 + 22 * ease) * T;
    // The ring and the sparkles have a dark ink edge, so they read in front of the pale x10 aura.
    const lw = Math.max(1, Math.round((3 - 2 * a) * T));
    g.lineStyle(lw + 2 * Math.max(1, Math.round(T * 0.7)), INK, 0.75 * (1 - a)).strokeCircle(cx, cy, R);
    g.lineStyle(lw, GOLD, 0.95 * (1 - a)).strokeCircle(cx, cy, R);
    // Pixel sparkles (a plus of five squares) thrown out in a ring, alternating light and dark gold.
    const s = Math.max(1, Math.round((1.6 - 0.6 * a) * T));
    for (let i = 0; i < BURST_SPARKS; i++) {
      const ang = (i / BURST_SPARKS) * Math.PI * 2 + 0.3;
      const d = (8 + (i % 2 === 0 ? 30 : 22) * ease) * T;
      const x = Math.round(cx + Math.cos(ang) * d);
      const y = Math.round(cy + Math.sin(ang) * d);
      const plus = (k: number): void => {
        g.fillRect(x - s - k, y - s - k, 2 * s + 2 * k, 2 * s + 2 * k);
        g.fillRect(x - 3 * s - k, y - s - k, 6 * s + 2 * k, 2 * s + 2 * k);
        g.fillRect(x - s - k, y - 3 * s - k, 2 * s + 2 * k, 6 * s + 2 * k);
      };
      g.fillStyle(INK, 0.85 * (1 - a * a));
      plus(Math.max(1, Math.round(T * 0.6)));
      g.fillStyle(i % 2 === 0 ? GOLD_LIGHT : GOLD, 1 - a * a);
      plus(0);
    }
  }
}
