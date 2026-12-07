/**
 * The zone special bombs' own blast looks (zoneSpecials.ts), drawn over a short normal fireball (blasts.ts, minor):
 * - firework: a coloured burst of star sparks with trails that arc out and fall, a few small secondary pops later;
 * - hay: a straw cloud, many short straw bits and a few whole stalks thrown out that drift down, and a dusty puff;
 * - bell: sound rings (bronze and gold outlines) with cartoon impact lines, a fainter echo; the bell's second ring
 *   (sim event bellRing) repeats the rings round the knight;
 * - puffer, cog, and the steam piston's punch (zones5a): sea foam, spines and bubbles; spinning cogs and sparks; steam.
 * Procedural, in the style sheet's ramps (art/gba/style.ts), on the world texel grid and in the world (metres).
 * Particles have no state: each one's place is a closed form of its age (drag and gravity), so trails are free.
 * The clock is the explosions' real-time clock (boomTicks), like the fireball under it.
 */
import type * as Phaser from 'phaser';
import type { SimEvent } from '../../shared/sim/types';
import { fewer } from '../quality';
import type { GameScene } from './GameScene';

// Style sheet ramps (outline, shade, base, light).
const RED = [0x731d48, 0xb2243c, 0xeb493b, 0xffa273];
const GOLD = [0x943b1e, 0xd97d21, 0xfac832, 0xfff58c];
const BLUE = [0x261a66, 0x323ba6, 0x5584e0, 0x99d4ff];
const PURPLE = [0x411f59, 0x804394, 0xcc76cc, 0xf5b0e4];
const TEAL = [0x0c4f5c, 0x17928f, 0x36d1bd, 0xa6fbe8];
const GEM = [0x5c1452, 0xa02c86, 0xe45cb8, 0xffb4e4];
const GRASS = [0x1d6150, 0x389447, 0x75c74c, 0xd7f073];
const EARTH = [0x662e3c, 0x9e5942, 0xd1945e, 0xf2d08d];
const SMOKE = [0x7a7d99, 0xafb7c7, 0xdde5eb, 0xfffae6];
// zones5a: the reef's sea foam and coral, the forge's brass.
const FOAM = [0x2252b0, 0x40a6e8, 0x9ae6ff, 0xe8fcff];
const CORAL = [0x741638, 0xc8304c, 0xff624e, 0xffa07a];
const BRASS = [0x6a3a10, 0xb8781c, 0xf0bc3c, 0xfff0a0];
const WHITE = 0xffffff;
const FIREWORK = [RED, GOLD, BLUE, PURPLE, TEAL, GRASS];

/** One world texel in metres. */
const TX = 1 / 8;

type Kind = 'star' | 'straw' | 'stalk' | 'puff' | 'ring' | 'lines' | 'pop' | 'flash' | 'bloom' | 'bubble' | 'gear';
/** A ballistic bit: start (m), velocity (m/s), drag (1/s), gravity (m/s²), life and delay (s), colour ramp. */
type Bit = {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  g: number;
  t0: number;
  delay: number;
  life: number;
  ramp: number[];
  /** Kind-specific: ring end radius (m), straw angle (rad), puff radius (m), star phase. */
  a: number;
  /** Kind-specific: straw spin (rad/s), ring thickness (texels), sway amplitude. */
  b: number;
  /** Centred on the knight while it lives (the bell's hum), else where it started. */
  follow: boolean;
  on: boolean;
};

type View = { g: Phaser.GameObjects.Graphics; bits: Bit[]; seed: number };
const VIEWS = new WeakMap<GameScene, View>();
/** The pool's cap; a spawn past it is dropped. */
const POOL = 240;

function rand(v: View): number {
  v.seed = (v.seed * 1664525 + 1013904223) >>> 0;
  return v.seed / 4294967296;
}

