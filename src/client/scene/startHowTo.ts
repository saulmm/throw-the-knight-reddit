import type { FlierId } from '../../shared/sim/types';
import { HAND } from './shared';

/**
 * How to play, almost without words: four small looping pixel panels drawn
 * with the game's own sprite sheets (the catapult and the commander, the
 * knight, the bombs and their blasts, the digit glyphs, the ui icons), each
 * with a caption of at most five words and, on desktop, the key caps.
 *
 * Each panel is a canvas at the art size (96 x 64 art px) drawn at an
 * integer multiple of its CSS size times the device pixel ratio, nearest
 * neighbour; the CSS then fits it to its cell (sharp bilinear, as the scene).
 * One requestAnimationFrame loop runs while the sheet is open; stop() ends it.
 * Reduced motion: each panel holds one telling frame.
 */

type Rect = { x: number; y: number; w: number; h: number };
type SheetJson = { frames: Record<string, Rect>; anims: Record<string, { frames: string[]; holds: number[] }>; points?: Record<string, unknown> };

const PNGS = import.meta.glob('../../../assets/sprites/gba/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const JSONS = import.meta.glob('../../../assets/sprites/gba/*.json', { eager: true, import: 'default' }) as Record<string, SheetJson>;
const UI_PNG = import.meta.glob('../../../assets/sprites/gba/ui/ui.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const UI_JSON = import.meta.glob('../../../assets/sprites/gba/ui/ui.json', { eager: true, import: 'default' }) as Record<string, SheetJson>;

/** Art size of one panel. */
const AW = 96;
const AH = 64;

/** Colours from the style sheet ramps (art/gba/style.ts), as the scene's sky, grass, and earth. */
const C = {
  ink: '#1b192e',
  sky: '#99d4ff',
  skyHi: '#e0faff',
  grass: '#5cc45c',
  grassHi: '#a6e36b',
  earth: '#9c5a3c',
  earthLo: '#6b3a2e',
  gold: '#fac832',
  goldHi: '#fff58c',
  red: '#eb493b',
  cream: '#fffae6',
  stone: '#afb7c7',
  blue: '#5584e0',
};

type Sprite = { img: HTMLImageElement; json: SheetJson };
const cache = new Map<string, Sprite>();

function sheet(name: string): Sprite | null {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  const isUi = name === 'ui';
  const png = isUi ? Object.values(UI_PNG)[0] : Object.entries(PNGS).find(([p]) => p.endsWith(`/${name}.png`))?.[1];
  const json = isUi ? Object.values(UI_JSON)[0] : Object.entries(JSONS).find(([p]) => p.endsWith(`/${name}.json`))?.[1];
  if (png === undefined || json === undefined) return null;
  const img = new Image();
  img.src = png;
  const s = { img, json };
  cache.set(name, s);
  return s;
}

/** The frame of an animation at a time in seconds (holds are in 60 Hz ticks), looping or held on its last frame. */
function frameAt(s: Sprite, anim: string, sec: number, loop = true): Rect | null {
  const a = s.json.anims[anim];
  if (a === undefined) return null;
  const total = a.holds.reduce((t, h) => t + h, 0);
  let tick = Math.floor(sec * 60);
  tick = loop ? ((tick % total) + total) % total : Math.min(tick, total - 1);
  for (let i = 0; i < a.frames.length; i++) {
    tick -= a.holds[i] ?? 1;
    if (tick < 0) return s.json.frames[a.frames[i] ?? ''] ?? null;
  }
  return s.json.frames[a.frames[a.frames.length - 1] ?? ''] ?? null;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** Draws in art pixels on a canvas that is `k` device pixels per art pixel. */
class Pen {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly k: number
  ) {}

  rect(x: number, y: number, w: number, h: number, col: string, alpha = 1): void {
    const c = this.ctx;
    c.globalAlpha = alpha;
    c.fillStyle = col;
    c.fillRect(Math.round(x) * this.k, Math.round(y) * this.k, Math.round(w) * this.k, Math.round(h) * this.k);
    c.globalAlpha = 1;
  }

  /** A sheet frame with its top left at (x, y); `cx, cy` rotate it about that art point (radians). */
  blit(s: Sprite | null, r: Rect | null, x: number, y: number, o: { flip?: boolean; alpha?: number; rot?: number; cx?: number; cy?: number } = {}): void {
    if (s === null || r === null || !s.img.complete || s.img.naturalWidth === 0) return;
    const c = this.ctx;
    const k = this.k;
    c.save();
    c.globalAlpha = o.alpha ?? 1;
    const px = Math.round(x) * k;
    const py = Math.round(y) * k;
    if (o.rot !== undefined && o.rot !== 0) {
      const cx = (o.cx ?? r.w / 2) * k;
      const cy = (o.cy ?? r.h / 2) * k;
      c.translate(px + cx, py + cy);
      c.rotate(o.rot);
      c.translate(-cx, -cy);
    } else c.translate(px, py);
    if (o.flip === true) {
      c.translate(r.w * k, 0);
      c.scale(-1, 1);
    }
    c.drawImage(s.img, r.x, r.y, r.w, r.h, 0, 0, r.w * k, r.h * k);
    c.restore();
  }

  /** A string in the digit glyphs (0-9 . m ! x), small size, its left edge at x. Returns the width. */
  digits(text: string, x: number, y: number, alpha = 1): number {
    const s = sheet('digits');
    if (s === null) return 0;
    const chars = String(s.json.points?.['chars'] ?? '');
    const anim = s.json.anims['small'];
    let cx = x;
    for (const ch of text) {
      const r = s.json.frames[anim?.frames[chars.indexOf(ch)] ?? ''];
      if (r === undefined) continue;
      this.blit(s, r, cx, y, { alpha });
      cx += r.w - 1;
    }
    return cx - x;
  }

  /** The pointing glove of the first-throw hints, its fingertip at (x, y); `down` presses it 1 px. */
  glove(x: number, y: number, down: boolean): void {
    const dy = down ? 1 : 0;
    HAND.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch === '.') return;
        this.rect(x - 3 + i, y + j + dy, 1, 1, ch === 'k' ? C.ink : ch === 's' ? C.stone : '#ffffff');
      })
    );
  }

  /** A tap ring: four ticks around a point that spread and fade over `t` 0..1. */
  ring(x: number, y: number, t: number): void {
    if (t <= 0 || t >= 1) return;
    const d = 3 + Math.round(t * 4);
    const a = 1 - t;
    this.rect(x - 1, y - d - 1, 2, 2, C.goldHi, a);
    this.rect(x - 1, y + d - 1, 2, 2, C.goldHi, a);
    this.rect(x - d - 1, y - 1, 2, 2, C.goldHi, a);
    this.rect(x + d - 1, y - 1, 2, 2, C.goldHi, a);
  }

  /** The sky, a pale far hill, and the grass and earth strip; `scroll` moves the near details left. */
  field(groundY: number, scroll: number): void {
    this.rect(0, 0, AW, AH, C.sky);
    this.rect(0, 0, AW, 10, C.skyHi, 0.6);
    for (let x = 0; x < AW; x++) {
      const h = Math.round(5 + 4 * Math.sin((x + scroll * 0.2) / 13));
      this.rect(x, groundY - h, 1, h, '#c9ecff');
    }
    this.rect(0, groundY, AW, AH - groundY, C.earth);
    this.rect(0, groundY, AW, 3, C.grass);
    this.rect(0, groundY, AW, 1, C.grassHi);
    this.rect(0, groundY + 3, AW, 1, C.earthLo);
    // Grass tufts and pebbles pass by: speed shows in the ground.
    for (let i = 0; i < 8; i++) {
      const gx = (((i * 23 - scroll) % (AW + 8)) + AW + 8) % (AW + 8) - 4;
      this.rect(gx, groundY - 1, 1, 1, C.grass);
      this.rect(gx + 2, groundY - 2, 1, 2, C.grass);
      this.rect(gx + 5, groundY + 6 + (i % 3) * 3, 2, 1, C.earthLo);
    }
  }
}

