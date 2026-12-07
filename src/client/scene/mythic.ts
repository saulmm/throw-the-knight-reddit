import * as Phaser from 'phaser';
import { FEVER } from '../../shared/sim/tuning';
import { UPSCALE } from '../gba/art';
import type { GameScene } from './GameScene';
import { UI_SHEET, UI_TEXTURE } from './uiArt';
import { fewer } from '../quality';
import { idle } from './day';
import { COMBO_WORDS } from './shared';

/**
 * The top of the combo ladder: x10 UNREAL, x11 MYTHIC, x12 LEGEND and on.
 * Each rung is a new level above the fever ladder below it:
 * - x10 "transcend": a short eased slow motion, a rainbow shockwave left in the world at the blast, a rainbow aura and a
 *   sparkling trail on the knight while the combo lasts, an aurora that sweeps across the sky, a rainbow word, a choir.
 * - x11: the aura grows, constellations draw across the sky, the ring is gold and violet, a bigger chord.
 * - x12 and on: a halo and a crown on him, comets in the far sky, a fanfare; each later blast is a smaller echo.
 * - The break from x10 or more: the aura pops into a shower of stars, with a comic "aww".
 *
 * Calm motion: no full-screen flash and no camera move; the slow motion goes through Fx (eased, off with reduced
 * motion). Reduced motion keeps the colours and the words and drops the slow motion, the sweeps, and the shake.
 * Performance: three Graphics, fixed pools of sparks, rings, comets, and star images, and no new textures.
 */

/** The ladder's top starts here. */
export const MYTHIC_FROM = 10;

/**
 * The knight's clear halo on screen (px from his centre), review 5: from x8 no HUD text and no speed line enters it.
 * From x10 it is the aura's outer edge (drawAura: the ring, the x11 dashed ring, the tongues) plus a gap.
 */
export function haloRadius(gs: GameScene, combo: number): number {
  if (combo < 8) return 0;
  const T = Math.max(1, gs.worldT());
  if (combo < MYTHIC_FROM) return 18 * T;
  const lvl = combo >= 12 ? 2 : combo >= 11 ? 1 : 0;
  const big = gs.scale.width < gs.scale.height ? 1.4 : 1;
  return ((15 + 3 * lvl) * big + (lvl >= 1 ? 6 : 0) + 5 + lvl) * T;
}

/** Depths: the sky just behind the far hills strip (-8) and in front of the far clouds, the ring in the world, the aura around the knight. */
const DEPTH = { sky: -8.05, ring: 0.52, glow: 0.96, aura: 1.165, halo: 1.215, letters: 4.41, shower: 1.22 } as const;

/** A rainbow from the style sheet's ramps (base and light tones): red, fire, gold, grass, sky, blue, purple, pink. */
const RAINBOW = [0xeb493b, 0xffb726, 0xfac832, 0xd7f073, 0x75c74c, 0x99d4ff, 0x5584e0, 0xcc76cc, 0xf5b0e4] as const;
/** The x11 ring: gold and violet. */
const GOLD_VIOLET = [0xfac832, 0xfff58c, 0xcc76cc, 0x804394] as const;
/** The aurora's curtains, top to tail: leaf light, sky light, purple, pink, gold light (x11 adds the gold curtain). */
const AURORA = [
  { hi: 0xd7f073, base: 0x74c763, tail: 0x99d4ff },
  { hi: 0xf5b0e4, base: 0xcc76cc, tail: 0x5584e0 },
  { hi: 0xfff58c, base: 0xfac832, tail: 0xf5b0e4 },
] as const;
const CREAM = 0xfffae6;
const WHITE = 0xffffff;

/**
 * The halo, typed by hand: o dark gold outline, y gold, w light gold. 12 x 5 texels, open in the middle.
 * The front half (rows 3 to 4) is drawn in front of the knight's head, the back half behind it.
 */
const HALO = ['...oooooo...', '.ooywwwwyoo.', 'oyw......wyo', '.ooyyyyyyoo.', '...oooooo...'];
const HALO_COL: Record<string, number> = { o: 0xd97d21, y: 0xfac832, w: 0xfff58c };
/** The halo's back rows (drawn behind the knight) and front rows (before him), each the full size with the rest empty. */
const HALO_BACK = HALO.map((r, i) => (i >= 3 ? r : '.'.repeat(r.length)));
const HALO_FRONT = HALO.map((r, i) => (i >= 3 ? '.'.repeat(r.length) : r));
/** The rows with column `x` marked 'g' (the glint) where it is not empty; the same array for the same inputs. */
const GLINTS = new Map<string, readonly string[]>();
function withGlint(rows: readonly string[], x: number): readonly string[] {
  const key = `${rows === HALO_BACK ? 'b' : 'f'}${x}`;
  let out = GLINTS.get(key);
  if (out === undefined) {
    out = rows.map((r) => (r[x] !== undefined && r[x] !== '.' ? `${r.slice(0, x)}g${r.slice(x + 1)}` : r));
    GLINTS.set(key, out);
  }
  return out;
}

/**
 * Constellations, in a unit box (x right, y down): a sword and a bomb with its fuse, the game's own signs.
 * Each is a list of stars and the lines between them (index pairs), drawn in the order given.
 */
