import { RIDE_NAME } from './creatureRides';
import { idle } from './day';
import type { RideKind } from '../../shared/sim/rides';
import * as Phaser from 'phaser';
import { LAUNCH } from '../../shared/sim/tuning';
import { BEYOND_TIER } from '../../shared/sim/zones';
import { UPSCALE } from '../gba/art';
import { MAX_FRAME_SECONDS, THROWS_PER_DAY } from '../tuning';
import type { GameScene } from './GameScene';
import { installResult } from './result';
import { installTransitions } from './transitions';
import { UI_SHEET, UI_TEXTURE, loadUiTexture } from './uiArt';
import { specialBanner } from './zoneSpecials';
import { themeBanner } from './heroes';
import { readRecord } from '../dayStore';
import { Mythic, MYTHIC_FROM } from './mythic';
import { fewer, quality } from '../quality';
import { gaugeFit, laneAlpha, laneDepth, laneTop, lessonHolds, stackClaim } from './hudStack';
import { group1 } from '../../shared/format';

/**
 * The world's answer to good moments, drawn around the action and never
 * over it: records passed in flight (an earlier flag, today's best, the
 * all-time record), the stop of a throw that set one, the first mark of a
 * day, and the combo ladder's rungs. It listens to the scene bus and reads
 * the scene's public state; it owns its own sprites, pooled.
 *
 * Calm motion: no camera moves, no full-screen flash, eased time scale only
 * through the scene's Fx slow motion, and everything off or reduced with
 * reduced motion. Effects sit behind the knight (depth 1.2) and the bombs
 * (0.6); only banners and the crown on his helmet are in front.
 */

/** Depths: sky effects behind the far backdrop, world effects behind the bombs, banners in the HUD band. */
const DEPTH = { sky: -9.3, world: 0.5, after: 1.17, crown: 1.21, readout: 4.05, ribbon: 1.16, banner: 4.35 } as const;
/** The most pooled sprites alive at once: a record chain in fever stays under this. */
const POOL = 220;
/** Idle pooled sprites kept between throws; a big chain's extra sprites go at the next aim (no growth over throws). */
const POOL_KEEP = 16;

/** fx and ui play animations; digits shows one fixed glyph frame (its key in `anim`). */
type Sheet = 'fx' | 'ui' | 'digits';
type Part = {
  img: Phaser.GameObjects.Image;
  on: boolean;
  /** World metres (y up) or screen device pixels (y down). */
  world: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Gravity: m/s² in the world (down), px/s² on screen (down). */
  g: number;
  drag: number;
  age: number;
  life: number;
  sheet: Sheet;
  anim: string;
  loop: boolean;
  /** Animation speed multiplier. */
  rate: number;
  scale: number;
  /** Fade over the last share of life. */
  fade: number;
  spin: number;
  angle: number;
  delay: number;
  /** A fixed frame index of a ui animation, or -1 to play it by age. */
  frame: number;
};

/** A pixel ring; `follow` rings stay centred on the knight (the combo rungs), the others stay where they started. */
type Ring = { x: number; y: number; age: number; life: number; r0: number; r1: number; col: number; light: number; follow: boolean };

type Banner = {
  ribbon: Phaser.GameObjects.Image[];
  text: Phaser.GameObjects.Text;
  sub: Phaser.GameObjects.Text;
  age: number;
  life: number;
  look: string;
  word: string;
  subText: string;
  y: number;
  /** The ribbon's centre on screen now (px): in the big-word lane (hudStack.ts laneTop), eased; -1 before it shows. */
  at: number;
  /** The ribbon's centre x now (px), eased: moved right of the altitude gauge on a narrow phone; -1 before it shows. */
  cx: number;
  /** When it first showed (scene ms): its place in the one-word lane (hudStack.ts laneAlpha); -1 before. */
  born: number;
  /** Texel size of the ribbon in device pixels. */
  t: number;
  full: boolean;
  /** The text's fill: gold with a sweeping shine, or a flat colour. */
  shine: boolean;
  fill: string;
  stroke: string;
  /** A record ribbon (NEW BEST!, NEW RECORD!, BEYOND!): it holds the big-word lane to its end (hudStack.ts, REVIEW-14 #3). */
  record: boolean;
  /** The theme's ribbon: under the tutorial's bomb lesson it waits and shows after it (REVIEW-15 #3). */
  waits: boolean;
};

/** Ramp colours from art/gba/style.ts, by name. */
const C = {
  ink: 0x1b192e,
  cream: 0xfffae6,
  white: 0xffffff,
  gold: 0xfac832,
  goldLight: 0xfff58c,
  goldDark: 0xd97d21,
  fire: 0xfa5119,
  fireLight: 0xffb726,
  red: 0xeb493b,
  blue: 0x5584e0,
  blueLight: 0x99d4ff,
  purple: 0xcc76cc,
  purpleLight: 0xf5b0e4,
  sky: 0xafe3fa,
} as const;

/** Each combo rung's colours: ring, ring light, and the sky wash. */
function rungColours(combo: number): { ring: number; light: number; wash: number } {
  if (combo >= 12) return { ring: C.purple, light: C.goldLight, wash: C.purple };
  if (combo >= 8) return { ring: C.blue, light: C.white, wash: C.blueLight };
  if (combo >= 5) return { ring: C.fire, light: C.fireLight, wash: C.fireLight };
  if (combo >= 4) return { ring: C.goldDark, light: C.goldLight, wash: C.goldLight };
  if (combo >= 3) return { ring: C.gold, light: C.goldLight, wash: C.goldLight };
  return { ring: C.cream, light: C.white, wash: C.sky };
}

const CONFETTI = ['conf-red', 'conf-gold', 'conf-blue', 'conf-green', 'conf-pink', 'conf-sky'];
const FIREWORKS = ['firework-gold', 'firework-red', 'firework-blue'];
/** The stardust wake over the rim (edgeFinale): how long it spills (s), a mote per step (s), and the one spawn spec it reuses. */
const WAKE_LIFE = 1.8;
const WAKE_STEP = 0.06;
const WAKE: Partial<Part> & { sheet: Sheet; anim: string } = { sheet: 'fx', anim: 'sparkle', x: 0, y: 0, vx: 0, vy: 0, g: -1.2, drag: 1.6, life: 1.1, loop: true, rate: 0.9, fade: 0.6 };
/** Seconds a banner takes to fold away. */
const BANNER_OUT = 0.22;

export class Celebrate {
  readonly gs: GameScene;
  private parts: Part[] = [];
  private rings: Ring[] = [];
  private banners: Banner[] = [];
  /** The creature rides already named by a banner this session. */
  private readonly ridesNamed = new Set<string>();
  private gWorld: Phaser.GameObjects.Graphics;
  private gSky: Phaser.GameObjects.Graphics;
  private crown: Phaser.GameObjects.Image;
  private after: Phaser.GameObjects.Image[] = [];
  private orbit: Phaser.GameObjects.Image[] = [];
  private seed = 7;
  /** Presentation clock in seconds: advances with frames, holds while the dev hook pauses. */
  clock = 0;
  /** This throw: passed the best (gold readout, crown), the record, flags already celebrated. */
  private ahead = false;
  private crowned = false;
  private lastSparkle = 0;
  private rained = 0;
  /** Opacity of the coins, confetti, sparks, fireworks and rings: 1, or 0.5 from x10. */
  private dim = 1;
  private wash: { col: number; at: number; amp: number } = { col: C.sky, at: -1e9, amp: 0 };
  /** The stop of a throw that set a best or record: when, and which. */
  private stopParty: { at: number; record: boolean } | null = null;
  private fireworkQueue: { at: number; x: number; y: number; anim: string }[] = [];
  /** Over the rim (edgeFinale): stardust spills off the knight until this clock time, a mote each WAKE_STEP s. */
  private wakeUntil = -1;
  private wakeNext = 0;
  /** The record held before today's first throw (for "new record" claims), or null on a first day. */
  readonly recordBefore: { distance: number; day: string } | null;

