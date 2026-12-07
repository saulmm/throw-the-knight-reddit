/**
 * Bakes one continuous strip per backdrop layer for the whole journey, in
 * that layer's own scroll space (layer pixel u = metres * PXM * parallax).
 * Each zone fills its own stretch of the strip, so each layer has exactly
 * one place where a zone becomes the next:
 * - far and mid: painted per zone by art/zones/scenery.ts in flat palette
 *   tones hazed toward the zone's horizon, growing in scale and contrast
 *   with distance; a drawn transition piece stands on each join.
 * - ground: the play plane's ground. At a join the new material starts
 *   along a ragged edge, so it reads as a bank, not a cut.
 * The strips reach STRIP_MARGIN layer pixels beyond both ends of the
 * journey with the first and last zones' art.
 *
 * Each strip is cut into tiles of STRIP_TILE layer pixels, each one pixel
 * wider than STRIP_TILE so that tile i is exactly the game's chunk i
 * (src/client/gba/world.ts CHUNK). A full strip is tens of thousands of
 * pixels wide, beyond any GPU's texture limit.
 *
 * The zone order changes each day (src/shared/sim/zones.ts), so the strips
 * are baked once per order. A tile is written once, named by a hash of its
 * pixels (strip-<kind>-<hash>.png): most tiles are the same in many orders.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { Canvas } from './canvas';
import { savePNG } from './canvas';
import { RGB, c } from './pal';
import type { ZoneArt } from './types';
import { Plane } from './backdrop';
import { PAINTERS, STRIP_ABOVE, joinFor, type Kind } from './scenery';

/** Layer pixels per metre at parallax 1 (zones.json pxPerM). */
export const PXM = 8;
/** Layer pixels of strip before the journey's start and after its end. */
export const STRIP_MARGIN = 2600;
/** Metres the journey's strips reach past the field end. */
const END_EXTRA_M = 60;

type Rgba = Uint8Array;
type Built = { art: ZoneArt; startM: number; endM: number };
/** Tile stride in layer pixels; each tile holds one more pixel column, shared with the next tile. */
export const STRIP_TILE = 1024;
/** The largest texture side the game may upload: every phone GPU supports it. */
export const MAX_TEXTURE_PX = 4096;
export type StripInfo = { tiles: string[]; tileW: number; parallax: number; originPx: number; widthPx: number; heightPx: number; baseline: number };
/** A strip baked in memory: its geometry and pixels. */
type Baked = Omit<StripInfo, 'tiles'> & { rgba: Uint8Array };

/** Removes every strip tile of the landscape folder (before a full bake). */
export function clearTiles(dir: string): void {
  for (const f of readdirSync(dir)) if (/^strip-(far|mid|ground)(-[0-9a-f]+)?\.png$/.test(f)) rmSync(join(dir, f));
}

/** Cuts a strip into tiles, writes each tile not written yet (named by its pixels' hash), and returns the tile files. */
function saveTiles(dir: string, kind: string, W: number, H: number, rgba: Uint8Array): string[] {
  if (H > MAX_TEXTURE_PX) throw new Error(`strip ${kind} is ${H} px tall, over ${MAX_TEXTURE_PX}`);
  const files: string[] = [];
  for (let i = 0; i * STRIP_TILE < W; i++) {
    const x0 = i * STRIP_TILE;
    const w = Math.min(STRIP_TILE + 1, W - x0);
    const out = new Uint8Array(w * H * 4);
    for (let y = 0; y < H; y++) out.set(rgba.subarray((y * W + x0) * 4, (y * W + x0 + w) * 4), y * w * 4);
    const hash = createHash('sha1').update(`${w}x${H}`).update(out).digest('hex').slice(0, 12);
    const file = `strip-${kind}-${hash}.png`;
    if (!existsSync(join(dir, file))) savePNG(join(dir, file), w, H, out);
    files.push(file);
  }
  return files;
}

/** The strips of one zone order from a parsed zones.json (the first order when `key` is not given). */
export function orderStrips(json: unknown, key?: string): Record<'far' | 'mid' | 'ground', StripInfo> {
  const z = json as { strips: Record<'far' | 'mid' | 'ground', Omit<StripInfo, 'tiles'>>; tiles: string[]; orders: Record<string, Record<'far' | 'mid' | 'ground', number[]>> };
  const o = key !== undefined ? z.orders[key] : Object.values(z.orders)[0];
  if (o === undefined) throw new Error(`zones.json has no order ${key ?? '(first)'}`);
  const files = (ix: number[]): string[] => ix.map((i) => z.tiles[i] ?? '');
  return { far: { ...z.strips.far, tiles: files(o.far) }, mid: { ...z.strips.mid, tiles: files(o.mid) }, ground: { ...z.strips.ground, tiles: files(o.ground) } };
}