function spawn(v: View, now: number, p: Partial<Bit> & { kind: Kind; x: number; y: number }): void {
  let b = v.bits.find((q) => !q.on);
  if (b === undefined) {
    if (v.bits.length >= POOL) return;
    b = { kind: 'star', x: 0, y: 0, vx: 0, vy: 0, drag: 0, g: 0, t0: 0, delay: 0, life: 1, ramp: GOLD, a: 0, b: 0, follow: false, on: false };
    v.bits.push(b);
  }
  Object.assign(b, { vx: 0, vy: 0, drag: 0, g: 0, t0: now, delay: 0, life: 1, ramp: GOLD, a: 0, b: 0, follow: false }, p, { on: true });
}

/** Place after `t` s under drag `d` and gravity `g` (y up), from rest offsets. */
function at(b: Bit, t: number): [number, number] {
  if (b.drag <= 0) return [b.x + b.vx * t, b.y + b.vy * t - 0.5 * b.g * t * t];
  const e = (1 - Math.exp(-b.drag * t)) / b.drag;
  const term = b.g / b.drag;
  return [b.x + b.vx * e, b.y + (b.vy + term) * e - term * t];
}

/** Sets up the layer (over the fireball, under the knight) and listens for the special blasts. */
export function installSpecialFx(gs: GameScene): void {
  const v: View = { g: gs.add.graphics().setDepth(1.15), bits: [], seed: 7 };
  VIEWS.set(gs, v);
  gs.bus.on('sim', (e) => onSim(gs, v, e));
}

/** Every throw start clears the bits. */
export function resetSpecialFx(gs: GameScene): void {
  const v = VIEWS.get(gs);
  if (v === undefined) return;
  for (const b of v.bits) b.on = false;
  v.g.clear();
}

function onSim(gs: GameScene, v: View, e: SimEvent): void {
  const now = gs.boomTicks / 60;
  // The knight's velocity after the hit: part of it carries into the bits he smashes through, so the look keeps up with
  // the flight camera for its first second instead of falling out of the view behind him.
  const st = gs.phase.kind === 'flight' ? gs.phase.runner.state : null;
  const cv = { vx: st?.vx ?? 0, vy: st?.vy ?? 0 };
  if (e.type === 'bellRing') {
    bell(v, now, e.x, e.y, 0.75, cv, true);
    return;
  }
  if (e.type === 'piston') {
    const o = gs.field.objects[e.object];
    if (o !== undefined) piston(v, now, o.x, o.y, cv);
    return;
  }
  if (e.type !== 'blast') return;
  const o = gs.field.objects[e.object];
  if (o === undefined) return;
  const ground = gs.onGroundObject(o);
  // A ground bomb's look starts a little above the surface, so the bits fly up out of the blast.
  const x = o.x;
  const y = ground ? gs.groundH(o.x) + 1.2 : o.y;
  if (o.kind === 'firework') firework(gs, v, now, x, y, cv);
  else if (o.kind === 'hay') hay(v, now, x, y, cv);
  else if (o.kind === 'bell') bell(v, now, x, y, 1, cv, false);
  else if (o.kind === 'puffer') puffer(gs, v, now, x, y, cv);
  else if (o.kind === 'cog') cog(v, now, x, y, cv);
  else if (o.kind === 'pudding') pudding(v, now, x, y, cv);
  else if (o.kind === 'coconut') coconut(v, now, x, y, cv);
}

/**
 * The pufferfish bomb (zones5a): it puffs up into a giant blast. A wide sea-foam shock ring and a second one, a spray of
 * coral spines thrown out all round, and a cloud of bubbles that rise and wobble.
 */