  constructor(gs: GameScene) {
    this.gs = gs;
    loadUiTexture(gs);
    this.gWorld = gs.add.graphics().setDepth(DEPTH.world);
    this.gSky = gs.add.graphics().setDepth(DEPTH.sky);
    this.crown = gs.add.image(0, 0, '__DEFAULT').setVisible(false).setDepth(DEPTH.crown);
    for (let i = 0; i < 3; i++) this.after.push(gs.add.image(0, 0, '__DEFAULT').setVisible(false).setDepth(DEPTH.after - i * 0.001));
    this.recordBefore = recordBeforeToday(gs.field.day);
    gs.bus.on('recordPassed', (e) => this.onRecord(e.kind, e.distance));
    gs.bus.on('throwEnded', (e) => this.onThrowEnded(e));
    gs.bus.on('comboStep', (e) => this.onCombo(e.combo, e.fever));
    gs.bus.on('comboBroken', (e) => this.breakCombo(e.combo));
    gs.bus.on('flagPassed', (e) => this.onFlag(e.index, e.kind));
    // The dragon ride (dragonRide.ts): its banner, in the ride's moment.
    gs.bus.on('sim', (e) => {
      // Lower than the other ribbons: clear of the readout's combo dots (the zone title waits while it shows).
      // A red dragon of Red Dragon Day says its own word (heroes.ts: RED DRAGON!), so no second ribbon over it.
      if (e.type === 'dragonBoard' && !(gs.runner()?.state.events.some((h) => h.type === 'hero' && h.tick === e.tick) ?? false)) this.banner(gs.field.twist === 'redDragon' ? 'FIRE RIDE!' : 'DRAGON RIDE!', 'gold', { life: 1.8, urgent: true, scale: 1.4, y: 0.32 });
      // The special bombs' own blast looks are specialFx.ts's.
      // Not under the tutorial's bomb lesson: its own ring is the one ring then (REVIEW-15 #3).
      if (e.type === 'towerRing' && !lessonHolds()) {
        // The tower's ring rolls out over the bombs it sets off.
        for (let i = 0; i < 3; i++) this.ring(e.x, e.y, 2 + i * 2, 14 + i * 8, 0.6 + i * 0.15, C.goldDark, C.goldLight);
      }
      // A zone special's name, the first time it acts this session (zoneSpecials.ts).
      const sw = specialBanner(gs, e);
      if (sw !== null) this.banner(sw, 'gold', { life: 1.6, urgent: true, scale: 1.3, y: 0.32 });
      // The day's theme name and rule, the first time the theme acts this session (heroes.ts).
      const th = themeBanner(gs, e);
      if (th !== null) {
        const show = (): void => {
          if (gs.phase.kind === 'flight') this.banner(th.word, 'gold', { sub: th.sub, life: 1.9, scale: 1.2, y: 0.32, waits: true });
        };
        if (th.delay > 0) gs.time.delayedCall(th.delay, show);
        else show();
      }
      // A creature ride's name, the first time each ride starts this session (creatureRides.ts).
      if (e.type === 'creatureRide' && !this.ridesNamed.has(e.kind)) {
        this.ridesNamed.add(e.kind);
        const name = RIDE_NAME[e.kind as RideKind] as string | undefined;
        if (name !== undefined) this.banner(name, 'gold', { life: 1.6, urgent: true, scale: 1.3, y: 0.32 });
      }
    });
    gs.bus.on('zoneEntered', (e) => {
      if (e.zone === BEYOND_TIER) this.edgeFinale();
    });
    gs.bus.on('phaseChanged', (e) => {
      if (e.to === 'flight') this.resetThrow();
      if (e.to === 'angle' || e.to === 'result') this.endThrow();
    });
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private get reduced(): boolean {
    return this.gs.fx.reducedMotion;
  }

  // ------------------------------------------------------------ pool
  private spawn(p: Partial<Part> & { sheet: Sheet; anim: string }): Part | null {
    let part = this.parts.find((q) => !q.on);
    if (part === undefined) {
      if (this.parts.length >= POOL) return null;
      const img = this.gs.add.image(0, 0, '__DEFAULT').setVisible(false);
      part = { img, on: false, world: true, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, age: 0, life: 1, sheet: 'fx', anim: '', loop: false, rate: 1, scale: 1, fade: 0.3, spin: 0, angle: 0, delay: 0, frame: -1 };
      this.parts.push(part);
    }
    Object.assign(part, { world: true, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, age: 0, life: 1, loop: false, rate: 1, scale: 1, fade: 0.3, spin: 0, angle: 0, delay: 0, frame: -1 }, p, { on: true });
    part.img.setDepth(p.world === false ? DEPTH.banner - 0.1 : DEPTH.world).setAngle(0);
    return part;
  }

  /** Destroys idle pooled sprites beyond POOL_KEEP; live parts finish on their own. */
  private trimPool(): void {
    let idle = 0;
    this.parts = this.parts.filter((p) => {
      if (p.on || ++idle <= POOL_KEEP) return true;
      p.img.destroy();
      return false;
    });
  }

  /** The frame key of a part at its age. */
  private frameOf(p: Part): { tex: string; key: string } {
    const tick = p.age * 60 * p.rate;
    if (p.sheet === 'fx') return { tex: this.gs.art.texture('fx'), key: this.gs.art.frame('fx', p.anim, tick, p.loop) };
    if (p.sheet === 'digits') return { tex: this.gs.art.texture('digits'), key: p.anim };
    const a = UI_SHEET.anims[p.anim];
    if (a === undefined) throw new Error(`no ui animation ${p.anim}`);
    const total = a.holds.reduce((s, h) => s + h, 0);
    let t = p.loop ? Math.floor(tick) % total : Math.min(Math.floor(tick), total - 1);
    let key = a.frames[a.frames.length - 1] ?? '';
    for (let i = 0; i < a.holds.length; i++) {
      const h = a.holds[i] ?? 1;
      if (t < h) {
        key = a.frames[i] ?? key;
        break;
      }
      t -= h;
    }
    return { tex: UI_TEXTURE, key };
  }

  private uiReady(): boolean {
    return this.gs.textures.exists(UI_TEXTURE);
  }

  // ------------------------------------------------------------ helpers in world terms
  private knight(): { x: number; y: number } | null {
    const p = this.gs.phase;
    if (p.kind !== 'flight' && p.kind !== 'landed') return null;
    return p.runner.position();
  }

  /** Sparks flying out from a world point: n sparkles, speed in m/s. */
  private sparks(x: number, y: number, n0: number, speed: number, up = 0, carry = { vx: 0, vy: 0 }): void {
    const n = fewer(n0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.6;
      const s = speed * (0.6 + 0.5 * this.rand());
      this.spawn({ sheet: 'fx', anim: 'sparkle', x, y, vx: Math.cos(a) * s + carry.vx, vy: Math.sin(a) * s + up + carry.vy, g: 9, drag: 2.2, life: 0.55 + 0.25 * this.rand(), loop: true, rate: 1.4, fade: 0.5 });
    }
  }

  private coins(x: number, y: number, n0: number, speed: number, carry = { vx: 0, vy: 0 }): void {
    const n = fewer(n0);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.15 + 0.7 * this.rand());
      const s = speed * (0.6 + 0.6 * this.rand());
      this.spawn({ sheet: 'fx', anim: 'coin', x, y, vx: Math.cos(a) * s + carry.vx, vy: Math.sin(a) * s + carry.vy, g: 30, drag: 0.6, life: 1.2 + 0.5 * this.rand(), loop: true, rate: 0.8 + 0.6 * this.rand(), fade: 0.3 });
    }
  }

  /** Confetti flakes from a world point, thrown up and fluttering down. */
  private confetti(x: number, y: number, n0: number, speed: number, carry = { vx: 0, vy: 0 }): void {
    if (!this.uiReady()) return;
    const n = fewer(n0);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.1 + 0.8 * this.rand());
      const s = speed * (0.5 + 0.7 * this.rand());
      this.spawn({ sheet: 'ui', anim: CONFETTI[i % CONFETTI.length] ?? 'conf-red', x, y, vx: Math.cos(a) * s + carry.vx, vy: Math.sin(a) * s + carry.vy, g: 7, drag: 2.6, life: 1.4 + 0.8 * this.rand(), loop: true, rate: 0.7 + this.rand(), fade: 0.35, spin: (this.rand() - 0.5) * 400 });
    }
  }

  /** A pixel ring: squares of one texel on the circle, a light inner ring one texel in. */
  private ring(x: number, y: number, r0: number, r1: number, life: number, col: number, light: number, follow = false): void {
    this.rings.push({ x, y, age: 0, life, r0, r1, col, light, follow });
  }

  /** A firework high in the sky behind the knight: screen shares (0..1), at the world texel, behind the far backdrop. */
  private firework(fx: number, fy: number, anim: string): void {
    if (!this.uiReady()) return;
    const W = this.gs.scale.width;
    const H = this.gs.scale.height;
    const p = this.spawn({ sheet: 'ui', anim, world: false, x: fx * W, y: fy * H, life: 56 / 60, fade: 0.15 });
    p?.img.setDepth(DEPTH.sky);
  }

  // ------------------------------------------------------------ banners
  /**
   * A ribbon banner. Banners share one slot (40% down, clear of the readout,
   * the "to beat" line, the zone name at 30%, and the combo word at 46%) and
   * show one at a time; `urgent` sends the one showing out at once. The
   * full-width combo bands have their own lane behind the scene's combo word.
   */
  private banner(word: string, look: string, opts: { sub?: string; full?: boolean; life?: number; urgent?: boolean; fill?: string; scale?: number; y?: number; record?: boolean; waits?: boolean } = {}): void {
    if (!this.uiReady()) return;
    const full = opts.full === true;
    const record = opts.record === true;
    // The tutorial's bomb lesson owns the moment (REVIEW-15 #3): an urgent name (a set piece, a ride) that comes during
    // it is not shown at all, since it would be late after the lesson. The theme's ribbon waits in the queue instead.
    if (opts.urgent === true && !record && lessonHolds()) return;
    const lane = this.banners.filter((b) => b.full === full);
    // The record celebration wins (REVIEW-14 #3): an urgent word never cuts a record ribbon short; it waits its turn.
    // A record ribbon sends every other ribbon out and goes first in the queue.
    if (opts.urgent === true) for (const b of lane) if (record || !b.record) b.age = Math.max(b.age, b.life - BANNER_OUT);
    const gs = this.gs;
    const ribbon = [0, 1, 2].map((i) => gs.add.image(0, 0, UI_TEXTURE, UI_SHEET.anims[`ribbon-${look}`]?.frames[i] ?? '').setDepth(full ? DEPTH.ribbon : DEPTH.banner).setOrigin(0, 0.5).setVisible(false));
    const fill = opts.fill ?? '#fff58c';
    const text = this.bannerText(word, fill, false);
    const sub = this.bannerText(opts.sub ?? '', '#fffae6', true);
    const b: Banner = { ribbon, text, sub, age: 0, life: opts.life ?? 1.5, look, word, subText: opts.sub ?? '', y: opts.y ?? (full ? 0.46 : 0.4), at: -1, cx: -1, born: -1, t: opts.scale ?? 1, full, shine: !full, fill, stroke: '#1b192e', record, waits: opts.waits === true };
    this.banners.push(b);
    // A record ribbon goes ahead of the words still waiting (never shown), behind the ones folding out now: those finish
    // their short fold first, or they would hold still on screen behind it.
    if (record) {
      this.banners.splice(this.banners.indexOf(b), 1);
      const i = this.banners.findIndex((o) => o.full === full && !o.record && o.born < 0);
      this.banners.splice(i < 0 ? this.banners.length : i, 0, b);
    }
  }

  /**
   * Banner words drawn once and kept (hidden) for the next time: a new Phaser text measures the font, draws a canvas and
   * uploads it, 22 to 28 ms at 6x in the frame a ride or a record began (perf5). Keyed by size, fill and word.
   */
  private readonly texts = new Map<string, Phaser.GameObjects.Text>();
  private readonly textsInUse = new Set<Phaser.GameObjects.Text>();
  private bannersWarm = false;

  private bannerText(word: string, fill: string, sub: boolean): Phaser.GameObjects.Text {
    const key = `${sub ? 's' : 'w'}|${fill}|${word}`;
    const have = this.texts.get(key);
    if (have !== undefined && !this.textsInUse.has(have) && have.active) {
      this.textsInUse.add(have);
      // A banner folded mid-shine left its gradient: back to the plain fill (one redraw, rare).
      if (have.style.color !== fill) have.setFill(fill);
      return have.setVisible(false).setAlpha(1).setScale(1).setAngle(0);
    }
    const t = sub
      ? this.gs.add.text(0, 0, word, { fontFamily: '"Pixelify Sans", monospace', fontStyle: '700', fontSize: '48px', color: fill, stroke: '#1b192e', strokeThickness: 7 }).setOrigin(0.5, 0)
      : this.gs.add.text(0, 0, word, { fontFamily: '"Pixelify Sans", monospace', fontStyle: '700', fontSize: '64px', color: fill, stroke: '#1b192e', strokeThickness: 12 }).setOrigin(0.5, 0.5).setPadding(4, 4, 4, 4);
    t.setDepth(DEPTH.banner + 0.01).setVisible(false);
    if (have === undefined) this.texts.set(key, t);
    this.textsInUse.add(t);
    return t;
  }

  /** A banner's text goes back to the cache (hidden), or away if another copy holds its place there. */
  private releaseText(t: Phaser.GameObjects.Text): void {
    this.textsInUse.delete(t);
    if ([...this.texts.values()].includes(t)) t.setVisible(false);
    else t.destroy();
  }

  /**
   * Draws the banners a throw can show in idle time, one per idle slot, after the first frame: the dragon ride, the
   * rides of today's creatures, and the records. The zone titles are drawn by the HUD, not here.
   */
  warmBanners(): void {
    const gs = this.gs;
    const kinds = new Set((gs.field.creatures ?? []).map((c) => c.kind as string));
    const words = [gs.field.twist === 'redDragon' ? 'FIRE RIDE!' : 'DRAGON RIDE!', 'NEW BEST!', 'BEAT YOUR BEST!', 'NEW RECORD!', ...Object.entries(RIDE_NAME).filter(([k]) => kinds.has(k)).map(([, w]) => w)];
    const jobs: (() => void)[] = [() => this.releaseText(this.bannerText('', '#fffae6', true)), ...words.map((w) => () => this.releaseText(this.bannerText(w, '#fff58c', false)))];
    const next = (): void => {
      const job = jobs.shift();
      if (job === undefined || !this.uiReady()) return;
      job();
      idle(next);
    };
    idle(next);
  }

  /** A ribbon banner (not a full one) is on screen now: the zone title waits under it (hudFlight drawBanner). */
  ribbonOn(): boolean {
    return this.banners.some((b) => !b.full && b.age < b.life);
  }

  /** Folds every banner away now (the stop's ticket comes alone). */
  clearBanners(): void {
    for (const b of this.banners) b.age = Math.max(b.age, b.life - BANNER_OUT);
  }

  private drawBanners(dt: number): void {
    const gs = this.gs;
    const W = gs.scale.width;
    const H = gs.scale.height;
    const hud = gs.hudT();
    const active = new Set<Banner>();
    for (const full of [false, true]) {
      const first = this.banners.find((b) => b.full === full);
      if (first !== undefined) active.add(first);
    }
    const hold = lessonHolds();
    this.banners = this.banners.filter((b) => {
      if (!active.has(b)) return true;
      // Under the tutorial's bomb lesson the theme's ribbon waits unseen (REVIEW-15 #3): one already open starts again
      // from its unfurl once the lesson ends. Any other ribbon runs on hidden (the lane hides it): it would come late.
      if (hold && b.waits && b.age < b.life - BANNER_OUT) {
        b.born = -1;
        b.age = 0;
        for (const r of b.ribbon) r.setVisible(false);
        b.text.setVisible(false);
        b.sub.setVisible(false);
        return true;
      }
      b.age += dt;
      if (b.age >= b.life) {
        for (const r of b.ribbon) r.destroy();
        this.releaseText(b.text);
        this.releaseText(b.sub);
        return false;
      }
      // One whole HUD texel per art pixel, smaller only if the word would not fit inside the screen.
      let T = hud * b.t;
      const th = 11 * T;
      b.text.setScale(th / Math.max(1, b.text.height - 8));
      let midW = b.full ? (W - 2 * 6 * T) / T - 28 : b.text.displayWidth / T + 10;
      if (!b.full && (midW + 28) * T > W - 16 * hud) {
        T = Math.max(hud * 0.5, (W - 16 * hud) / (midW + 28));
        b.text.setScale((11 * T) / Math.max(1, b.text.height - 8));
        midW = b.text.displayWidth / T + 10;
      }
      // In: the ribbon unfurls from the middle (280 ms, ease out). Out: it folds back (BANNER_OUT, ease in). Reduced: a fade.
      const tin = Math.min(1, b.age / 0.28);
      const tout = Math.max(0, (b.age - (b.life - BANNER_OUT)) / BANNER_OUT);
      // It opens from a quarter width, so the word fits it from the first frame (REVIEW-12 #3: an empty ribbon showed at
      // the first BOOST and at NEW BEST while the word waited for the ribbon to open).
      const open = this.reduced ? 1 : 0.25 + 0.75 * (1 - (1 - tin) ** 3) * (1 - tout * tout);
      let alpha = this.reduced ? Math.min(1, b.age / 0.15, (b.life - b.age) / 0.2) : Math.min(1, b.age / 0.08) * (1 - tout);
      // A ribbon is a big word: one at a time in the lane under the readout (hudStack.ts; REVIEW-11 #6), the newest
      // wins. A full band sits behind the combo word by design and is not in the lane.
      if (b.born < 0) b.born = gs.time.now;
      const lane = b.full ? 1 : laneAlpha(gs, b.record ? 'record' : 'ribbon', b.born);
      // A box reads longer than a word at the same alpha: an older ribbon and its word drop twice as steeply, so the
      // pale gold box is gone in about 70 ms and never lingers round the new word (r11polish).
      alpha *= lane * lane;
      // An older ribbon folds under the newer big word (hudStack.ts laneDepth): never a pale box over the new word.
      const depth = laneDepth(DEPTH.banner, lane);
      let cx = W / 2;
      let span = (midW + 28) * T;
      let half = Math.max(b.ribbon[0]?.displayHeight ?? 0, 18 * T) / 2;
      // The sub-line sits 9 texels under the ribbon's centre and is 8 to 9 tall: its whole box is claimed.
      const subH = b.subText !== '' ? 19 * T : 0;
      let want = b.full ? H * b.y : laneTop(gs, half + Math.max(half, subH), span, cx) + half;
      // On a narrow phone (under 375 CSS px) a ribbon at the altitude gauge's height keeps clear of the gauge and its
      // number: it moves right, and narrows only if it still does not fit (p320: DRAGON RIDE! hid the altitude).
      const gb = gs.gaugeBox;
      if (!b.full && gb !== null && gs.canvasRect().width < 375 && want - half < gb.b && want + half > gb.t) {
        const lim = gb.r + 2 * hud;
        const room = W - 4 * hud - lim;
        if (cx - span / 2 < lim && room > 0) {
          if (span > room) {
            const T0 = T;
            T = Math.max(hud * 0.5, room / (midW + 28));
            b.text.setScale((11 * T) / Math.max(1, b.text.height - 8));
            midW = b.text.displayWidth / T + 10;
            span = (midW + 28) * T;
            half *= T / T0;
            want = laneTop(gs, half + Math.max(half, subH), span, cx) + half;
          }
          cx = Math.max(cx, lim + span / 2);
        }
      }
      // Sideways eased too (the gauge comes and goes in flight): never a jump.
      b.cx = b.full || b.cx < 0 ? cx : b.cx + (cx - b.cx) * Math.min(1, dt * 8);
      cx = b.cx;
      // Down at once (never on a word), back up eased (calm motion).
      b.at = b.at < 0 ? want : Math.max(want, b.at + (want - b.at) * Math.min(1, dt * 8));
      const y = b.at;
      if (!b.full) stackClaim(gs, { l: cx - span / 2, r: cx + span / 2, t: y - half, b: y + Math.max(half, subH) });
      const mid = midW * open * T;
      const left = cx - mid / 2 - 14 * T;
      const [l, m, r] = b.ribbon;
      const s = T / UPSCALE;
      l?.setVisible(true).setScale(s).setPosition(left, y).setAlpha(alpha);
      m?.setVisible(mid > 0.5).setScale(mid / (4 * UPSCALE), s).setPosition(left + 14 * T, y).setAlpha(alpha);
      r?.setVisible(true).setScale(s).setPosition(left + 14 * T + mid, y).setAlpha(alpha);
      if (b.full) return true;
      for (const p of b.ribbon) p.setDepth(depth);
      b.text.setDepth(depth + 0.01);
      b.sub.setDepth(depth + 0.01);
      // The word and its ribbon show, open and fold in the same frames: the word squeezes with the ribbon's width, at
      // the ribbon's alpha (never a ribbon with no word, REVIEW-12 #3; never a pale word on full gold, REVIEW-11 #8).
      const ta = alpha;
      const sw = b.text.scaleY;
      b.text.setVisible(true).setScale(sw * open, sw).setPosition(cx, y - 1.5 * T).setAlpha(ta);
      // The gold shine: a light band sweeps across the letters once, after it opens.
      const sh = (b.age - 0.3) / 0.45;
      if (b.shine && sh > -0.2 && sh < 1.2) {
        const grad = b.text.context.createLinearGradient(0, 0, b.text.width, b.text.height * 0.6);
        const at = Math.max(0, Math.min(1, sh));
        grad.addColorStop(0, b.fill);
        grad.addColorStop(Math.max(0, at - 0.12), b.fill);
        grad.addColorStop(at, '#ffffff');
        grad.addColorStop(Math.min(1, at + 0.12), b.fill);
        grad.addColorStop(1, b.fill);
        b.text.setFill(grad);
      } else if (b.shine && sh >= 1.2 && b.text.style.color !== b.fill) b.text.setFill(b.fill);
      // The sub-line under the ribbon; it gives way to the scene's combo word, which uses the band below.
      // An older ribbon's sub-line goes at once when a newer word takes the lane (first1: "A cannon in every zone" read
      // as a pale line between CANNON! and its hint while the ribbon folded away).
      if (b.subText !== '') {
        // The sub-line is wider than the ribbon: it narrows to clear the altitude gauge (judge1: "Low gravity: slow,
        // high arcs" over the gauge's top).
        const ss = (8 * T) / Math.max(1, b.sub.height - 8);
        const sy = y + 9 * T;
        const k = gaugeFit(gs, b.sub, sy - 5 * T, sy + 5 * T, b.sub.width * ss);
        b.sub.setVisible(b.record || !(gs.comboWord.visible && gs.comboWord.alpha > 0.05)).setScale(ss * k).setPosition(cx, sy).setAlpha(lane < 1 ? 0 : ta);
      }
      return true;
    });
  }

  // ------------------------------------------------------------ events
  private resetThrow(): void {
    this.trimPool();
    this.ahead = false;
    this.crowned = false;
    this.stopParty = null;
    this.wakeUntil = -1;
  }

  /** The return to the catapult: the crown goes, the parts finish on their own. */
  private endThrow(): void {
    this.trimPool();
    this.ahead = false;
    this.crowned = false;
    this.stopParty = null;
  }

  private onRecord(kind: 'best' | 'record', distance: number): void {
    const gs = this.gs;
    const flagX = LAUNCH.x + distance;
    const gy = gs.groundH(flagX);
    const k = this.knight();
    const ky = k?.y ?? gy + 3;
    if (kind === 'best') {
      this.ahead = true;
      this.crowned = true;
      // The biggest moment: a slow motion as he crosses the gold flag (eased by Fx; off with reduced motion), and the
      // camera eases him to the centre, close (follow.ts recordFocus).
      gs.fx.slowTo(0.4, 900);
      // Started early on the predicted crossing (GameScene); a late start still gets the full focus.
      if (gs.recordFocus === null || gs.time.now - gs.recordFocus.at > 600) gs.recordFocus = { at: gs.time.now, life: 1.6 };
      // The gold shockwave bursts round the knight (centred on screen), then a second ring; coins and confetti fly off him.
      const cx = k?.x ?? flagX;
      const carry = this.carry();
      this.ring(cx, ky, 1.5, 9, 0.6, C.goldDark, C.goldLight, true);
      this.ring(cx, ky, 1, 5.5, 0.45, C.gold, C.white, true);
      this.coins(cx, ky, 22, 22, carry);
      this.confetti(cx, ky, 26, 16, carry);
      this.sparks(k?.x ?? flagX, ky, 10, 12);
      // A big banner (up to about 80% of the width) under the readout, clear of the knight in the middle, held 1.8 s.
      this.banner('NEW BEST!', 'gold', { scale: 1.7, y: 0.27, life: 1.8, urgent: true, record: true });
      gs.sfxMap.play('newBest');
    } else {
      this.ahead = true;
      this.crowned = true;
      gs.fx.slowTo(0.35, 1000);
      gs.recordFocus = { at: gs.time.now, life: 2 };
      const cx = k?.x ?? flagX;
      const carry = this.carry();
      this.ring(cx, ky, 1.5, 12, 0.75, C.purple, C.goldLight, true);
      this.ring(cx, ky, 1, 7.5, 0.6, C.gold, C.white, true);
      this.coins(cx, ky, 28, 26, carry);
      this.confetti(cx, ky, 34, 18, carry);
      this.sparks(k?.x ?? flagX, ky, 14, 14);
      const now = k === null ? distance : k.x - LAUNCH.x;
      this.banner('NEW RECORD!', 'record', { sub: `old record ${group1(distance)} m`, life: 2.2, urgent: true, scale: 1.7, y: 0.27, record: true });
      void now;
      // Fireworks in the sky behind: five bursts over 1.5 s.
      const t0 = this.clock;
      [0, 0.15, 0.4, 0.6, 0.85, 1.05, 1.3, 1.5].forEach((d, i) => this.fireworkQueue.push({ at: t0 + d, x: i % 2 === 0 ? 0.1 + 0.18 * this.rand() : 0.72 + 0.18 * this.rand(), y: 0.12 + 0.12 * this.rand(), anim: FIREWORKS[i % 3] ?? 'firework-gold' }));
      this.pulseHud();
      gs.sfxMap.play('crown');
    }
  }

  /** Most of the knight's speed, so bursts off him travel with him instead of being left behind. */
  private carry(): { vx: number; vy: number } {
    const p = this.gs.phase;
    return p.kind === 'flight' ? { vx: p.runner.state.vx * 0.85, vy: p.runner.state.vy * 0.85 } : { vx: 0, vy: 0 };
  }

  /**
   * Over the rim of the world (the Beyond starts): the journey's finale. A big BEYOND! banner, a short slow motion, the
   * camera easing close on the knight, star-coloured fireworks in waves, a wake of stardust off him (not with reduced
   * motion), and its own sound (sfx beyond); then the Beyond carries on.
   */
  private edgeFinale(): void {
    const gs = this.gs;
    if (gs.demo !== null && !gs.demoFinale) return;
    const k = this.knight();
    gs.fx.slowTo(0.45, 1100);
    gs.recordFocus = { at: gs.time.now, life: 2 };
    gs.finaleAt = gs.time.now;
    this.banner('BEYOND!', 'blue', { sub: 'past the edge', life: 2.6, urgent: true, scale: 1.7, y: 0.27, fill: '#fffae6', record: true });
    if (k !== null) {
      const carry = this.carry();
      this.ring(k.x, k.y, 1.5, 12, 0.8, C.purple, C.goldLight, true);
      this.ring(k.x, k.y, 1, 8, 0.65, C.blue, C.white, true);
      this.sparks(k.x, k.y, 24, 14, 0, carry);
      this.confetti(k.x, k.y, 30, 16, carry);
    }
    // Fireworks in the Beyond's star colours (blue and gold), in two waves across the sky.
    const t0 = this.clock;
    [0, 0.2, 0.45, 0.7, 1, 1.25, 1.55, 1.85, 2.1].forEach((d, i) =>
      this.fireworkQueue.push({ at: t0 + d, x: i % 2 === 0 ? 0.08 + 0.25 * this.rand() : 0.67 + 0.25 * this.rand(), y: 0.08 + 0.16 * this.rand(), anim: i % 3 === 2 ? 'firework-gold' : 'firework-blue' })
    );
    if (!this.reduced) {
      this.wakeUntil = this.clock + WAKE_LIFE;
      this.wakeNext = this.clock;
    }
    this.pulseHud();
    gs.sfxMap.beyond();
  }

  /** The wake over the rim: one slow mote of stardust off the knight per WAKE_STEP, drifting up and falling behind him. */
  private stardust(): void {
    const p = this.gs.phase;
    if (this.clock >= this.wakeUntil || this.clock < this.wakeNext || p.kind !== 'flight') return;
    this.wakeNext = this.clock + WAKE_STEP;
    const s = p.runner.state;
    WAKE.x = s.x - 0.4 + 0.8 * this.rand();
    WAKE.y = s.y - 0.3 + 0.6 * this.rand();
    WAKE.vx = s.vx * 0.55;
    WAKE.vy = s.vy * 0.4 + 0.6 * this.rand();
    WAKE.scale = 0.7 + 0.5 * this.rand();
    this.spawn(WAKE);
  }

  /** The HUD's frames pulse gold once (the DOM buttons and chips). */
  private pulseHud(): void {
    const root = document.getElementById('hud');
    if (root === null) return;
    root.classList.remove('ui-gold-pulse');
    void root.offsetWidth;
    root.classList.add('ui-gold-pulse');
    setTimeout(() => root.classList.remove('ui-gold-pulse'), 900);
  }

  private onThrowEnded(e: { distance: number; practice: boolean; newBest: boolean; newRecord: boolean }): void {
    const gs = this.gs;
    if (gs.demo !== null) return;
    // A record counts only when there was one to beat from an earlier day.
    const realRecord = e.newRecord && this.recordBefore !== null && e.distance > this.recordBefore.distance;
    const k = this.knight();
    if (!e.practice && (e.newBest || realRecord)) {
      this.stopParty = { at: this.clock, record: realRecord };
      this.rained = 0;
      if (k !== null) {
        const gy = gs.groundH(k.x);
        // The new gold flag at his stop: a star pops at its top and dust at its foot.
        this.spawn({ sheet: 'fx', anim: 'star-burst', x: k.x, y: gy + 5.2, life: 16 / 60 });
        this.spawn({ sheet: 'fx', anim: 'dust', x: k.x - 0.6, y: gy + 0.4, vx: -1.5, life: 16 / 60 });
        this.spawn({ sheet: 'fx', anim: 'dust', x: k.x + 0.6, y: gy + 0.4, vx: 1.5, life: 16 / 60 });
        this.ring(k.x, gy + 2, 1, 7, 0.5, C.gold, C.goldLight);
      }
      return;
    }
    // The first scored throw of a day: a small flourish for the first mark.
    if (!e.practice && gs.distances.length === 1 && k !== null) {
      const gy = gs.groundH(k.x);
      this.spawn({ sheet: 'fx', anim: 'star-burst', x: k.x, y: gy + 4.8, life: 16 / 60 });
      this.sparks(k.x, gy + 4, 8, 8, 3);
      this.confetti(k.x, gy + 3, 12, 9);
      gs.sfxMap.play('starLine');
    }
  }

  /** An earlier flag passed (a throw of today, yesterday's best, or today's best in practice): sparks, a puff of confetti, a chime. */
  private onFlag(index: number, kind: 'throw' | 'best' | 'record' | 'yesterday'): void {
    const gs = this.gs;
    if (gs.demo !== null) return;
    // Today's best and the record get the big celebrations from recordPassed on a scored throw.
    if ((kind === 'best' || kind === 'record') && !gs.practice) return;
    const d = kind === 'yesterday' ? gs.yesterdayBest : kind === 'record' ? (gs.record?.distance ?? 0) : (gs.distances[index] ?? 0);
    if (d <= 0) return;
    const fx = LAUNCH.x + d;
    const gy = gs.groundH(fx);
    if (kind === 'best' && gs.practice) {
      // Practice past today's best: the new-best moment, smaller (practice never changes the score).
      const k = this.knight();
      const cx = k?.x ?? fx;
      const ky = k?.y ?? gy + 3;
      gs.fx.slowTo(0.6, 500);
      this.ring(cx, ky, 1.2, 6, 0.45, C.goldDark, C.goldLight, true);
      this.coins(cx, ky, 10, 16, this.carry());
      this.confetti(cx, ky, 12, 12, this.carry());
      this.banner('BEAT YOUR BEST!', 'gold', { scale: 1.15, y: 0.27, life: 1.4, urgent: true });
      gs.sfxMap.play('newBest');
      return;
    }
    const small = kind === 'yesterday';
    this.sparks(fx, gy + 3.5, small ? 5 : 8, 7, 2);
    this.confetti(fx, gy + 4, small ? 5 : 10, 8);
    this.spawn({ sheet: 'fx', anim: 'star-burst', x: fx, y: gy + 4, life: 16 / 60 });
    gs.sfxMap.play('star', { combo: 6 + Math.max(0, index) * 2 });
  }

  private onCombo(combo: number, fever: boolean): void {
    const k = this.knight();
    if (k === null) return;
    const gs = this.gs;
    const rung = rungColours(combo);
    // Each rung bigger than the last: ring, sparks, wash, and from x4 the afterimages.
    const n = Math.min(combo, 14);
    // From x10 the mythic beat (mythic.ts) leads: fewer coins and confetti, no firework; the rest show at half (dim).
    const top = combo >= MYTHIC_FROM;
    // Under the tutorial's bomb lesson its own ring is the one ring on him (REVIEW-15 #3).
    if (lessonHolds()) return;
    this.ring(k.x, k.y, 1.5, 3 + n * 0.9, 0.32 + n * 0.025, rung.ring, rung.light, true);
    if (combo >= 5) this.ring(k.x, k.y, 1, 2 + n * 0.6, 0.28 + n * 0.02, rung.light, C.white, true);
    // Sparks carry most of his speed, so they burst around him instead of being left behind.
    const p = gs.phase;
    const carry = p.kind === 'flight' ? { vx: p.runner.state.vx * 0.85, vy: p.runner.state.vy * 0.85 } : { vx: 0, vy: 0 };
    this.sparks(k.x, k.y, Math.min(44, 2 + 3 * n), 6 + n * 1.2, 0, carry);
    this.wash = { col: rung.wash, at: this.clock, amp: Math.min(0.24, 0.05 + 0.017 * n) };
    if (fever) {
      this.coins(k.x, k.y, Math.min(16, 4 + n) >> (top ? 1 : 0), 14, carry);
      this.confetti(k.x, k.y, Math.min(14, 2 + n) >> (top ? 1 : 0), 10, carry);
    }
    if (combo >= 6 && !top) this.firework(combo % 2 === 0 ? 0.1 + 0.18 * this.rand() : 0.72 + 0.18 * this.rand(), 0.12 + 0.12 * this.rand(), FIREWORKS[combo % 3] ?? 'firework-gold');
    // The big rungs flare the screen edges (hudFlight.ts) instead of a band across the middle.
    if (combo === 5 || combo === 8 || combo >= MYTHIC_FROM) gs.comboFlareAt = gs.time.now;
  }

  // ------------------------------------------------------------ per frame
  update(dt: number): void {
    if (!this.bannersWarm && this.uiReady()) {
      this.bannersWarm = true;
      this.warmBanners();
    }
    this.clock += dt;
    // From x10 the older effects ease down to half opacity in about 0.3 s, and back up when the combo ends.
    const p = this.gs.phase;
    const want = p.kind === 'flight' && p.runner.state.combo >= MYTHIC_FROM ? 0.5 : 1;
    this.dim += (want - this.dim) * Math.min(1, dt * 8);
    // Fireworks queued by a record.
    while (this.fireworkQueue.length > 0 && (this.fireworkQueue[0]?.at ?? Infinity) <= this.clock) {
      const f = this.fireworkQueue.shift();
      if (f !== undefined) this.firework(f.x, f.y, f.anim);
    }
    this.stardust();
    this.updateParts(dt);
    this.drawRings(dt);
    this.drawWash();
    this.drawBanners(dt);
    this.drawReadout(dt);
    this.drawCrown();
    this.drawAfterimages();
    this.drawOrbit();
    this.drawStop();
  }

  /** The combo breaks: the counter's own glyphs ("x", digits) come apart and tumble down, with a sad falling note. */
  private breakCombo(was: number): void {
    const gs = this.gs;
    const k = this.knight();
    if (k === null) return;
    const chars = String(gs.art.sheet('digits').points.chars ?? '');
    const text = `x${was}`;
    // The counter sits 24 texels right of the knight, level with his helmet (hudFlight drawCombo).
    const T = 1 / 8;
    let x = k.x + 24 * T - (text.length * 9 * T) / 2;
    [...text].forEach((ch, i) => {
      const key = gs.art.index('digits', 'large', chars.indexOf(ch));
      const part = this.spawn({ sheet: 'digits', anim: key, x, y: k.y - 2 * T, vx: (i - text.length / 2) * 2.5 + 1, vy: 4 + 3 * this.rand(), g: 40, life: 0.9, spin: (i % 2 === 0 ? -1 : 1) * (180 + 200 * this.rand()), fade: 0.4 });
      part?.img.setDepth(3.3);
      x += 9 * T;
    });
    // From x10 the break is mythic.ts's punchline, with its own "aww".
    if (was >= 3 && was < MYTHIC_FROM) gs.sfxMap.play('comboBreak');
  }

  private updateParts(dt: number): void {
    const gs = this.gs;
    const c = gs.camera;
    const Tw = gs.worldT();
    const Th = gs.hudT();
    for (const p of this.parts) {
      if (!p.on) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.on = false;
        p.img.setVisible(false);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      if (p.world) {
        p.vy -= p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        // Coins and confetti stop at the ground and lie there for the rest of their life.
        const gy = gs.groundH(p.x);
        if (p.y < gy + 0.15 && p.g > 0) {
          p.y = gy + 0.15;
          p.vy = 0;
          p.vx *= 0.8;
        }
      } else {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      p.angle += p.spin * dt;
      const f = p.frame >= 0 && p.sheet === 'ui' ? { tex: UI_TEXTURE, key: UI_SHEET.anims[p.anim]?.frames[p.frame] ?? '' } : this.frameOf(p);
      const sx = p.world ? c.sx(p.x) + gs.shake.x : p.x;
      const sy = p.world ? c.sy(p.y) + gs.shake.y : p.y;
      const k = p.age / p.life;
      const a = k > 1 - p.fade ? (1 - k) / p.fade : 1;
      // One pixel density: world parts at the world texel, screen parts at a whole multiple of the HUD texel.
      const T = p.world || p.img.depth === DEPTH.sky ? Tw : Th * Math.max(1, Math.round(p.scale));
      const up = p.sheet === 'ui' ? UPSCALE : gs.art.upscaleOf(p.sheet);
      p.img
        .setTexture(f.tex, f.key)
        .setVisible(true)
        .setPosition(sx, sy)
        .setScale(T / up)
        .setAngle(p.angle)
        // The combo's break glyphs keep full opacity; every other part steps back from x10.
        .setAlpha(p.sheet === 'digits' ? a : a * this.dim);
    }
  }

  private drawRings(dt: number): void {
    const g = this.gWorld;
    g.clear();
    const gs = this.gs;
    const c = gs.camera;
    const T = gs.worldT();
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      if (r.age >= r.life) return false;
      const kn = r.follow ? this.knight() : null;
      if (kn !== null) {
        r.x = kn.x;
        r.y = kn.y;
      }
      const k = r.age / r.life;
      const e = 1 - (1 - k) ** 3;
      const rad = (r.r0 + (r.r1 - r.r0) * e) * c.scale;
      const cx = c.sx(r.x) + gs.shake.x;
      const cy = c.sy(r.y) + gs.shake.y;
      const a = (1 - k * k) * this.dim;
      // Squares one texel big on the circle: a stepped, pixel ring; two texels thick at first, one at the end.
      const thick = k < 0.6 ? 3 : 2;
      const n = Math.max(12, Math.min(220, Math.round((2 * Math.PI * rad) / T)));
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2;
        const x = Math.round((cx + Math.cos(ang) * rad) / T) * T;
        const y = Math.round((cy + Math.sin(ang) * rad) / T) * T;
        g.fillStyle(r.col, a).fillRect(x, y, Math.ceil(T * thick), Math.ceil(T * thick));
        const xi = Math.round((cx + Math.cos(ang) * (rad - T * thick)) / T) * T;
        const yi = Math.round((cy + Math.sin(ang) * (rad - T * thick)) / T) * T;
        g.fillStyle(r.light, a).fillRect(xi, yi, Math.ceil(T), Math.ceil(T));
      }
      return true;
    });
  }

  /** The far backdrop's accent pulse: a soft wash of the rung's colour behind the world, eased out in 450 ms. */
  private drawWash(): void {
    const g = this.gSky;
    g.clear();
    if (this.reduced) return;
    const k = (this.clock - this.wash.at) / 0.45;
    if (k < 0 || k >= 1) return;
    const a = this.wash.amp * (1 - k) * (1 - k);
    g.fillStyle(this.wash.col, a).fillRect(0, 0, this.gs.scale.width, this.gs.scale.height);
  }

  /** While he is ahead of today's best: the readout in gold (the HUD's own setter) with a trailing sparkle. */
  private drawReadout(dt: number): void {
    const gs = this.gs;
    const p = gs.phase;
    const r = gs.readoutRect;
    const on = this.ahead && p.kind === 'flight';
    gs.setReadoutStyle(on ? 'gold' : null);
    if (!on || r === null || this.reduced) return;
    this.lastSparkle += dt;
    if (this.lastSparkle > 0.13) {
      this.lastSparkle = 0;
      const T = gs.hudT();
      this.spawn({ sheet: 'fx', anim: 'sparkle', world: false, x: r.x + r.w + 2 * T, y: r.y + r.h * (0.2 + 0.6 * this.rand()), vx: 30 * T * (0.5 + this.rand()), vy: -8 * T, life: 0.5, loop: true, rate: 1.5, fade: 0.6 });
      // A second glint runs along the top edge of the numerals.
      this.spawn({ sheet: 'fx', anim: 'sparkle', world: false, x: r.x + r.w * this.rand(), y: r.y + 2 * T, vy: -6 * T, life: 0.35, rate: 1.8, fade: 0.6 });
    }
  }

  /** The crown rides on his helmet for the rest of the throw; it hops on each ground contact. */
  private drawCrown(): void {
    const gs = this.gs;
    const k = this.knight();
    // A best crowns him for the throw; LEGEND (x12) crowns him while the combo lasts, under mythic.ts's halo.
    const p = gs.phase;
    const legend = p.kind === 'flight' && p.runner.state.combo >= 12;
    if (!(this.crowned || legend) || k === null || !this.uiReady()) {
      this.crown.setVisible(false);
      return;
    }
    const T = gs.worldT();
    const ca = (gs.time.now - gs.contactAt) / 1000;
    const hop = ca < 0.35 && !this.reduced ? Math.sin((ca / 0.35) * Math.PI) * 5 * gs.contactPower : 0;
    const bob = this.reduced ? 0 : Math.round(Math.sin(this.clock * 5)) * 0.5;
    const tilt = ca < 0.35 && !this.reduced ? Math.sin((ca / 0.35) * Math.PI * 2) * 12 * gs.contactPower : 0;
    const s = gs.sKnight;
    this.crown
      .setVisible(true)
      .setTexture(UI_TEXTURE, UI_SHEET.anims.crown?.frames[0] ?? '')
      .setOrigin(0.5, 1)
      .setScale(T / UPSCALE)
      .setAngle(tilt)
      .setPosition(s.x + 0.5 * T, s.y - (9 + hop + bob) * T * (s.scaleY / (T / UPSCALE)));
  }

  /** From x4: two (three from x8) fading copies of the knight's current frame along his path. */
  private drawAfterimages(): void {
    const gs = this.gs;
    const p = gs.phase;
    const combo = p.kind === 'flight' ? p.runner.state.combo : 0;
    const n = this.reduced || combo < 4 ? 0 : combo >= 8 ? 3 : 2;
    const tint = rungColours(combo).light;
    const s = gs.sKnight;
    this.after.forEach((img, i) => {
      const q = gs.trail[gs.trail.length - 1 - (i + 1) * 2];
      if (i >= n || q === undefined || !s.visible) {
        img.setVisible(false);
        return;
      }
      img
        .setVisible(true)
        .setTexture(s.texture.key, s.frame.name)
        .setOrigin(s.originX, s.originY)
        .setScale(s.scaleX, s.scaleY)
        .setPosition(gs.camera.sx(q.x) + gs.shake.x, gs.camera.sy(q.y) + gs.shake.y)
        .setTint(tint)
        .setTintMode(Phaser.TintModes.FILL)
        .setAlpha(0.42 - i * 0.12);
    });
  }

  /** From x12: six stars circle him outside his aura while the combo lasts. */
  private drawOrbit(): void {
    const gs = this.gs;
    const p = gs.phase;
    const combo = p.kind === 'flight' ? p.runner.state.combo : 0;
    const on = combo >= 12 && this.uiReady();
    if (on && this.orbit.length === 0) for (let i = 0; i < 6; i++) this.orbit.push(gs.add.image(0, 0, UI_TEXTURE, UI_SHEET.anims.star?.frames[0] ?? '').setDepth(DEPTH.crown));
    const k = this.knight();
    this.orbit.forEach((img, i) => {
      if (!on || k === null) {
        img.setVisible(false);
        return;
      }
      const T = gs.worldT();
      // The aura is 1.4 times larger on a portrait screen (mythic.ts), and the ring of stars with it.
      const big = gs.scale.width < gs.scale.height ? 1.4 : 1;
      const a = this.clock * (this.reduced ? 0 : 2.4) + (i / 6) * Math.PI * 2;
      // A tilted ring around his aura (mythic.ts; the halo and the crown sit over his head): front stars before him.
      img
        .setVisible(true)
        .setScale((T * 0.8) / UPSCALE)
        .setPosition(gs.camera.sx(k.x) + gs.shake.x + Math.cos(a) * 27 * big * T, gs.camera.sy(k.y) + gs.shake.y + Math.sin(a) * 9 * big * T)
        .setDepth(Math.sin(a) > 0 ? DEPTH.crown : DEPTH.after);
    });
  }

  /** The stop after a best or record: confetti rains for 2 s (the knight's dance and the commander's helmet toss are the scene's own). */
  private drawStop(): void {
    const gs = this.gs;
    const party = this.stopParty;
    if (party === null || gs.phase.kind !== 'landed' || !this.uiReady() || this.reduced) return;
    const age = this.clock - party.at;
    if (age >= 2) return;
    const W = gs.scale.width;
    const T = gs.hudT();
    const rate = (party.record ? 40 : 28) * quality.particles;
    const want = Math.floor(age * rate);
    for (let i = this.rained; i < want; i++) {
      this.spawn({ sheet: 'ui', anim: CONFETTI[i % CONFETTI.length] ?? 'conf-red', world: false, x: W * this.rand(), y: -4 * T, vx: (this.rand() - 0.5) * 20 * T, vy: 30 * T + 40 * T * this.rand(), g: 30 * T, drag: 0.8, life: 2.4, loop: true, rate: 0.6 + this.rand(), spin: (this.rand() - 0.5) * 300, fade: 0.25 });
    }
    this.rained = Math.max(this.rained, want);
  }
}

