/**
 * The living poster: one small canvas at the internal pixel size, enlarged by
 * an integer factor with CSS (image-rendering: pixelated).
 *
 * A calm starting tableau like the game's aim screen (user, 2026-11-16): the
 * castle on the left, the operator at the crank, the catapult with the day's
 * flier sitting in the bucket, and bombs waiting on the right. Nobody flies
 * until a tap. The day's seed picks the land, the time of day, the operator's
 * pose, who sits in the bucket (and who waits beside it), the bombs, and one
 * small extra (daily.ts). Idle life is calm and loops: blinks, a crank, the
 * bombs glancing over. A tap swings the arm and sends the flier off to the
 * right while the game opens.
 */
import atlasUrl from '../../../assets/sprites/splash/atlas.png?url';
import { ANIMS, POINTS, SPRITES, ZONE_ART, type AnimName, type Rect, type SpriteName } from './atlas';
import type { DailyLook, Daylight } from './daily';
import type { TwistId } from '../../shared/sim/twist';
import { balloonBunchArt, bellTowerArt, bigRocketArt, cannonTowerArt, crownArt, fireworkCrateArt, giantSpringArt, goldenGemArt, iceRampArt, lavaGeyserArt, shootingStarArt, type Plot } from '../heroArt';
import { FIREWORK_RACK, STAMPEDE_HERD } from '../../shared/sim/sim';

const BG_URLS = import.meta.glob('../../../assets/sprites/splash/bg-*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export function bgUrl(zone: string): string | undefined {
  return Object.entries(BG_URLS).find(([k]) => k.endsWith(`/bg-${zone}.png`))?.[1];
}

export function atlasImageUrl(): string {
  return atlasUrl;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image ${url}`));
    img.src = url;
  });
}

/** Frame of an animation at tick t (60 Hz), with a phase offset in ticks. */
export function frameAt(name: AnimName, t: number, phase = 0): SpriteName {
  const holds: readonly number[] = ANIMS[name];
  const total = holds.reduce((s, h) => s + h, 0);
  let k = (((t + phase) % total) + total) % total;
  let i = 0;
  while (i < holds.length - 1 && k >= (holds[i] ?? 1)) k -= holds[i++] ?? 1;
  return `${name}-${i}` as SpriteName;
}

/** A small deterministic hash in [0, 1) for scattered details. */
function hash(i: number, k: number): number {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A box in internal px that the scene keeps its small details out of (the logo, the text). */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** The most common colour of a strip's top row (its plain sky), as a CSS colour; a light blue if unreadable. */
function skyOf(bg: CanvasImageSource, bx: number, by: number, bw: number): string {
  try {
    const c = document.createElement('canvas');
    c.width = bw;
    c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g === null) return '#afe3fa';
    g.drawImage(bg, bx, by, bw, 1, 0, 0, bw, 1);
    const d = g.getImageData(0, 0, bw, 1).data;
    const count = new Map<number, number>();
    for (let i = 0; i < d.length; i += 4) {
      const k = ((d[i] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    let best = 0xafe3fa;
    let most = -1;
    for (const [k, n] of count) if (n > most) [best, most] = [k, n];
    return `#${best.toString(16).padStart(6, '0')}`;
  } catch {
    return '#afe3fa';
  }
}

/** Seeded crops of the zone strip tried for a clear title band (Scene.clearCrop). */
const CROP_TRIES = 8;

/** The time of day as a palette shift of the backdrop: a channel multiply and lift, then a sky wash. */
const DAYLIGHT: Record<Daylight, { mul: [number, number, number]; add: [number, number, number]; top: string; low: string } | null> = {
  noon: null,
  dawn: { mul: [1, 0.94, 0.97], add: [0, 0, 0], top: 'rgba(204,118,204,0.2)', low: 'rgba(255,162,115,0.38)' },
  sunset: { mul: [1.04, 0.86, 0.78], add: [10, 0, 8], top: 'rgba(110,50,150,0.28)', low: 'rgba(255,120,50,0.32)' },
  // A deep blue dusk, not dark: the land keeps its colours under a cool lift.
  night: { mul: [0.66, 0.72, 0.92], add: [14, 16, 46], top: 'rgba(36,40,120,0.34)', low: 'rgba(150,130,210,0.16)' },
};

/** Zones whose sheet has light of its own (lava) that the time-of-day shift must not dim. */
const GLOW_ZONES: ReadonlySet<string> = new Set(['ember']);

/** A lava pixel: bright yellow to amber (the Ember sky's reds and oranges have far less green). */
function glowing(r: number, g: number, b: number): boolean {
  return r >= 240 && g >= 140 && b <= 185;
}

const INK = '#1b192e';
/** The moon, typed by hand, for night days. */
const MOON = [
  '....iiiii....',
  '..iiccccbii..',
  '.icccccccbbi.',
  '.iccsccccccbi',
  'iccssccccccbi',
  'icccccccsccbi',
  'icccccccssccb',
  'iccccccccccbi',
  'icccsccccccbi',
  '.icccccccccbi',
  '.iccccccccbi.',
  '..iiccccbii..',
  '....iiiii....',
];
const MOON_KEY: Record<string, string> = { i: INK, c: '#fff5c8', b: '#f2d08d', s: '#e8d79a' };

export type Layout = {
  /** Internal canvas size. */
  w: number;
  h: number;
  /** Ground line row, internal px. */
  ground: number;
  /** Text and logo boxes: no small details inside them. */
  keepOut: readonly Box[];
  /** Device pixels per art pixel; it may be fractional (the game's sharp-bilinear method, see blit). */
  scale: number;
};

/** The operator sheets face left: flip them to face the catapult and the field. */
const OP_FLIP = true;

/** The day's pennant, typed by hand: a small red flag on a pole. */
const FLAG = [
  '.ii.......',
  'iggi......',
  'iwiiiiiii.',
  'iwiRRRRRRi',
  'iwiRRRRRi.',
  'iwiRRRRi..',
  'iwirRRi...',
  'iwirri....',
  'iwiii.....',
  'iwi.......',
  'iwi.......',
  'iwi.......',
  'iwi.......',
  'iwi.......',
  'iwi.......',
  'iwi.......',
];
const FLAG_KEY: Record<string, string> = { i: INK, g: '#fac832', w: '#e89b5b', R: '#eb493b', r: '#b2243c' };

/** Tap reaction timing in ticks: the hammer falls, the arm swings, and the flier leaves the bucket. */
const ARM_MID = 4;
const ARM_UP = 8;
const LEAVE = 7;

type BombKind = 'bomb-small' | 'bomb-big' | 'bomb-giant' | 'bomb-golden';
type Bomb = { kind: BombKind; x: number; phase: number; flip: boolean; scale?: number };

/** Where everything stands, in internal px. */
type Plan = {
  /** The castle's left column (it is cut by the card's left edge). */
  castleX: number;
  /** The operator's left column. */
  opX: number;
  /** The catapult's top left. */
  lx: number;
  ly: number;
  /** The guest beside the catapult: centre column. */
  besideX: number;
  bombs: Bomb[];
  /** A sky bomb over the group (balloon or mine): centre. */
  sky: { x: number; y: number } | null;
  /** The extra's column, or null when the ground between the cast and the bombs is too small for it. */
  extraX: number | null;
};

