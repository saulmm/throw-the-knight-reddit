import type * as Phaser from 'phaser';
import { UPSCALE, type SheetJson } from '../gba/art';
import { bakeSheet } from '../gba/bake';
import sheetUrl from '../../../assets/sprites/gba/ui/ui.png?url';
import sheetJson from '../../../assets/sprites/gba/ui/ui.json';

/**
 * The interface sheet (art/ui/build.ts): crowns, ribbons, confetti, zone
 * marks, and card icons. It lives outside the gba sheets that GbaArt reads,
 * so it is loaded here: enlarged UPSCALE times with nearest neighbour into a
 * canvas texture, the same sharp-bilinear way as every other sprite.
 */
export const UI_SHEET = sheetJson as unknown as SheetJson & { points: { zoneColours: string[][] } };
export const UI_PNG: string = sheetUrl;
export const UI_TEXTURE = 'ui:sheet';
const URLS = import.meta.glob('../../../assets/sprites/gba/ui/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** The URL of a 9-slice or other file in the ui folder, by base name (frame-3, button-main, ticket). */
export function uiUrl(name: string): string {
  const find = (n: string): string | undefined => Object.entries(URLS).find(([p]) => p.endsWith(`/${n}.png`))?.[1];
  const u = find(name);
  if (u !== undefined) return u;
  // Zones past the drawn frames (the Beyond is zone 8; frames go to 7) use the last drawn frame. A missing
  // frame threw here and stopped the game on a finished day (2026-11-16), so this never throws.
  const m = /^(.*-)(\d+)$/.exec(name);
  if (m !== null) {
    for (let i = Number(m[2]) - 1; i >= 0; i--) {
      const f = find(`${m[1]}${i}`);
      if (f !== undefined) return f;
    }
  }
  console.warn(`no ui file ${name}`);
  return find('frame-0') ?? '';
}

let image: HTMLImageElement | null = null;

/** Loads the sheet image once; `done` runs when the texture exists in this scene. */
export function loadUiTexture(scene: Phaser.Scene, done: () => void = () => undefined): void {
  if (scene.textures.exists(UI_TEXTURE)) {
    done();
    return;
  }
  const build = (img: HTMLImageElement): void => {
    if (scene.textures.exists(UI_TEXTURE)) return done();
    bakeSheet(scene, UI_TEXTURE, img, UI_SHEET.frames, UPSCALE);
    done();
  };
  if (image !== null && image.complete) return build(image);
  image = new Image();
  const img = image;
  img.onload = () => build(img);
  img.src = UI_PNG;
}

/** The frame key of an animation of the ui sheet at index i. */
export function uiFrame(anim: string, i = 0): string {
  const a = UI_SHEET.anims[anim];
  if (a === undefined) throw new Error(`no ui animation ${anim}`);
  return a.frames[Math.max(0, Math.min(a.frames.length - 1, i))] ?? '';
}

export function uiSize(key: string): { w: number; h: number } {
  const r = UI_SHEET.frames[key];
  if (r === undefined) throw new Error(`no ui frame ${key}`);
  return { w: r.w, h: r.h };
}

/** The 4 ramp colours of a biome's theme (outline, shade, base, light), by its index in zones.ts BIOMES. */
export function zoneColours(biome: number): string[] {
  return UI_SHEET.points.zoneColours[Math.max(0, Math.min(UI_SHEET.points.zoneColours.length - 1, biome))] ?? ['#1b192e', '#363247', '#ffffff', '#fffae6'];
}

// ---------------------------------------------------------------- DOM drawing
const DIGIT_PNG = Object.values(import.meta.glob('../../../assets/sprites/gba/digits.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)[0] ?? '';
const DIGIT_JSON = Object.values(import.meta.glob('../../../assets/sprites/gba/digits.json', { eager: true, import: 'default' }))[0] as SheetJson;

const images = new Map<string, HTMLImageElement>();

/** Runs `draw` with the image at `url` once it has loaded (at once when it has). */
function withImage(url: string, draw: (img: HTMLImageElement) => void): void {
  let img = images.get(url);
  if (img === undefined) {
    img = new Image();
    img.src = url;
    images.set(url, img);
  }
  const ready = img;
  if (ready.complete && ready.naturalWidth > 0) draw(ready);
  else ready.addEventListener('load', () => draw(ready), { once: true });
}

/** Device pixels per CSS pixel, for canvases drawn at an exact pixel grid. */
function dpr(): number {
  return Math.max(1, Math.round(window.devicePixelRatio || 1));
}

/** A ui sheet frame as a canvas, `scale` CSS px per art pixel, with nearest neighbour. */
export function uiIcon(anim: string, scale: number, frame = 0, className = 'ui-art'): HTMLCanvasElement {
  const key = uiFrame(anim, frame);
  const r = UI_SHEET.frames[key];
  const cv = document.createElement('canvas');
  cv.className = className;
  if (r === undefined) return cv;
  const k = scale * dpr();
  cv.width = r.w * k;
  cv.height = r.h * k;
  cv.style.width = `${r.w * scale}px`;
  cv.style.height = `${r.h * scale}px`;
  withImage(UI_PNG, (img) => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  });
  return cv;
}

/** Redraws an icon canvas made by uiIcon with another frame of the same size. */
export function setUiIcon(cv: HTMLCanvasElement, anim: string, frame = 0): void {
  const r = UI_SHEET.frames[uiFrame(anim, frame)];
  if (r === undefined) return;
  withImage(UI_PNG, (img) => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  });
}

/** The digit glyphs recoloured to a zone's ramp (base, shade, and outline tones); the ink outline stays. */
const recoloured = new Map<string, HTMLCanvasElement>();
function digitSource(colours: readonly string[] | null, done: (src: CanvasImageSource) => void): void {
  withImage(DIGIT_PNG, (img) => {
    if (colours === null) return done(img);
    const id = colours.join();
    const hit = recoloured.get(id);
    if (hit !== undefined) return done(hit);
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const ctx = cv.getContext('2d');
    if (ctx === null) return done(img);
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, cv.width, cv.height);
    if (colours.length === 1) {
      // One colour: a solid fill in it and no outline (numbers on the cream card read best as plain dark ink).
      const [r, g, b] = [parseInt(colours[0]!.slice(1, 3), 16), parseInt(colours[0]!.slice(3, 5), 16), parseInt(colours[0]!.slice(5, 7), 16)];
      for (let i = 0; i < data.data.length; i += 4) {
        if ((data.data[i + 3] ?? 0) === 0) continue;
        const lum = 0.3 * (data.data[i] ?? 0) + 0.59 * (data.data[i + 1] ?? 0) + 0.11 * (data.data[i + 2] ?? 0);
        if (lum < 70) data.data[i + 3] = 0;
        else {
          data.data[i] = r;
          data.data[i + 1] = g;
          data.data[i + 2] = b;
        }
      }
      ctx.putImageData(data, 0, 0);
      recoloured.set(id, cv);
      return done(cv);
    }
    const rgb = colours.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const);
    for (let i = 0; i < data.data.length; i += 4) {
      if ((data.data[i + 3] ?? 0) === 0) continue;
      const lum = 0.3 * (data.data[i] ?? 0) + 0.59 * (data.data[i + 1] ?? 0) + 0.11 * (data.data[i + 2] ?? 0);
      // The outline is the darkest tone: keep it.
      if (lum < 70) continue;
      // White top light to the base tone, cream fill to the shade, the pale gold bottom to the outline tone: dark enough to read on the cream card.
      const t = lum > 253 ? rgb[2] : lum > 235 ? rgb[1] : rgb[0];
      if (t === undefined) continue;
      data.data[i] = t[0];
      data.data[i + 1] = t[1];
      data.data[i + 2] = t[2];
    }
    ctx.putImageData(data, 0, 0);
    recoloured.set(id, cv);
    done(cv);
  });
}