const FIGURES: { pts: [number, number][]; lines: [number, number][] }[] = [
  {
    // The sword: the tip at the top, the blade, the guard, the grip, the pommel.
    pts: [[0.5, 0], [0.5, 0.55], [0.2, 0.6], [0.8, 0.6], [0.5, 0.85], [0.5, 1]],
    lines: [[0, 1], [2, 3], [1, 4], [4, 5]],
  },
  {
    // The bomb: a ring of five stars and a fuse with a spark at its end.
    pts: [[0.35, 0.35], [0.7, 0.4], [0.8, 0.75], [0.5, 1], [0.15, 0.75], [0.85, 0.1], [1, 0]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [1, 5], [5, 6]],
  },
];

type Spark = { on: boolean; x: number; y: number; vx: number; vy: number; age: number; life: number; col: number };
type Ring = { on: boolean; x: number; y: number; age: number; life: number; r1: number; look: 'rainbow' | 'goldViolet' | 'white' };
type Comet = { on: boolean; x: number; y: number; vx: number; vy: number; age: number; life: number };
type Star = { img: Phaser.GameObjects.Image; on: boolean; x: number; y: number; vx: number; vy: number; age: number; life: number; spin: number; angle: number };

const SPARKS = 72;
const RINGS = 4;
const COMETS = 4;
const STARS = 36;

/** The x10+ words (UNREAL!, MYTHIC!, LEGEND!), from the ladder's words in shared.ts. */
const MYTHIC_WORDS = Object.entries(COMBO_WORDS).filter(([n]) => Number(n) >= MYTHIC_FROM).map(([, w]) => w);
/** Box texts for the x10+ words: the scene's word style with a clear fill and stroke, drawn once, by scene. */
const wordBoxes = new WeakMap<GameScene, Map<string, Phaser.GameObjects.Text>>();

/**
 * The scene's combo word box for an x10+ word: a text with the word's own style but a clear fill (the letters are
 * drawn by drawWord), made once and kept. hudFlight points gs.comboWord at it for these rungs, so the x10 frame does
 * not redraw and upload the big word (perf, REVIEW-9). Made in idle time after the first frame (warm), else here.
 */
export function mythicWordBox(gs: GameScene, word: string): Phaser.GameObjects.Text {
  let m = wordBoxes.get(gs);
  if (m === undefined) wordBoxes.set(gs, (m = new Map()));
  let t = m.get(word);
  if (t === undefined || !t.active) {
    const main = gs.comboWordMain;
    t = gs.add
      .text(0, 0, word, { fontFamily: String(main.style.fontFamily), fontSize: String(main.style.fontSize), fontStyle: String(main.style.fontStyle), color: 'rgba(0,0,0,0)', stroke: 'rgba(0,0,0,0)', strokeThickness: 10 })
      .setOrigin(main.originX, main.originY)
      .setDepth(main.depth)
      .setVisible(false);
    m.set(word, t);
  }
  return t;
}

export class Mythic {
  readonly gs: GameScene;
  private gSky: Phaser.GameObjects.Graphics;
  private gRing: Phaser.GameObjects.Graphics;
  private gGlow: Phaser.GameObjects.Graphics;
  private gAura: Phaser.GameObjects.Graphics;
  private gHalo: Phaser.GameObjects.Graphics;
  /** The letters of each x10+ word, one Text per letter, drawn once with its glyph (white, tinted per frame). */
  private letterSets = new Map<string, Phaser.GameObjects.Text[]>();
  /** Frames left of the warm-up draw (warm): every first-use texture and batch drawn once, invisibly, at the aim. */
  private warmFrames = 0;
  /** Letter centres from the word's centre, in unscaled text pixels, for the word now shown. */
  private letterX: number[] = [];
  private letterWord = '';
  private letterSize = '';
  private measure: CanvasRenderingContext2D | null = null;
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private comets: Comet[] = [];
  private stars: Star[] = [];
  private seed = 11;
  private clock = 0;
  /** The highest rung reached in this combo (0 when below x10). */
  private level = 0;
  /** Eased strengths, 0 to 1: the aura on the knight and the sky effects. */
  private aura = 0;
  private sky = 0;
  /** Clocks (s) of the rungs: x10 starts the aurora's sweep, x11 the constellations, x12 the comets; the last beat. */
  private at10 = -1e9;
  private at11 = -1e9;
  private at12 = -1e9;
  private beatAt = -1e9;
  private sparkTimer = 0;
  private cometTimer = 0;
  private wasDrawing = false;