/** One panel: a canvas, a caption, key caps, and a draw function of the loop time. */
type Panel = { cv: HTMLCanvasElement; pen: Pen | null; loop: number; still: number; draw: (pen: Pen, t: number) => void };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

// ------------------------------------------------------------ the four panels
/** 1. Tap for the angle (the arm sweeps), tap for the power (the gauge fills to gold), and he flies. */
function aimPanel(flier: FlierId): Panel['draw'] {
  return (pen, t) => {
    const L = sheet('launcher');
    const M = sheet('monk');
    const K = sheet(`knight-${flier}`);
    const gy = 61;
    const lx = 9;
    const ly = gy - 55;
    pen.field(gy, 0);
    const arms = (L?.json.points?.['cups'] as [number, number][] | undefined) ?? [];
    // 0-1.4 s: the arm sweeps; tap at 1.4 locks it at frame 4 (the gold angle).
    const tap1 = 1.4;
    const tap2 = 2.6;
    let armI: number;
    if (t < tap1) {
      const u = (t / 0.7) % 2;
      armI = Math.round((u < 1 ? u : 2 - u) * 4);
    } else if (t < tap2 + 0.15) armI = 4;
    else armI = 8;
    const armKey = (n: string): Rect | null => L?.json.frames[`${n}-${armI}`] ?? null;
    // The commander: crank, then raise, then strike.
    const mAnim = t < tap1 ? 'crank' : t < tap2 ? 'raise' : 'strike';
    const mT = t < tap1 ? t : t < tap2 ? (t - tap1) * 0.6 : t - tap2;
    pen.blit(M, M !== null ? frameAt(M, mAnim, mT, mAnim === 'crank') : null, lx - 12, gy - 31);
    pen.blit(L, L?.json.frames['base-0'] ?? null, lx, ly);
    pen.blit(L, armKey('arm'), lx, ly);
    // The knight in the cup until the hit, then away up and right.
    const cup = arms[armI] ?? [40, 10];
    const [kcx, kcy] = (K?.json.points?.['centre'] as [number, number] | undefined) ?? [12, 13];
    if (t < tap2 + 0.12) pen.blit(K, K !== null ? frameAt(K, 'loaded', t) : null, lx + cup[0] - kcx, ly + cup[1] - kcy - 2);
    else {
      const f = (t - tap2 - 0.12) / 0.9;
      pen.blit(K, K !== null ? frameAt(K, 'fly', t) : null, lx + cup[0] - kcx + f * 70, ly + cup[1] - kcy - 4 - f * 34 + f * f * 10, { rot: -0.5 + f * 0.6 });
    }
    pen.blit(L, armKey('front'), lx, ly);
    // The power gauge beside the catapult: gold at the top.
    const gx = 88;
    const gh = 40;
    const gtop = gy - gh - 6;
    pen.rect(gx - 1, gtop - 1, 7, gh + 2, C.ink);
    pen.rect(gx, gtop, 5, gh, C.cream);
    pen.rect(gx, gtop, 5, 8, C.goldHi);
    const fill = t < tap1 ? 0 : t < tap2 ? ease((t - tap1) / (tap2 - tap1 - 0.05)) * 0.92 + 0.0 : 0.95;
    const fh = Math.round(fill * gh);
    pen.rect(gx, gtop + gh - fh, 5, fh, fill > 0.8 ? C.gold : C.red);
    // The glove taps twice: on the arm, then on the gauge.
    const g1 = t < tap2 - 0.5;
    const tx = g1 ? 50 : gx + 2;
    const ty = g1 ? 34 : gtop + 6;
    const near = (a: number): boolean => t > a - 0.12 && t < a + 0.08;
    pen.glove(tx, ty + 2, near(tap1) || near(tap2));
    pen.ring(tx, ty, (t - tap1) / 0.35);
    pen.ring(tx, ty, (t - tap2) / 0.35);
  };
}