/** Each glyph's inked columns and rows in the solid-ink sheet (its frame trimmed), by frame name. */
const inkBounds = new Map<string, { x0: number; x1: number; y0: number; y1: number }>();
function inkBox(src: HTMLCanvasElement, name: string, r: { x: number; y: number; w: number; h: number }): { x0: number; x1: number; y0: number; y1: number } {
  const hit = inkBounds.get(name);
  if (hit !== undefined) return hit;
  const box = { x0: r.w, x1: -1, y0: r.h, y1: -1 };
  const data = src.getContext('2d')?.getImageData(r.x, r.y, r.w, r.h).data;
  if (data !== undefined)
    for (let y = 0; y < r.h; y++)
      for (let x = 0; x < r.w; x++)
        if ((data[(y * r.w + x) * 4 + 3] ?? 0) > 0) {
          box.x0 = Math.min(box.x0, x);
          box.x1 = Math.max(box.x1, x);
          box.y0 = Math.min(box.y0, y);
          box.y1 = Math.max(box.y1, y);
        }
  if (box.x1 < 0) Object.assign(box, { x0: 0, x1: r.w - 1, y0: 0, y1: r.h - 1 });
  inkBounds.set(name, box);
  return box;
}

/**
 * A number in solid ink packed tight for a narrow column (REVIEW-15 #10, the board): each small glyph trimmed to its
 * ink with one clear art pixel between glyphs, `px` CSS px per art pixel, and an optional smaller `unit` ("m") at
 * `unitPx`. Each art pixel is a whole number of device pixels (the largest at most `px`), so it stays sharp at any
 * device ratio. All glyphs sit on one baseline; a comma may hang under it.
 */
