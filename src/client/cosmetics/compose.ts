/**
 * The cosmetic art at 1x as plain images (never through GbaArt: the knight
 * atlases are wide and GbaArt enlarges every sheet), the knight composed from
 * its layers per loadout (docs/cosmetics.md, "Layer scheme for the knight"),
 * and an icon per item for the wardrobe.
 */
import type { Cosmetic, Loadout } from '../../shared/unlocks';
import { defaultLoadout } from '../../shared/unlocks';

type Rect = { x: number; y: number; w: number; h: number };
type Atlas = { frames: Record<string, Rect>; anims?: Record<string, { frames: string[]; holds: number[] }>; points: Record<string, unknown> };

const PNGS = import.meta.glob('../../../assets/sprites/gba/cosmetics/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const JSONS = import.meta.glob('../../../assets/sprites/gba/cosmetics/*.json', { eager: true, import: 'default' }) as Record<string, Atlas>;

const base = (p: string): string => p.slice(p.lastIndexOf('/') + 1, p.lastIndexOf('.'));
const atlases = new Map<string, Atlas>(Object.entries(JSONS).map(([p, j]) => [base(p), j]));
const urls = new Map<string, string>(Object.entries(PNGS).map(([p, u]) => [base(p), u]));
const images = new Map<string, HTMLImageElement>();
const loading = new Map<string, Promise<HTMLImageElement>>();

/** The knight frame box and the body centre in it (the point placed on the simulated position). */
export const KNIGHT_BOX = 48;
export const KNIGHT_CENTRE: readonly [number, number] = [24, 25];

export function atlas(name: string): Atlas {
  const a = atlases.get(name);
  if (a === undefined) throw new Error(`no cosmetic atlas ${name}`);
  return a;
}

/** Loads a cosmetic atlas image (cached). */
export function loadImage(name: string): Promise<HTMLImageElement> {
  const have = images.get(name);
  if (have !== undefined) return Promise.resolve(have);
  let p = loading.get(name);
  if (p === undefined) {
    const url = urls.get(name);
    if (url === undefined) return Promise.reject(new Error(`no cosmetic image ${name}`));
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = (): void => {
        images.set(name, img);
        resolve(img);
      };
      img.onerror = (): void => reject(new Error(`cosmetic image ${name} failed`));
      img.src = url;
    });
    loading.set(name, p);
  }
  return p;
}

const KNIGHT_ATLASES = ['knight-armour', 'knight-cape', 'knight-helmet', 'knight-plume'] as const;

/** Loads the four knight layer atlases. */
export function loadKnightLayers(): Promise<unknown> {
  return Promise.all(KNIGHT_ATLASES.map(loadImage));
}

type Draw = { atlas: string; frame: string; dx: number; dy: number };