function puffer(gs: GameScene, v: View, now: number, x: number, y: number, cv: Vel): void {
  if (!gs.fx.reducedMotion) spawn(v, now, { kind: 'flash', x, y, life: 0.12, a: 3 });
  spawn(v, now, { kind: 'bloom', x, y, life: 0.24, ramp: FOAM, a: 4.6, b: gs.fx.reducedMotion ? 1 : 0 });
  for (let i = 0; i < 2; i++) spawn(v, now, { kind: 'ring', x, y, vx: cv.vx * 0.25, vy: cv.vy * 0.25, drag: 2, delay: i * 0.09, life: 0.6 + i * 0.12, ramp: FOAM, a: 11 + i * 5, b: 3 });
  // Spines: short coral darts all round, braked by the water.
  const n = fewer(22);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (rand(v) - 0.5) * 0.15;
    const sp = 34 + 12 * rand(v);
    spawn(v, now, { kind: 'star', x, y, vx: Math.cos(ang) * sp + cv.vx * 0.3, vy: Math.sin(ang) * sp + cv.vy * 0.3, drag: 4, g: 3, life: 0.7 + 0.2 * rand(v), ramp: i % 3 === 0 ? GOLD : CORAL, a: -1 });
  }
  // Bubbles: rise (negative gravity) with a wobble, each its own size.
  const bubbles = fewer(18);
  for (let i = 0; i < bubbles; i++) {
    const ang = rand(v) * Math.PI * 2;
    const sp = 6 + 14 * rand(v);
    spawn(v, now, { kind: 'bubble', x: x + (rand(v) - 0.5) * 2, y, vx: Math.cos(ang) * sp + cv.vx * 0.2, vy: Math.sin(ang) * sp + cv.vy * 0.2, drag: 3, g: -7, delay: 0.04 * rand(v), life: 1.1 + 0.6 * rand(v), ramp: FOAM, a: 0.25 + 0.35 * rand(v), b: rand(v) * 6 });
  }
}

/** The cog bomb (zones5a): little brass cogs spin out and fall, brass sparks, a puff of soot. */
function cog(v: View, now: number, x: number, y: number, cv: Vel): void {
  const puffs = fewer(5);
  for (let i = 0; i < puffs; i++) {
    const ang = (i / puffs) * Math.PI * 2 + rand(v) * 0.5;
    spawn(v, now, { kind: 'puff', x, y, vx: Math.cos(ang) * 8 + cv.vx * 0.2, vy: Math.sin(ang) * 6 + cv.vy * 0.2, drag: 3, g: -0.6, life: 0.7 + 0.3 * rand(v), ramp: SMOKE, a: 2 + 1.4 * rand(v) });
  }
  const gears = fewer(7);
  for (let i = 0; i < gears; i++) {
    // Thrown up and forward (the cog's 45 degrees), spinning.
    const ang = Math.PI * (0.05 + 0.6 * rand(v));
    const sp = 24 + 14 * rand(v);
    spawn(v, now, { kind: 'gear', x, y, vx: Math.cos(ang) * sp + cv.vx * 0.35, vy: Math.sin(ang) * sp + cv.vy * 0.35, drag: 1.6, g: 26, life: 1.4 + 0.4 * rand(v), ramp: BRASS, a: 0.45 + 0.35 * rand(v), b: (rand(v) < 0.5 ? -1 : 1) * (8 + 6 * rand(v)) });
  }
  const sparks = fewer(16);
  for (let i = 0; i < sparks; i++) {
    const ang = rand(v) * Math.PI * 2;
    const sp = 30 + 20 * rand(v);
    spawn(v, now, { kind: 'star', x, y, vx: Math.cos(ang) * sp + cv.vx * 0.3, vy: Math.sin(ang) * sp + cv.vy * 0.3, drag: 3.6, g: 14, life: 0.5 + 0.3 * rand(v), ramp: BRASS, a: -1 });
  }
}

/** The steam piston's punch (zones5a): impact lines at the ram, and a jet of steam puffs blown out behind it. */
function piston(v: View, now: number, x: number, y: number, cv: Vel): void {
  spawn(v, now, { kind: 'lines', x: x + 1.5, y, life: 0.3, ramp: BRASS, a: 2.2 });
  const puffs = fewer(9);
  for (let i = 0; i < puffs; i++) {
    const up = (rand(v) - 0.3) * 0.9;
    const sp = 8 + 10 * rand(v);
    spawn(v, now, { kind: 'puff', x: x - 2.2, y: y + 0.6, vx: -sp * 0.6, vy: sp * up + 2, drag: 2.4, g: -2, delay: i * 0.02, life: 0.9 + 0.4 * rand(v), ramp: SMOKE, a: 1.2 + 1.2 * rand(v) });
  }
  void cv;
}

const WALNUT = [0x2e140e, 0x5a2a1a, 0x7e4024, 0xa85e34];
const CREAM = [0xe2b07a, 0xf6dca8, 0xfffae6, 0xffffff];

