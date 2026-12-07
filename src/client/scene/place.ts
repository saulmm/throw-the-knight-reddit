/**
 * Players shape tomorrow: the placement screen. After the day's scored
 * throws the result card invites "Leave a bomb for tomorrow's knights!" with
 * one button, Place my bomb (user, 2026-11-16: "the place-a-bomb thing is a
 * bit confusing"). The first time, one screen of three pictures says why:
 * your bomb with your name, a knight hits it tomorrow, "Your bomb launched 12
 * knights!". Then the placing screen: a live preview of the bomb in tomorrow's
 * real land at the chosen spot, with the player's u/name tag as others will
 * see it, and under it tomorrow's whole field as one strip where good spots
 * glow; the player drags along the strip (or taps a spot). "Place here" drops
 * it with a bounce; the confirmation shows it in the land with its tag. Once
 * placed, "Remove bomb" takes it back until tomorrow starts. All rules come
 * from the server's PlacementView (placeRules.ts); every call goes through the
 * session.
 *
 * DOM in #hud with one canvas drawn at the device's pixel grid. The strip is
 * a fisheye: the first 2000 m take three quarters of its width.
 */
import type { PlacementView } from '../../shared/api';
import { addDays, dateLabel } from '../../shared/days';
import { profileHeight, generateTerrain } from '../../shared/sim/terrain';
import { OBJECTS } from '../../shared/sim/tuning';
import type { Field } from '../../shared/sim/types';
import { biomeIndex, dayZones } from '../../shared/sim/zones';
import { PLACE_RULES } from '../../shared/placements';
import type { SheetJson } from '../gba/art';
import { closesIn, openBands, snapX, startX, viewCheck } from '../placeRules';
import { landFor, type Land } from '../gba/world';
import type { GameScene } from './GameScene';
import { gameSession } from './net';
import { tagText } from './tags';
import { UI_PNG, UI_SHEET, uiFrame, uiIcon, zoneColours, uiUrl } from './uiArt';
import './place.css';
import { groupInt } from '../../shared/format';

/** The strip's end: the last placeable metre and a little more (the field itself loops on far past it). */
const FIELD_LENGTH = PLACE_RULES.maxX + 50;