/** 2. BOOST sends him up and on; he falls onto a bomb, which kicks him high. */
function flyPanel(flier: FlierId): Panel['draw'] {
  return (pen, t) => {
    const K = sheet(`knight-${flier}`);
    const B = sheet('bomb-small');
    const F = sheet('boom-fire');
    const gy = 54;
    pen.field(gy, t * 60);
    // Height of the knight's centre over time: glide down, push up, glide, fall onto the bomb, blast up.
    const push = 0.7;
    const fall = 1.7;
    const hit = 2.25;
    let y: number;
    let rot = 0.15;
    let anim = 'fly';
    if (t < push) y = 22 + t * 12;
    else if (t < fall) {
      const u = t - push;
      y = 22 + push * 12 - 20 * u + 22 * u * u;
      if (u < 0.3) anim = 'flap';
      rot = u < 0.4 ? -0.35 : 0.1;
    } else if (t < hit) {
      const u = (t - fall) / (hit - fall);
      y = 24 + u * u * (gy - 10 - 24);
      rot = 0.6;
    } else {
      const u = t - hit;
      y = gy - 10 - 60 * u + 40 * u * u;
      rot = -0.6 + u * 0.8;
      anim = 'boost';
    }
    // The bomb waits on the ground ahead and slides in under him.
    const bx = 58 - Math.max(0, Math.min(1, (t - 1.2) / (hit - 1.2))) * 22;
    if (t < hit) pen.blit(B, B !== null ? frameAt(B, t > fall ? 'panic' : 'idle', t) : null, bx - 10, gy - 20);
    pen.blit(K, K !== null ? frameAt(K, anim, t) : null, 24, y - 13, { rot, cx: 12, cy: 13 });
    if (t >= hit && t < hit + 0.9 && F !== null) pen.blit(F, frameAt(F, 'size0', t - hit, false), bx - 25, gy - 44);
    // The one thumb button, centred low as in the flight HUD, lit while used.
    button(pen, Math.round(AW / 2) - 13, AH - 13, t > push - 0.05 && t < push + 0.25);
  };
}