/** The plum pudding: cream custard splats that swell and drip, and brown crumbs and raisins thrown out. */
function pudding(v: View, now: number, x: number, y: number, cv: Vel): void {
  const puffs = fewer(9);
  for (let i = 0; i < puffs; i++) {
    const ang = (i / puffs) * Math.PI * 2 + (rand(v) - 0.5) * 0.4;
    const s = 8 + 6 * rand(v);
    spawn(v, now, { kind: 'puff', x, y, vx: Math.cos(ang) * s + cv.vx * 0.25, vy: Math.sin(ang) * s * 0.7 + cv.vy * 0.25, drag: 3, g: 1.5, life: 0.7 + 0.3 * rand(v), ramp: CREAM, a: 2.2 + 1.4 * rand(v) });
  }
  const n = fewer(34);
  for (let i = 0; i < n; i++) {
    const ang = rand(v) * Math.PI * 2;
    const s = 14 + 22 * rand(v);
    spawn(v, now, { kind: 'straw', x, y, vx: Math.cos(ang) * s + cv.vx * 0.3, vy: Math.sin(ang) * s + 4 + cv.vy * 0.3, drag: 2.5, g: 5, life: 1.1 + 0.5 * rand(v), ramp: i % 3 === 0 ? CREAM : WALNUT, a: rand(v) * Math.PI, b: (rand(v) - 0.5) * 10 });
  }
}

/** The coconut: brown shell shards and fibres, and a splash of white coconut milk. */
function coconut(v: View, now: number, x: number, y: number, cv: Vel): void {
  const puffs = fewer(6);
  for (let i = 0; i < puffs; i++) {
    const ang = (i / puffs) * Math.PI * 2;
    const s = 10 + 5 * rand(v);
    spawn(v, now, { kind: 'puff', x, y, vx: Math.cos(ang) * s + cv.vx * 0.3, vy: Math.sin(ang) * s * 0.6 + cv.vy * 0.3, drag: 3, g: 2, life: 0.55 + 0.25 * rand(v), ramp: SMOKE, a: 1.8 + rand(v) });
  }
  const n = fewer(40);
  for (let i = 0; i < n; i++) {
    const ang = rand(v) * Math.PI * 2;
    const s = 18 + 26 * rand(v);
    spawn(v, now, { kind: i % 4 === 0 ? 'stalk' : 'straw', x, y, vx: Math.cos(ang) * s + cv.vx * 0.5, vy: Math.sin(ang) * s + 3 + cv.vy * 0.5, drag: 3, g: 4, life: 1.2 + 0.6 * rand(v), ramp: i % 3 === 0 ? CREAM : EARTH, a: rand(v) * Math.PI, b: (rand(v) - 0.5) * 12 });
  }
}

type Vel = { vx: number; vy: number };