export function drawTightInk(cv: HTMLCanvasElement, text: string, px: number, unit = '', unitPx = px): void {
  const ratio = window.devicePixelRatio || 1;
  const k = Math.max(1, Math.floor(px * ratio + 0.01));
  const ku = Math.max(1, Math.floor(unitPx * ratio + 0.01));
  const chars = String(DIGIT_JSON.points.chars ?? '');
  const anim = DIGIT_JSON.anims.small;
  if (anim === undefined) return;
  const pick = (ch: string): { name: string; r: { x: number; y: number; w: number; h: number } } | null => {
    const name = anim.frames[chars.indexOf(ch)] ?? '';
    const r = DIGIT_JSON.frames[name];
    return r === undefined ? null : { name, r };
  };
  const glyphs = [...text].map((ch) => ({ g: pick(ch), k, digit: ch >= '0' && ch <= '9' })).concat([...unit].map((ch) => ({ g: pick(ch), k: ku, digit: false })));
  digitSource(INK, (src) => {
    if (!(src instanceof HTMLCanvasElement)) return;
    const parts = glyphs.flatMap((p) => (p.g === null ? [] : [{ k: p.k, r: p.g.r, b: inkBox(src, p.g.name, p.g.r), digit: p.digit }]));
    if (parts.length === 0) return;
    // The baseline row: the lowest inked row of the digits; a comma may hang under it, the unit sits on it.
    const base = Math.max(...parts.filter((p) => p.digit).map((p) => p.b.y1), ...(parts.some((p) => p.digit) ? [] : parts.map((p) => p.b.y1)));
    const ascent = Math.max(...parts.map((p) => (base - p.b.y0 + 1) * p.k));
    const descent = Math.max(0, ...parts.map((p) => (p.b.y1 - base) * p.k));
    const h = ascent + descent;
    const w = parts.reduce((sum, p, i) => sum + (p.b.x1 - p.b.x0 + 1) * p.k + (i > 0 ? k : 0), 0);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    cv.style.width = `${w / ratio}px`;
    cv.style.height = `${h / ratio}px`;
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    let x = 0;
    for (const [i, p] of parts.entries()) {
      if (i > 0) x += k;
      const gw = p.b.x1 - p.b.x0 + 1;
      const gh = p.b.y1 - p.b.y0 + 1;
      ctx.drawImage(src, p.r.x + p.b.x0, p.r.y + p.b.y0, gw, gh, x, ascent - (base - p.b.y0 + 1) * p.k, gw * p.k, gh * p.k);
      x += gw * p.k;
    }
  });
}

/** Ink for numbers on the cream card: `drawDigits(..., INK)` draws a solid fill with no outline, spaced apart. */
export const INK: readonly string[] = ['#1b192e'];

/** Draws `text` with the hand-typed digit glyphs into `cv`, `scale` CSS px per glyph pixel, centred. */
export function drawDigits(cv: HTMLCanvasElement, text: string, size: 'small' | 'large', scale: number, colours: readonly string[] | null = null): void {
  // Outlined glyphs share their outline column; solid ink glyphs (no outline) keep one clear pixel between them.
  const step = colours !== null && colours.length === 1 ? 0 : -1;
  const chars = String(DIGIT_JSON.points.chars ?? '');
  const anim = DIGIT_JSON.anims[size];
  if (anim === undefined) return;
  const glyphs = [...text].map((ch) => DIGIT_JSON.frames[anim.frames[chars.indexOf(ch)] ?? '']).filter((r) => r !== undefined);
  const k = scale * dpr();
  const w = glyphs.reduce((s, r) => s + r.w + step, -step);
  const h = Math.max(1, ...glyphs.map((r) => r.h));
  if (cv.width !== w * k || cv.height !== h * k) {
    cv.width = w * k;
    cv.height = h * k;
    cv.style.width = `${w * scale}px`;
    cv.style.height = `${h * scale}px`;
  }
  digitSource(colours, (src) => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    let x = 0;
    for (const r of glyphs) {
      ctx.drawImage(src, r.x, r.y, r.w, r.h, x * k, (h - r.h) * k, r.w * k, r.h * k);
      x += r.w + step;
    }
  });
}