/** A small BOOST chip (an up-and-forward arrow and a gem), 26 x 11, pressed when lit: the thumb button of the flight HUD. */
function button(pen: Pen, x: number, y: number, lit: boolean): void {
  const dy = lit ? 2 : 0;
  if (!lit) pen.rect(x + 1, y + 10, 24, 2, C.ink);
  pen.rect(x + 1, y + dy, 24, 10, C.ink);
  pen.rect(x, y + 1 + dy, 26, 8, C.ink);
  pen.rect(x + 1, y + 1 + dy, 24, 8, lit ? C.goldHi : C.cream);
  const cx = x + 13;
  const cy = y + 2 + dy;
  // The BOOST arrow (as on the button), then a gem: the charge it spends.
  ['..####', '....##', '...###', '..##.#', '.##...', '##....'].forEach((row, ry) =>
    [...row].forEach((ch, rx) => ch === '#' && pen.rect(cx - 9 + rx, cy + ry, 1, 1, '#2a2a7a'))
  );
  const gx = cx + 5;
  pen.rect(gx - 3, cy, 6, 1, C.ink);
  pen.rect(gx - 4, cy + 1, 8, 2, '#c05cd6');
  pen.rect(gx - 3, cy + 1, 2, 1, '#f0b4ff');
  pen.rect(gx - 3, cy + 3, 6, 1, '#8a3cb5');
  pen.rect(gx - 2, cy + 4, 4, 1, '#8a3cb5');
  pen.rect(gx - 1, cy + 5, 2, 1, C.ink);
}

/** 3. Bomb after bomb with no ground between: the combo climbs, and at x5 he catches fire. */
function comboPanel(flier: FlierId): Panel['draw'] {
  return (pen, t) => {
    const K = sheet(`knight-${flier}`);
    const B = sheet('bomb-small');
    const F = sheet('boom-fire');
    const X = sheet('fx');
    const gy = 56;
    const step = 0.62;
    const hits = 5;
    pen.field(gy, t * 40);
    const n = Math.min(hits, Math.floor(t / step));
    const u = (t % step) / step;
    // He hops in arcs from bomb to bomb; bombs hang at 30 art px.
    const by = 36;
    const kx = 30;
    const ky = n >= hits ? by - 14 - Math.min(1, (t - hits * step) / 0.6) * 10 : by - 10 - Math.sin(u * Math.PI) * 14;
    // The next bomb slides in from the right to meet him at the end of the arc.
    if (n < hits) pen.blit(B, B !== null ? frameAt(B, u > 0.6 ? 'panic' : 'idle', t) : null, kx + (1 - u) * 34 - 4, by - 6);
    // The last blast under him.
    const since = t - n * step;
    if (n > 0 && since < 0.5 && F !== null) pen.blit(F, frameAt(F, n >= 4 ? 'size1' : 'size0', since, false), kx - 18, by - 22);
    const fever = n >= 4 && (n > 4 || u > 0.98) ? true : n >= hits;
    if (fever && X !== null) pen.blit(X, frameAt(X, 'fever', t), kx - 10, ky - 15);
    pen.blit(K, K !== null ? frameAt(K, n >= hits ? 'cheer' : 'fly', t) : null, kx - 12, ky - 13, { rot: n >= hits ? 0 : -0.3 + u * 0.6, cx: 12, cy: 13 });
    // The combo in the digit glyphs, bigger with each step.
    if (n >= 1) {
      const text = `x${Math.min(n + (n >= hits ? 0 : 0), hits)}`;
      const pop = since < 0.12 ? -1 : 0;
      pen.digits(text, 60, 10 + pop, 1);
      if (n >= hits) {
        const U = sheet('ui');
        pen.blit(U, U !== null ? frameAt(U, 'flame', t) : null, 78, 6);
      }
    }
  };
}