/** The knight's draw list for one frame (docs/cosmetics.md knightDrawList), back to front. */
export function knightDrawList(l: Loadout, frame: string): Draw[] {
  const hp = atlas('knight-helmet').points as { tinted: string[]; plumeOffset: Record<string, Record<string, [number, number]>> };
  const helmetKey = hp.tinted.includes(l.helmet) ? `${l.helmet}@${l.armour}` : l.helmet;
  const [dx, dy] = hp.plumeOffset[l.helmet]?.[frame] ?? [0, 0];
  return [
    { atlas: 'knight-armour', frame: `shadow/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-cape', frame: `${l.cape}/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-armour', frame: `${l.armour}/body/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-helmet', frame: `${helmetKey}/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-plume', frame: `${l.plume}/${frame}`, dx, dy },
    { atlas: 'knight-armour', frame: `${l.armour}/hands/${frame}`, dx: 0, dy: 0 },
  ];
}

/** The knight animations and frame counts of the layer atlases (the same as knight-balanced). */
export function knightAnims(): Record<string, { count: number; holds: number[] }> {
  return atlas('knight-armour').points['knightAnims'] as Record<string, { count: number; holds: number[] }>;
}

/** Draws one composed knight frame into `ctx` at (x, y) (the 48 x 48 box's top left), `k` pixels per art pixel. The layers must be loaded. */
export function drawKnight(ctx: CanvasRenderingContext2D, l: Loadout, frame: string, x: number, y: number, k = 1): void {
  ctx.imageSmoothingEnabled = false;
  for (const d of knightDrawList(l, frame)) {
    const img = images.get(d.atlas);
    const r = atlas(d.atlas).frames[d.frame];
    if (img === undefined || r === undefined) continue;
    ctx.drawImage(img, r.x, r.y, r.w, r.h, x + d.dx * k, y + d.dy * k, r.w * k, r.h * k);
  }
}

/** Draws a frame of a plain atlas (trails, flags, catapult, commander) with its top left at (x, y). */
export function drawFrame(ctx: CanvasRenderingContext2D, name: string, frame: string, x: number, y: number, k = 1): Rect | null {
  const img = images.get(name);
  const r = atlas(name).frames[frame];
  if (img === undefined || r === undefined) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, r.x, r.y, r.w, r.h, x, y, r.w * k, r.h * k);
  return r;
}

/** The atlas that draws an item's icon, to load before drawing it. */
export function iconAtlases(item: Cosmetic): string[] {
  switch (item.slot) {
    case 'trail':
      return ['trails'];
    case 'flag':
      return ['flags'];
    case 'catapult':
    case 'commander':
      return [item.id];
    default:
      return [...KNIGHT_ATLASES];
  }
}

/** Paints an item at 1x into a scratch canvas: the knight with that one item, a trail or flag frame, the catapult, or the commander. */
function paintItem(ctx: CanvasRenderingContext2D, item: Cosmetic): void {
  switch (item.slot) {
    case 'trail':
      drawFrame(ctx, 'trails', `${item.id}-2`, 0, 0);
      break;
    case 'flag':
      drawFrame(ctx, 'flags', `${item.id}-0`, 0, 0);
      break;
    case 'catapult':
      drawFrame(ctx, item.id, 'base-0', 0, 0);
      drawFrame(ctx, item.id, 'arm-0', 0, 0);
      drawFrame(ctx, item.id, 'front-0', 0, 0);
      break;
    case 'commander':
      drawFrame(ctx, item.id, 'idle-0', 0, 0);
      break;
    default:
      drawKnight(ctx, { ...defaultLoadout(), [item.slot]: item.id }, 'loaded-0', 0, 0);
  }
}

const scratch = document.createElement('canvas');
scratch.width = 96;
scratch.height = 96;

/**
 * Draws an item's icon centred in its canvas, cropped to its visible pixels and enlarged by the largest whole factor
 * that fits 88% of the canvas. `dark` draws a silhouette (locked).
 */
export function drawIcon(cv: HTMLCanvasElement, item: Cosmetic, _size: number, dark = false): void {
  const ctx = cv.getContext('2d');
  const sc = scratch.getContext('2d', { willReadFrequently: true });
  if (ctx === null || sc === null) return;
  sc.clearRect(0, 0, scratch.width, scratch.height);
  paintItem(sc, item);
  const data = sc.getImageData(0, 0, scratch.width, scratch.height).data;
  let x0 = scratch.width, y0 = scratch.height, x1 = -1, y1 = -1;
  for (let y = 0; y < scratch.height; y++)
    for (let x = 0; x < scratch.width; x++)
      if ((data[(y * scratch.width + x) * 4 + 3] ?? 0) > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (x1 < 0) return;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const s = Math.max(1, Math.floor((Math.min(cv.width, cv.height) * 0.88) / Math.max(w, h)));
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, x0, y0, w, h, Math.round((cv.width - w * s) / 2), Math.round((cv.height - h * s) / 2), w * s, h * s);
  if (dark) {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#363247';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.globalCompositeOperation = 'source-over';
  }
}