  constructor(gs: GameScene) {
    this.gs = gs;
    this.gSky = gs.add.graphics().setDepth(DEPTH.sky);
    this.gRing = gs.add.graphics().setDepth(DEPTH.ring);
    this.gGlow = gs.add.graphics().setDepth(DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD);
    this.gAura = gs.add.graphics().setDepth(DEPTH.aura);
    this.gHalo = gs.add.graphics().setDepth(DEPTH.halo);
    for (let i = 0; i < SPARKS; i++) this.sparks.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, col: WHITE });
    for (let i = 0; i < RINGS; i++) this.rings.push({ on: false, x: 0, y: 0, age: 0, life: 1, r1: 1, look: 'rainbow' });
    for (let i = 0; i < COMETS; i++) this.comets.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1 });
    gs.bus.on('comboStep', (e) => this.onStep(e.combo));
    gs.bus.on('comboBroken', (e) => this.onBreak(e.combo));
    // The words' boxes and letter texts, made in idle time, one word per slot, then one invisible warm-up frame:
    // new texts, their uploads, and the GPU's first batch with that many textures in the x10 frame made it a 62 to
    // 138 ms long task at 6x (perf5, REVIEW-9).
    this.warm();
    gs.bus.on('phaseChanged', (e) => {
      if (e.to === 'flight' || e.to === 'angle' || e.to === 'result') this.reset(e.to !== 'flight');
    });
  }

  private get reduced(): boolean {
    return this.gs.fx.reducedMotion;
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** The knight in world metres, or null out of flight. */
  private knight(): { x: number; y: number } | null {
    const p = this.gs.phase;
    if (p.kind !== 'flight' && p.kind !== 'landed') return null;
    return p.runner.position();
  }

  private combo(): number {
    const p = this.gs.phase;
    return p.kind === 'flight' ? p.runner.state.combo : 0;
  }

  private reset(all: boolean): void {
    this.level = 0;
    this.aura = 0;
    this.sky = 0;
    this.at10 = this.at11 = this.at12 = this.beatAt = -1e9;
    for (const s of this.sparks) s.on = false;
    for (const c of this.comets) c.on = false;
    if (all) {
      for (const r of this.rings) r.on = false;
      for (const s of this.stars) {
        s.on = false;
        s.img.setVisible(false);
      }
    }
  }

  // ------------------------------------------------------------ the beats
  private onStep(combo: number): void {
    if (combo < MYTHIC_FROM) return;
    const gs = this.gs;
    const k = this.knight();
    if (k === null) return;
    const first = combo > this.level;
    this.beatAt = this.clock;
    if (combo >= 13 || !first) {
      // Past LEGEND: each blast is a smaller echo of the peak.
      this.ring(k.x, k.y, 14, 0.6, 'goldViolet');
      this.burst(k.x, k.y, 14, 7);
      gs.sfxMap.play('legendEcho', { combo });
      this.level = Math.max(this.level, combo);
      return;
    }
    this.level = combo;
    if (combo === 10) {
      this.at10 = this.clock;
      gs.fx.slowTo(0.3, 500);
      this.ring(k.x, k.y, 22, 0.9, 'rainbow');
      this.burst(k.x, k.y, 24, 10);
      gs.fx.shake(0.12);
      gs.sfxMap.play('transcend');
    } else if (combo === 11) {
      this.at11 = this.clock;
      gs.fx.slowTo(0.32, 550);
      this.ring(k.x, k.y, 26, 1.0, 'goldViolet');
      this.ring(k.x, k.y, 15, 0.75, 'white');
      this.burst(k.x, k.y, 30, 11);
      gs.fx.shake(0.14);
      gs.sfxMap.play('mythic');
    } else {
      this.at12 = this.clock;
      gs.fx.slowTo(0.28, 700);
      this.ring(k.x, k.y, 30, 1.1, 'rainbow');
      this.ring(k.x, k.y, 20, 0.95, 'goldViolet');
      this.burst(k.x, k.y, 40, 13);
      gs.fx.shake(0.16);
      gs.sfxMap.play('legend');
    }
  }

  /** The break from x10 or more: the aura pops into a shower of stars, with a comic "aww". */
  private onBreak(was: number): void {
    if (was < MYTHIC_FROM) return;
    const k = this.knight();
    this.level = 0;
    this.aura = 0;
    if (k === null) return;
    const n = fewer(Math.min(STARS, 22 + (was - MYTHIC_FROM) * 5));
    // The stars carry most of his speed, so the shower bursts around him instead of being left off screen behind.
    const p = this.gs.phase;
    const cvx = p.kind === 'flight' ? p.runner.state.vx * 0.8 : 0;
    const cvy = p.kind === 'flight' ? Math.max(0, p.runner.state.vy) * 0.5 : 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.4;
      const s = 7 + 6 * this.rand();
      this.star(k.x, k.y + 1, Math.cos(a) * s + cvx, Math.sin(a) * s + 6 + cvy);
    }
    this.burst(k.x, k.y, 36, 12);
    this.ring(k.x, k.y, 10, 0.5, 'rainbow');
    this.gs.sfxMap.play('aww');
  }

  private ring(x: number, y: number, r1: number, life: number, look: Ring['look']): void {
    const r = this.rings.find((q) => !q.on) ?? this.rings.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    Object.assign(r, { on: true, x, y, age: 0, life, r1, look });
  }

  /** Rainbow sparks thrown out from a world point (m/s), from the spark pool. */
  private burst(x: number, y: number, n0: number, speed: number): void {
    const n = fewer(n0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.5;
      const s = speed * (0.5 + 0.6 * this.rand());
      this.spark(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.6 + 0.3 * this.rand(), RAINBOW[i % RAINBOW.length] ?? WHITE);
    }
  }

  private spark(x: number, y: number, vx: number, vy: number, life: number, col: number): void {
    const s = this.sparks.find((q) => !q.on) ?? this.sparks.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    Object.assign(s, { on: true, x, y, vx, vy, age: 0, life, col });
  }

  private star(x: number, y: number, vx: number, vy: number): void {
    let s = this.stars.find((q) => !q.on);
    if (s === undefined) {
      if (this.stars.length >= STARS || !this.gs.textures.exists(UI_TEXTURE)) return;
      const img = this.gs.add.image(0, 0, UI_TEXTURE, UI_SHEET.anims.star?.frames[0] ?? '').setDepth(DEPTH.shower).setVisible(false);
      s = { img, on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, spin: 0, angle: 0 };
      this.stars.push(s);
    }
    Object.assign(s, { on: true, x, y, vx, vy, age: 0, life: 1.1 + 0.4 * this.rand(), spin: (this.rand() - 0.5) * 540, angle: 0 });
  }

  // ------------------------------------------------------------ per frame
  update(dt: number): void {
    this.clock += dt;
    if (this.warmFrames > 0) {
      this.drawWarm();
      return;
    }
    const combo = this.combo();
    if (combo < MYTHIC_FROM && this.level > 0 && this.gs.phase.kind !== 'flight') this.level = 0;
    const on = combo >= MYTHIC_FROM;
    // The aura eases in over about 0.2 s; the break pops it at once (onBreak). The sky eases out over about 0.6 s.
    this.aura = on ? Math.min(1, this.aura + dt * 5) : 0;
    this.sky = on ? Math.min(1, this.sky + dt * 2.5) : Math.max(0, this.sky - dt * 1.6);
    const busy = on || this.sky > 0 || this.rings.some((r) => r.on) || this.sparks.some((s) => s.on) || this.stars.some((s) => s.on) || this.comets.some((c) => c.on);
    if (busy || this.wasDrawing) {
      this.gSky.clear();
      this.gRing.clear();
      this.gGlow.clear();
      this.gAura.clear();
      this.gHalo.clear();
    }
    this.wasDrawing = busy;
    if (busy) {
      if (this.sky > 0) this.drawSky(dt, combo);
      this.drawRings(dt);
      if (on) this.drawAura(dt, combo);
      this.drawSparks(dt);
      this.drawStars(dt);
    }
    this.drawWord();
  }

  /** World metres to screen pixels, with the shake. */
  private sx(x: number): number {
    return this.gs.camera.sx(x) + this.gs.shake.x;
  }

  private sy(y: number): number {
    return this.gs.camera.sy(y) + this.gs.shake.y;
  }

  /** The aurora, the constellations, and the comets: behind the far backdrop, so they show only in the sky. */
  private drawSky(dt: number, combo: number): void {
    const g = this.gSky;
    const gs = this.gs;
    const W = gs.scale.width;
    const H = gs.scale.height;
    const T = Math.max(1, gs.worldT());
    const t = this.reduced ? 0 : this.clock;
    // The sweep: at x10 the curtains unroll from left to right in 0.9 s; each later rung sends a bright band across.
    const sweep = this.reduced ? 1 : Math.min(1, (this.clock - this.at10) / 0.9);
    const shineAt = this.reduced ? -1 : (this.clock - Math.max(this.at11, this.at12)) / 0.8;
    const cw = 3 * T;
    const curtains = this.at11 > 0 ? 3 : 2;
    const a0 = 0.6 * this.sky;
    for (let k = 0; k < curtains; k++) {
      const c = AURORA[k] ?? AURORA[0];
      const top = H * (0.1 + 0.07 * k);
      for (let x = 0; x < W + cw; x += cw) {
        const u = x / W;
        if (u > sweep * 1.15) break;
        // The leading edge of the sweep is brighter, and so is the band of a later rung's shine.
        const lead = sweep < 1 ? Math.max(0, 1 - Math.abs(u - sweep) / 0.12) : 0;
        const shine = shineAt >= 0 && shineAt < 1 ? Math.max(0, 1 - Math.abs(u - shineAt * 1.2) / 0.1) : 0;
        const edge = Math.min(1, (sweep * 1.15 - u) / 0.15);
        const a = Math.min(0.8, a0 * edge + 0.35 * (lead + shine) * this.sky);
        const yc = top + Math.sin(u * Math.PI * 2.6 + t * 0.5 + k * 2.1) * H * 0.045 + Math.sin(u * 17 + t * 0.9 + k) * H * 0.012;
        const len = H * (0.09 + 0.035 * Math.sin(u * 23 + t * 0.7 + k * 1.7)) * (1 - 0.25 * k);
        const y0 = Math.round(yc / T) * T;
        const xr = Math.round(x / T) * T;
        g.fillStyle(c.hi, a).fillRect(xr, y0, cw, 2 * T);
        g.fillStyle(c.base, a * 0.8).fillRect(xr, y0 + 2 * T, cw, Math.round((len * 0.55) / T) * T);
        g.fillStyle(c.tail, a * 0.45).fillRect(xr, y0 + 2 * T + Math.round((len * 0.55) / T) * T, cw, Math.round((len * 0.45) / T) * T);
      }
    }
    if (this.at11 > 0 && combo >= 11) this.drawConstellations(T, W, H);
    if (this.at12 > 0 && combo >= 12) this.drawComets(dt, T, W, H);
    else for (const c of this.comets) c.on = false;
  }

  /** Two figures draw themselves across the sky in 1.2 s, star by star and line by line, and then twinkle. */
  private drawConstellations(T: number, W: number, H: number): void {
    const g = this.gSky;
    const age = this.reduced ? 99 : this.clock - this.at11;
    const size = Math.max(40 * T, Math.min(W * 0.2, H * 0.22));
    const places: [number, number][] = [[W * 0.14, H * 0.24], [W * 0.86 - size, H * 0.22]];
    FIGURES.forEach((f, fi) => {
      const [ox, oy] = places[fi] ?? [0, 0];
      const p = (i: number): [number, number] => {
        const q = f.pts[i] ?? [0, 0];
        return [ox + q[0] * size, oy + q[1] * size];
      };
      const a = 0.85 * this.sky;
      // Lines: each takes 0.2 s, one after another; dots one texel big every two texels.
      f.lines.forEach(([i, j], li) => {
        const k = Math.max(0, Math.min(1, (age - 0.15 - li * 0.17) / 0.2));
        if (k <= 0) return;
        const [x0, y0] = p(i);
        const [x1, y1] = p(j);
        const len = Math.hypot(x1 - x0, y1 - y0);
        const n = Math.floor((len * k) / (2 * T));
        for (let d = 0; d <= n; d++) {
          const s = (d * 2 * T) / Math.max(1, len);
          // A sky-blue shadow texel under each white dot, so the line reads on a pale day sky too.
          const dx = Math.round((x0 + (x1 - x0) * s) / T) * T;
          const dy = Math.round((y0 + (y1 - y0) * s) / T) * T;
          g.fillStyle(0x77aee6, a * 0.8).fillRect(dx, dy + T, T, T);
          g.fillStyle(WHITE, a).fillRect(dx, dy, T, T);
        }
      });
      // Stars: a 3-texel cross with a white heart; each lights as its first line reaches it, and twinkles.
      f.pts.forEach((_, i) => {
        if (age < 0.1 + i * 0.12) return;
        const [x, y] = p(i);
        const tw = this.reduced ? 1 : 0.65 + 0.35 * Math.sin(this.clock * 5 + i * 1.9 + fi);
        const xr = Math.round(x / T) * T;
        const yr = Math.round(y / T) * T;
        // A gold cross with a dark gold edge and a white heart, 5 texels across.
        g.fillStyle(0xd97d21, a).fillRect(xr - 2 * T, yr - T, 5 * T, 3 * T).fillRect(xr - T, yr - 2 * T, 3 * T, 5 * T);
        g.fillStyle(0xfac832, a * tw).fillRect(xr - 2 * T, yr, 5 * T, T).fillRect(xr, yr - 2 * T, T, 5 * T);
        g.fillStyle(WHITE, a).fillRect(xr, yr, T, T);
        // The fuse's last star is its spark: longer arms.
        if (fi === 1 && i === f.pts.length - 1) g.fillStyle(0xfa5119, a * tw).fillRect(xr - 3 * T, yr, T, T).fillRect(xr + 3 * T, yr, T, T).fillRect(xr, yr - 3 * T, T, T).fillRect(xr, yr + 3 * T, T, T);
      });
    });
  }

  /** Comets cross the far sky from upper right to lower left, one about each second, a head and a fading tail. */
  private drawComets(dt: number, T: number, W: number, H: number): void {
    const g = this.gSky;
    if (!this.reduced) {
      this.cometTimer -= dt;
      if (this.cometTimer <= 0) {
        this.cometTimer = 0.7 + 0.6 * this.rand();
        const c = this.comets.find((q) => !q.on);
        if (c !== undefined) {
          const sp = W * (0.55 + 0.3 * this.rand());
          Object.assign(c, { on: true, x: W * (0.45 + 0.6 * this.rand()), y: -4 * T, vx: -sp * 0.8, vy: sp * 0.45, age: 0, life: 1.4 });
        }
      }
    }
    const a0 = this.sky;
    for (const c of this.comets) {
      if (!c.on) continue;
      c.age += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.age >= c.life || c.y > H * 0.5) {
        c.on = false;
        continue;
      }
      const fade = Math.min(1, (c.life - c.age) / 0.3) * a0;
      const sp = Math.hypot(c.vx, c.vy);
      const ux = c.vx / sp;
      const uy = c.vy / sp;
      // The tail: 12 squares back along the path, cream to sky to purple, thinning out.
      for (let i = 12; i >= 1; i--) {
        const col = i < 4 ? CREAM : i < 8 ? 0x99d4ff : 0xcc76cc;
        g.fillStyle(col, fade * (1 - i / 13) * 0.8).fillRect(Math.round((c.x - ux * i * 1.6 * T) / T) * T, Math.round((c.y - uy * i * 1.6 * T) / T) * T, T, T);
      }
      const hx = Math.round(c.x / T) * T;
      const hy = Math.round(c.y / T) * T;
      g.fillStyle(0xfff58c, fade).fillRect(hx - T, hy - T, 3 * T, 3 * T);
      g.fillStyle(WHITE, fade).fillRect(hx, hy, T, T);
    }
  }

  /** The shockwaves: stepped pixel rings left in the world at the blast, coloured by angle. */
  private drawRings(dt: number): void {
    const g = this.gRing;
    const gs = this.gs;
    const c = gs.camera;
    const T = Math.max(1, gs.worldT());
    const spin = this.reduced ? 0 : this.clock * 0.6;
    for (const r of this.rings) {
      if (!r.on) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.on = false;
        continue;
      }
      const k = r.age / r.life;
      const e = 1 - (1 - k) ** 3;
      const rad = (1 + (r.r1 - 1) * e) * c.scale;
      const cx = this.sx(r.x);
      const cy = this.sy(r.y);
      // Review 5 (far throws turned to noise): the rings are thinner and fainter, so the knight leads the frame.
      const a = (1 - k * k) * 0.7;
      const thick = k < 0.35 ? 2 : 1;
      const n = Math.max(16, Math.min(280, Math.round((2 * Math.PI * rad) / (T * 1.5))));
      for (let i = 0; i < n; i++) {
        const u = i / n;
        const ang = u * Math.PI * 2;
        const col =
          r.look === 'white' ? (i % 2 === 0 ? WHITE : CREAM) :
          r.look === 'goldViolet' ? (GOLD_VIOLET[Math.floor(u * 16) % GOLD_VIOLET.length] ?? WHITE) :
          (RAINBOW[Math.floor(((u + spin) % 1) * RAINBOW.length * 2) % RAINBOW.length] ?? WHITE);
        const x = Math.round((cx + Math.cos(ang) * rad) / T) * T;
        const y = Math.round((cy + Math.sin(ang) * rad) / T) * T;
        g.fillStyle(col, a).fillRect(x, y, T * thick, T * thick);
      }
      // A white-hot inner edge for the first third, so the front of the wave reads on any sky.
      if (k < 0.2) {
        const ri = rad - thick * T;
        for (let i = 0; i < n; i += 2) {
          const ang = (i / n) * Math.PI * 2;
          g.fillStyle(WHITE, a * 0.8).fillRect(Math.round((cx + Math.cos(ang) * ri) / T) * T, Math.round((cy + Math.sin(ang) * ri) / T) * T, T, T);
        }
      }
    }
  }

  /** The aura: a white-hot glow, an orbit of rainbow pixels that breathes, sparkles off his path; the halo at x12. */
  private drawAura(dt: number, combo: number): void {
    const gs = this.gs;
    const k = this.knight();
    if (k === null || !gs.sKnight.visible) return;
    const T = Math.max(1, gs.worldT());
    const kx = this.sx(k.x);
    const ky = this.sy(k.y);
    const lvl = combo >= 12 ? 2 : combo >= 11 ? 1 : 0;
    const t = this.reduced ? 0 : this.clock;
    const grow = this.aura;
    // A swell for 0.4 s after each beat.
    const beat = this.reduced ? 0 : Math.max(0, 1 - (this.clock - this.beatAt) / 0.4);
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    // The glow, additive: white heart, sky ring, and an outer ring that cycles through the rainbow.
    const outer = RAINBOW[Math.floor(t * 4) % RAINBOW.length] ?? WHITE;
    // On a portrait screen the flight zoom is wider, so the aura is 1.4 times larger to read at that size.
    const big = gs.scale.width < gs.scale.height ? 1.4 : 1;
    const base = (11 + 3 * lvl) * T * grow * big * (1 + 0.25 * beat);
    const gg = this.gGlow;
    // Half the haze of before (review 7, R7-4: the far frames washed white and the knight was hard to see).
    gg.fillStyle(outer, 0.05 + 0.02 * pulse).fillCircle(kx, ky, base * 1.9);
    gg.fillStyle(0x99d4ff, 0.07 + 0.025 * pulse).fillCircle(kx, ky, base * 1.4);
    gg.fillStyle(WHITE, 0.1 + 0.04 * pulse + 0.12 * beat).fillCircle(kx, ky, base);
    // The aura ring: a stepped pixel ring two texels thick, coloured by angle through the rainbow and turning, that
    // breathes in three lobes; a white inner edge; and short flame tongues out of it that flicker.
    const g = this.gAura;
    const R = (15 + 3 * lvl) * T * grow * big * (1 + 0.2 * beat);
    const n = Math.max(24, Math.round((2 * Math.PI * R) / (1.4 * T)));
    const turn = t * 0.35;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const ang = u * Math.PI * 2;
      const r = R + Math.sin(ang * 3 + t * 4) * 1.2 * T;
      const col = RAINBOW[Math.floor((((u + turn) % 1) + 1) % 1 * RAINBOW.length)] ?? WHITE;
      const cx = Math.cos(ang);
      const cy = Math.sin(ang) * 0.9;
      g.fillStyle(col, 0.95).fillRect(Math.round((kx + cx * r) / T) * T, Math.round((ky + cy * r) / T) * T, 2 * T, 2 * T);
      if (i % 2 === 0) g.fillStyle(WHITE, 0.9).fillRect(Math.round((kx + cx * (r - T)) / T) * T, Math.round((ky + cy * (r - T)) / T) * T, T, T);
      // Tongues: every fourth step, 1 to 4 texels long, flickering on their own beat.
      if (i % 4 === 0) {
        const len = 1 + Math.round((0.5 + 0.5 * Math.sin(t * 11 + i * 1.7)) * (2 + lvl));
        for (let d = 1; d <= len; d++)
          g.fillStyle(d === len ? WHITE : col, 0.9 - d * 0.12).fillRect(Math.round((kx + cx * (r + (1 + d) * T)) / T) * T, Math.round((ky + cy * (r + (1 + d) * T)) / T) * T, T, T);
      }
    }
    // From x11: a second, dashed ring of gold and violet turning the other way.
    if (lvl >= 1) {
      const R2 = R + 6 * T;
      const n2 = Math.round((2 * Math.PI * R2) / (2 * T));
      for (let i = 0; i < n2; i++) {
        if (i % 4 === 3) continue;
        const ang = (i / n2) * Math.PI * 2 - t * 0.9;
        const col = GOLD_VIOLET[Math.floor(i / 4) % GOLD_VIOLET.length] ?? WHITE;
        g.fillStyle(col, 0.85).fillRect(Math.round((kx + Math.cos(ang) * R2) / T) * T, Math.round((ky + Math.sin(ang) * R2 * 0.9) / T) * T, T, T);
      }
    }
    // The trail: sparks left in the world along his path, more at the higher rungs.
    if (!this.reduced) {
      this.sparkTimer -= dt;
      while (this.sparkTimer <= 0) {
        this.sparkTimer += lvl === 2 ? 0.018 : lvl === 1 ? 0.024 : 0.032;
        const j = 1.3 + 0.3 * lvl;
        this.spark(k.x + (this.rand() - 0.5) * j, k.y + (this.rand() - 0.5) * j, 0, -0.8, 0.55 + 0.35 * this.rand(), RAINBOW[Math.floor(this.rand() * RAINBOW.length)] ?? WHITE);
      }
    }
    if (lvl === 2) this.drawHalo(kx, ky, T, t);
  }

  /** The halo over his head (the crown under it is Celebrate's): back half behind the knight, front half before him. */
  private drawHalo(kx: number, ky: number, T: number, t: number): void {
    const bob = Math.round(Math.sin(t * 3)) * T * 0.5;
    const hx = Math.round((kx - 6 * T) / T) * T;
    const hy = Math.round((ky - 21 * T + bob) / T) * T;
    const glint = this.reduced ? -1 : Math.floor(t * 8) % 16;
    // Baked stamps (stamps.ts), one per glint place: a glint runs around the ring, marked 'g' in a copy of the rows.
    for (const [rows, g, part] of [[HALO_BACK, this.gHalo, 'b'], [HALO_FRONT, this.gAura, 'f']] as const) {
      this.gs.stamps.draw(g, glint < 0 ? rows : withGlint(rows, glint), `halo${part}:${glint}`, (ch) => (ch === 'g' ? WHITE : (HALO_COL[ch] ?? WHITE)), hx, hy, T);
    }
    this.gGlow.fillStyle(0xfff58c, 0.18).fillEllipse(kx, hy + 2.5 * T, 18 * T, 8 * T);
  }

  /** Sparks: a plus of one colour with a light heart, shrinking to a dot, fixed in the world. */
  private drawSparks(dt: number): void {
    const g = this.gAura;
    const T = Math.max(1, this.gs.worldT());
    for (const s of this.sparks) {
      if (!s.on) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.on = false;
        continue;
      }
      const damp = Math.exp(-2.4 * dt);
      s.vx *= damp;
      s.vy *= damp;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const k = s.age / s.life;
      const x = Math.round(this.sx(s.x) / T) * T;
      const y = Math.round(this.sy(s.y) / T) * T;
      const a = k > 0.6 ? (1 - k) / 0.4 : 1;
      if (k < 0.45) g.fillStyle(s.col, a).fillRect(x - T, y, 3 * T, T).fillRect(x, y - T, T, 3 * T);
      g.fillStyle(k < 0.45 ? WHITE : s.col, a).fillRect(x, y, T, T);
    }
  }

  /** The break's stars: thrown out, spinning, falling, fading; the style sheet's star at the world texel. */
  private drawStars(dt: number): void {
    const T = this.gs.worldT();
    for (const s of this.stars) {
      if (!s.on) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.on = false;
        s.img.setVisible(false);
        continue;
      }
      const damp = Math.exp(-1.2 * dt);
      s.vx *= damp;
      s.vy = s.vy * damp - 14 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += (this.reduced ? 0 : s.spin) * dt;
      const k = s.age / s.life;
      s.img
        .setVisible(true)
        .setPosition(this.sx(s.x), this.sy(s.y))
        .setScale(T / UPSCALE)
        .setAngle(s.angle)
        .setAlpha(k > 0.7 ? (1 - k) / 0.3 : 1);
    }
  }

  /**
   * The words UNREAL!, MYTHIC!, LEGEND!: one Text per letter on the scene's word (hudFlight.ts places and sizes it and
   * hides its own fill for these words). The letters drop in one after another with a small bounce, then ride a slow
   * wave; each letter cycles through the rainbow. Reduced motion: still letters in fixed rainbow colours.
   */
  private drawWord(): void {
    const gs = this.gs;
    const w = gs.comboWord;
    const show = w.visible && w.alpha > 0.01 && gs.comboWordCombo >= MYTHIC_FROM;
    if (!show) {
      if (this.warmFrames === 0) for (const set of this.letterSets.values()) for (const l of set) l.setVisible(false);
      return;
    }
    const text = w.text;
    const letters = this.lettersFor(text, String(w.style.fontSize));
    for (const [word, set] of this.letterSets) if (word !== text) for (const l of set) l.setVisible(false);
    // The letters use the word's own font size (it follows the screen's unit), so they match its box exactly.
    const size = String(w.style.fontSize);
    if (text !== this.letterWord || size !== this.letterSize) this.layout(text, size);
    const age = (gs.time.now - gs.comboWordAt) / 1000;
    const sc = w.scaleX;
    const H = gs.hudT();
    const cy = w.y + (w.height * sc) / 2;
    const step = this.reduced ? 0 : Math.floor(age * 12);
    [...text].forEach((_, i) => {
      const l = letters[i];
      if (l === undefined) return;
      // Drop in: letter i lands 35 ms after the one before, from 10 HUD texels up, with an overshoot of a texel.
      let dy = 0;
      if (!this.reduced) {
        const k = Math.max(0, Math.min(1, (age - i * 0.035) / 0.22));
        const land = k < 1 ? -10 * (1 - k) * (1 - k) + Math.sin(k * Math.PI) * 1.5 : 0;
        dy = (land + Math.sin(age * 7 - i * 0.8) * 1.2 * Math.min(1, age / 0.4)) * H;
      }
      const col = RAINBOW[(i + step) % RAINBOW.length] ?? WHITE;
      // The glyph is drawn white once; the rainbow is a tint (white times the colour is the colour, the ink stroke stays
      // ink). Redrawing each letter at every colour step was 84 text redraws and uploads a second at x10 (perf5).
      l.setTint(col)
        .setVisible(true)
        .setScale(sc)
        .setAlpha(w.alpha)
        .setPosition(w.x + (this.letterX[i] ?? 0) * sc, cy + dy);
    });
  }

  /** The word's letters, one Text per letter with its glyph drawn once (white), made on first use or in warm(). */
  private lettersFor(word: string, size: string): Phaser.GameObjects.Text[] {
    let set = this.letterSets.get(word);
    if (set !== undefined && set[0]?.style.fontSize !== size) {
      for (const l of set) l.destroy();
      set = undefined;
    }
    if (set === undefined) {
      set = [...word].map((ch) =>
        this.gs.add.text(0, 0, ch, { fontFamily: '"Pixelify Sans", monospace', fontSize: size, fontStyle: '700', color: '#ffffff', stroke: '#1b192e', strokeThickness: 10 }).setOrigin(0.5, 0.5).setDepth(DEPTH.letters).setVisible(false)
      );
      this.letterSets.set(word, set);
    }
    return set;
  }

  /**
   * In idle time after the first frame, one job per slot: each x10+ word's box (mythicWordBox) and its letters, then
   * a two-frame warm-up at the aim in which the letters, the boxes and the effect layers draw once at almost no alpha
   * (invisible), so the GPU uploads them and sets up that batch before the first x10, not in it.
   */
  private warm(): void {
    const jobs: (() => void)[] = [];
    for (const w of MYTHIC_WORDS) {
      jobs.push(() => {
        mythicWordBox(this.gs, w);
        this.lettersFor(w, String(this.gs.comboWordMain.style.fontSize));
      });
    }
    jobs.push(() => {
      if (this.gs.phase.kind === 'angle' || this.gs.phase.kind === 'lock' || this.gs.phase.kind === 'power') this.warmFrames = 2;
    });
    const next = (): void => {
      if (!this.gs.sys.isActive() || this.gs.comboWordMain === undefined) return;
      jobs.shift()?.();
      if (jobs.length > 0) idle(next, 4000);
    };
    idle(next, 4000);
  }

  /** One warm-up frame: everything the x10 frame draws first, on screen at alpha 0.01 (invisible), then hidden. */
  private drawWarm(): void {
    this.warmFrames--;
    const on = this.warmFrames > 0;
    const W = this.gs.scale.width;
    const H = this.gs.scale.height;
    let i = 0;
    for (const set of this.letterSets.values())
      for (const l of set) l.setVisible(on).setAlpha(0.01).setTint(RAINBOW[i % RAINBOW.length] ?? WHITE).setPosition(W * 0.3 + (i++ % 7) * 12, H * 0.3);
    const boxes = wordBoxes.get(this.gs);
    if (boxes !== undefined) for (const b of boxes.values()) b.setVisible(on).setAlpha(0.01).setPosition(W / 2, H * 0.2);
    for (const g of [this.gSky, this.gRing, this.gGlow, this.gAura, this.gHalo]) {
      g.clear();
      if (on) g.fillStyle(WHITE, 0.01).fillCircle(W / 2, H / 2, 4).fillRect(W / 2, H / 2, 2, 2);
    }
    if (!on) for (const b of boxes?.values() ?? []) b.setAlpha(1);
  }

  /** Letter centres from the word's centre, measured with the word's own font. */
  private layout(text: string, size: string): void {
    this.letterWord = text;
    this.letterSize = size;
    if (this.measure === null) this.measure = document.createElement('canvas').getContext('2d');
    const m = this.measure;
    if (m === null) {
      this.letterX = [...text].map((_, i) => (i - (text.length - 1) / 2) * 30);
      return;
    }
    m.font = `700 ${size} "Pixelify Sans", monospace`;
    const full = m.measureText(text).width;
    this.letterX = [...text].map((_, i) => {
      const a = m.measureText(text.slice(0, i)).width;
      const b = m.measureText(text.slice(0, i + 1)).width;
      return (a + b) / 2 - full / 2;
    });
  }
}

/** DEV: sets the running throw's combo to n now, as if a blast did it, or as if the ground broke it when n is lower. */
export function forceCombo(gs: GameScene, n: number): boolean {
  const p = gs.phase;
  if (p.kind !== 'flight') return false;
  const s = p.runner.state;
  if (n < s.combo) {
    // Down: the combo breaks, as a ground touch would.
    const was = gs.busCombo;
    s.combo = n;
    s.fever = false;
    gs.busCombo = n;
    if (was >= 2) gs.bus.emit('comboBroken', { combo: was });
    return true;
  }
  s.combo = n;
  if (n >= FEVER.fromCombo && !s.fever) {
    s.fever = true;
    s.feverSaves = FEVER.saves;
  }
  gs.busCombo = n;
  gs.bus.emit('comboStep', { combo: n, fever: s.fever });
  return true;
}