export class Scene {
  private atlas: HTMLImageElement | null = null;
  private bg: HTMLCanvasElement | null = null;
  /** The zone sheet's glowing pixels (GLOW_ZONES), unshaded, drawn over the time-of-day wash; null when none. */
  private glow: HTMLCanvasElement | null = null;
  /** The zone sheet without the time-of-day shift: the critter stands in front, in its own colours. */
  private raw: HTMLImageElement | null = null;
  private backdrop: HTMLCanvasElement | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  private layout: Layout = { w: 160, h: 160, ground: 120, keepOut: [], scale: 1 };
  /** Sprite rectangles enlarged by the whole factor `up`, cut once and kept. */
  private readonly ups = new Map<string, HTMLCanvasElement>();
  private up = 1;
  private backdropUp: HTMLCanvasElement | null = null;
  private plan: Plan | null = null;
  private launchAt: number | null = null;
  private lastKey = '';

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly look: DailyLook
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx === null) throw new Error('no 2d context');
    this.ctx = ctx;
  }

  async load(): Promise<void> {
    const url = bgUrl(this.look.zone);
    const [atlas, bg] = await Promise.all([loadImage(atlasUrl), url === undefined ? Promise.resolve(null) : loadImage(url)]);
    this.atlas = atlas;
    this.raw = bg;
    this.bg = bg === null ? null : this.shade(bg);
    this.backdrop = null;
  }

  get ready(): boolean {
    return this.atlas !== null;
  }

  setLayout(l: Layout): void {
    if (JSON.stringify(l) !== JSON.stringify(this.layout)) {
      this.layout = l;
      this.backdrop = null;
      this.backdropUp = null;
      this.plan = null;
      this.lastKey = '';
      const up = Math.max(1, Math.ceil(l.scale - 0.01));
      if (up !== this.up) this.ups.clear();
      this.up = up;
    }
    const cw = Math.round(l.w * l.scale);
    const ch = Math.round(l.h * l.scale);
    if (this.canvas.width !== cw) this.canvas.width = cw;
    if (this.canvas.height !== ch) this.canvas.height = ch;
  }

  launch(t: number): void {
    if (this.launchAt === null) this.launchAt = t;
  }

  get launching(): boolean {
    return this.launchAt !== null;
  }

  resetLaunch(): void {
    this.launchAt = null;
  }

  /** The zone sheet with the day's palette shift applied once: backdrop, sun, and clouds blit from it. */
  private shade(img: HTMLImageElement): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g === null) return c;
    g.drawImage(img, 0, 0);
    const d = DAYLIGHT[this.look.daylight];
    if (d === null) return c;
    const px = g.getImageData(0, 0, c.width, c.height);
    const a = px.data;
    // Lava keeps its own light at dusk and at night: its pixels skip the shift and the wash (the night wash turned the
    // Ember Foothills' lava streams a pale lilac that read as snow).
    const glow = GLOW_ZONES.has(this.look.zone) ? new ImageData(c.width, c.height) : null;
    for (let i = 0; i < a.length; i += 4) {
      if (glow !== null && glowing(a[i] ?? 0, a[i + 1] ?? 0, a[i + 2] ?? 0) && (a[i + 3] ?? 0) > 0) {
        for (let k = 0; k < 4; k++) glow.data[i + k] = a[i + k] ?? 0;
      }
      for (let k = 0; k < 3; k++) a[i + k] = Math.min(255, (a[i + k] ?? 0) * d.mul[k as 0 | 1 | 2] + d.add[k as 0 | 1 | 2]);
    }
    g.putImageData(px, 0, 0);
    if (glow !== null) {
      const gc = document.createElement('canvas');
      gc.width = c.width;
      gc.height = c.height;
      gc.getContext('2d')?.putImageData(glow, 0, 0);
      this.glow = gc;
    }
    return c;
  }

  /** The static backdrop with the day's sky wash, cached until the layout changes. */
  private buildBackdrop(): HTMLCanvasElement {
    const { w, h, ground } = this.layout;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (g === null) return c;
    g.imageSmoothingEnabled = false;
    const art = ZONE_ART[this.look.zone];
    const bg = this.bg;
    let glowAt: { off: number; top: number } | null = null;
    if (art !== undefined && bg !== null) {
      const [bx, by, bw, bh] = art.bg;
      const top = ground - art.ground;
      // Fill above the baked picture with its sky (the top row's most common colour: stretching the row itself smeared
      // anything touching it, like the Edge's floating island, into a streak behind the title), and below with its
      // bottom row.
      if (top > 0) {
        g.fillStyle = skyOf(bg, bx, by, bw);
        g.fillRect(0, 0, w, top);
      }
      const bottom = top + bh;
      if (bottom < h) g.drawImage(bg, bx, by + bh - 1, bw, 1, 0, bottom, Math.max(w, bw), h - bottom);
      // A seeded crop of the strip, so the same zone frames a different stretch on another day; of a few seeded crops,
      // the one with the least drawn behind the title (REVIEW-8: the Edge's floating island crossed the logo).
      const off = this.clearCrop(bg, art.bg, top, Math.max(0, bw - w));
      for (let x = -off; x < w; x += bw) g.drawImage(bg, bx, by, bw, bh, x, top, bw, bh);
      glowAt = { off, top };
    } else {
      g.fillStyle = '#afe3fa';
      g.fillRect(0, 0, w, ground);
      g.fillStyle = '#75c74c';
      g.fillRect(0, ground, w, h - ground);
    }
    const d = DAYLIGHT[this.look.daylight];
    if (d !== null) {
      const grad = g.createLinearGradient(0, 0, 0, ground);
      grad.addColorStop(0, d.top);
      grad.addColorStop(1, d.low);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, ground);
    }
    const glow = this.glow;
    if (glow !== null && glowAt !== null && art !== undefined) {
      const [bx, by, bw, bh] = art.bg;
      for (let x = -glowAt.off; x < w; x += bw) g.drawImage(glow, bx, by, bw, bh, x, glowAt.top, bw, bh);
    }
    if (this.look.daylight === 'night') {
      for (let i = 0; i < 50; i++) {
        const x = Math.floor(hash(i, 1) * w);
        const y = Math.floor(hash(i, 2) * ground * 0.6);
        g.fillStyle = i % 5 === 0 ? '#fff5c8' : 'rgba(255,250,230,0.55)';
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  /**
   * The strip's x offset: from CROP_TRIES seeded offsets, the one whose pixels behind the keep-out boxes (the title) differ
   * least from the strip's top row (the plain sky); the day's own offset when nothing is drawn there.
   */
  private clearCrop(bg: CanvasImageSource, rect: readonly [number, number, number, number], top: number, span: number): number {
    const [bx, by, bw, bh] = rect;
    const first = Math.floor((this.look.r[15] ?? 0) * span);
    const boxes = this.layout.keepOut.filter((b) => b.y0 < top + bh && b.y1 > top);
    if (boxes.length === 0 || span <= 0) return first;
    let data: Uint8ClampedArray;
    try {
      const c = document.createElement('canvas');
      c.width = bw;
      c.height = bh;
      const g = c.getContext('2d', { willReadFrequently: true });
      if (g === null) return first;
      g.drawImage(bg, bx, by, bw, bh, 0, 0, bw, bh);
      data = g.getImageData(0, 0, bw, bh).data;
    } catch {
      return first;
    }
    const at = (x: number, y: number): number => (y * bw + (((x % bw) + bw) % bw)) * 4;
    const cost = (off: number): number => {
      let n = 0;
      for (const b of boxes)
        for (let y = Math.max(0, b.y0 - top); y < Math.min(bh, b.y1 - top); y += 2)
          for (let x = b.x0; x < b.x1; x += 2) {
            const i = at(x + off, y);
            const j = at(x + off, 0);
            if (Math.abs((data[i] ?? 0) - (data[j] ?? 0)) + Math.abs((data[i + 1] ?? 0) - (data[j + 1] ?? 0)) + Math.abs((data[i + 2] ?? 0) - (data[j + 2] ?? 0)) > 24) n++;
          }
      return n;
    };
    let best = first;
    let bestCost = cost(first);
    for (let k = 1; k < CROP_TRIES && bestCost > 0; k++) {
      const off = Math.floor(hash(k, 31 + (this.look.r[15] ?? 0) * 1000) * span);
      const c = cost(off);
      if (c < bestCost) {
        best = off;
        bestCost = c;
      }
    }
    return best;
  }

  // ---------- drawing ----------

  private draw(name: SpriteName, x: number, y: number, flip = false): void {
    const atlas = this.atlas;
    if (atlas !== null) this.blit(atlas, SPRITES[name], x, y, flip);
  }

  /**
   * Sharp bilinear, as in the game: a sprite is enlarged once by a whole factor with nearest
   * neighbour, then drawn with linear filtering at the card's fractional scale. Pixels stay crisp
   * and even at any grain. Positions snap to whole art pixels.
   */
  private blit(img: CanvasImageSource, r: Rect, x: number, y: number, flip = false, scale = 1): void {
    const [sx, sy, sw, sh] = r;
    const key = `${img === this.atlas ? 'a' : img === this.raw ? 'r' : 'b'}:${sx},${sy},${sw},${sh}`;
    let c = this.ups.get(key);
    if (c === undefined) {
      c = document.createElement('canvas');
      c.width = sw * this.up;
      c.height = sh * this.up;
      const g = c.getContext('2d');
      if (g !== null) {
        g.imageSmoothingEnabled = false;
        g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      }
      this.ups.set(key, c);
    }
    const dx = Math.round(x);
    const dy = Math.round(y);
    if (!flip) {
      this.ctx.drawImage(c, dx, dy, sw * scale, sh * scale);
      return;
    }
    this.ctx.save();
    this.ctx.translate(dx + sw * scale, dy);
    this.ctx.scale(-1, 1);
    this.ctx.drawImage(c, 0, 0, sw * scale, sh * scale);
    this.ctx.restore();
  }

  /** The backdrop enlarged by the whole factor once, drawn with the same sharp bilinear step. */
  private backdropImage(): HTMLCanvasElement {
    if (this.backdropUp !== null) return this.backdropUp;
    this.backdrop ??= this.buildBackdrop();
    const b = this.backdrop;
    const c = document.createElement('canvas');
    c.width = b.width * this.up;
    c.height = b.height * this.up;
    const g = c.getContext('2d');
    if (g !== null) {
      g.imageSmoothingEnabled = false;
      g.drawImage(b, 0, 0, c.width, c.height);
    }
    this.backdropUp = c;
    return c;
  }

  /** A rectangle that overlaps a keep-out box. */
  private boxHits(x: number, y: number, w: number, h: number): boolean {
    return this.layout.keepOut.some((b) => x < b.x1 && b.x0 < x + w && y < b.y1 && b.y0 < y + h);
  }

  /** A sprite standing on the ground line with its centre on column cx. */
  private stand(name: SpriteName, cx: number, flip = false, sink = 2, scale = 1): void {
    const [, , w, h] = SPRITES[name];
    if (scale !== 1) {
      if (this.atlas !== null) this.blit(this.atlas, SPRITES[name], cx - (w * scale) / 2, this.layout.ground - h * scale + sink * scale, flip, scale);
      return;
    }
    this.draw(name, cx - w / 2, this.layout.ground - h + sink, flip);
  }

  // ---------- the plan ----------

  /** Where everything stands, from the layout and the day's seed. */
  private makePlan(): Plan {
    const { w, ground: G } = this.layout;
    const look = this.look;
    const r = look.r;
    const wide = w >= 200;
    // From the left: the castle (cut by the edge), the operator at the crank, the catapult.
    // The castle whole on a wide card, cleanly cut by the left edge on a narrow one.
    const [, , cw] = SPRITES['castle-idle-0'];
    const castleRight = w >= 400 ? cw + 6 : Math.round(w * (w >= 260 ? 0.3 : 0.19));
    const opX = castleRight - 8;
    const lx = opX + 14;
    const ly = G - POINTS.launcherGround - 1;
    const castleX = castleRight - cw;
    // The bombs wait on the right.
    const ex = Math.round(w - (wide ? 26 : 20) - (r[0] ?? 0) * (wide ? 10 : 4));
    const bombs: Bomb[] = [];
    let sky: Plan['sky'] = null;
    const g = look.bombs;
    if (g === 'giant' && look.twist === 'giantDay') {
      // Giant Bomb Day: the GIANT BOMB itself waits on the right, twice a giant keg, with a big bomb beside it.
      bombs.push({ kind: 'bomb-giant', x: ex - 14, phase: 0, flip: true, scale: 2 });
      bombs.push({ kind: 'bomb-big', x: ex - 56, phase: 11, flip: false });
    } else if (g === 'giant') {
      bombs.push({ kind: 'bomb-giant', x: ex - 2, phase: 0, flip: true });
      bombs.push({ kind: 'bomb-big', x: ex - 34, phase: 11, flip: false });
    } else if (look.twist === 'stampede') {
      // Stampede Day: the herd takes the right of the card (drawThemeBack); one small bomb waits just before it.
      const left = Math.min(...this.herdPlan(w).map((b) => b.left));
      bombs.push({ kind: 'bomb-small', x: Math.round(left - 9), phase: 0, flip: false });
    } else if (g === 'golden' && look.twist === 'goldenDay') {
      // Golden Day: a golden bomb at twice its size leads the group, two more beside it (five in the field today).
      // A narrow card has room for the big one only, clear of the catapult; a wide card shows two more beside it.
      bombs.push({ kind: 'bomb-golden', x: ex - (wide ? 6 : -4), phase: 0, flip: true, scale: wide ? 2 : 1.6 });
      if (wide) bombs.push({ kind: 'bomb-golden', x: ex - 44, phase: 11, flip: false });
      if (wide) bombs.push({ kind: 'bomb-golden', x: ex - 70, phase: 23, flip: true });
    } else if (g === 'golden') {
      bombs.push({ kind: 'bomb-golden', x: ex - 22, phase: 0, flip: false });
      bombs.push({ kind: 'bomb-small', x: ex, phase: 11, flip: true });
      if (wide) bombs.push({ kind: 'bomb-small', x: ex - 44, phase: 23, flip: false });
    } else if (g === 'balloon' || g === 'mine') {
      bombs.push({ kind: 'bomb-small', x: ex, phase: 5, flip: true });
      bombs.push({ kind: g === 'mine' ? 'bomb-big' : 'bomb-small', x: ex - (g === 'mine' ? 24 : 21), phase: 13, flip: false });
      sky = { x: ex - (wide ? 40 : 30), y: G - (g === 'mine' ? 78 : 72) };
    } else {
      bombs.push({ kind: 'bomb-big', x: ex, phase: 0, flip: true });
      bombs.push({ kind: 'bomb-small', x: ex - 23, phase: 11, flip: false });
      bombs.push({ kind: 'bomb-small', x: ex - 43, phase: 23, flip: false });
    }
    // The guest waits just right of the catapult; the extra takes the open ground before the bombs.
    const catRight = lx + 76;
    const besideX = catRight + 8;
    const bombLeft = Math.min(...bombs.map((b) => b.x - (SPRITES[`${b.kind}-0` as SpriteName][2] * (b.scale ?? 1)) / 2));
    const left = (look.beside !== null ? besideX + 12 : catRight) + 2;
    const room = bombLeft - 3 - left;
    const need = look.extra === 'crater' ? 30 : look.extra === 'flag' ? 12 : this.critterWidth() + 4;
    const extraX = room >= need ? Math.round(left + room / 2) : look.extra === 'flag' ? Math.round(castleRight + 3) : null;
    return { castleX, opX, lx, ly, besideX, bombs, sky, extraX };
  }

  private critterWidth(): number {
    const f = ZONE_ART[this.look.zone]?.critter.frames[0];
    return f === undefined ? 99 : f[2];
  }

  // ---------- the frame ----------

  render(t: number, still = false): void {
    if (this.atlas === null) return;
    const { w, ground: G } = this.layout;
    const look = this.look;
    const lt = this.launchAt === null ? -1 : t - this.launchAt;
    const p = (this.plan ??= this.makePlan());
    const cloudShift = still ? 0 : Math.floor((t / 60) * (0.6 + Math.abs(look.wind) * 0.5));
    const key = `${Math.floor(t / 3)}|${cloudShift}|${lt}`;
    if (key === this.lastKey && !still) return;
    this.lastKey = key;
    const tt = still ? 0 : t;
    // A 6 s loop of small beats: the bombs glance over at the bucket, then one fidgets.
    const beat = still || lt >= 0 ? -1 : t % 360;
    const glance = beat >= 60 && beat < 200;
    const fidget = beat >= 230 && beat < 280;

    const ctx = this.ctx;
    const k = this.layout.scale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.backdropImage(), 0, 0, this.layout.w, this.layout.h);
    this.sky(t, still, cloudShift);

    // The castle: its guards blink, and cheer once the flier is away.
    const castle = lt >= LEAVE ? frameAt('castle-cheer', t) : frameAt('castle-idle', tt);
    const [, , , chh] = SPRITES[castle];
    this.draw(castle, p.castleX, G - chh + 2);

    // The extra on the open ground.
    if (p.extraX !== null) {
      if (look.extra === 'crater') {
        const [, , crw] = SPRITES['crater-0'];
        this.draw('crater-0', p.extraX - crw / 2, G - 4);
      } else if (look.extra === 'flag') this.flag(p.extraX, tt);
      else this.critter(p.extraX, tt);
    }

    // The catapult, loaded: the flier sits in the bucket between the arm and the front.
    const arm = lt < 0 ? 0 : lt < ARM_MID ? 0 : lt < ARM_UP ? 1 : 2;
    this.draw('launcher-base-0', p.lx, p.ly);
    this.draw(`launcher-arm-${arm}` as SpriteName, p.lx, p.ly);
    const [kcx, kcy] = POINTS.knightCentre;
    if (lt < LEAVE) {
      const c = POINTS.launcherCups[arm];
      this.draw(frameAt(`knight-${look.flier}-loaded` as AnimName, tt, 7), p.lx + c[0] - kcx, p.ly + c[1] - kcy - 2);
    }
    this.draw(`launcher-front-${arm}` as SpriteName, p.lx, p.ly);
    if (lt < 0) this.aimHint(p, t, still);

    // The operator at the crank.
    this.operator(p.opX, t, still, lt);

    // The guest beside the catapult, thumbs up.
    if (look.beside !== null) this.stand(frameAt(`gag-${look.beside}-thumbs` as AnimName, tt, 13), p.besideX);

    // The theme's thing that stands behind the bombs (Ice Day's ramp).
    this.drawThemeBack(look.twist, still ? 0 : t / 60, w, G, p);
    // A sky bomb over the group, and the bombs, glancing at the bucket now and then; they panic when the flier comes.
    if (p.sky !== null) this.skyBomb(p.sky.x, p.sky.y, t, still, lt >= LEAVE);
    p.bombs.forEach((b, i) => {
      const f =
        lt >= LEAVE || (fidget && i === 1)
          ? frameAt(`${b.kind}-panic` as AnimName, t, b.phase)
          : glance
            ? frameAt(`${b.kind}-look` as AnimName, t, b.phase)
            : frameAt(b.kind, tt, b.phase);
      this.stand(f, b.x, b.flip, 2, b.scale ?? 1);
      if (b.kind === 'bomb-golden' && !still && Math.floor(t / 20) % 6 === 0) this.draw(frameAt('fx-sparkle', t), b.x + 4, G - 26);
    });

    // After a tap the flier leaves the bucket and flies off to the right.
    if (lt >= LEAVE) {
      const c = POINTS.launcherCups[2];
      const k = lt - LEAVE;
      const x = p.lx + c[0] + k * 4.2;
      const y = p.ly + c[1] - k * 2.6 + k * k * 0.035;
      if (x < w + 30) {
        this.draw(frameAt('whoosh', t), x - 26, y - 6);
        this.draw(frameAt(`knight-${look.flier}-boost` as AnimName, k), x - kcx, y - kcy);
      }
    }
    this.drawTwist(look.twist, t, still, w, G, p);
  }

  /** A short dotted aim hint just above the bucket, like the start of the game's aim arc; it breathes slowly. */
  private aimHint(p: Plan, t: number, still: boolean): void {
    const c = POINTS.launcherCups[0];
    const x0 = p.lx + c[0] + 4;
    const y0 = p.ly + c[1] - 16;
    const n = this.layout.w >= 300 ? 8 : 4;
    const on = still ? n : n - 2 + (Math.floor(t / 24) % 3);
    const ctx = this.ctx;
    for (let i = 0; i < on; i++) {
      const x = Math.round(x0 + i * 6);
      const y = Math.round(y0 - i * 5 + i * i * 0.18);
      if (this.boxHits(x, y, 3, 3)) continue;
      ctx.fillStyle = 'rgba(27,25,46,0.45)';
      ctx.fillRect(x, y + 1, 3, 2);
      ctx.fillStyle = i === on - 1 ? 'rgba(255,250,230,0.6)' : '#fffae6';
      ctx.fillRect(x, y, 2, 2);
    }
  }

  /** The operator in the day's pose at left column x; he strikes on a tap and cheers once the flier is away. */
  private operator(x: number, t: number, still: boolean, lt: number): void {
    const G = this.layout.ground;
    const tt = still ? 0 : t;
    // Both sheets put the feet on their bottom row (monk 32 px tall, the extra poses 42 px).
    const put = (name: SpriteName): void => {
      const [, , , h] = SPRITES[name];
      this.draw(name, x, G - h, OP_FLIP);
    };
    if (lt >= 0) return put(lt < 24 ? frameAt('monk-strike', Math.min(lt, 23)) : frameAt('monk-celebrate', t));
    const loop = tt % 300;
    switch (this.look.op) {
      case 'crank':
        return put(frameAt('monk-crank', Math.floor(tt / 2)));
      case 'raise':
        // The hammer held high, with a slow breath.
        return put(Math.floor(tt / 40) % 3 === 0 ? 'monk-raise-3' : 'monk-raise-4');
      case 'cheer':
        return put(loop < 150 ? frameAt('monk-celebrate', tt) : frameAt('monk-idle', tt));
      case 'tap':
        return put(frameAt('op-tap', tt));
      case 'sneeze':
        return put(loop >= 220 ? frameAt('op-sneeze', loop - 220) : frameAt('monk-idle', tt));
    }
  }

  /** The day's pennant planted at column cx, its cloth rippling one pixel now and then. */
  private flag(cx: number, tt: number): void {
    const x = Math.round(cx - 2);
    const y = this.layout.ground - FLAG.length + 1;
    const lift = Math.floor(tt / 30) % 4 === 0 ? 1 : 0;
    FLAG.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = FLAG_KEY[row[i] ?? '.'];
        if (c === undefined) continue;
        this.ctx.fillStyle = c;
        this.ctx.fillRect(x + i, y + j - (i > 2 && j < 9 ? lift : 0), 1, 1);
      }
    });
  }

  /** A bomb under a red balloon, or a sky mine, hovering over the group. */
  private skyBomb(x: number, y: number, t: number, still: boolean, scared: boolean): void {
    const bob = still ? 0 : Math.round(Math.sin(t / 50) * 2);
    if (this.look.bombs === 'mine') {
      const [, , mw, mh] = SPRITES['mine-0'];
      if (!this.boxHits(x - mw / 2, y - mh / 2, mw, mh)) this.draw(frameAt('mine', still ? 0 : t), x - mw / 2, y - mh / 2 + bob);
      return;
    }
    const [, , bw, bh] = SPRITES['balloon-0'];
    const [, , sw] = SPRITES['bomb-small-0'];
    const top = y - bh - 6;
    if (this.boxHits(x - sw / 2, top, sw, bh + 28)) return;
    this.draw(frameAt('balloon', still ? 0 : t), x - bw / 2, top + bob);
    this.ctx.fillStyle = INK;
    this.ctx.fillRect(Math.round(x), Math.round(top + bh + bob), 1, 4);
    const f = scared ? frameAt('bomb-small-panic', t) : frameAt('bomb-small-look', still ? 0 : t, 9);
    this.draw(f, x - sw / 2, top + bh + 3 + bob);
  }

  /** The zone's critter, standing on the ground at column cx. */
  private critter(cx: number, tt: number): void {
    const art = ZONE_ART[this.look.zone];
    const bg = this.raw;
    if (art === undefined || bg === null || art.critter.frames.length === 0) return;
    const k = Math.floor(tt / 18) % art.critter.frames.length;
    const r = art.critter.frames[k] ?? art.critter.frames[0];
    if (r === undefined) return;
    this.blit(bg, r, cx - r[2] / 2, this.layout.ground - r[3] + art.critter.baseline);
  }

  /** The sun or the moon high on the right, and the flat clouds drifting with the wind. */
  private sky(t: number, still: boolean, cloudShift: number): void {
    const { w, ground } = this.layout;
    const art = ZONE_ART[this.look.zone];
    const bg = this.bg;
    const r = this.look.r;
    const keep = this.layout.keepOut;
    const hits = (x: number, y: number, bw: number, bh: number): boolean => keep.some((b) => x < b.x1 && b.x0 < x + bw && y < b.y1 && b.y0 < y + bh);
    if (this.look.daylight === 'night') {
      const mx = w - 22 - Math.round((r[4] ?? 0) * 12);
      const my = 5 + Math.round((this.look.r[6] ?? 0) * 10);
      if (!hits(mx, my, 13, 13)) {
        this.ctx.save();
        MOON.forEach((row, j) => {
          for (let i = 0; i < row.length; i++) {
            const c = MOON_KEY[row[i] ?? '.'];
            if (c === undefined) continue;
            this.ctx.fillStyle = c;
            this.ctx.fillRect(mx + i, my + j, 1, 1);
          }
        });
        this.ctx.restore();
      }
      if (!still) {
        for (let i = 0; i < 5; i++) {
          if (Math.floor(t / 25 + i * 5) % 6 !== 0) continue;
          const x = Math.floor(hash(i, 7) * w);
          const y = Math.floor(hash(i, 8) * ground * 0.5);
          if (hits(x - 1, y - 1, 3, 3)) continue;
          this.ctx.fillStyle = '#fffae6';
          this.ctx.fillRect(x - 1, y, 3, 1);
          this.ctx.fillRect(x, y - 1, 1, 3);
        }
      }
    } else if (art?.sun && bg) {
      const [, , sw, sh] = art.sun;
      // Only a round sky object: some zones bake a tall light shaft with it.
      if (sh >= sw * 0.75 && sh <= sw * 1.5) {
        const sx = w - sw - 6 - Math.round((r[4] ?? 0) * 10);
        const sy = this.look.daylight === 'sunset' ? Math.round(ground * 0.42) : 4 + Math.round((this.look.r[6] ?? 0) * 10);
        if (!hits(sx, sy, sw, sh)) this.blit(bg, art.sun, sx, sy);
      }
    }
    // Flat clouds drift with the wind and wrap around, high in the sky.
    const flat = art?.clouds.filter((c) => c[3] <= 26) ?? [];
    if (art && bg && flat.length > 0) {
      const dir = this.look.wind >= 0 ? 1 : -1;
      const hb = this.skyHero(this.look.twist, 0, w, ground);
      const n = Math.min(flat.length + 1, w > 200 ? 3 : 2);
      for (let i = 0; i < n; i++) {
        const c = flat[i % flat.length];
        if (c === undefined) continue;
        const span = w + c[2];
        const x = ((((r[5 + i] ?? 0) * span + dir * cloudShift * (1 + i * 0.4)) % span) + span) % span - c[2];
        let y = Math.round(4 + (r[8 + i] ?? 0) * Math.max(0, ground * 0.35));
        // Never behind the title (REVIEW-8: the Edge's floating island crossed the logo): under its box instead.
        for (const b of keep) if (x < b.x1 && b.x0 < x + c[2] && y < b.y1 && b.y0 < y + c[3]) y = Math.max(y, b.y1 + 3);
        if (y + c[3] > ground - 64) continue;
        // No cloud behind Red Dragon Day's dragon: a cloud's colour read as one of its wings.
        const db = this.dragonBox(w, ground);
        if (db !== null && x < db.x + db.w + 2 && db.x - 2 < x + c[2] && y < db.y + db.h + 2 && db.y - 2 < y + c[3]) continue;
        // No cloud behind the day's sky thing either (REVIEW-12 #10: a grey cloud slab sat behind Boost Day's gem).
        if (hb !== null && x < hb.x + hb.r * 1.6 + 6 && hb.x - hb.r * 1.6 - 6 < x + c[2] && y < hb.y + hb.r + 6 && hb.y - hb.r - 6 < y + c[3]) continue;
        this.blit(bg, c, x, y);
      }
    }
  }

  /** The day's twist cue over the scene, in screen pixels: calm, and still when reduced. */
  private drawTwist(tw: TwistId | null, t: number, still: boolean, w: number, ground: number, p: Plan): void {
    if (tw === null) return;
    const ctx = this.ctx;
    const tt = still ? 0 : t / 60;
    this.drawThemeThing(tw, tt, w, ground, p);
    if (tw === 'tailwind') {
      // Bold wind streamers blowing right: white over a blue underside, so they read on any sky.
      for (let i = 0; i < 11; i++) {
        const len = 12 + Math.floor(hash(i, 2) * 16);
        const x = Math.floor((hash(i, 1) * (w + len) + tt * (60 + 40 * hash(i, 3))) % (w + len)) - len;
        const y = Math.floor(ground * (0.3 + 0.62 * hash(i, 4)));
        ctx.fillStyle = 'rgba(63,111,200,0.8)';
        ctx.fillRect(x + 2, y + 2, len - 2, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.fillRect(x, y, len, 2);
        ctx.fillRect(x + len, y + 1, 2, 1);
      }
    } else if (tw === 'lowGravity') {
      ctx.fillStyle = 'rgba(255,250,230,0.75)';
      for (let i = 0; i < 9; i++) {
        const y = Math.floor(ground - ((hash(i, 2) * ground + tt * (4 + 4 * hash(i, 1))) % ground));
        ctx.fillRect(Math.floor(hash(i, 3) * w + Math.sin(tt + i) * 2), y, 1, 1);
      }
    } else if (tw === 'boostDay') {
      // Boost Day: violet gem glints twinkle in the sky.
      for (let i = 0; i < 5; i++) {
        const on = Math.floor(tt * 3 + i * 2) % 4 !== 0;
        if (!on) continue;
        const x = Math.floor(w * (0.2 + 0.6 * hash(i, 1)));
        const y = Math.floor(ground * (0.3 + 0.4 * hash(i, 2)));
        ctx.fillStyle = i % 2 === 0 ? '#f5b0e4' : '#cc76cc';
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      }
    }
  }

  /** Red Dragon Day's dragon on the card (its frame box in card pixels), or null on another day. */
  private dragonBox(w: number, G: number): { x: number; y: number; w: number; h: number } | null {
    if (this.look.twist !== 'redDragon') return null;
    const r = SPRITES['dragon-red-0'];
    return { x: Math.round(w * (w < 300 ? 0.58 : 0.6) - r[2] / 2), y: Math.round(G * (w < 300 ? 0.38 : 0.34)), w: r[2], h: r[3] };
  }

  /** Stampede Day's herd on the card: each animal's centre column and its height off the ground (m), right-aligned. */
  private herdPlan(w: number): { kind: string; cx: number; y0: number; left: number }[] {
    const narrow = w < 300;
    // A narrow card: the goat runs on the ground behind the pony (in the air it hung over the bucket), the rooster above.
    const pony = STAMPEDE_HERD.find((b) => b.kind === 'pony');
    const herd = narrow && pony !== undefined ? STAMPEDE_HERD.filter((b) => b.kind !== 'cow').map((b) => (b.kind === 'goat' ? { ...b, x: pony.x - 4.6, y0: 0 } : b)) : STAMPEDE_HERD;
    const maxX = Math.max(...herd.map((b) => b.x + b.hw));
    const right = Math.round(w + (narrow ? 4 : -8));
    return herd.map((b) => {
      const cx = right - (maxX - b.x) * 8 - 2;
      return { kind: b.kind, cx, y0: b.y0, left: cx - b.hw * 8 - 2 };
    });
  }

  /** A heroArt plotter at (ax, ay) in card pixels. */
  private plotAt(ax: number, ay: number): Plot {
    const ctx = this.ctx;
    return (x, y, ww, hh, col, a = 1) => {
      ctx.globalAlpha = a;
      ctx.fillStyle = `#${col.toString(16).padStart(6, '0')}`;
      ctx.fillRect(Math.round(ax + x), Math.round(ay + y), ww, hh);
      ctx.globalAlpha = 1;
    };
  }

  /** The theme's thing that stands on the ground behind the bombs: Ice Day's ice ramp, Cannon Day's and Bell Day's towers. */
  private drawThemeBack(tw: TwistId | null, tt: number, w: number, G: number, _p: Plan): void {
    if (tw === 'cannonDay' || tw === 'bellDay') {
      // The TOWER CANNON or the BELL TOWER stands tall behind the last bomb, as in the game (heroArt.ts).
      const W = w >= 300 ? 14 : 11;
      const H = w >= 300 ? 72 : 60;
      const plot = this.plotAt(Math.round(w - W - (w >= 300 ? 14 : 5)), G);
      if (tw === 'cannonDay') cannonTowerArt(plot, W, H, tt);
      else bellTowerArt(plot, W, H, tt, 1, Math.sin(tt * 1.3) * 0.15);
      return;
    }
    if (tw === 'lavaDay') {
      // The LAVA GEYSER erupts behind the last bomb, as in the game (heroArt.ts), out of a glowing pool at its foot.
      const W = w >= 300 ? 13 : 10;
      const H = w >= 300 ? 74 : 62;
      const ax = Math.round(w - W - (w >= 300 ? 16 : 7));
      const plot = this.plotAt(ax, G);
      const pool = W + 10;
      plot(-pool - 1, -1, 2 * pool + 2, 3, 0x731d48);
      plot(-pool, 0, 2 * pool, 2, 0xfa5119);
      plot(-pool + 3, 0, 2 * pool - 6, 1, 0xffb726);
      lavaGeyserArt(plot, W, H, tt);
      return;
    }
    if (tw === 'fireworkNight' || tw === 'springDay') {
      // The FIREWORK CRATE or the GIANT SPRING stands tall behind the last bomb, as in the game (heroArt.ts).
      const W = w >= 300 ? 14 : 11;
      const H = w >= 300 ? 74 : 62;
      const plot = this.plotAt(Math.round(w - W - (w >= 300 ? 14 : 5)), G);
      if (tw === 'fireworkNight') fireworkCrateArt(plot, W, H, Math.round(H * 0.23), FIREWORK_RACK, tt);
      else giantSpringArt(plot, W, H, tt);
      return;
    }
    if (tw === 'stampede' && this.atlas !== null) {
      // The STAMPEDE waits on the right, as in the game: the cow and the pony on the ground, the goat leaping over them,
      // the rooster flapping on top, all facing on. A narrow card shows the goat and pony running, the rooster over them.
      const tick = tt * 60;
      for (const b of this.herdPlan(w)) {
        const r = SPRITES[frameAt(`herd-${b.kind}` as AnimName, tick, Math.round(b.cx))];
        // The frames' last row is a strip of grass: not under the ones in the air.
        const rr: Rect = b.y0 > 0 ? [r[0], r[1], r[2], r[3] - 1] : r;
        this.blit(this.atlas, rr, Math.round(b.cx - r[2] / 2), Math.round(G - b.y0 * 8 - r[3] + (b.y0 > 0 ? 1 : 2)), true);
      }
      return;
    }
    if (tw !== 'slippery') return;
    // Whole, tall behind the last bomb on the right: its lip rises over the group. A 2 px deep-blue silhouette round
    // it, so the pale ice reads on a night or a pale sky at phone size.
    const W = w >= 300 ? 26 : 20;
    const H = w >= 300 ? 70 : 60;
    const ax = Math.round(w - W - (w >= 300 ? 10 : 3));
    const at = this.plotAt(ax, G);
    for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [-1, -1], [1, -1]] as const) {
      const shadow: Plot = (x, y, ww, hh, _c, a = 1) => at(x + ox, y + oy, ww, hh, 0x0f1e3d, Math.min(1, a * 1.5));
      iceRampArt(shadow, W, H, 0);
    }
    iceRampArt(at, W, H, tt);
  }

  /**
   * The theme's day's thing in the calm tableau (docs/themes.md): a big moon over the castle (Moon Day), a giant
   * spring mushroom between the cast and the bombs (Super Bounce Day), an ice sheet on the ground (Ice Day; its ramp in
   * drawThemeBack), the GUST and leaves streaming in the wind (Tail Wind Day). Giant Bomb Day's GIANT BOMB stands in the bomb group.
   */
  private drawThemeThing(tw: TwistId, tt: number, w: number, G: number, p: Plan): void {
    const ctx = this.ctx;
    const px = (x: number, y: number, ww: number, hh: number, col: string): void => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(x), Math.round(y), ww, hh);
    };
    const bombLeft = Math.min(...p.bombs.map((b) => b.x - (SPRITES[`${b.kind}-0` as SpriteName][2] * (b.scale ?? 1)) / 2));
    if (tw === 'lowGravity') {
      // The moon: pale, lit from the upper left, three craters, a soft halo; high over the castle side.
      // On a wide card it rises clear of the logo, on a narrow one it hangs over the bombs, under the chip.
      const R = w >= 300 ? 16 : 12;
      const cx = Math.round(w >= 300 ? Math.min(w * 0.42, p.lx + 40) : w - R - 10);
      const cy = Math.round(w >= 300 ? G * 0.24 : G * 0.55);
      ctx.fillStyle = 'rgba(255,249,214,0.18)';
      ctx.beginPath();
      ctx.arc(cx + 0.5, cy + 0.5, R + 5, 0, Math.PI * 2);
      ctx.fill();
      for (let y = -R; y <= R; y++)
        for (let x = -R; x <= R; x++) {
          const d2 = x * x + y * y;
          if (d2 > R * R) continue;
          const lit = (x + y) / R;
          let col = d2 > (R - 1) * (R - 1) ? '#8a84a0' : lit < -0.5 ? '#fffae6' : lit < 0.3 ? '#ece6da' : '#cfc8d6';
          for (const [ox, oy, cr] of [[-0.35, -0.15, 0.22], [0.3, 0.3, 0.26], [0.2, -0.5, 0.13]] as const) {
            const q = Math.hypot(x / R - ox, y / R - oy);
            if (q < cr) col = x / R - ox + (y / R - oy) < 0 ? '#afa9b8' : '#e2dccf';
          }
          px(cx + x, cy + y, 1, 1, col);
        }
    } else if (tw === 'bouncy') {
      // A giant spring mushroom on the open ground before the bombs, breathing up and down.
      const cx = Math.round(Math.max(p.lx + 92, bombLeft - 20));
      const breath = Math.round(Math.sin(tt * 2.2));
      const H = 30 + breath;
      const W = 17;
      const capH = 13;
      const stemW = 6;
      px(cx - stemW - 1, G - (H - capH) - 1, 2 * stemW + 2, H - capH + 1, '#4a2a3a');
      px(cx - stemW, G - (H - capH), 2 * stemW, H - capH, '#fff1d6');
      px(cx + 2, G - (H - capH), stemW - 2, H - capH, '#e6c8a8');
      for (let y = G - 4; y > G - (H - capH); y -= 4) px(cx - stemW, y, 2 * stemW, 1, '#c89a8a');
      for (let y = 0; y <= capH; y++) {
        const f = y / capH;
        const half = Math.round(W * Math.sqrt(Math.max(0, 1 - f * f)));
        const row = G - (H - capH) - y;
        px(cx - half - 1, row, 2 * half + 2, 1, '#4a1020');
        px(cx - half, row, 2 * half, 1, f > 0.7 ? '#ff7a7a' : '#e8463c');
        px(cx + Math.round(half * 0.4), row, Math.round(half * 0.6), 1, f > 0.7 ? '#e8463c' : '#b02a30');
      }
      for (const [ox, oy, r] of [[-9, 4, 2], [1, 8, 2], [9, 3, 2], [-3, 2, 1]] as const)
        for (let dy = -r; dy <= r; dy++) {
          const ww = Math.round(Math.sqrt(r * r - dy * dy));
          px(cx + ox - ww, G - (H - capH) - oy + dy, 2 * ww + 1, 1, '#fffae6');
        }
    } else if (tw === 'slippery') {
      // An ice sheet over the whole ground with glints, and on a wide card an ice ramp before the bombs.
      for (let x = 0; x < w; x++) {
        px(x, G - 1, 1, 1, x % 7 === 0 ? '#ffffff' : '#e6f8ff');
        px(x, G, 1, 2, x % 11 < 2 ? '#e6f8ff' : '#99d4ff');
        px(x, G + 2, 1, 1, '#5584e0');
      }
      for (let i = 0; i < 4; i++) {
        const gx = Math.floor((hash(i, 5) * w + tt * 24) % w);
        if (Math.floor(tt * 2 + i) % 3 === 0) continue;
        px(gx, G - 3, 1, 3, '#ffffff');
        px(gx - 1, G - 2, 3, 1, '#ffffff');
      }
    } else if (tw === 'bombRain' || tw === 'boostDay' || tw === 'rocketDay') {
      // The day's thing floats in the open sky over the cast, calm, as in the game (heroArt.ts): the BALLOON BUNCH,
      // the GOLDEN GEM, or the BIG ROCKET on a soft flame. A halo and an ink edge lift it off any land (REVIEW-12 #10).
      this.drawSkyHero(tw, tt, w, G);
    } else if ((tw === 'redDragon' || tw === 'meteorDay') && this.atlas !== null) {
      // Red Dragon Day: the red dragon hovers over the field facing the castle, as in the game (its own sheet).
      // Meteor Day: a big meteor over the field and two small ones higher up, their fire trails streaming behind.
      const narrow = w < 300;
      const tick = tt * 60;
      const db = this.dragonBox(w, G);
      if (tw === 'redDragon' && db !== null) {
        const bob = Math.round(Math.sin(tt * 1.6) * 1.5);
        this.blit(this.atlas, SPRITES[frameAt('dragon-red', tick)], db.x, db.y + bob);
      } else {
        const f = frameAt('meteor', tick);
        const r = SPRITES[f];
        this.blit(this.atlas, r, Math.round(w * (narrow ? 0.5 : 0.55)), Math.round(G * 0.36), false, 2);
        this.blit(this.atlas, SPRITES[frameAt('meteor', tick, 13)], Math.round(w * (narrow ? 0.78 : 0.8)), Math.round(G * 0.56));
        this.blit(this.atlas, SPRITES[frameAt('meteor', tick, 29)], Math.round(w * (narrow ? 0.82 : 0.86)), Math.round(G * 0.14));
      }
    } else if (tw === 'kingsDay' || tw === 'starShower') {
      // King's Day: the ROYAL CROWN floats over the field (the king sits in the bucket). Star Shower: a SHOOTING STAR
      // over the field and two small falling stars higher up.
      // The crown over the castle side, clear of the bombs and any sky bomb on the right; the star over the field.
      this.drawSkyHero(tw, tt, w, G);
      if (tw === 'starShower') {
        for (const [fx, fy, k] of [[0.3, 0.2, 0], [0.86, 0.16, 1]] as const) {
          const x = Math.round(w * fx);
          const y = Math.round(G * fy);
          for (let i = 0; i < 9; i++) px(x - i, y - Math.round(i * 0.7), 1, 1, i < 2 ? '#fffae6' : k === 0 ? '#f5b0e4' : '#99d4ff');
          px(x - 1, y, 3, 1, '#fff58c');
          px(x, y - 1, 1, 3, '#fff58c');
        }
      }
    } else if (tw === 'gooseDay' && this.atlas !== null) {
      // Geese flying over the castle and the field, toward the bombs: a big V and a small one higher up.
      const narrow = w < 300;
      const tick = tt * 60;
      const bob = Math.round(Math.sin(tt * 1.8));
      this.blit(this.atlas, SPRITES[frameAt('geese', tick)], Math.round(w * (narrow ? 0.42 : 0.46)), Math.round(G * 0.44) + bob, true);
      this.blit(this.atlas, SPRITES[frameAt('geese', tick, 9)], Math.round(w * (narrow ? 0.7 : 0.7)), Math.round(G * (narrow ? 0.3 : 0.24)) - bob, true);
    } else if (tw === 'fireworkNight') {
      // Fireworks bursting over the night field: rings of coloured sparks that open, then fade, one after another.
      const narrow = w < 300;
      const bursts: readonly [number, number, string, string][] = [
        [narrow ? 0.5 : 0.48, 0.3, '#ff8fb4', '#fff58c'],
        [narrow ? 0.82 : 0.7, 0.18, '#99d4ff', '#fffae6'],
        [narrow ? 0.2 : 0.3, 0.14, '#fff58c', '#fa8a1a'],
      ];
      bursts.forEach(([fx, fy, c1, c2], i) => {
        const p = tt === 0 ? 0.6 : ((tt / 2.4 + i * 0.33) % 1);
        const R = Math.round((narrow ? 12 : 16) * Math.min(1, p * 2.2));
        const cx = Math.round(w * fx);
        const cy = Math.round(G * fy + p * 4);
        if (p > 0.92) return;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          for (let d = 0; d < 3; d++) {
            const rr = R - d * 3;
            if (rr <= 0) continue;
            px(cx + Math.round(Math.cos(a) * rr), cy + Math.round(Math.sin(a) * rr), d === 0 ? 2 : 1, d === 0 ? 2 : 1, d === 0 ? c1 : c2);
          }
        }
        px(cx - 1, cy - 1, 3, 3, '#ffffff');
      });
    } else if (tw === 'tailwind') {
      // The GUST itself, turning in the open sky on the right, as in the game (heroArt.ts).
      this.drawSkyHero(tw, tt, w, G);
      // Leaves streaming right across the card, low and high.
      for (let i = 0; i < 12; i++) {
        const x = Math.floor((hash(i, 7) * (w + 10) + tt * (60 + 40 * hash(i, 8))) % (w + 10)) - 5;
        const y = Math.floor(G * (0.3 + 0.6 * hash(i, 9)) + Math.sin(tt * 3 + i) * 3);
        px(x, y, 2, 2, i % 2 === 0 ? '#6abe30' : '#fac832');
        px(x + 1, y + 2, 1, 1, '#2f6a1e');
      }
    }
  }

  /**
   * The day's thing that floats in the sky, or null: where it hangs (card px), its reach `r` from the anchor, and its
   * picture. drawSkyHero draws it; sky() keeps clouds out of its box.
   */
  private skyHero(tw: TwistId | null, tt: number, w: number, G: number): { x: number; y: number; r: number; edge?: false; halo?: string; art: (plot: Plot) => void } | null {
    const narrow = w < 300;
    const bob = Math.round(Math.sin(tt * 1.4) * 1.5);
    if (tw === 'bombRain') {
      const R = narrow ? 26 : 32;
      return { x: Math.round(w * (narrow ? 0.52 : 0.58)), y: Math.round(G * 0.42) + bob, r: R, art: (pl) => balloonBunchArt(pl, R, tt) };
    }
    if (tw === 'boostDay') {
      const R = narrow ? 13 : 16;
      return { x: Math.round(w * (narrow ? 0.64 : 0.62)), y: Math.round(G * 0.47) + bob, r: R + 7, art: (pl) => goldenGemArt(pl, R, tt) };
    }
    if (tw === 'rocketDay') {
      const L = narrow ? 44 : 56;
      return { x: Math.round(w * (narrow ? 0.62 : 0.6)), y: Math.round(G * 0.45) + bob, r: Math.round(L * 0.62), art: (pl) => bigRocketArt(pl, L, tt) };
    }
    if (tw === 'kingsDay') {
      const R = narrow ? 13 : 16;
      return { x: Math.round(w * (narrow ? 0.46 : 0.44)), y: Math.round(G * (narrow ? 0.45 : 0.42)) + bob, r: R + 2, art: (pl) => crownArt(pl, R, tt) };
    }
    if (tw === 'starShower') {
      const R = narrow ? 12 : 15;
      return { x: Math.round(w * (narrow ? 0.68 : 0.64)), y: Math.round(G * 0.46) + bob, r: R + 2, art: (pl) => shootingStarArt(pl, R, tt) };
    }
    if (tw === 'tailwind') {
      const L = Math.round(w * (narrow ? 0.62 : 0.56));
      return { x: Math.round(w * (narrow ? 0.62 : 0.66)), y: Math.round(G * (narrow ? 0.48 : 0.42)), r: Math.round(L / 2), edge: false, halo: '', art: (pl) => windBandArt(pl, L, tt) };
    }
    return null;
  }

  private heroCanvas: HTMLCanvasElement | null = null;
  private heroUp: HTMLCanvasElement | null = null;
  /** The last outlined hero frame: its plot signature and solid box (heroUp holds its enlarged picture). */
  private heroKey = -1;
  private heroBox = { x0: 0, y0: 0, x1: -1, y1: -1 };

  /**
   * The day's sky thing, lifted off the land behind it (REVIEW-12 #10): a soft stepped cream halo behind it, then the
   * picture with a 1 px ink edge round its solid pixels (faint pixels, such as a haze or a trail, get no edge). It is
   * plotted at art pixels and enlarged by the whole factor with nearest neighbour, as blit does.
   */
  private drawSkyHero(tw: TwistId, tt: number, w: number, G: number): void {
    const h = this.skyHero(tw, tt, w, G);
    if (h === null) return;
    const E = h.r * 4 + 8;
    const size = 2 * E;
    // The art is whole pixels with a few frames (a rounded bob, rays that toggle): a frame equal to the last one reuses
    // its outlined, enlarged picture, with no pixel readback or upscale (docs/perf.md perf9).
    let key = (size * 31 + this.up) * 2 + (h.edge === false ? 1 : 0);
    h.art((x, y, ww, hh, col, a = 1) => {
      key = (Math.imul(key, 16777619) ^ (Math.round(x) * 7919 + Math.round(y) * 104729 + ww * 31 + hh)) >>> 0;
      key = (Math.imul(key, 16777619) ^ (col + Math.round(a * 255) * 16777216)) >>> 0;
    });
    if (key !== this.heroKey || this.heroUp === null) this.outlineHero(h, E, size, key);
    const { x0, y0, x1, y1 } = this.heroBox;
    if (x1 < x0 || this.heroUp === null) return;
    this.paintHero(h, E, size, x0, y0, x1, y1, this.heroUp);
  }

  /** Plots the hero frame, inks its edge, finds its solid box, and enlarges it into heroUp. */
  private outlineHero(h: NonNullable<ReturnType<Scene['skyHero']>>, E: number, size: number, key: number): void {
    this.heroKey = -1;
    this.heroBox = { x0: 0, y0: 0, x1: -1, y1: -1 };
    this.heroCanvas ??= document.createElement('canvas');
    this.heroUp ??= document.createElement('canvas');
    const c = this.heroCanvas;
    if (c.width !== size) {
      c.width = size;
      c.height = size;
    }
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g === null) return;
    g.clearRect(0, 0, size, size);
    h.art((x, y, ww, hh, col, a = 1) => {
      g.globalAlpha = a;
      g.fillStyle = `#${col.toString(16).padStart(6, '0')}`;
      g.fillRect(Math.round(E + x), Math.round(E + y), ww, hh);
    });
    g.globalAlpha = 1;
    // The ink edge: a clear or faint pixel next to a solid one turns ink.
    const img = g.getImageData(0, 0, size, size);
    const d = img.data;
    const solid = (i: number): boolean => (d[i * 4 + 3] ?? 0) >= 170;
    const edge: number[] = [];
    let x0 = size;
    let y0 = size;
    let x1 = 0;
    let y1 = 0;
    for (let y = 1; y < size - 1; y++)
      for (let x = 1; x < size - 1; x++) {
        const i = y * size + x;
        if ((d[i * 4 + 3] ?? 0) > 0) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
        if (h.edge === false || solid(i)) continue;
        if (solid(i - 1) || solid(i + 1) || solid(i - size) || solid(i + size)) edge.push(i);
      }
    for (const i of edge) {
      const a = (d[i * 4 + 3] ?? 0) / 255;
      // Ink over whatever faint colour was there.
      d[i * 4] = Math.round(0x1b * (1 - a * 0.3) + (d[i * 4] ?? 0) * a * 0.3);
      d[i * 4 + 1] = Math.round(0x19 * (1 - a * 0.3) + (d[i * 4 + 1] ?? 0) * a * 0.3);
      d[i * 4 + 2] = Math.round(0x2e * (1 - a * 0.3) + (d[i * 4 + 2] ?? 0) * a * 0.3);
      d[i * 4 + 3] = 235;
    }
    g.putImageData(img, 0, 0);
    if (x1 < x0) {
      this.heroKey = key;
      return;
    }
    // Enlarged by the whole factor; paintHero draws it under the card's scale.
    const u = this.heroUp;
    if (u.width !== size * this.up) {
      u.width = size * this.up;
      u.height = size * this.up;
    }
    const ug = u.getContext('2d');
    if (ug === null) return;
    ug.imageSmoothingEnabled = false;
    ug.clearRect(0, 0, u.width, u.height);
    ug.drawImage(c, 0, 0, u.width, u.height);
    this.heroBox = { x0, y0, x1, y1 };
    this.heroKey = key;
  }

  /** The halo, then the enlarged hero frame, at the hero's place this frame. */
  private paintHero(h: NonNullable<ReturnType<Scene['skyHero']>>, E: number, size: number, x0: number, y0: number, x1: number, y1: number, u: HTMLCanvasElement): void {
    // The halo: two stepped ellipses round the picture's solid box, pale and see-through.
    const ctx = this.ctx;
    const hx = (x0 + x1) / 2 - E + h.x;
    const hy = (y0 + y1) / 2 - E + h.y;
    const rx = (x1 - x0) / 2;
    const ry = (y1 - y0) / 2;
    // No halo for Tail Wind's wind band: its streaks carry their own blue underside.
    ctx.fillStyle = h.halo ?? 'rgba(255,250,230,0.2)';
    for (const pad of h.halo === '' ? [] : [7, 3]) {
      const ax = rx + pad;
      const ay = ry + pad;
      for (let y = -Math.ceil(ay); y <= Math.ceil(ay); y++) {
        const half = Math.round(ax * Math.sqrt(Math.max(0, 1 - (y * y) / (ay * ay))));
        if (half > 0) ctx.fillRect(Math.round(hx - half), Math.round(hy + y), 2 * half, 1);
      }
    }
    ctx.drawImage(u, h.x - E, h.y - E, size, size);
  }
}