function firework(gs: GameScene, v: View, now: number, x: number, y: number, cv: Vel): void {
  if (!gs.fx.reducedMotion) spawn(v, now, { kind: 'flash', x, y, life: 0.14, a: 2.6 });
  // The main burst: star sparks evenly round, each its own colour, out fast, braked by the air, then falling; the
  // burst keeps a third of the knight's momentum.
  const n = fewer(36);
  const turn = rand(v) * Math.PI;
  const cx = cv.vx * 0.35;
  const cy = cv.vy * 0.35;
  // The filled bloom at the heart for the first 200 ms, on the fireball; calmer (no white core) with reduced motion.
  spawn(v, now, { kind: 'bloom', x, y, life: 0.2, ramp: GEM, a: 3.4, b: gs.fx.reducedMotion ? 1 : 0 });
  for (let i = 0; i < n; i++) {
    const ang = turn + (i / n) * Math.PI * 2 + (rand(v) - 0.5) * 0.2;
    const s = 38 + 14 * rand(v);
    spawn(v, now, { kind: 'star', x, y, vx: Math.cos(ang) * s + cx, vy: Math.sin(ang) * s + 3 + cy, drag: 3.2, g: 9, life: 1.0 + 0.3 * rand(v), ramp: FIREWORK[i % FIREWORK.length] ?? GOLD, a: rand(v) * 10 });
  }
  // A few small pops in the burst, one after another: each a ring and a little star of its own colour.
  const pops = fewer(4);
  for (let i = 0; i < pops; i++) {
    const delay = 0.12 + i * 0.1 + 0.04 * rand(v);
    const ang = rand(v) * Math.PI * 2;
    const r = 4 + 5 * rand(v);
    // Where the burst's drifting centre is by then (closed form of the carry under the sparks' drag).
    const drift = (1 - Math.exp(-3.2 * delay)) / 3.2;
    const px = x + cx * drift + Math.cos(ang) * r;
    const py = y + cy * drift + Math.sin(ang) * r * 0.8;
    const ramp = FIREWORK[(i * 2 + 1) % FIREWORK.length] ?? GOLD;
    spawn(v, now, { kind: 'pop', x: px, y: py, delay, life: 0.38, ramp, a: 3 });
    for (let k = 0; k < 8; k++) {
      const a2 = (k / 8) * Math.PI * 2 + rand(v) * 0.4;
      spawn(v, now, { kind: 'star', x: px, y: py, vx: Math.cos(a2) * 16, vy: Math.sin(a2) * 16 + 1, drag: 4, g: 6, delay, life: 0.5 + 0.2 * rand(v), ramp, a: -1 });
    }
  }
}

function hay(v: View, now: number, x: number, y: number, cv: Vel): void {
  // The dusty puff: big soft clods of straw dust that swell, ride a little of his momentum, and thin out.
  const puffs = fewer(8);
  for (let i = 0; i < puffs; i++) {
    const ang = (i / puffs) * Math.PI * 2 + (rand(v) - 0.5) * 0.4;
    const s = 9 + 6 * rand(v);
    spawn(v, now, { kind: 'puff', x, y, vx: Math.cos(ang) * s + cv.vx * 0.25, vy: Math.sin(ang) * s * 0.7 + cv.vy * 0.25, drag: 3, g: -0.8, life: 0.8 + 0.35 * rand(v), ramp: i % 2 === 0 ? EARTH : SMOKE, a: 2.4 + 1.6 * rand(v) });
  }
  // Straw bits: burst out all round, braked hard by the air, then drifting down with a sway and a slow spin. Half of
  // them are swept along behind him (he went through the bale).
  const n = fewer(60);
  for (let i = 0; i < n; i++) {
    const ang = rand(v) * Math.PI * 2;
    const s = 16 + 26 * rand(v);
    const carry = i % 2 === 0 ? 0.55 + 0.3 * rand(v) : 0.15;
    const ramp = i % 3 === 0 ? EARTH : GOLD;
    spawn(v, now, { kind: 'straw', x: x + (rand(v) - 0.5), y, vx: Math.cos(ang) * s + cv.vx * carry, vy: Math.sin(ang) * s + 3 + cv.vy * carry, drag: 3, g: 3.2, life: 1.4 + 0.8 * rand(v), ramp, a: rand(v) * Math.PI, b: (rand(v) - 0.5) * 12 });
  }
  // A few whole stalks, longer, tumbling up and out.
  const stalks = fewer(6);
  for (let i = 0; i < stalks; i++) {
    const ang = Math.PI * (0.1 + 0.8 * rand(v));
    const s = 26 + 10 * rand(v);
    spawn(v, now, { kind: 'stalk', x, y, vx: Math.cos(ang) * s + cv.vx * 0.5, vy: Math.sin(ang) * s + cv.vy * 0.5, drag: 2.4, g: 4.5, life: 1.8 + 0.5 * rand(v), ramp: GOLD, a: rand(v) * Math.PI, b: (rand(v) < 0.5 ? -1 : 1) * (6 + 5 * rand(v)) });
  }
}

/**
 * The bell's BONG: impact lines and three thick rings close together at the bell, then the hum: thinner rings round
 * the knight (his helmet rings). `k` scales the bell's second ring (sim bellRing), which rings round him only.
 */