/** 4. Five throws a day; the best one counts (a crown on it). */
function dayPanel(flier: FlierId): Panel['draw'] {
  return (pen, t) => {
    const K = sheet(`knight-${flier}`);
    const U = sheet('ui');
    pen.rect(0, 0, AW, AH, C.cream);
    pen.rect(0, AH - 3, AW, 3, C.stone, 0.5);
    // Five heads, one per throw (THROWS_PER_DAY), metres without the m so each number fits under its head.
    const dists = ['412', '655', '530', '298', '601'];
    const best = 1;
    for (let i = 0; i < dists.length; i++) {
      const at = 0.3 + i * 0.4;
      const vis = clamp01((t - at) / 0.2);
      if (vis <= 0) continue;
      const x = 2 + i * 18;
      const crowned = t > 2.4 && i === best;
      const dim = t > 2.4 && i !== best;
      const lift = crowned ? -Math.round(ease((t - 2.4) / 0.3) * 4) : 0;
      const head = K?.json.frames['loaded-0'] ?? null;
      if (head !== null) pen.blit(K, { x: head.x + 3, y: head.y, w: 18, h: 15 }, x + 3, 21 + lift + Math.round((1 - vis) * 4), { alpha: dim ? 0.35 : vis });
      // Two rows of numbers, alternating, so neighbours never touch.
      pen.digits(`${dists[i] ?? ''}`, x, (i % 2 === 0 ? 39 : 49) + lift, dim ? 0.35 : vis);
      if (crowned && U !== null) pen.blit(U, frameAt(U, 'crown', 0), x + 5, 10 + lift);
    }
  };
}

const PANELS: { make: (f: FlierId) => Panel['draw']; loop: number; still: number; caption: string; keyCaption?: string; keys: string[] }[] = [
  { make: aimPanel, loop: 3.8, still: 2.55, caption: 'Tap angle. Tap power.', keyCaption: 'Space: angle. Space: power.', keys: ['SPACE'] },
  { make: flyPanel, loop: 3.4, still: 2.32, caption: 'BOOST to fly higher. Hit bombs!', keys: ['SPACE'] },
  { make: comboPanel, loop: 4.4, still: 3.3, caption: '5 bombs in a row: ON\u00a0FIRE!', keys: [] },
  { make: dayPanel, loop: 4.2, still: 3.0, caption: 'Five throws. Best counts.', keys: [] },
];

/** The how-to-play panels, in `root` (the sheet's strip). */
export class HowTo {
  private readonly panels: Panel[] = [];
  private raf = 0;
  private readonly t0 = performance.now();

  constructor(
    private readonly root: HTMLElement,
    readonly keyboard: boolean,
    readonly still: boolean,
    flier: FlierId = 'balanced'
  ) {
    this.root.textContent = '';
    for (const p of PANELS) {
      const cv = el('canvas', 'st-how-cv');
      cv.width = AW;
      cv.height = AH;
      const caps = this.keyboard && p.keys.length > 0 ? el('div', 'st-keys', ...p.keys.map((k) => el('kbd', 'st-key', k))) : null;
      const cell = el('figure', 'st-how-cell', el('div', 'st-how-frame', cv), el('figcaption', 'st-how-cap', this.keyboard ? (p.keyCaption ?? p.caption) : p.caption));
      if (caps !== null) cell.append(caps);
      this.root.append(cell);
      this.panels.push({ cv, pen: null, loop: p.loop, still: p.still, draw: p.make(flier) });
    }
    // The sheets' images load once; until then a frame draws only the parts that are ready.
    this.fit();
    this.frame();
  }

  /** Sizes each canvas to an integer multiple of the art covering its CSS size in device pixels. */
  private fit(): void {
    const dpr = window.devicePixelRatio || 1;
    for (const p of this.panels) {
      const w = p.cv.getBoundingClientRect().width || AW * 2;
      const k = Math.max(1, Math.ceil((w * dpr) / AW));
      if (p.pen === null || p.pen.k !== k) {
        p.cv.width = AW * k;
        p.cv.height = AH * k;
        const ctx = p.cv.getContext('2d');
        if (ctx === null) continue;
        ctx.imageSmoothingEnabled = false;
        p.pen = new Pen(ctx, k);
      }
    }
  }

  private frame = (): void => {
    const sec = (performance.now() - this.t0) / 1000;
    for (const p of this.panels) {
      if (p.pen === null) continue;
      p.pen.ctx.clearRect(0, 0, p.cv.width, p.cv.height);
      p.draw(p.pen, this.still ? p.still : sec % p.loop);
    }
    // Reduced motion: a few frames until the sheets have loaded, then one still frame.
    if (this.still && sec > 1.5) return;
    this.raf = requestAnimationFrame(this.frame);
  };

  stop(): void {
    cancelAnimationFrame(this.raf);
  }
}