/** A whole strip as one RGBA image, joined from its tiles (for the review renders). */
export function loadStripRGBA(dir: string, info: Pick<StripInfo, 'tiles' | 'tileW' | 'widthPx' | 'heightPx'>): { w: number; h: number; d: Uint8Array } {
  const W = info.widthPx;
  const H = info.heightPx;
  const d = new Uint8Array(W * H * 4);
  info.tiles.forEach((file, i) => {
    const png = PNG.sync.read(readFileSync(join(dir, file)));
    const x0 = i * info.tileW;
    for (let y = 0; y < H; y++) d.set(png.data.subarray(y * png.width * 4, (y * png.width + Math.min(png.width, W - x0)) * 4), (y * W + x0) * 4);
  });
  return { w: W, h: H, d };
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

function rgbaOf(cv: Canvas): Rgba {
  return cv.toRGBA();
}

/** The colour of a canvas's bottom row (the sky's horizon). */
export function horizonOf(sky: Canvas): [number, number, number] {
  const v = sky.get(0, sky.h - 1);
  return RGB[v] ?? [255, 255, 255];
}

/** Zone index for layer pixel u, given the zones' start pixels. */
function zoneAt(starts: readonly number[], u: number): number {
  let z = 0;
  for (let i = 1; i < starts.length; i++) if (u >= (starts[i] ?? Infinity)) z = i;
  return z;
}

function put(out: Rgba, w: number, x: number, y: number, c: readonly number[], a = 255): void {
  const i = (y * w + x) * 4;
  out[i] = c[0] ?? 0;
  out[i + 1] = c[1] ?? 0;
  out[i + 2] = c[2] ?? 0;
  out[i + 3] = a;
}

/** Metres past its end that the Edge keeps painting: its rim and falls run over the Beyond's start. */
const EDGE_OVERRUN_M = 90;

/**
 * One paler step for the loudest zones (review 4: the flier was lost on the pink Village mountains and the saturated
 * purple Moor and Edge; the Fen's deep water read as a flat purple block): every far and mid pixel of the zone, and
 * of the join piece into it, is blended this share toward the zone's horizon.
 */
const PALE: Partial<Record<string, number>> = { village: 0.28, moor: 0.3, fen: 0.22 };
/** Half the width (layer px) of the dithered blend under the ground line at each join, so no vertical cut shows. */
const BASE_BLEND = 24;

/** Mid-plane landmarks the game keeps (src/client/gba/world.ts LANDMARKS, PROP_GAP): the mid strip seats them on land. */
const LANDMARKS = new Set(['tent-small', 'banner', 'windmill', 'church', 'cottage', 'well', 'log', 'stump', 'stilt-hut', 'cattails', 'cairn', 'ship', 'lighthouse', 'lantern-tree', 'rim', 'ruin', 'toadstool', 'lodge']);
const PROP_GAP = 110;

function landmarkMetres(art: ZoneArt): number[] {
  const all = art.props.flatMap((p) => (LANDMARKS.has(p.name) ? p.at : [])).sort((a, b) => a - b);
  const kept: number[] = [];
  let last = -1e9;
  for (const m of all) {
    if (m - last < PROP_GAP) continue;
    kept.push(m);
    last = m;
  }
  return kept;
}

/**
 * A painted strip (far or mid): each zone's painter draws its own stretch,
 * then a drawn piece stands on each join. See scenery.ts.
 */
function paintedStrip(zones: readonly Built[], kind: Kind): Baked {
  const li = kind === 'far' ? 0 : 1;
  const p = zones[0]?.art.layers[li]?.parallax ?? (kind === 'far' ? 0.35 : 0.6);
  const ppm = PXM * p;
  const below = 64;
  const H = STRIP_ABOVE[kind] + below;
  const endU = ((zones[zones.length - 1]?.endM ?? 2000) + END_EXTRA_M) * ppm;
  const W = Math.ceil(endU + 2 * STRIP_MARGIN);
  const P = new Plane(W, H, below, ppm, STRIP_MARGIN);
  // The Edge paints after the Beyond, past its own end, so its rim and falls stand over the Beyond's start.
  const paintOrder = zones.map((z, i) => ({ z, i })).sort((a, b) => Number(a.z.art.id === 'edge') - Number(b.z.art.id === 'edge'));
  paintOrder.forEach(({ z, i }) => {
    const s = STRIP_MARGIN + z.startM * ppm;
    const e = STRIP_MARGIN + z.endM * ppm;
    const first = i === 0;
    const last = i === zones.length - 1;
    const x0 = first ? 0 : s;
    const x1 = last ? W : z.art.id === 'edge' ? e + EDGE_OVERRUN_M * ppm : e;
    P.frame(s, x0, x1, horizonOf(z.art.sky));
    P.pale = PALE[z.art.id] ?? 0;
    const painter = PAINTERS[z.art.id]?.[kind];
    if (painter === undefined) throw new Error(`no ${kind} painter for ${z.art.id}`);
    const seats = kind === 'mid' ? landmarkMetres(z.art).map((m) => P.m(m)) : [];
    painter({ P, kind, len: e - s, xa: x0 - s, xb: x1 - s, seats, first, last });
  });
  // Under the ground line the zones' fills meet in a dithered band, never along a vertical cut (review 4).
  for (let i = 1; i < zones.length; i++) {
    const z = zones[i];
    if (z !== undefined) blendBase(P, Math.round(STRIP_MARGIN + z.startM * ppm));
  }
  for (let i = 1; i < zones.length; i++) {
    const z = zones[i];
    const prev = zones[i - 1];
    if (z === undefined || prev === undefined) continue;
    const join = joinFor(prev.art.id, z.art.id);
    if (join === undefined) continue;
    P.frame(STRIP_MARGIN + z.startM * ppm, 0, W, horizonOf(z.art.sky));
    P.pale = PALE[z.art.id] ?? 0;
    P.unclip();
    join({ P, kind });
  }
  P.pale = 0;
  return { rgba: P.d, tileW: STRIP_TILE, parallax: p, originPx: STRIP_MARGIN, widthPx: W, heightPx: H, baseline: below };
}

/**
 * Dithers the rows under the ground line across a join at strip column s: each pixel within BASE_BLEND of it takes
 * the colour of one side or the other by a Bayer threshold, copied from that side's nearest columns.
 */
function blendBase(P: Plane, s: number): void {
  const d = P.d;
  for (let r = P.H - P.base; r < P.H; r++) {
    for (let x = s - BASE_BLEND; x < s + BASE_BLEND; x++) {
      if (x < 0 || x >= P.W) continue;
      const t = (x - s + BASE_BLEND + 0.5) / (2 * BASE_BLEND);
      const right = (BAYER4[(r % 4) * 4 + mod(x, 4)] ?? 0) / 16 < t * t * (3 - 2 * t);
      if (right === x >= s) continue;
      const src = right ? s + mod(s - 1 - x, 6) : s - 1 - mod(x - s, 6);
      if (src < 0 || src >= P.W) continue;
      const a = (r * P.W + src) * 4;
      if ((d[a + 3] ?? 0) === 0) continue;
      const b = (r * P.W + x) * 4;
      for (let k = 0; k < 4; k++) d[b + k] = d[a + k] ?? 0;
    }
  }
}

/** Half the width of a ground join (layer px): the band in which a join's soil and lip are handled. */
const JOIN_HALF = 32;
/** The soil fault line at a join leans this many layer px sideways per row of depth (world.ts uses the same). */
export const SOIL_LEAN = 0.35;
/** Half the width of the lip's dither at a join (layer px): inside every feature's footprint. */
const LIP_HALF = 12;
/** Rows under the surface line that belong to the surface lip (grass, crust, planks); the soil starts below. */
const LIP_ROWS = 12;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * The ground strip at parallax 1: each zone's ground. At a join the soils
 * blend through a dithered band 2 * JOIN_HALF px wide, leaning like a bank
 * (the other way when leaving the fen's water), and the surface lip changes
 * under a drawn feature (groundFeature), never along a cut.
 */
function groundStrip(zones: readonly Built[]): Baked & { topEdge: number } {
  const topEdge = zones[0]?.art.ground.topEdge ?? 14;
  for (const z of zones) if (z.art.ground.topEdge !== topEdge) throw new Error(`${z.art.id} ground topEdge differs`);
  const H = Math.max(...zones.map((z) => z.art.ground.cv.h));
  const per = zones.map((z) => ({ d: rgbaOf(z.art.ground.cv), w: z.art.ground.cv.w, h: z.art.ground.cv.h }));
  const starts = zones.map((z) => z.startM * PXM);
  const endU = ((zones[zones.length - 1]?.endM ?? 2000) + END_EXTRA_M) * PXM;
  const W = Math.ceil(endU + 2 * STRIP_MARGIN);
  const out = new Uint8Array(W * H * 4);
  const sample = (zi: number, u: number, y: number): number[] | null => {
    const P = per[zi];
    if (P === undefined || y >= P.h) return null;
    const i = (y * P.w + mod(u, P.w)) * 4;
    if ((P.d[i + 3] ?? 0) === 0) return null;
    return [P.d[i] ?? 0, P.d[i + 1] ?? 0, P.d[i + 2] ?? 0];
  };
  for (let x = 0; x < W; x++) {
    const u = x - STRIP_MARGIN;
    const zi = zoneAt(starts, u);
    // The nearest join, if this column is inside its band.
    let j = -1;
    for (const k of [zi, zi + 1]) if (k > 0 && k < zones.length && Math.abs(u - (starts[k] ?? 0)) < JOIN_HALF + 40) j = k;
    for (let y = 0; y < H; y++) {
      let z = zi;
      if (j > 0 && y >= topEdge + LIP_ROWS) {
        // The soil: one clean fault line, leaning back with depth like a bank (the other way out of the fen's water),
        // in whole-pixel steps, with a dark crack along it; never a dither smear (review: a seam at the gates).
        // The world's deep soil fill under the strip continues the same line (world.ts drawSoil).
        const lean = Math.floor((y - topEdge - LIP_ROWS) * SOIL_LEAN) * (zones[j - 1]?.art.id === 'fen' ? -1 : 1);
        const d = u - (starts[j] ?? 0) - lean;
        z = d >= 0 ? j : j - 1;
        if (d === 0 || d === -1) {
          const a2 = sample(j - 1, u, y) ?? sample(j, u, y);
          if (a2 !== null) {
            put(out, W, x, y, a2.map((v) => Math.round(v * 0.55)));
            continue;
          }
        }
      } else if (j > 0 && y >= topEdge) {
        // The lip: a narrow dither (LIP_HALF each side) under the join's feature, so no cut shows past its ends.
        const t = (u - (starts[j] ?? 0) + LIP_HALF) / (2 * LIP_HALF);
        const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
        z = (BAYER4[(y % 4) * 4 + mod(u, 4)] ?? 0) / 16 < k ? j : j - 1;
      } else if (j > 0) z = u >= (starts[j] ?? 0) ? j : j - 1;
      const col = sample(z, u, y);
      if (col !== null) put(out, W, x, y, col);
    }
  }
  for (let i = 1; i < zones.length; i++) {
    const a = zones[i - 1]?.art.id;
    const b = zones[i]?.art.id;
    if (a === undefined || b === undefined || b === 'beyond') continue;
    groundFeature(out, W, H, topEdge, Math.round(STRIP_MARGIN + (starts[i] ?? 0)), featureFor(a, b));
  }
  // Every Edge (the first pass's and the loop's) breaks into islands before its end.
  for (const edge of zones.filter((z) => z.art.id === 'edge')) breakIntoIslands(out, W, H, topEdge, (edge.endM - (2800 - ISLANDS_FROM_M)) * PXM + STRIP_MARGIN, (edge.endM + 2) * PXM + STRIP_MARGIN);
  return { rgba: out, tileW: STRIP_TILE, parallax: 1, originPx: STRIP_MARGIN, widthPx: W, heightPx: H, baseline: H - topEdge, topEdge };
}

type Feature = 'stream' | 'log' | 'fence' | 'step' | 'basalt' | 'geode' | 'coral' | 'cog';

/** The drawn thing that stands on a ground join: water into or out of the fen, a fallen log at the wood, a fence on farm land, a stone step on the wild ground. */
function featureFor(a: string, b: string): Feature {
  const has = (id: string): boolean => a === id || b === id;
  if (has('fen')) return 'stream';
  if (has('wood')) return 'log';
  if (has('ember')) return 'basalt';
  if (has('crystal')) return 'geode';
  if (has('reef')) return 'coral';
  if (has('forge')) return 'cog';
  if (has('fields') || has('village') || has('camp')) return 'fence';
  return 'step';
}

/**
 * Draws a join feature centred on strip column cx, standing on the surface
 * row. Each covers the lip rows across the join, so the surface material
 * changes behind it. Colours come from the palette ramps with dark coloured
 * outlines and light from the upper left, like the rest of the ground.
 */
function groundFeature(out: Rgba, W: number, H: number, top: number, cx: number, kind: Feature): void {
  const set = (x: number, y: number, idx: number): void => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    put(out, W, x, y, RGB[idx] ?? [255, 0, 255]);
  };
  // Stones: a row of rounded blocks with an outline, a lit top-left, and a shaded bottom.
  const stones = (x0: number, x1: number, y0: number, y1: number, seed: number): void => {
    let row = 0;
    for (let y = y0; y < y1; y += 5, row++) {
      let x = x0 - ((row * 4 + seed) % 7);
      while (x < x1) {
        const w = 6 + Math.floor(hash01(x * 7 + row, seed) * 5);
        const a = Math.max(x, x0);
        const b = Math.min(x + w, x1);
        for (let xx = a; xx < b; xx++)
          for (let yy = y; yy < Math.min(y + 5, y1); yy++) {
            const edge = xx === a || xx === b - 1 || yy === y || yy === Math.min(y + 5, y1) - 1;
            const corner = (xx === a || xx === b - 1) && (yy === y || yy === Math.min(y + 5, y1) - 1);
            if (corner) continue;
            set(xx, yy, edge ? c('stone', 0) : yy === y + 1 || xx === a + 1 ? c('stone', 3) : yy >= y + 3 ? c('stone', 1) : c('stone', 2));
          }
        x += w;
      }
    }
  };
  switch (kind) {
    case 'stream': {
      // A small stream crossing the ground: a V-shaped channel of water with ripples, stony banks, and reeds.
      for (let y = top; y < top + LIP_ROWS + 6; y++) {
        const half = Math.round(15 - (y - top) * 0.7);
        if (half < 3) break;
        for (let x = cx - half - 2; x <= cx + half + 2; x++) {
          const bank = Math.abs(x - cx) > half;
          const ripple = !bank && (x * 3 + y * 5) % 11 === 0;
          set(x, y, bank ? c('earth', 0) : y === top ? c('sky', 3) : ripple ? c('sky', 3) : y < top + 4 ? c('blue', 2) : c('blue', 1));
        }
      }
      for (const [dx, h] of [[-19, 3], [-16, 2], [17, 3], [20, 2]] as const) for (let k = 0; k < 4; k++) for (let yy = 0; yy < h; yy++) set(cx + dx + k - 1, top - yy, yy === h - 1 ? c('stone', 3) : c('stone', 1));
      for (const dx of [-22, -13, 14, 23]) for (let yy = 1; yy < 8; yy++) set(cx + dx + (yy > 5 ? 1 : 0), top - yy, yy > 5 ? c('wood', 1) : c('grass', 1));
      break;
    }
    case 'log': {
      // A fallen log lying across the join; the lip and soil dither under it (groundStrip).
      for (let x = cx - 18; x <= cx + 14; x++)
        for (let y = top - 8; y <= top + 2; y++) {
          const edge = y === top - 8 || y === top + 2 || x === cx - 18;
          set(x, y, edge ? c('wood', 0) : y <= top - 6 ? c('wood', 2) : y >= top ? c('wood', 0) : (x + y * 2) % 9 === 0 ? c('wood', 0) : c('wood', 1));
        }
      // The cut end: rings in pale wood.
      for (let x = cx + 12; x <= cx + 20; x++)
        for (let y = top - 9; y <= top + 3; y++) {
          const d = Math.hypot((x - cx - 15.5) / 4.5, (y - top + 3) / 6);
          if (d > 1) continue;
          set(x, y, d > 0.85 ? c('wood', 0) : d > 0.6 ? c('wood', 3) : d > 0.35 ? c('wood', 2) : c('wood', 3));
        }
      break;
    }
    case 'fence': {
      // A short fence on a stone footing: two posts and two rails.
      stones(cx - 16, cx + 16, top - 2, top + LIP_ROWS, 3);
      for (const px of [cx - 11, cx + 9])
        for (let y = top - 16; y < top - 2; y++)
          for (let k = 0; k < 3; k++) set(px + k, y, k === 0 || y === top - 16 ? c('wood', 0) : k === 1 ? c('wood', 3) : c('wood', 2));
      for (const ry of [top - 13, top - 7])
        for (let x = cx - 14; x <= cx + 14; x++) {
          if (x >= cx - 11 && x < cx - 8) continue;
          if (x >= cx + 9 && x < cx + 12) continue;
          set(x, ry - 1, c('wood', 0));
          set(x, ry, c('wood', 3));
          set(x, ry + 1, c('wood', 1));
        }
      break;
    }
    case 'basalt': {
      // Three basalt column stumps with red-hot tops, a glowing crack between them: the way into or out of the Ember Foothills.
      for (const [x0, w, h] of [
        [cx - 16, 10, 6],
        [cx - 5, 9, 11],
        [cx + 5, 11, 8],
      ] as const)
        for (let x = x0; x < x0 + w; x++)
          for (let y = top - h; y < top + LIP_ROWS; y++) {
            const edge = x === x0 || x === x0 + w - 1 || y === top - h;
            const cap = y <= top - h + 2;
            set(x, y, edge ? c('basalt', 0) : cap ? (y === top - h + 1 && x > x0 + 1 && x < x0 + w - 2 ? c('fire', 2) : c('fire', 1)) : x <= x0 + 2 ? c('basalt', 3) : x >= x0 + w - 3 ? c('basalt', 1) : c('basalt', 2));
          }
      for (let y = top - 4; y < top + LIP_ROWS; y++) set(cx + 4 + ((y * 3) % 2), y, y % 3 === 0 ? c('fire', 2) : c('fire', 1));
      break;
    }
    case 'geode': {
      // A split geode across the join: a slate shell open to the sky, full of teal crystals with a magenta one, the way
      // into or out of the Crystal Canyon.
      for (let x = cx - 16; x <= cx + 16; x++)
        for (let y = top - 11; y < top + LIP_ROWS; y++) {
          const d = Math.hypot((x - cx) / 16, (y - top - 2) / 13);
          if (d > 1) continue;
          const inner = Math.hypot((x - cx) / 11.5, (y - top + 1) / 9);
          if (inner < 1 && y < top + 4) {
            // The crystals inside: points standing up, lit on the left.
            const col = (x - cx + 40) % 5;
            const tipY = top - 7 + ((x * 7) % 4) + Math.abs(x - cx) * 0.2;
            if (y < tipY) continue;
            const magenta = x >= cx + 2 && x <= cx + 5;
            const R = magenta ? 'gem' : 'teal';
            set(x, y, y < tipY + 1.5 ? c(R, 3) : col <= 1 ? c(R, 3) : col === 4 ? c(R, 1) : c(R, 2));
            continue;
          }
          set(x, y, d > 0.9 || inner < 1.12 ? c('slate', 0) : x < cx - 6 && y < top ? c('slate', 3) : y > top + 4 ? c('slate', 1) : c('slate', 2));
        }
      break;
    }
    case 'coral': {
      // A coral rock across the join: a navy boulder with a brain coral dome and a purple fan on it (the Sunken Reef).
      for (let x = cx - 16; x <= cx + 16; x++)
        for (let y = top - 6; y < top + LIP_ROWS; y++) {
          const d = Math.hypot((x - cx) / 16, (y - top - 3) / 9);
          if (d > 1) continue;
          set(x, y, d > 0.88 ? c('slate', 0) : x < cx - 5 && y < top ? c('slate', 3) : y > top + 4 ? c('slate', 1) : c('slate', 2));
        }
      for (let x = cx - 10; x <= cx + 2; x++)
        for (let y = top - 14; y <= top - 5; y++) {
          const d = Math.hypot((x - cx + 4) / 6.5, (y - top + 6) / 8);
          if (d > 1 || y > top - 5) continue;
          set(x, y, d > 0.85 ? c('coral', 0) : (y + Math.round(Math.sin(x * 0.9))) % 3 === 0 ? c('coral', 1) : x < cx - 6 && y < top - 9 ? c('coral', 3) : c('coral', 2));
        }
      for (let x = cx + 4; x <= cx + 12; x++)
        for (let y = top - 16; y <= top - 6; y++) {
          const d = Math.hypot((x - cx - 8) / 4.5, (y - top + 11) / 5);
          if (d > 1) continue;
          set(x, y, d > 0.8 ? c('purple', 0) : (x + y) % 3 === 0 ? c('purple', 1) : c('purple', 2));
        }
      break;
    }
    case 'cog': {
      // A brass cog half sunk in the floor plates across the join (the Clockwork Forge).
      for (let x = cx - 15; x <= cx + 15; x++)
        for (let y = top - 15; y < top + LIP_ROWS; y++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - (top + 1);
          const rad = Math.hypot(dx, dy);
          const on = (((Math.atan2(dy, dx) / (2 * Math.PI)) * 12) % 1 + 1) % 1 < 0.5;
          if (rad > (on ? 15 : 12) || rad < 3) continue;
          const edge = rad > (on ? 14 : 11);
          set(x, y, edge ? c('brass', 0) : rad < 5 ? c('brass', 1) : dx < 0 && dy < 0 ? c('brass', 3) : c('brass', 2));
        }
      break;
    }
    case 'step': {
      // A stone step: a low block, then a higher one, set into the lip.
      stones(cx - 18, cx + 1, top - 4, top + LIP_ROWS, 5);
      stones(cx - 2, cx + 18, top - 9, top + LIP_ROWS, 9);
      break;
    }
  }
}

/** Metres from where the ground breaks into islands over a sea of stars, just before the Edge's end (the Beyond's ground goes on as islands). */
export const ISLANDS_FROM_M = 2752;

/**
 * Near the very end the ground breaks into islands. In each gap the soil
 * becomes the starry dark (the soil fill colour of the edge, so the game's
 * fill under the strip continues it) and a thin dotted line of starlight
 * keeps the walking line, so the play line never vanishes.
 */
function breakIntoIslands(out: Rgba, W: number, H: number, topEdge: number, fromX: number, toX: number): void {
  const deep = RGB[c('blue', 0)] ?? [0, 0, 0];
  const star = RGB[c('ink', 2)] ?? [255, 255, 255];
  const light = RGB[c('sky', 3)] ?? [255, 255, 255];
  let x = Math.round(fromX);
  let k = 0;
  while (x < toX) {
    const land = Math.round((150 - Math.min(90, k * 12)) * (0.8 + hash01(k, 5) * 0.4));
    const gap = Math.round((18 + Math.min(30, k * 5)) * (0.8 + hash01(k, 9) * 0.4));
    // The island narrows toward its underside: rows under the walking line step in at both ends.
    const g0 = x + land;
    for (let y = 0; y < H; y++) {
      const inset = y <= topEdge + 1 ? 0 : Math.round(Math.min(40, (y - topEdge) * 0.6));
      for (let xx = x; xx < g0 + gap && xx < toX; xx++) {
        const isLand = y < topEdge ? xx < g0 : xx >= x + (k > 0 ? inset : 0) && xx < g0 - inset;
        if (isLand) continue;
        const i = (y * W + xx) * 4;
        if (y < topEdge) {
          out[i + 3] = 0;
          continue;
        }
        const isStar = hash01(xx * 131 + y * 7, 3) < 0.02;
        const isBridge = y === topEdge && xx % 3 !== 0;
        const col = isBridge ? light : isStar ? star : deep;
        out[i] = col[0];
        out[i + 1] = col[1];
        out[i + 2] = col[2];
        out[i + 3] = 255;
      }
    }
    x = g0 + gap;
    k++;
  }
}

function hash01(n: number, seed: number): number {
  let h = (Math.imul(n | 0, 374761393) + Math.imul(seed, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type Strips = { far: StripInfo; mid: StripInfo; ground: StripInfo & { topEdge: number } };

/** Bakes the three strips of one zone order and writes their new tiles. */
export function bakeStrips(zones: readonly Built[], dir: string): Strips {
  const save = <T extends Baked>(kind: string, b: T): Omit<T, 'rgba'> & { tiles: string[] } => {
    const { rgba, ...rest } = b;
    return { ...rest, tiles: saveTiles(dir, kind, b.widthPx, b.heightPx, rgba) };
  };
  return { far: save('far', paintedStrip(zones, 'far')), mid: save('mid', paintedStrip(zones, 'mid')), ground: save('ground', groundStrip(zones)) };
}