function bell(v: View, now: number, x: number, y: number, k: number, cv: Vel, onKnight: boolean): void {
  spawn(v, now, { kind: 'lines', x, y, life: 0.3, ramp: GOLD, a: 2.4 * k, follow: onKnight });
  if (!onKnight) for (let i = 0; i < 3; i++) spawn(v, now, { kind: 'ring', x, y, vx: cv.vx * 0.3, vy: cv.vy * 0.3, drag: 2, delay: i * 0.07, life: 0.55 + i * 0.1, ramp: GOLD, a: 7 + i * 3.5, b: 3 });
  // The hum: rings round the knight, a beat apart.
  const hum = onKnight ? 3 : 2;
  for (let i = 0; i < hum; i++) spawn(v, now, { kind: 'ring', x, y, delay: (onKnight ? 0 : 0.22) + i * 0.17, life: 0.6, ramp: GOLD, a: (5 + i * 2) * k + 1, b: onKnight && i === 0 ? 3 : 2, follow: true });
}

/** Draws the live bits; call once per frame after the booms. */
export function drawSpecialFx(gs: GameScene): void {
  const v = VIEWS.get(gs);
  if (v === undefined) return;
  const g = v.g;
  g.clear();
  const now = gs.boomTicks / 60;
  const c = gs.camera;
  const T = gs.worldT();
  const ox = gs.shake.x;
  const oy = gs.shake.y;
  let lastCol = -1;
  let lastA = -1;
  /** One texel at world (m), snapped to the texel grid. */
  const px = (wx: number, wy: number, col: number, a: number, w = 1, h = 1): void => {
    const sx = Math.round((c.sx(wx) + ox) / T) * T;
    const sy = Math.round((c.sy(wy) + oy) / T) * T;
    // One style command per run of same-coloured texels, not one per texel.
    if (col !== lastCol || a !== lastA) {
      g.fillStyle(col, a);
      lastCol = col;
      lastA = a;
    }
    g.fillRect(sx, sy, Math.ceil(T * w), Math.ceil(T * h));
  };
  /** A pixel disc of radius r (m): one rect per texel row. */
  const disc = (wx: number, wy: number, r: number, col: number, a: number): void => {
    const cx = c.sx(wx) + ox;
    const cy = c.sy(wy) + oy;
    const R = r * c.scale;
    g.fillStyle(col, a);
    lastCol = -1;
    // Whole texel rows that meet edge to edge (no overlap, so a faded disc has no stripes).
    const y0 = Math.round(cy / T) * T;
    const rows = Math.ceil(R / T);
    for (let j = -rows; j <= rows; j++) {
      const dy = j * T;
      const hw = Math.sqrt(Math.max(0, R * R - dy * dy));
      const x0 = Math.round((cx - hw) / T) * T;
      const x1 = Math.round((cx + hw) / T) * T;
      if (x1 > x0) g.fillRect(x0, y0 + dy, x1 - x0, T);
    }
  };
  /** A pixel ring (ellipse a little wider than tall) of radius r (m), `thick` texels, outer dark to inner light. */
  const ring = (wx: number, wy: number, r: number, cols: number[], a: number, w = 1): void => {
    const cx = c.sx(wx) + ox;
    const cy = c.sy(wy) + oy;
    const SW = Math.ceil(T * w);
    cols.forEach((col, j) => {
      const R = r * c.scale - j * w * T;
      if (R <= T) return;
      const n = Math.max(12, Math.min(260, Math.round((2 * Math.PI * R * 1.1) / (T * Math.max(1, w * 0.75)))));
      g.fillStyle(col, a);
      lastCol = -1;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2;
        g.fillRect(Math.round((cx + Math.cos(ang) * R * 1.12) / T) * T, Math.round((cy + Math.sin(ang) * R * 0.9) / T) * T, SW, SW);
      }
    });
  };

  const kn = gs.phase.kind === 'flight' ? gs.phase.runner.position() : null;
  for (const b of v.bits) {
    if (!b.on) continue;
    if (b.follow && kn !== null) {
      b.x = kn.x;
      b.y = kn.y;
    }
    const age = now - b.t0 - b.delay;
    if (age < 0) continue;
    if (age >= b.life) {
      b.on = false;
      continue;
    }
    const k = age / b.life;
    const fade = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
    const r = b.ramp;
    switch (b.kind) {
      case 'flash': {
        // A small white-gold core and an eight-point star, gone in a few frames.
        const s = b.a * (1 - k * 0.6);
        disc(b.x, b.y, s * 0.7, GOLD[3] ?? WHITE, 1 - k);
        disc(b.x, b.y, s * 0.4, WHITE, 1 - k);
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const len = (i % 2 === 0 ? 1.6 : 1) * s;
          for (let d = s * 0.5; d < len; d += TX) px(b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d, WHITE, 1 - k);
        }
        break;
      }
      case 'bloom': {
        // Swells in 50 ms, then shrinks and burns down from white-gold to magenta.
        const [bx, by] = at(b, age);
        const sw = k < 0.25 ? 0.55 + 0.45 * (k / 0.25) : 1 - 0.45 * ((k - 0.25) / 0.75);
        const R = b.a * sw;
        const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        disc(bx, by, R, r[1] ?? WHITE, a);
        disc(bx, by, R * 0.82, r[2] ?? WHITE, a);
        disc(bx - R * 0.08, by + R * 0.08, R * 0.6, GOLD[2] ?? WHITE, a);
        disc(bx - R * 0.12, by + R * 0.12, R * 0.38, GOLD[3] ?? WHITE, a);
        if (b.b === 0 && k < 0.5) disc(bx - R * 0.12, by + R * 0.12, R * 0.2, WHITE, a);
        break;
      }
      case 'star': {
        const main = b.a >= 0;
        // The last third twinkles: each spark blinks on its own phase.
        if (k > 0.65 && Math.floor(age * 16 + b.a) % 3 === 0) break;
        // The trail: earlier places along the same arc, from the base tone to the shade.
        const steps = main ? 9 : 4;
        for (let i = steps; i >= 1; i--) {
          const t = age - i * 0.022;
          if (t < 0) continue;
          const [tx, ty] = at(b, t);
          const near = i <= steps / 3;
          // Main sparks are two texels thick along the whole trail.
          px(tx, ty, near ? (r[2] ?? WHITE) : (r[1] ?? WHITE), fade * (1 - i / (steps + 1)), main ? 2 : 1, main ? 2 : 1);
        }
        const [hx, hy] = at(b, age);
        if (main && k < 0.6) {
          // The head: a plus-shaped star round a white 2x2 core, its arms bright at first, then saturated.
          const col = k < 0.25 ? (r[3] ?? WHITE) : (r[2] ?? WHITE);
          px(hx - 2 * TX, hy, col, fade, 2, 2);
          px(hx + 2 * TX, hy, col, fade, 2, 2);
          px(hx, hy + 2 * TX, col, fade, 2, 2);
          px(hx, hy - 2 * TX, col, fade, 2, 2);
          px(hx, hy, WHITE, fade, 2, 2);
        } else px(hx, hy, main ? (r[3] ?? WHITE) : WHITE, fade, 2, 2);
        break;
      }
      case 'pop': {
        // A small secondary burst: a quick ring and a white dot at its heart.
        const e = 1 - (1 - k) ** 3;
        ring(b.x, b.y, 0.3 + b.a * e, [r[2] ?? WHITE, r[3] ?? WHITE], (1 - k) * 0.95, 2);
        if (k < 0.3) disc(b.x, b.y, 0.5 * (1 - k / 0.3) + 0.15, WHITE, 1);
        break;
      }
      case 'straw':
      case 'stalk': {
        const stalk = b.kind === 'stalk';
        let [sx, sy] = at(b, age);
        // Drifting down: a slow side-to-side sway once the throw has spent itself.
        const sway = Math.min(1, age / 0.6) * Math.sin(age * 5 + b.a * 3) * (stalk ? 0.4 : 0.6);
        sx += sway;
        const gy = gs.groundH(sx) + TX;
        const landed = sy <= gy;
        if (landed) sy = gy;
        // The spin slows with the air's drag; on the ground the bit lies flat.
        const ang = landed ? (b.a % 0.6) - 0.3 : b.a + b.b * (1 - Math.exp(-1.2 * age)) + sway * 0.8;
        const len = stalk ? 13 : 4 + ((b.a * 10) | 0) % 3;
        const ca = Math.cos(ang) * TX;
        const sa = Math.sin(ang) * TX;
        for (let i = 0; i < len; i++) {
          const col = stalk ? (i < 2 ? (r[1] ?? WHITE) : (r[2] ?? WHITE)) : i === 0 ? (r[3] ?? WHITE) : (r[2] ?? WHITE);
          px(sx + ca * (i - len / 2), sy + sa * (i - len / 2), col, fade, 2, 2);
        }
        if (stalk) {
          // The seed head: a short ochre tuft at the end, with a light grain.
          const hx = sx + ca * (len / 2);
          const hy = sy + sa * (len / 2);
          px(hx, hy, r[1] ?? WHITE, fade, 3, 3);
          px(hx + ca * 2, hy + sa * 2, r[3] ?? WHITE, fade, 2, 2);
        }
        break;
      }
      case 'puff': {
        const [sx, sy] = at(b, age);
        const rad = b.a * (0.5 + 0.7 * (1 - (1 - k) ** 2));
        const a = 0.85 * (1 - k * k);
        disc(sx, sy, rad, r[2] ?? WHITE, a);
        disc(sx - rad * 0.2, sy + rad * 0.2, rad * 0.65, r[3] ?? WHITE, a);
        break;
      }
      case 'ring': {
        const e = 1 - (1 - k) ** 3;
        const rad = 1 + b.a * e;
        const a = (1 - k) ** 1.2;
        // Bronze outline, gold body, pale inner edge, two texels each at first; thinner as it spreads.
        const cols = b.b >= 3 && k < 0.6 ? [r[0] ?? WHITE, r[2] ?? WHITE, r[3] ?? WHITE] : [r[1] ?? WHITE, r[3] ?? WHITE];
        const [rx, ry] = b.follow ? [b.x, b.y] : at(b, age);
        ring(rx, ry, rad, cols, a, b.b >= 3 ? 2 : 1);
        break;
      }
      case 'bubble': {
        // A hollow bubble with a glint, wobbling side to side as it rises; popped when it fades.
        const [bx0, by] = at(b, age);
        const bx = bx0 + Math.sin(age * 7 + b.b) * 0.3;
        const rad = b.a * (0.7 + 0.3 * Math.min(1, age * 4));
        ring(bx, by, rad + TX, [r[2] ?? WHITE], fade * 0.9, 1);
        px(bx - rad * 0.4, by + rad * 0.4, r[3] ?? WHITE, fade, 1, 1);
        break;
      }
      case 'gear': {
        // A small spinning cog: a brass disc with a dark hub and six teeth round it; it lies still on the ground.
        const [gx, gy0] = at(b, age);
        let gy = gy0;
        const floor = gs.groundH(gx) + b.a;
        const landed = gy <= floor;
        if (landed) gy = floor;
        const spin = landed ? b.b * 0.3 : b.b * age;
        disc(gx, gy, b.a, r[1] ?? WHITE, fade);
        disc(gx - b.a * 0.15, gy + b.a * 0.15, b.a * 0.7, r[2] ?? WHITE, fade);
        for (let i = 0; i < 6; i++) {
          const ang = spin + (i / 6) * Math.PI * 2;
          px(gx + Math.cos(ang) * (b.a + TX), gy + Math.sin(ang) * (b.a + TX), r[1] ?? WHITE, fade, 2, 2);
        }
        px(gx, gy, r[0] ?? WHITE, fade, 2, 2);
        break;
      }
      case 'lines': {
        // Cartoon impact lines: ten dashes that shoot out from the bell and thin away.
        const e = 1 - (1 - k) ** 2;
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + 0.31;
          const d0 = b.a * (0.9 + 1.6 * e);
          const d1 = d0 + b.a * 0.9 * (1 - k);
          for (let d = d0; d < d1; d += TX) px(b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d, d > d1 - 2 * TX ? (r[1] ?? WHITE) : (r[3] ?? WHITE), 1 - k * k, 2, 2);
        }
        break;
      }
    }
  }
}