/**
 * Tail Wind Day's wind on the splash (REVIEW-12 follow-up: the round GUST read as a blue disc of dashes): a band of
 * four long wavy streaks blowing right, white over a blue underside, each ending in a small curl, with two leaves
 * tumbling along. Centred on its anchor, `L` art px long. `t` slides the waves and the leaves along.
 */
function windBandArt(plot: Plot, L: number, t: number): void {
  const streaks: readonly [number, number, number, number][] = [
    // [dy, start (0..1 of L), length (0..1), wave phase]
    [-11, 0.05, 0.8, 0],
    [-3, 0.22, 0.78, 1.7],
    [5, 0, 0.7, 3.1],
    [12, 0.3, 0.6, 4.4],
  ];
  const slide = t * 2.4;
  for (const [dy, s0, len, ph] of streaks) {
    const x0 = Math.round(-L / 2 + s0 * L);
    const n = Math.round(len * L);
    let ex = x0;
    let ey = dy;
    for (let i = 0; i < n; i++) {
      const x = x0 + i;
      const y = Math.round(dy + Math.sin(i / 14 + ph - slide) * 1.4);
      // The tail is thin and faint: one white row for its first third, then a white body over a blue underside.
      if (i < n * 0.33) plot(x, y, 1, 1, 0xffffff, 0.55 + 0.45 * (i / (n * 0.33)));
      else {
        plot(x, y - 1, 1, 2, 0xffffff);
        plot(x, y + 1, 1, 1, 0x5584e0);
      }
      ex = x;
      ey = y;
    }
    // The curl: three quarters of a turn up and back over the streak's head, white over its blue underside.
    const R = 4;
    for (let k = 0; k <= 16; k++) {
      const a = Math.PI / 2 - (k / 16) * Math.PI * 1.5;
      const cx = Math.round(ex + Math.cos(a) * R);
      const cy = Math.round(ey - R + Math.sin(a) * R);
      plot(cx, cy + 1, 1, 1, 0x5584e0);
      plot(cx, cy - 1, 1, 2, 0xffffff);
    }
  }
  // Two leaves tumbling along the band: a green one and a gold one, 4 by 3 with a dark edge and a stem.
  for (const [fx, dy, leaf, dark] of [[0.3, -7, 0x6abe30, 0x2f6a1e], [0.72, 9, 0xfac832, 0x7a4a12]] as const) {
    const x = Math.round(-L / 2 + ((fx + t * 0.12) % 1) * L);
    const y = Math.round(dy + Math.sin(t * 3 + fx * 9) * 2);
    const flip = Math.floor(t * 4 + fx * 10) % 2 === 0;
    plot(x, y - 1, 4, 1, dark);
    plot(x - 1, y, 6, 2, dark);
    plot(x, y + 2, 4, 1, dark);
    plot(x, y, 4, 2, leaf);
    plot(x + 1, y, 2, 1, 0xffffff, 0.5);
    plot(flip ? x - 2 : x + 5, flip ? y + 2 : y - 1, 1, 1, dark);
  }
}