/** The record held before today, stored at the day's first visit so a reload keeps it. */
function recordBeforeToday(day: string): { distance: number; day: string } | null {
  const key = `moe:ui:recordBefore:${day}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const v = JSON.parse(raw) as { distance?: unknown; day?: unknown } | null;
      return v !== null && typeof v.distance === 'number' && typeof v.day === 'string' ? { distance: v.distance, day: v.day } : null;
    }
    const r = readRecord();
    const before = r !== null && r.day !== day ? r : null;
    localStorage.setItem(key, JSON.stringify(before));
    return before;
  } catch {
    const r = readRecord();
    return r !== null && r.day !== day ? r : null;
  }
}

let current: Celebrate | null = null;

/** The celebration module of the running scene, for the result card and the transitions. */
export function celebration(): Celebrate | null {
  return current;
}

/**
 * Installs the presentation modules on the scene: celebrations, the ticket
 * and result card, and the transitions. They update after the scene's own
 * update and draw (Phaser's post-update), so they can read this frame's
 * sprites. While the dev hook pauses the scene, they hold too, and a single
 * step advances them by one 60 Hz frame.
 */
export function installPresentation(gs: GameScene): void {
  const cel = new Celebrate(gs);
  current = cel;
  const result = installResult(gs, cel);
  const trans = installTransitions(gs);
  const mythic = new Mythic(gs);
  let pausedBefore = false;
  let stepsBefore = 0;
  gs.events.on(Phaser.Scenes.Events.PRE_UPDATE, () => {
    pausedBefore = gs.moePaused;
    stepsBefore = gs.moeSteps;
  });
  gs.events.on(Phaser.Scenes.Events.POST_UPDATE, (_t: number, frameMs: number) => {
    let dt = Math.min(frameMs / 1000, MAX_FRAME_SECONDS);
    if (import.meta.env.DEV && pausedBefore) {
      if (stepsBefore <= 0) return;
      dt = 1 / 60;
    }
    const t0 = performance.now();
    cel.update(dt);
    mythic.update(dt);
    result.update(dt);
    trans.update(dt);
    if (import.meta.env.DEV) uiWork.push(performance.now() - t0);
  });
  if (import.meta.env.DEV) installDevHook(gs);
  void THROWS_PER_DAY;
}

const uiWork: number[] = [];

/** DEV: pause the scene on a presentation moment, for frame strips (scripts/ui-shots.ts). */
function installDevHook(gs: GameScene): void {
  let want: string | null = null;
  const hit = (name: string): void => {
    if (want !== null && name.startsWith(want)) {
      want = null;
      gs.moePaused = true;
      gs.moeSteps = 0;
    }
  };
  gs.bus.on('recordPassed', (e) => hit(`record:${e.kind}`));
  gs.bus.on('throwEnded', () => hit('throwEnded'));
  gs.bus.on('comboStep', (e) => hit(`combo:${e.combo}`));
  gs.bus.on('phaseChanged', (e) => hit(`phase:${e.to}`));
  Object.assign(window, {
    __ui: {
      pauseOn: (name: string) => (want = name),
      work: () => uiWork.splice(0),
      clock: () => current?.clock ?? 0,
      // Plays a bus event as if the scene sent it (combo rungs for strips when no demo reaches them).
      emit: (type: string, payload: unknown) => gs.bus.emit(type as 'comboStep', payload as { combo: number; fever: boolean }),
    },
  });
}

/** A celebration ribbon is on screen (the zone title waits under it). */
export function ribbonShowing(): boolean {
  return current?.ribbonOn() ?? false;
}