// ------------------------------------------------------------------ art
const PNGS = import.meta.glob('../../../assets/sprites/gba/{bomb-*,digits,knight-knight,blast-fire-0}.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const JSONS = import.meta.glob('../../../assets/sprites/gba/{bomb-*,digits,knight-knight,blast-fire-0}.json', { eager: true, import: 'default' }) as Record<string, SheetJson>;

const pngOf = (name: string): string | undefined => Object.entries(PNGS).find(([p]) => p.endsWith(`/${name}.png`))?.[1];
const jsonOf = (name: string): SheetJson | undefined => Object.entries(JSONS).find(([p]) => p.endsWith(`/${name}.json`))?.[1];

const images = new Map<string, HTMLImageElement>();
function image(name: string): HTMLImageElement | null {
  let img = images.get(name);
  if (img === undefined) {
    const url = pngOf(name);
    if (url === undefined) return null;
    img = new Image();
    img.src = url;
    images.set(name, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

let ui: HTMLImageElement | null = null;
function uiImage(): HTMLImageElement | null {
  if (ui === null) {
    ui = new Image();
    ui.src = UI_PNG;
  }
  return ui.complete && ui.naturalWidth > 0 ? ui : null;
}

/** The sheet of a placeable catalogue id (src/shared/placements.ts PLACEMENT_CATALOGUE). */
const KIND_SHEET: Record<string, string> = { bomb: 'bomb-small', spring: 'bomb-spring' };
const KIND_NAME: Record<string, string> = { bomb: 'black bomb', spring: 'spring bomb' };

/** A frame of a sheet's animation at a time in seconds (60 Hz ticks, looping). */
function frameAt(sheet: SheetJson, anim: string, t: number, phase = 0): { x: number; y: number; w: number; h: number } | undefined {
  const a = sheet.anims[anim] ?? sheet.anims['idle'];
  if (a === undefined) return undefined;
  const total = a.holds.reduce((s, h) => s + h, 0);
  let k = ((Math.floor(t * 60 + phase) % total) + total) % total;
  for (let i = 0; i < a.frames.length; i++) {
    const h = a.holds[i] ?? 1;
    if (k < h) return sheet.frames[a.frames[i] ?? ''];
    k -= h;
  }
  return sheet.frames[a.frames[0] ?? ''];
}

/** Palette ramps from art/gba/style.ts (outline, shade, base, light). */
const C = {
  ink: '#1b192e',
  ink2: '#363247',
  cream: '#fffae6',
  sky: ['#4662b8', '#77aee6', '#afe3fa', '#e0faff'],
  grass: ['#1d6150', '#389447', '#75c74c', '#d7f073'],
  earth: ['#662e3c', '#9e5942', '#d1945e', '#f2d08d'],
  gold: ['#943b1e', '#d97d21', '#fac832', '#fff58c'],
  red: ['#731d48', '#b2243c', '#eb493b', '#ffa273'],
  wood: ['#522534', '#854032', '#b87240', '#e0b365'],
} as const;

/** The map's fisheye: the first NEAR_M metres take NEAR_SHARE of its width. */
const NEAR_M = 2000;
const NEAR_SHARE = 0.75;

/** Seconds: the drop (fall, two bounces), then the tag. */
const DROP = { fall: 0.32, b1: 0.22, b2: 0.14 } as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

function dpr(): number {
  return Math.max(1, Math.round(window.devicePixelRatio || 1));
}

/** A pixel button in the result card's style. */
function button(label: string, main: boolean, onTap: (b: HTMLButtonElement) => void, ...kids: Node[]): HTMLButtonElement {
  const b = el('button', main ? 'uc-btn uc-main' : 'uc-btn', ...kids, label);
  b.type = 'button';
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap(b);
  });
  return b;
}

/** A sprite frame as a small DOM canvas (the kind picker). */
function spriteIcon(sheetName: string, scale: number, cls: string): HTMLCanvasElement {
  const cv = el('canvas', cls);
  const sheet = jsonOf(sheetName);
  const r = sheet === undefined ? undefined : frameAt(sheet, 'idle', 0);
  if (r === undefined) return cv;
  const k = scale * dpr();
  cv.width = r.w * k;
  cv.height = r.h * k;
  cv.style.width = `${r.w * scale}px`;
  cv.style.height = `${r.h * scale}px`;
  const draw = (): void => {
    const img = image(sheetName);
    const ctx = cv.getContext('2d');
    if (img === null || ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  };
  if (image(sheetName) !== null) draw();
  else images.get(sheetName)?.addEventListener('load', draw, { once: true });
  return cv;
}

// ------------------------------------------------------------------ the land preview
/** Layer pixels of the land: images by URL, loaded once. */
const landImgs = new Map<string, HTMLImageElement>();
function landImg(url: string): HTMLImageElement | null {
  let img = landImgs.get(url);
  if (img === undefined) {
    img = new Image();
    img.src = url;
    landImgs.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * Tomorrow's real land (the game's baked sky, far, mid and ground strips) centred on metre m0, as the game draws it:
 * `k` device px per layer px (one pixel density with the sprites), the ground line at device row `groundY` for m0, the
 * ground strip raised by the day's hills in slices.
 */
function drawLand(ctx: CanvasRenderingContext2D, land: Land, terrain: Field['terrain'], m0: number, W: number, H: number, k: number, groundY: number, backdrop = true): void {
  const ppm = land.pxPerM;
  const h0 = profileHeight(terrain, m0);
  const sky = land.skyAt(m0);
  ctx.fillStyle = sky?.skyHigh ?? C.sky[1];
  ctx.fillRect(0, 0, W, H);
  const skyImg = sky === null ? null : landImg(sky.url);
  if (sky !== null && skyImg !== null) {
    const top = Math.round(groundY - sky.heightPx * k);
    const tw = sky.widthPx * k;
    for (let x = -(((m0 * ppm * 0.05 * k) % tw) + tw) % tw; x < W; x += tw) {
      // Above its top row: that row stretched up (zones.json: the top rows are one flat colour).
      if (top > 0) ctx.drawImage(skyImg, 0, 0, sky.widthPx, 1, Math.round(x), 0, tw, top);
      ctx.drawImage(skyImg, Math.round(x), top, tw, sky.heightPx * k);
    }
  }
  // backdrop false: only the sky and the ground (the explainer's small pictures, where the hills would fill the frame).
  for (const sp of land.strips) {
    if (!backdrop && sp.kind !== 'ground') continue;
    const camU = m0 * ppm * sp.parallax + sp.originPx;
    const top = groundY - (sp.heightPx - sp.baseline) * k;
    const i0 = Math.max(0, Math.floor((camU - W / 2 / k) / sp.tileW));
    const i1 = Math.min(sp.urls.length - 1, Math.floor((camU + W / 2 / k) / sp.tileW));
    for (let i = i0; i <= i1; i++) {
      const img = landImg(sp.urls[i] ?? '');
      if (img === null) continue;
      const sx = W / 2 + (i * sp.tileW - camU) * k;
      if (sp.kind !== 'ground') {
        ctx.drawImage(img, Math.round(sx), Math.round(top), img.width * k, img.height * k);
        continue;
      }
      for (let u = 0; u < img.width; u += 2) {
        const x = Math.round(sx + u * k);
        if (x < -2 * k || x > W) continue;
        const m = (i * sp.tileW + u - sp.originPx) / ppm;
        const dy = Math.round((profileHeight(terrain, m) - h0) * ppm) * k;
        ctx.drawImage(img, u, 0, Math.min(2, img.width - u), img.height, x, Math.round(top - dy), 2 * k, img.height * k);
      }
    }
  }
}

/** A placed object's owner tag as the game draws it (tags.ts): cream bold letters with an ink edge, bottom centre at (x, bottom). */
function drawTag(ctx: CanvasRenderingContext2D, text: string, x: number, bottom: number, px: number): void {
  ctx.font = `700 ${Math.round(px)}px "Pixelify Sans", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.round((px * 5) / 22);
  ctx.strokeStyle = C.ink;
  ctx.strokeText(text, Math.round(x), Math.round(bottom));
  ctx.fillStyle = C.cream;
  ctx.fillText(text, Math.round(x), Math.round(bottom));
}

/** A sprite frame with its bottom centre at (x, y), `T` device px per texel. */
function drawFrame(ctx: CanvasRenderingContext2D, name: string, anim: string, t: number, x: number, y: number, T: number, alpha = 1): void {
  const sheet = jsonOf(name);
  const img = image(name);
  if (sheet === undefined || img === null) return;
  const r = frameAt(sheet, anim, t);
  if (r === undefined) return;
  const up = Number(sheet.points['upscale'] ?? 1) || 1;
  const w = (r.w * T) / up;
  const h = (r.h * T) / up;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, r.x, r.y, r.w, r.h, Math.round(x - w / 2), Math.round(y - h), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

/** The player's tag text ("u/name", or "you" logged out). */
function myTag(): string {
  return tagText(gameSession()?.playerName ?? 'you');
}

/** Whether this device has seen the three-picture explainer. */
const HOW_KEY = 'moe:placeHow';
function seenHow(): boolean {
  try {
    return localStorage.getItem(HOW_KEY) === '1';
  } catch {
    return false;
  }
}
function markHow(): void {
  try {
    localStorage.setItem(HOW_KEY, '1');
  } catch {
    // No storage: the explainer shows again next time, which does no harm.
  }
}

/** Device px per layer px for a CSS scale, kept whole so the pixels stay square. */
function texel(cssPerTexel: number): number {
  return Math.max(1, Math.round(cssPerTexel * dpr()));
}

/** Sizes a canvas's backing store to its CSS box at the device's pixel grid. */
function fit(cv: HTMLCanvasElement): void {
  const k = dpr();
  const w = Math.max(1, Math.round(cv.clientWidth * k));
  const h = Math.max(1, Math.round(cv.clientHeight * k));
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
}

// ------------------------------------------------------------------ the screen
type Mode = 'loading' | 'edit' | 'sending' | 'placed' | 'failed';

/** CSS px: the strip's side margin (the big bomb never clips), the soil band under the ground line, the hills' height. */
const STRIP = { pad: 34, soil: 46, hills: 16 } as const;
/** CSS px per art texel of the big bomb on the strip, and of the metre board over it. */
const BOMB_TEXEL = 2;
const BOARD_TEXEL = 2;
/** CSS px: a blocked run on the strip narrower than this, between lit ones, shows lit. */
const LIT_CLOSE = 8;

class PlaceScreen {
  private readonly gs: GameScene;
  private readonly onClose: (view: PlacementView | null) => void;
  private view: PlacementView | null = null;
  private terrain: Field['terrain'] | null = null;
  /** The terrain's lowest and highest ground on the strip, for the hill line. */
  private hRange: [number, number] = [0, 1];
  /** The open bands, sorted. */
  private bands: [number, number][] = [];
  private mode: Mode = 'loading';
  private kind = 'bomb';
  /** The bomb's metre (float while it glides) and where it glides to. */
  private cx = 400;
  private target: number | null = null;
  private t = 0;
  private dropT = -1;
  private raf = 0;
  private last = 0;
  private drag: { id: number } | null = null;
  private failNote = '';
  private colY = new Int32Array(0);
  private colKey = '';

  private readonly wrap: HTMLDivElement;
  private readonly line: HTMLDivElement;
  private readonly strip: HTMLDivElement;
  private readonly cv: HTMLCanvasElement;
  private readonly tag: HTMLDivElement;
  private readonly kinds: HTMLDivElement;
  private readonly actions: HTMLDivElement;
  private readonly date: HTMLSpanElement;
  /** The live preview: the bomb in tomorrow's real land at the chosen spot, with the player's tag. */
  private readonly view_: HTMLDivElement;
  private readonly pv: HTMLCanvasElement;
  private readonly note: HTMLSpanElement;
  /** The first-time explainer: three pictures, then straight to placing. */
  private readonly how: HTMLDivElement;
  private readonly howCv: HTMLCanvasElement[] = [];
  private explaining = !seenHow();
  /** Tomorrow's land and hills before the view loads (the explainer draws in them). */
  private readonly tomorrow: string;
  private readonly tomorrowTerrain: Field['terrain'];

  constructor(gs: GameScene, onClose: (view: PlacementView | null) => void) {
    this.gs = gs;
    this.onClose = onClose;
    this.tomorrow = addDays(gs.field.day, 1);
    this.tomorrowTerrain = generateTerrain(this.tomorrow);
    this.date = el('span', 'pl-date', dateLabel(this.tomorrow));
    this.line = el('div', 'pl-line', '');
    this.line.setAttribute('aria-live', 'polite');
    this.cv = el('canvas', 'pl-cv');
    this.tag = el('div', 'pl-tag', '');
    this.strip = el('div', 'pl-strip', this.cv, this.tag);
    this.strip.setAttribute('aria-label', 'Tomorrow’s field: drag the bomb along it');
    this.kinds = el('div', 'pl-kinds');
    this.actions = el('div', 'pl-actions');
    this.pv = el('canvas', 'pl-pv');
    this.note = el('span', 'pl-view-note', 'What knights will see');
    this.view_ = el('div', 'pl-view', this.pv, this.note);
    const steps: [string, string][] = [
      ['1', 'Your bomb, with your name'],
      ['2', 'Tomorrow, knights hit it and fly'],
      ['3', 'We count every knight it launches'],
    ];
    this.how = el(
      'div',
      'pl-explain',
      ...steps.map(([n, words]) => {
        const cv = el('canvas', 'pl-step-cv');
        this.howCv.push(cv);
        return el('div', 'pl-step', cv, el('div', 'pl-step-words', el('b', 'pl-step-n', n), words));
      })
    );
    const panel = el('div', 'pl', el('div', 'pl-head', el('span', 'pl-title', "Tomorrow's field"), this.date), this.line, this.how, this.view_, this.strip, this.kinds, this.actions);
    panel.style.borderImageSource = `url(${uiUrl('frame-3')})`;
    const col = zoneColours(3);
    panel.style.setProperty('--z0', col[0] ?? C.ink);
    panel.style.setProperty('--z2', col[2] ?? '#479e5d');
    panel.style.setProperty('--z3', col[3] ?? '#74c763');
    this.wrap = el('div', 'pl-wrap', el('div', 'pl-shade'), panel);
    this.wrap.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.strip.addEventListener('pointerdown', (e) => this.down(e));
    this.strip.addEventListener('pointermove', (e) => this.move(e));
    this.strip.addEventListener('pointerup', (e) => this.up(e));
    this.strip.addEventListener('pointercancel', (e) => this.up(e));
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.key);
  }

  open(): void {
    const hud = document.getElementById('hud');
    if (hud === null) return;
    hud.append(this.wrap);
    if (this.gs.fx.reducedMotion) this.wrap.classList.add('pl-still');
    this.setActions();
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    void this.load();
  }

  private async load(): Promise<void> {
    const s = gameSession();
    if (s === null) return this.fail('No connection · try again later');
    const out = await s.placement();
    if (out.kind === 'login') return this.close();
    if (out.kind === 'failed') return this.fail(out.note);
    this.setView(out.view);
    this.mode = out.view.mine !== null ? 'placed' : 'edit';
    this.dropT = out.view.mine !== null ? 99 : -1;
    this.setActions();
  }

  private setView(v: PlacementView): void {
    const fresh = this.view === null || this.view.day !== v.day;
    this.view = v;
    if (fresh) {
      this.terrain = generateTerrain(v.day);
      let lo = Infinity;
      let hi = -Infinity;
      for (let m = 0; m <= FIELD_LENGTH; m += 5) {
        const h = profileHeight(this.terrain, m);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      this.hRange = [lo, Math.max(lo + 1, hi)];
      this.bands = openBands(v);
      this.date.textContent = dateLabel(v.day);
      const k = v.mine?.kind ?? v.kinds[0]?.id ?? 'bomb';
      this.kind = v.kinds.some((x) => x.id === k) ? k : (v.kinds[0]?.id ?? 'bomb');
      const best = this.gs.distances.length > 0 ? Math.max(...this.gs.distances) : 0;
      this.cx = startX(v, this.kind, best) ?? v.rules.minX;
    }
  }

  private fail(note: string): void {
    this.mode = 'failed';
    this.failNote = note;
    this.setActions();
  }

  // ------------------------------------------------------------ actions
  /** One main button and one small text button under it. */
  private setActions(): void {
    const tap = (): void => this.gs.sfxMap.uiTap();
    const small = (label: string, onTap: (b: HTMLButtonElement) => void): HTMLButtonElement => {
      const b = button(label, false, onTap);
      b.classList.add('pl-small');
      return b;
    };
    const cancel = small('Cancel', () => {
      tap();
      this.close();
    });
    this.kinds.replaceChildren();
    const v = this.view;
    // The picker shows only when there is a choice (today the catalogue offers one bomb).
    if (v !== null && v.kinds.length > 1) {
      for (const k of v.kinds) {
        const b = el('button', k.id === this.kind ? 'pl-kind pl-on' : 'pl-kind', spriteIcon(KIND_SHEET[k.id] ?? 'bomb-small', 2, 'pl-kind-art'));
        b.type = 'button';
        b.setAttribute('aria-label', KIND_NAME[k.id] ?? k.id);
        b.setAttribute('aria-pressed', k.id === this.kind ? 'true' : 'false');
        b.disabled = this.mode !== 'edit';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          tap();
          this.kind = k.id;
          this.snapNow();
          this.setActions();
        });
        this.kinds.append(b);
      }
    }
    this.kinds.hidden = this.kinds.childElementCount === 0;
    let main: HTMLButtonElement;
    let second = cancel;
    if (this.explaining) {
      main = button('Choose a spot', true, () => {
        tap();
        markHow();
        this.explaining = false;
        this.setActions();
      });
    } else if (this.mode === 'placed') {
      main = button('Done', true, () => {
        tap();
        this.close();
      });
      second = small('Remove bomb', (b) => {
        tap();
        void this.remove(b);
      });
    } else if (this.mode === 'failed') {
      main = button('Close', true, () => {
        tap();
        this.close();
      });
    } else {
      main = button(this.mode === 'sending' ? 'Placing…' : 'Place here', true, () => {
        tap();
        void this.confirm();
      }, uiIcon('bomb', 2, 0, 'ui-art pl-main-icon'));
      main.disabled = this.mode !== 'edit';
    }
    this.actions.replaceChildren(main, ...(this.mode === 'failed' && !this.explaining ? [] : [second]));
    // One step on screen at a time: the explainer, or the preview and the strip (the strip goes once placed).
    this.how.hidden = !this.explaining;
    this.view_.hidden = this.explaining || this.mode === 'failed';
    this.strip.hidden = this.explaining || this.mode === 'placed';
    this.kinds.hidden = this.kinds.hidden || this.explaining;
    this.wrap.classList.toggle('pl-done', this.mode === 'placed' && !this.explaining);
    this.note.textContent = this.mode === 'placed' ? 'Your bomb, tomorrow' : 'What knights will see';
    this.updateLine();
  }

  private async confirm(): Promise<void> {
    const v = this.view;
    const s = gameSession();
    if (v === null || s === null || this.mode !== 'edit') return;
    const x = snapX(v, this.kind, this.cx);
    if (x === null) return;
    this.cx = x;
    this.target = null;
    this.mode = 'sending';
    this.setActions();
    const out = await s.place({ kind: this.kind, x });
    if (out.kind === 'login') {
      this.mode = 'edit';
      this.setActions();
      return;
    }
    if (out.kind === 'failed') {
      this.mode = 'edit';
      this.setActions();
      this.line.textContent = out.note;
      this.line.classList.add('pl-warn');
      return;
    }
    this.setView(out.view);
    this.mode = 'placed';
    this.dropT = this.gs.fx.reducedMotion ? 99 : 0;
    this.setActions();
  }

  private async remove(b: HTMLButtonElement): Promise<void> {
    const s = gameSession();
    if (s === null) return;
    b.disabled = true;
    b.textContent = '…';
    const out = await s.removePlacement();
    if (out.kind === 'ok') {
      this.setView(out.view);
      this.mode = 'edit';
      this.dropT = -1;
      this.tag.classList.remove('pl-tag-in');
    }
    this.setActions();
    if (out.kind === 'failed') {
      this.line.textContent = out.note;
      this.line.classList.add('pl-warn');
    }
  }

  close(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.key);
    this.wrap.classList.add('pl-out');
    const done = (): void => this.wrap.remove();
    if (this.gs.fx.reducedMotion) done();
    else setTimeout(done, 200);
    this.onClose(this.view);
  }

  /** The one line over the strip: what to do now, or why the spot under the finger is blocked. */
  private updateLine(): void {
    const v = this.view;
    let text: string;
    let warn = false;
    if (this.explaining) text = 'Leave a bomb. Tomorrow it launches knights!';
    else if (this.mode === 'failed') {
      text = this.failNote;
      warn = true;
    } else if (v === null || this.mode === 'loading') text = 'Loading tomorrow’s field…';
    else if (this.mode === 'placed') {
      const left = closesIn(v.closesAt, Date.now());
      text = left === null ? 'Your bomb is on the field! We count the knights it launches' : 'See you tomorrow: we’ll count the knights it launches';
    } else {
      const x = Math.round(this.cx);
      if (this.drag !== null && viewCheck(v, this.kind, x) !== null) {
        text = x < v.rules.minX ? 'Too near the catapult' : x > v.rules.maxX ? 'Past the edge' : 'Too close to a bomb';
        warn = true;
      } else text = 'Good spots glow · drag to choose';
    }
    if (this.line.textContent !== text) this.line.textContent = text;
    this.line.classList.toggle('pl-warn', warn);
  }

  // ------------------------------------------------------------ input
  /** The strip's metre at a CSS x inside it (the fisheye: the first NEAR_M metres take NEAR_SHARE of the width). */
  private stripM(px: number): number {
    const w = this.cv.clientWidth - 2 * STRIP.pad;
    const u = Math.max(0, Math.min(1, (px - STRIP.pad) / Math.max(1, w)));
    return u <= NEAR_SHARE ? (u / NEAR_SHARE) * NEAR_M : NEAR_M + ((u - NEAR_SHARE) / (1 - NEAR_SHARE)) * (FIELD_LENGTH - NEAR_M);
  }

  /** The CSS x of a metre on the strip. */
  private stripX(m: number): number {
    const u = m <= NEAR_M ? (m / NEAR_M) * NEAR_SHARE : NEAR_SHARE + ((m - NEAR_M) / (FIELD_LENGTH - NEAR_M)) * (1 - NEAR_SHARE);
    return STRIP.pad + Math.max(0, Math.min(1, u)) * (this.cv.clientWidth - 2 * STRIP.pad);
  }

  private down(e: PointerEvent): void {
    if (this.mode !== 'edit' || this.view === null) return;
    e.preventDefault();
    this.strip.setPointerCapture(e.pointerId);
    this.drag = { id: e.pointerId };
    this.target = null;
    this.follow(e);
  }

  private move(e: PointerEvent): void {
    if (this.drag === null || this.drag.id !== e.pointerId) return;
    this.follow(e);
  }

  /** The bomb follows the finger along the strip. */
  private follow(e: PointerEvent): void {
    const v = this.view;
    if (v === null) return;
    const m = this.stripM(e.clientX - this.cv.getBoundingClientRect().left);
    this.cx = Math.max(v.rules.minX - 40, Math.min(v.rules.maxX + 40, m));
    this.updateLine();
  }

  private up(e: PointerEvent): void {
    if (this.drag === null || this.drag.id !== e.pointerId) return;
    this.drag = null;
    this.gs.sfxMap.uiTap();
    this.snapNow();
    this.updateLine();
  }

  /** Arrow keys step the bomb to the next lit spot about 10 m away. */
  private readonly key = (e: KeyboardEvent): void => {
    if (this.mode !== 'edit' || this.view === null) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const x = snapX(this.view, this.kind, (this.target ?? this.cx) + (e.key === 'ArrowLeft' ? -10 : 10));
    if (x !== null) this.target = x;
  };

  /** Glides the bomb to the nearest permitted metre. */
  private snapNow(): void {
    const v = this.view;
    if (v === null) return;
    const x = snapX(v, this.kind, this.cx);
    if (x !== null) this.target = x;
  }

  private readonly resize = (): void => {
    fit(this.cv);
    fit(this.pv);
    for (const cv of this.howCv) fit(cv);
  };

  // ------------------------------------------------------------ frame
  private readonly frame = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.t += dt;
    if (this.target !== null) {
      const d = this.target - this.cx;
      this.cx += Math.abs(d) < 0.05 ? d : d * Math.min(1, dt * 14);
      if (Math.abs(d) < 0.05) this.target = null;
    }
    if (this.dropT >= 0 && this.dropT < 99) {
      const was = this.dropT;
      this.dropT += dt;
      // A thud at each landing: the fall, then the two bounces.
      for (const at of [DROP.fall, DROP.fall + DROP.b1, DROP.fall + DROP.b1 + DROP.b2]) {
        if (was < at && this.dropT >= at) this.gs.sfxMap.play('bounce', { size: 0, gain: at === DROP.fall ? 1 : 0.5 });
      }
      const end = DROP.fall + DROP.b1 + DROP.b2;
      if (was < end && this.dropT >= end) this.gs.sfxMap.play('stamp');
    }
    this.resize();
    if (this.explaining) this.drawHow();
    else {
      if (!this.strip.hidden) this.draw();
      this.drawPreview();
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private cursorX(): number {
    return this.mode === 'placed' && this.view?.mine != null ? this.view.mine.x : Math.round(this.cx);
  }

  /** Whether any open band touches the metres [a, b). */
  private lit(a: number, b: number): boolean {
    for (const [f, t] of this.bands) {
      if (f >= b) return false;
      if (t + 1 > a) return true;
    }
    return false;
  }

  private draw(): void {
    const v = this.view;
    const cv = this.cv;
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    const W = cv.width;
    const H = cv.height;
    const k = dpr();
    const still = this.gs.fx.reducedMotion;
    ctx.imageSmoothingEnabled = false;
    // Sky: the base tone, lighter towards the horizon.
    ctx.fillStyle = C.sky[2];
    ctx.fillRect(0, 0, W, H);
    const groundY = H - STRIP.soil * k;
    ctx.fillStyle = C.sky[3];
    ctx.fillRect(0, Math.round(groundY * 0.55), W, H);
    if (v === null || this.terrain === null) return;
    const terrain = this.terrain;
    const [lo, hi] = this.hRange;
    /** The ground line's device y at a metre: the day's real hills, squeezed into STRIP.hills. */
    // Each height is the mean over 80 m, so the squeezed far end does not alias into spikes.
    const surf = (m: number): number => {
      let h = 0;
      for (let i = -4; i <= 4; i++) h += profileHeight(terrain, Math.max(0, m + i * 10));
      return Math.round(groundY - ((h / 9 - lo) / (hi - lo)) * STRIP.hills * k);
    };
    const mAt = (dx: number): number => this.stripM(dx / k);
    const xAt = (m: number): number => Math.round(this.stripX(m) * k);
    const zones = dayZones(v.day, FIELD_LENGTH);
    // The ground line per device column, kept until the canvas size or the day changes.
    const colKey = `${v.day}/${W}x${H}`;
    if (this.colKey !== colKey) {
      this.colKey = colKey;
      this.colY = new Int32Array(W);
      for (let px = 0; px < W; px++) this.colY[px] = surf(mAt(px + 0.5));
    }
    const colY = this.colY;

    // Ground: one column per device px: a dark outline, grass, then earth; a thin stripe of the zone's colour at the bottom.
    let zi = 0;
    for (let px = 0; px < W; px++) {
      const m = mAt(px + 0.5);
      while (zi < zones.length - 1 && m >= (zones[zi]?.endM ?? Infinity)) zi++;
      const y = colY[px] ?? groundY;
      ctx.fillStyle = C.earth[2];
      ctx.fillRect(px, y, 1, H - y);
      ctx.fillStyle = C.earth[1];
      ctx.fillRect(px, y + 12 * k, 1, H - y);
      ctx.fillStyle = C.grass[2];
      ctx.fillRect(px, y, 1, 6 * k);
      ctx.fillStyle = C.grass[3];
      ctx.fillRect(px, y + k, 1, k);
      ctx.fillStyle = C.grass[0];
      ctx.fillRect(px, y, 1, k);
      const z = zones[zi];
      if (z !== undefined) {
        ctx.fillStyle = zoneColours(biomeIndex(z.id))[2] ?? C.cream;
        ctx.fillRect(px, H - 5 * k, 1, 5 * k);
      }
    }
    // Zone joins: an ink line down the soil.
    ctx.fillStyle = C.ink2;
    for (const z of zones) if (z.startM > 0) ctx.fillRect(xAt(z.startM), surf(z.startM) + 6 * k, k, H);

    // Blocked and lit, per device column: blocked is dark from the sky to the soil; lit glows gold over a gold ground line.
    // A blocked run narrower than LIT_CLOSE CSS px between lit ones shows lit (the 24 m round each bomb would cut the
    // strip into a barcode); a drop there snaps to the nearest permitted metre.
    const litCol = new Uint8Array(W);
    for (let px = 0; px < W; px++) litCol[px] = this.lit(mAt(px), mAt(px + 1)) ? 1 : 0;
    for (let px = 0; px < W; ) {
      if (litCol[px] === 1) {
        px++;
        continue;
      }
      let end = px;
      while (end < W && litCol[end] === 0) end++;
      if (px > 0 && end < W && end - px < LIT_CLOSE * k) litCol.fill(1, px, end);
      px = end;
    }
    const glow = still ? 1 : 0.8 + 0.2 * Math.sin(this.t * 2.4);
    const g = ctx.createLinearGradient(0, groundY - (STRIP.hills + 56) * k, 0, groundY);
    g.addColorStop(0, 'rgba(255, 245, 140, 0)');
    g.addColorStop(1, `rgba(255, 236, 110, ${0.62 * glow})`);
    for (let px = 0; px < W; px++) {
      const y = colY[px] ?? groundY;
      if (litCol[px] === 0) {
        ctx.fillStyle = 'rgba(27, 25, 46, 0.6)';
        ctx.fillRect(px, 0, 1, H - 5 * k);
        continue;
      }
      ctx.fillStyle = g;
      ctx.fillRect(px, y - 56 * k, 1, 56 * k);
      ctx.fillStyle = C.gold[2];
      ctx.fillRect(px, y - k, 1, 4 * k);
      ctx.fillStyle = C.gold[3];
      ctx.fillRect(px, y - k, 1, k);
    }

    // Zone icons on the soil, two CSS px per art pixel; an icon that would overlap the last one waits.
    const img = uiImage();
    let free = 0;
    for (const z of zones) {
      const r = UI_SHEET.frames[uiFrame(`zone-${biomeIndex(z.id)}`)];
      if (r === undefined || img === null) continue;
      const s = 2 * k;
      const x = Math.max(free, xAt(z.startM) + 2 * k);
      if (x + r.w * s > W - k) continue;
      const top = groundY + 10 * k;
      ctx.fillStyle = C.ink;
      ctx.fillRect(x - k, top - k, r.w * s + 2 * k, r.h * s + 2 * k);
      ctx.fillStyle = C.cream;
      ctx.fillRect(x, top, r.w * s, r.h * s);
      ctx.drawImage(img, r.x, r.y, r.w, r.h, x, top, r.w * s, r.h * s);
      free = x + r.w * s + 4 * k;
    }

    // The field's own ground bombs: small ink dots on the ground line.
    ctx.fillStyle = C.ink;
    for (const o of v.objects) {
      const spec = OBJECTS[o.kind];
      const bottom = o.y - (spec.shape === 'circle' ? spec.r : spec.hh);
      if (bottom > 2 || o.x > FIELD_LENGTH) continue;
      const x = xAt(o.x);
      ctx.fillRect(x - k, surf(o.x) - 4 * k, 3 * k, 3 * k);
    }

    // Today's flags for reference: the player's best (gold) and other players' bests (red).
    const best = this.gs.distances.length > 0 ? Math.max(...this.gs.distances) : 0;
    for (const o of this.gs.net.others.slice(0, 6)) this.flag(ctx, xAt(o.distance), surf(o.distance), k, C.red);
    if (best > 0) this.flag(ctx, xAt(best), surf(best), k, C.gold);

    // The player's bomb: big, hovering over its spot while editing, dropping with a bounce once placed.
    if (this.mode === 'loading' || this.mode === 'failed') return;
    const T = BOMB_TEXEL * k;
    const x = this.cursorX();
    const gx = Math.round(this.stripX(this.mode === 'placed' ? x : this.cx) * k);
    const gy = surf(this.mode === 'placed' ? x : this.cx);
    const ok = viewCheck(v, this.kind, x) === null;
    const sheet = KIND_SHEET[this.kind] ?? 'bomb-small';
    const sj = jsonOf(sheet);
    const frameH = ((sj === undefined ? undefined : frameAt(sj, 'idle', 0)?.h) ?? 22) * T;
    let lift = 0;
    let squash = 1;
    const editing = this.mode === 'edit' || this.mode === 'sending';
    if (editing) {
      lift = (4 + (still ? 0 : Math.round(Math.abs(((this.t * 1.6) % 2) - 1) * 2))) * T;
      // Shadow on the ground: dark over a lit spot, red over a blocked one; dots from the bomb down to its spot.
      ctx.fillStyle = ok ? 'rgba(27, 25, 46, 0.45)' : 'rgba(178, 36, 60, 0.75)';
      ctx.fillRect(gx - 4 * T, gy - k, 8 * T, 2 * k + T / 2);
      ctx.fillStyle = ok ? C.ink : C.red[2];
      for (let y = gy - lift + T; y < gy - 2 * k; y += 2 * T) ctx.fillRect(gx - k, y, 2 * k, T);
      // Drag arrows either side of the bomb.
      const nudge = still ? 0 : Math.round(Math.abs(((this.t * 1.2) % 2) - 1) * 2) * k;
      this.arrow(ctx, gx - 14 * T - nudge, gy - lift - frameH / 2, -1, k);
      this.arrow(ctx, gx + 14 * T + nudge, gy - lift - frameH / 2, 1, k);
    } else if (this.mode === 'placed' && this.dropT >= 0) {
      ({ lift, squash } = dropPose(this.dropT, groundY));
      lift = Math.round(lift / k) * k;
    }
    this.sprite(ctx, sheet, gx, gy - lift, T, squash, !ok && editing ? 0.6 : 1);
    // The metre board over the bomb (while editing, and once the tag is not there).
    const end = DROP.fall + DROP.b1 + DROP.b2;
    const showTag = this.mode === 'placed' && this.dropT >= end - 0.02;
    const boardTop = gy - lift - frameH - 3 * k;
    if (!showTag) this.board(ctx, `${groupInt(x)}m`, gx, boardTop, BOARD_TEXEL * k, ok || !editing);
    if (showTag) {
      const text = `${myTag()} · ${groupInt(x)} m`;
      if (this.tag.textContent !== text) this.tag.textContent = text;
      this.tag.style.left = `${gx / k}px`;
      this.tag.style.top = `${(gy - frameH - 4 * k) / k}px`;
    }
    this.tag.classList.toggle('pl-tag-in', showTag);
  }

  /**
   * The live preview: tomorrow's real land around the chosen metre, the player's bomb on the ground there (hovering
   * while editing, dropping with a bounce once placed), and the tag over it exactly as other players will see it.
   */
  private drawPreview(): void {
    const cv = this.pv;
    const ctx = cv.getContext('2d');
    const v = this.view;
    if (ctx === null || v === null || this.terrain === null || this.view_.hidden) return;
    ctx.imageSmoothingEnabled = false;
    const W = cv.width;
    const H = cv.height;
    const T = texel(2);
    const groundY = Math.round(H * 0.8);
    const placed = this.mode === 'placed' && v.mine !== null;
    const m = placed ? (v.mine?.x ?? this.cx) : this.cx;
    const land = landFor(v.day);
    const ppm = land.pxPerM;
    drawLand(ctx, land, this.terrain, m, W, H, T, groundY);
    // The other bombs on the ground near the spot, so the player sees its neighbours.
    for (const o of v.objects) {
      const spec = OBJECTS[o.kind];
      const bottom = o.y - (spec.shape === 'circle' ? spec.r : spec.hh);
      if (bottom > 2 || Math.abs(o.x - m) > W / 2 / T / ppm + 3) continue;
      const dy = Math.round((profileHeight(this.terrain, o.x) - profileHeight(this.terrain, m)) * ppm) * T;
      drawFrame(ctx, 'bomb-small', 'idle', this.gs.fx.reducedMotion ? 0 : this.t, W / 2 + (o.x - m) * ppm * T, groundY - dy + T, T, 0.9);
    }
    const ok = viewCheck(v, this.kind, Math.round(m)) === null || placed;
    const sheet = KIND_SHEET[this.kind] ?? 'bomb-small';
    const still = this.gs.fx.reducedMotion;
    let lift = 0;
    let squash = 1;
    if (placed) {
      if (this.dropT >= 0) ({ lift, squash } = dropPose(this.dropT, H));
    } else {
      lift = (2 + (still ? 0 : Math.round(Math.abs(((this.t * 1.6) % 2) - 1) * 2))) * T;
      // Its shadow on the ground: dark on a good spot, red on a blocked one.
      ctx.fillStyle = ok ? 'rgba(27, 25, 46, 0.4)' : 'rgba(178, 36, 60, 0.7)';
      ctx.fillRect(Math.round(W / 2 - 7 * T), groundY - T, 14 * T, 2 * T);
    }
    const sj = jsonOf(sheet);
    const r = sj === undefined ? undefined : frameAt(sj, 'idle', still ? 0 : this.t);
    const img = image(sheet);
    if (r !== undefined && img !== null) {
      const w = r.w * T * (squash < 1 ? 1 + (1 - squash) * 0.6 : 1);
      const h = Math.round(r.h * T * squash);
      ctx.globalAlpha = ok ? 1 : 0.55;
      ctx.drawImage(img, r.x, r.y, r.w, r.h, Math.round(W / 2 - w / 2), Math.round(groundY + T - lift - h), Math.round(w), h);
      ctx.globalAlpha = 1;
    }
    // The tag: always while choosing (what others will see); once placed, after the drop.
    const end = DROP.fall + DROP.b1 + DROP.b2;
    if (!placed || this.dropT >= end - 0.02) {
      const top = groundY + T - lift - (r?.h ?? 22) * T;
      drawTag(ctx, myTag(), W / 2, top - 3 * T, 17 * dpr());
    }
  }

  /** The first-time explainer: your bomb with your name; a knight hits it and flies; it counts the knights it launched. */
  private drawHow(): void {
    const still = this.gs.fx.reducedMotion;
    const t = still ? 0 : this.t;
    const land = landFor(this.tomorrow);
    this.howCv.forEach((cv, i) => {
      const ctx = cv.getContext('2d');
      if (ctx === null) return;
      ctx.imageSmoothingEnabled = false;
      const W = cv.width;
      const H = cv.height;
      const T = texel(1.5);
      const groundY = Math.round(H * 0.84);
      const m = 300 + i * 2;
      drawLand(ctx, land, this.tomorrowTerrain, m, W, H, T, groundY, false);
      const cx = W / 2;
      if (i === 0) {
        drawFrame(ctx, 'bomb-small', 'idle', t, cx, groundY + T, T);
        drawTag(ctx, myTag(), cx, groundY - 23 * T, 11 * dpr());
      } else if (i === 1) {
        // The hit: the blast where the bomb was, the knight thrown up out of it.
        // Once, as the picture comes in: the bomb waits, then the blast grows to its full fireball (a-3) and holds
        // there, and the knight is thrown up out of it and hangs over it.
        const e = still ? 9 : this.t - 0.75;
        if (e < 0) drawFrame(ctx, 'bomb-small', 'idle', t, cx, groundY + T, T);
        else {
          drawFrame(ctx, 'blast-fire-0', 'a', Math.min(e, 7.5 / 60), cx, groundY + 14 * T, T * 1.4);
          const u = Math.min(1, e / 0.6);
          const rise = 1 - (1 - u) * (1 - u);
          const bob = still ? 0 : Math.sin(this.t * 3) * T;
          drawFrame(ctx, 'knight-knight', 'launch', t, cx + (4 + rise * 12) * T, groundY - (8 + rise * 30) * T + bob, T);
        }
      } else {
        // Flying off high, a dotted path back to the spot, and the count.
        ctx.fillStyle = C.cream;
        for (let d = 0; d < 7; d++) {
          const a = d / 7;
          ctx.fillRect(Math.round(cx - 20 * T + a * 36 * T), Math.round(groundY - 2 * T - Math.sin(a * Math.PI * 0.6) * 40 * T), 2 * T, 2 * T);
        }
        drawFrame(ctx, 'knight-knight', 'fly', t, cx + 22 * T, groundY - 34 * T, T);
        drawTag(ctx, '12 knights!', cx - 6 * T, groundY - 6 * T, 12 * dpr());
      }
    });
  }

  /** A gold drag arrow pointing left (dir -1) or right (dir 1), its middle at (x, y), inked. */
  private arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, k: number): void {
    const s = 2 * k;
    const rows = 5;
    for (const ink of [true, false]) {
      for (let i = -rows + 1; i < rows; i++) {
        const len = rows - Math.abs(i);
        const x0 = dir > 0 ? x - (rows - len) * s - len * s : x + (rows - len) * s;
        const pad = ink ? s / 2 : 0;
        ctx.fillStyle = ink ? C.ink : Math.abs(i) < 2 ? C.gold[3] : C.gold[2];
        ctx.fillRect(Math.round(x0 - pad), Math.round(y + i * s - pad), len * s + 2 * pad, s + 2 * pad);
      }
    }
  }

  /** A sprite with its bottom centre at (x, y), `squash` < 1 flattens it on landing; `alpha` fades it over a blocked spot. */
  private sprite(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, T: number, squash: number, alpha = 1): void {
    const sheet = jsonOf(name);
    const img = image(name);
    if (sheet === undefined || img === null) return;
    const r = frameAt(sheet, 'idle', this.gs.fx.reducedMotion ? 0 : this.t);
    if (r === undefined) return;
    const w = r.w * T * (squash < 1 ? 1 + (1 - squash) * 0.6 : 1);
    const h = Math.round(r.h * T * squash);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, r.x, r.y, r.w, r.h, Math.round(x - w / 2), y - h, Math.round(w), h);
    ctx.globalAlpha = 1;
  }

  /** A distance board: a cream plank (red over a blocked spot) with the number in the game's digit glyphs, its bottom centre at (x, bottom). */
  private board(ctx: CanvasRenderingContext2D, text: string, x: number, bottom: number, T: number, ok: boolean): void {
    const sheet = jsonOf('digits');
    const img = image('digits');
    if (sheet === undefined || img === null) return;
    const chars = String(sheet.points['chars'] ?? '');
    const anim = sheet.anims['small'];
    if (anim === undefined) return;
    const glyphs = [...text].map((ch) => sheet.frames[anim.frames[chars.indexOf(ch)] ?? '']).filter((r) => r !== undefined);
    const w = glyphs.reduce((s, r) => s + r.w - 1, 1);
    const h = Math.max(...glyphs.map((r) => r.h));
    const bx = Math.round(x - ((w + 2) * T) / 2);
    const by = bottom - (h + 3) * T;
    ctx.fillStyle = C.ink;
    ctx.fillRect(bx - T, by - T, (w + 4) * T, (h + 4) * T);
    ctx.fillStyle = ok ? C.wood[3] : C.red[3];
    ctx.fillRect(bx, by, (w + 2) * T, (h + 2) * T);
    let gx = bx + T;
    for (const r of glyphs) {
      ctx.drawImage(img, r.x, r.y, r.w, r.h, gx, by + T + (h - r.h) * T, r.w * T, r.h * T);
      gx += (r.w - 1) * T;
    }
  }

  /** A small pennant on a pole planted at (x, y). */
  private flag(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, ramp: readonly string[]): void {
    ctx.fillStyle = C.ink;
    ctx.fillRect(x - T, y - 19 * T, 3 * T, 19 * T);
    ctx.fillStyle = C.cream;
    ctx.fillRect(x, y - 18 * T, T, 18 * T);
    // A pennant pointing forward: rows 2, 4, 6, 8, 6, 4, 2 texels long, inked one texel around.
    const rows = [2, 4, 6, 8, 6, 4, 2];
    ctx.fillStyle = C.ink;
    rows.forEach((w, j) => ctx.fillRect(x + 2 * T, y - 19 * T + j * T, (w + 1) * T, 3 * T));
    rows.forEach((w, j) => {
      ctx.fillStyle = j < 3 ? (ramp[3] ?? C.cream) : (ramp[2] ?? C.cream);
      ctx.fillRect(x + 2 * T, y - 18 * T + j * T, w * T, T);
    });
  }
}

/** The placed object's height over its spot and its squash, `t` seconds after the tap: a fall and two bounces. */
export function dropPose(t: number, viewH: number): { lift: number; squash: number } {
  const top = viewH * 0.7;
  if (t < DROP.fall) {
    const u = t / DROP.fall;
    return { lift: top * (1 - u * u), squash: 1 };
  }
  let s = t - DROP.fall;
  if (s < DROP.b1) {
    const u = s / DROP.b1;
    return { lift: viewH * 0.09 * 4 * u * (1 - u), squash: u < 0.25 ? 0.7 + u * 1.2 : 1 };
  }
  s -= DROP.b1;
  if (s < DROP.b2) {
    const u = s / DROP.b2;
    return { lift: viewH * 0.025 * 4 * u * (1 - u), squash: u < 0.3 ? 0.84 + u * 0.5 : 1 };
  }
  s -= DROP.b2;
  return { lift: 0, squash: s < 0.08 ? 0.9 + s * 1.25 : 1 };
}

// ------------------------------------------------------------------ the result card's entry
let screen: PlaceScreen | null = null;

/** Opens the placement screen; `onClose` gets the last view (null when it never loaded). */
export function openPlaceScreen(gs: GameScene, onClose: (view: PlacementView | null) => void = () => undefined): void {
  if (screen !== null) return;
  screen = new PlaceScreen(gs, (v) => {
    screen = null;
    onClose(v);
  });
  screen.open();
}

export function closePlaceScreen(): void {
  screen?.close();
}

/** The invite's picture: the player's bomb on a patch of grass with their tag over it, two CSS px per texel. */
function inviteArt(): HTMLCanvasElement {
  const cv = el('canvas', 'pl-invite-art');
  const draw = (): void => {
    fit(cv);
    const ctx = cv.getContext('2d');
    if (ctx === null || cv.width <= 1) return;
    ctx.imageSmoothingEnabled = false;
    const W = cv.width;
    const H = cv.height;
    const T = texel(1.5);
    ctx.clearRect(0, 0, W, H);
    const gy = H - 4 * T;
    ctx.fillStyle = C.grass[0];
    ctx.fillRect(4 * T, gy, W - 8 * T, 3 * T);
    ctx.fillStyle = C.grass[2];
    ctx.fillRect(5 * T, gy, W - 10 * T, 2 * T);
    drawFrame(ctx, 'bomb-small', 'idle', 0, W / 2, gy + T, T);
    // The tag fits the small canvas (judge audit: "u/judge_test" ran past both sides and was cut): it shrinks to the
    // width, down to a legible size, then ends in an ellipsis; its top stays inside the canvas.
    let text = myTag();
    let px = 11 * dpr();
    const room = W - 2 * dpr();
    const width = (t: string, size: number): number => {
      ctx.font = `700 ${Math.round(size)}px "Pixelify Sans", monospace`;
      return ctx.measureText(t).width + (size * 5) / 22;
    };
    while (px > 8 * dpr() && width(text, px) > room) px -= dpr() / 2;
    while (text.length > 4 && width(text, px) > room) text = `${text.slice(0, -2)}…`;
    drawTag(ctx, text, W / 2, Math.max(px + 2 * dpr(), gy - 23 * T), px);
  };
  requestAnimationFrame(draw);
  if (image('bomb-small') === null) images.get('bomb-small')?.addEventListener('load', draw, { once: true });
  return cv;
}

/**
 * The result card's invitation, after the day's scored throws only: the player's bomb with their name tag,
 * "Leave a bomb for tomorrow's knights!", and one button, Place my bomb (a reward, not a chore). Logged out: the
 * tap opens the login prompt. Once placed it reads "Your bomb waits on tomorrow's field" with See it. Null when the
 * card must not offer it (watch mode, a replay post, no scored throw yet).
 */
export function placeEntry(gs: GameScene): HTMLElement | null {
  const s = gameSession();
  if (s === null || gs.demo !== null || gs.net.start?.replay != null) return null;
  // The server opens placing after one scored throw today; the card shows after the day or after Done for today.
  if (gs.distances.length === 0) return null;
  const words = el('span', 'pl-invite-words', "Leave a bomb for tomorrow's knights!");
  const b = el('button', 'uc-btn pl-entry', 'Place my bomb');
  b.type = 'button';
  const card = el('div', 'pl-invite', inviteArt(), el('div', 'pl-invite-col', words, b));
  const show = (v: PlacementView | null): void => {
    if (v === null) return;
    // The server opens placing after a scored throw today (its UTC day); on an old post it may be closed.
    card.hidden = !v.open && v.mine === null;
    card.classList.toggle('pl-invite-set', v.mine !== null);
    words.textContent = v.mine !== null ? "Your bomb waits on tomorrow's field" : "Leave a bomb for tomorrow's knights!";
    b.textContent = v.mine !== null ? 'See it' : 'Place my bomb';
  };
  card.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    gs.sfxMap.uiTap();
    // Logged out: the login prompt, on this tap only (CLAUDE.md: showLoginPrompt only at the result).
    if (!s.canPlace) {
      void s.placement();
      return;
    }
    openPlaceScreen(gs, show);
  });
  // Dev review: ?place=open opens the screen as soon as the card shows.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('place') === 'open') setTimeout(() => b.click(), 900);
  // Logged in: ask once whether the player has placed already, for the words.
  if (s.canPlace) void s.placement().then((out) => (out.kind === 'ok' ? show(out.view) : undefined));
  return card;
}
