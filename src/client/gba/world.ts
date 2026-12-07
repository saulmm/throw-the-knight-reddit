import * as Phaser from 'phaser';
import { FIELD_LENGTH } from '../../shared/sim/field';
import { ALT_BANDS } from '../../shared/sim/tuning';
import { bakeTexture, dropGpuCopy } from './bake';
import { LOOP, dayZones, orderKey, zoneListIndex, zoneOrder, type DayZone } from '../../shared/sim/zones';
import { quality } from '../quality';

/**
 * The world behind the action: the biome backdrops from
 * assets/landscape/zones.json, in pixel art, in the day's zone order
 * (src/shared/sim/zones.ts zoneOrder). Each order has its own baked strips;
 * most tiles are shared between orders.
 *
 * The far, mid, and ground planes are each one strip baked for the whole
 * journey (art/zones/strips.ts), in the plane's own scroll space: layer
 * pixel u = world metres * pxPerM * parallax, drawn about the camera centre.
 * Each plane has one place where a zone becomes the next, with its
 * transition baked in, and the next zone slides in at that plane's speed;
 * nothing fades. Only the sky blends, slowly, over SKY_BLEND metres.
 *
 * Strips are baked as tiles of CHUNK layer pixels (strip-<name>-<i>.png,
 * one pixel wider so neighbours overlap): a whole strip is wider than any
 * GPU's texture limit. Tiles load near the camera only: the opening view's
 * tiles before the first frame, the rest as the camera approaches. Each tile
 * is enlarged BG_UPSCALE times with nearest neighbour into one chunk texture
 * and drawn with linear filtering (sharp bilinear); the raw tile is freed
 * once enlarged, and chunks off screen for CHUNK_FREE_MS are freed too.
 */

type LayerSpec = { file: string; parallax: number; widthPx: number; heightPx: number; tile: boolean; baseline: number };
type PropSpec = { file: string; frames: number; xM: number; parallax: number; baseline: number; heightPx: number };
type CloudSpec = { file: string; count: number; parallax: number; speed: number };
type ZoneSpec = {
  id: string;
  name: string;
  /** The span the art was authored for: props are placed by their share of it. */
  startM: number;
  endM: number;
  sky: { file: string; widthPx: number; heightPx: number };
  /** A suggested colour for the bands above the sky picture. */
  skyHigh?: string;
  clouds: CloudSpec[];
  layers: LayerSpec[];
  /** `soil`: the colour under the ground strip, '#rrggbb'. */
  ground: { file: string; widthPx: number; heightPx: number; topEdge: number; soil: string };
  props: PropSpec[];
};
/** A baked strip: tile i starts at layer pixel i * tileW and is tileW + 1 pixels wide (the last may be narrower). */
type StripSpec = { tiles: string[]; tileW: number; parallax: number; originPx: number; widthPx: number; heightPx: number; baseline: number };
type StripKind = 'far' | 'mid' | 'ground';
type StripGeometry = Omit<StripSpec, 'tiles'>;
/** `tiles`: every strip tile file once; `orders`: per zone order (zones.ts orderKey), each strip's tiles as indices into `tiles`. */
type ZonesFile = { pxPerM: number; strips: Record<StripKind, StripGeometry>; tiles: string[]; orders: Record<string, Record<StripKind, number[]>>; zones: ZoneSpec[] };
type DayWorld = { zones: readonly DayZone[]; specs: ZoneSpec[]; strips: Record<StripKind, StripSpec> };

const FILES = import.meta.glob('../../../assets/landscape/zones.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const IMAGES = {
  ...(import.meta.glob('../../../assets/landscape/*/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>),
  ...(import.meta.glob('../../../assets/landscape/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>),
};


/**
 * The haze recolour flattens a backdrop image: its opaque pixels fall into `tones` bands of brightness, each band
 * takes its average colour, and then every pixel blends `haze` toward `hazeColour`. Far and mid planes become calm
 * silhouettes with no detail and no dark outlines. It runs in two halves (toneStats, recolourApply), so a prop made
 * ahead spreads it over two idle slices.
 *
 * The tone bands of an image: each opaque pixel's band and each band's colour sum.
 */
interface ToneStats {
  band: Uint8Array;
  sum: Float64Array;
}

/**
 * The first half of `recolour` (two passes over the pixels): the brightness range and the band sums. One brightness
 * per pixel, read once (perf6: the closure form read it three times). The arithmetic and its order are the same as
 * before, so the result is the same to the byte.
 */
function toneStats(d: Uint8ClampedArray, tones: number): ToneStats | null {
  if (tones <= 0) return null;
  const n = d.length >> 2;
  const L = new Float64Array(n);
  let lo = 255;
  let hi = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4)
    if (d[i + 3]! > 0) {
      const l = 0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!;
      L[p] = l;
      if (l < lo) lo = l;
      if (l > hi) hi = l;
    }
  const range = Math.max(1, hi - lo);
  const band = new Uint8Array(n);
  const sum = new Float64Array(tones * 4);
  for (let p = 0, i = 0; p < n; p++, i += 4)
    if (d[i + 3]! > 0) {
      const b = Math.min(tones - 1, Math.floor(((L[p]! - lo) / range) * tones));
      band[p] = b;
      const q = b * 4;
      sum[q] = sum[q]! + d[i]!;
      sum[q + 1] = sum[q + 1]! + d[i + 1]!;
      sum[q + 2] = sum[q + 2]! + d[i + 2]!;
      sum[q + 3] = sum[q + 3]! + 1;
    }
  return { band, sum };
}

/** The second half of `recolour`: each opaque pixel takes its band's average colour, then every pixel blends `haze` toward `hazeColour`. */
function recolourApply(d: Uint8ClampedArray, st: ToneStats | null, haze: number, hazeColour: number): void {
  if (st !== null) {
    const { band, sum } = st;
    for (let p = 0, i = 0; i < d.length; p++, i += 4)
      if (d[i + 3]! > 0) {
        const q = band[p]! * 4;
        const c = Math.max(1, sum[q + 3]!);
        d[i] = sum[q]! / c;
        d[i + 1] = sum[q + 1]! / c;
        d[i + 2] = sum[q + 2]! / c;
      }
  }
  const k = 1 - haze;
  const hr = ((hazeColour >> 16) & 255) * haze;
  const hg = ((hazeColour >> 8) & 255) * haze;
  const hb = (hazeColour & 255) * haze;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i]! * k + hr);
    d[i + 1] = Math.round(d[i + 1]! * k + hg);
    d[i + 2] = Math.round(d[i + 2]! * k + hb);
  }
}

/** Tones and haze of the mid-plane props, like the baked mid strip: 3 flat tones, 45% toward the horizon. */
const MID = { haze: 0.45, tones: 3 };
/** Mid-plane landmarks with no face and no motion; the windmill turns very slowly. */
const LANDMARKS = new Set(['tent-small', 'banner', 'windmill', 'church', 'cottage', 'well', 'log', 'stump', 'stilt-hut', 'cattails', 'cairn', 'ship', 'lighthouse', 'lantern-tree', 'rim', 'ruin', 'toadstool', 'lodge']);
const BG_UPSCALE = 2;
/**
 * How many times a strip's chunks are enlarged. The far plane is pale, hazed and flat: its chunks keep the tile's own
 * size (no 2x copy). The day's strips are copies of the file's (dayWorld), and a test against the file's far strip never
 * matched, so every far chunk was enlarged 2x again (13 MB each, about 50 MB of a theme day's texture peak; perf10).
 * The 1x chunk is still a copy: a loaded tile has no GPU copy to draw (GameScene preload drops it on arrival).
 */
function stripUpscale(sp: StripSpec, far: StripSpec): number {
  return sp === far ? 1 : BG_UPSCALE;
}
const SKY_BLEND = 150;
/** The high sky's bands: metres of altitude per band, and the deep colour they lean toward. */
const SKY_BAND_M = 22;
const SKY_DEEP = 0x323ba6;
/** Sky layers at height: far and near clouds (altitudes, spacing, parallax, size, paleness, how many places stay empty). */
const SKY_LAYERS = [
  { name: 'far', bands: 10, low: 18, step: 14, gap: 22, parallax: 0.8, scale: 1, alpha: 1, skip: 0.3, depth: -9.5, salt: 0 },
  { name: 'near', bands: 6, low: 30, step: 26, gap: 55, parallax: 1.15, scale: 1.6, alpha: 0.75, skip: 0.45, depth: -7.2, salt: 7919 },
] as const;
/** Sky tints per zone: leaf green in the wood, dusk pink at the fen and the grove, dark at the coast, pale violet at the edge, warm cream over the dunes. */
const SKY_TINT: Record<string, number> = { wood: 0xd6ecc4, fen: 0xffc8dc, coast: 0x9a96b8, edge: 0xc8c0ff, grove: 0xffd6ec, dunes: 0xfff2dc, ember: 0xffd8c0, crystal: 0x9ce0e8, reef: 0x9cc8f4, forge: 0xa8c4c0, banquet: 0xffe0b8, temple: 0xd0f0a0 };
/** Cloud drift in screen pixels per second at a 700 px tall view. */
const CLOUD_DRIFT = 3;
/** The props' mid plane: scale, parallax, height of its hill line above the ground line (landscape px), and spacing in metres. */
const PROP_SCALE = 0.55;
const PROP_PARALLAX = 0.6;
const PROP_HILL = 26;
const PROP_GAP = 110;
/** Strip chunk width in layer pixels: each chunk is one enlarged texture. */
const CHUNK = 1024;
/** Ground slice width in layer pixels (half a metre); divides CHUNK. */
const SLICE = 4;
/** The soil fault line at a join (art/zones/strips.ts SOIL_LEAN and LIP_ROWS): layer px sideways per row of depth, and the lip rows above the soil. */
const SOIL_LEAN = 0.35;
const SOIL_LIP_ROWS = 12;
/** One deep-soil detail slot per this many metres (most filled): about one per screen at play zoom. */
const SOIL_DETAIL_M = 13;
/** The deep-soil details per zone (drawSoilDetails). */
const SOIL_KINDS: Record<string, readonly string[]> = {
  default: ['stones', 'root', 'bomb'],
  camp: ['stones', 'helmet', 'root', 'bomb'],
  fields: ['stones', 'root', 'bomb', 'helmet'],
  village: ['stones', 'helmet', 'bomb', 'root'],
  wood: ['root', 'stones', 'helmet', 'root'],
  fen: ['fish', 'root', 'stones'],
  moor: ['stones', 'fish', 'helmet'],
  coast: ['fish', 'stones', 'bomb'],
  dunes: ['fish', 'stones', 'helmet'],
  grove: ['root', 'stones', 'fish'],
  ridge: ['ice', 'stones', 'ice', 'fish'],
  ember: ['stones', 'bomb', 'stones', 'helmet'],
  crystal: ['stones', 'helmet', 'stones', 'bomb'],
  reef: ['fish', 'stones', 'helmet', 'fish'],
  forge: ['bomb', 'stones', 'helmet', 'stones'],
  banquet: ['bomb', 'stones', 'helmet'],
  temple: ['root', 'stones', 'helmet', 'root'],
  edge: ['stones', 'fish', 'bomb'],
  beyond: ['stones', 'fish'],
};
/**
 * Hand-typed deep-soil details, bold (review: 1-px swords and roots read as tiny crosses): 10 to 18 px wide with 2 to
 * 3 px strokes. d dark, m mid, l light (see-through marks in the soil's own ramp), i frozen.
 */
const SOIL_GRIDS: Record<string, readonly string[]> = {
  stones: [
    '....dddd..........',
    '..ddmmmmdd....ddd.',
    '.dmmllmmmmd..dmmmd',
    '.dmllmmmmmd.dmllmd',
    'dmmmmmmmmmmddmmmmd',
    'dmmmmmmmmmdddmmmd.',
    '.ddmmmmmddmmddddd.',
    '...ddddddmllmd....',
    '.........dmmmd....',
    '..........ddd.....',
  ],
  root: [
    'ddddd...........',
    'dddddd..........',
    '....ddd.........',
    '.....ddd........',
    '......ddd...dd..',
    '.......dddddd...',
    '........dddd....',
    '.........ddd....',
    '..........dd....',
    '..........ddd.dd',
    '...........dddd.',
    '............dd..',
  ],
  helmet: [
    '....dddddd....',
    '..ddmmmmmmdd..',
    '.dmmllmmmmmmd.',
    'dmmllmmmmmmmmd',
    'dmmmmmmmmmmmmd',
    'dmdddddddddddd',
    'dmd..........d',
    'dmmmmdmmdmmmmd',
    'dmmmmdmmdmmmmd',
    '.dmmmdmmdmmmd.',
    '..dddddddddd..',
  ],
  fish: [
    '....dd..dd..dd.......',
    '...dd..dd..dd...dd...',
    '.dddddddddddddddddd.d',
    'dlld..............ddd',
    'dddddddddddddddddd..d',
    '...dd..dd..dd...dd...',
    '....dd..dd..dd.......',
  ],
  bomb: [
    '.........ll.',
    '........dl..',
    '.......dd...',
    '...dddddd...',
    '..dmmmmmmd..',
    '.dmmllmmmmd.',
    'dmmllmmmmmmd',
    'dmmmmmmmmmmd',
    'dmmmmmmmmmmd',
    '.dmmmmmmmmd.',
    '..dmmmmmmd..',
    '...dddddd...',
  ],
  ice: [
    '.....ii.....',
    '....iiii....',
    'ii..iiii..ii',
    'iii.iliii.ii',
    '.iiiiliiiii.',
    '..iiilliii..',
    '.iiiiliiiii.',
    'ii.iiiiii.ii',
    'ii..iiii..ii',
    '....iiii....',
    '.....ii.....',
  ],
};
/** Aerial haze over the far and mid planes: a base alpha, more in zones with tall dark mid shapes, and more as the view climbs. */
const HAZE_BASE = 0.18;
/** A colour moved toward white by t (0 to 1). */
function mixWhite(c: number, t: number): number {
  const ch = (sh: number): number => Math.round(((c >> sh) & 255) * (1 - t) + 255 * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
// The wood's trees are low now (art/zones/scenery.ts woodMid): a light veil keeps its darker groves readable.
// The grove's candy toadstools and the ridge's dark pine groves take a little more veil than open land.
const HAZE_BY_ZONE: Record<string, number> = { wood: 0.24, fen: 0.28, moor: 0.14, grove: 0.22, ridge: 0.2, dunes: 0.16, ember: 0.1, crystal: 0.08, reef: 0.1, forge: 0.12, banquet: 0.06, temple: 0.08 };
const HAZE_CLIMB = 0.25;
/** Strip chunks off screen this long are freed (ms); the chunks of the opening view (HOME_M) always stay. */
const CHUNK_FREE_MS = 1200;
/**
 * A zone's enlarged land textures (sky, clouds, props) unused on screen this long are freed (ms), except the opening
 * zones' (FIRST_ZONES): a long throw kept every passed zone's (about 6 MB each; perf3). They are baked again from the
 * loaded file if the zone comes back (the Beyond loop).
 */
const LAND_FREE_MS = 4000;
/**
 * Land textures are made ahead in idle time (perf6): the next zone's sky and clouds once the view is within
 * LAND_WARM_M metres of its sky blend, and each mid-plane prop LAND_WARM_M metres before it enters the draw margin.
 * Made on their first draw, a zone join baked its sky, sun and clouds in one frame (8 to 25 ms each at 6x CPU).
 */
const LAND_WARM_M = 60;
/**
 * The longest an idle queue (land textures, strip chunks) waits for an idle slot of 8 ms before its next job runs
 * anyway, as a task of its own between two frames. A busy flight at 120 Hz has idle slots of 1 to 5 ms: the browser
 * calls back each frame (so its timeout never fires), and a queue that waited for 8 ms never ran (perf6).
 */
const IDLE_WAIT_MS = 120;

/** Whether an idle callback may run the next queued job: a slot of 8 ms, or the queue waited IDLE_WAIT_MS since `since`. */
function idleTurn(d: IdleDeadline, since: number): boolean {
  return d.didTimeout || d.timeRemaining() >= 8 || performance.now() - since >= IDLE_WAIT_MS;
}
/** World metres around the catapult whose strip tiles load before the first frame and are never freed. */
const HOME_M = [-150, 200] as const;
/** Tiles ahead of the view (in the throw's direction) that start to load before they show. */
const PREFETCH = 2;
/** A tile that failed to load is asked for again after this long (ms). */
const RETRY_MS = 2000;

/**
 * The endless loop (zones.ts LOOP): the strips are baked for the first pass,
 * one loop, and a second Beyond bridge (art/zones/types.ts). Past the seam
 * (300 m into the second bridge) each plane wraps back one period: strip x
 * minus n periods, in that plane's own scroll space, so every plane scrolls on
 * without a jump. Both sides of a seam are the same bridge art (the Beyond's
 * pattern repeats every 1600 m and its ground every 320 m).
 */
const SEAM_M = LOOP.start + LOOP.period + 300;

/** Pieces of strip x range x0..x1 between the seams, each with its wrap count n (strip x minus n periods). */
function wrapPieces(sp: StripSpec, pxPerM: number, x0: number, x1: number): { v0: number; v1: number; n: number }[] {
  const ppm = pxPerM * sp.parallax;
  const seam = SEAM_M * ppm + sp.originPx;
  const period = LOOP.period * ppm;
  const nAt = (x: number): number => (x < seam ? 0 : Math.floor((x - seam) / period) + 1);
  const out: { v0: number; v1: number; n: number }[] = [];
  let a = x0;
  while (a < x1) {
    const n = nAt(a);
    const next = seam + n * period;
    const b = Math.min(x1, next);
    out.push({ v0: a, v1: b, n });
    a = b;
  }
  return out;
}

/** The wrap shift of strip x (layer pixels to subtract). */
function wrapShift(sp: StripSpec, pxPerM: number, x: number): number {
  const ppm = pxPerM * sp.parallax;
  const seam = SEAM_M * ppm + sp.originPx;
  const period = LOOP.period * ppm;
  return x < seam ? 0 : (Math.floor((x - seam) / period) + 1) * period;
}

function isZonesFile(v: unknown): v is ZonesFile {
  return typeof v === 'object' && v !== null && 'zones' in v && 'pxPerM' in v && 'strips' in v;
}

function zonesFile(): ZonesFile {
  const v = Object.values(FILES)[0];
  if (!isZonesFile(v)) throw new Error('assets/landscape/zones.json is missing or has no zones');
  return v;
}

/**
 * The day's world: the biome of each slot, with its props moved into the
 * slot by their share of the span the art was authored for, and the strip
 * tiles baked for the day's order.
 */
function dayWorld(f: ZonesFile, day: string): DayWorld {
  const zones = dayZones(day, FIELD_LENGTH);
  const specs = zones.map((z) => {
    const Z = f.zones.find((b) => b.id === z.id);
    if (Z === undefined) throw new Error(`zones.json has no biome ${z.id}`);
    const k = (z.endM - z.startM) / Math.max(1, Z.endM - Z.startM);
    return { ...Z, props: Z.props.map((p) => ({ ...p, xM: z.startM + (p.xM - Z.startM) * k })) };
  });
  const key = orderKey(zoneOrder(day));
  const tiles = f.orders[key];
  if (tiles === undefined) throw new Error(`zones.json has no strips for the order ${key}`);
  const strip = (kind: StripKind): StripSpec => ({ ...f.strips[kind], tiles: tiles[kind].map((i) => f.tiles[i] ?? '') });
  return { zones, specs, strips: { far: strip('far'), mid: strip('mid'), ground: strip('ground') } };
}

/** One baked strip of a day's world for a small DOM preview (scene/place.ts): its geometry and its tile URLs. */
export type LandStrip = { kind: StripKind; parallax: number; originPx: number; tileW: number; heightPx: number; baseline: number; urls: string[] };
/** A day's world for a DOM preview: layer pixels per metre, the strips far to near, and the sky picture of the zone at a metre. */
export type Land = { pxPerM: number; strips: LandStrip[]; skyAt(m: number): { url: string; widthPx: number; heightPx: number; skyHigh: string } | null };

const lands = new Map<string, Land>();
/** The baked land of `day` (zone order, strips, skies), for the placement screen's preview of tomorrow's field. */
export function landFor(day: string): Land {
  const hit = lands.get(day);
  if (hit !== undefined) return hit;
  const f = zonesFile();
  const w = dayWorld(f, day);
  const strip = (kind: StripKind): LandStrip => {
    const sp = w.strips[kind];
    return { kind, parallax: sp.parallax, originPx: sp.originPx, tileW: sp.tileW, heightPx: sp.heightPx, baseline: sp.baseline, urls: sp.tiles.map((t) => urlOf(t)) };
  };
  const land: Land = {
    pxPerM: f.pxPerM,
    strips: [strip('far'), strip('mid'), strip('ground')],
    skyAt: (m) => {
      const i = w.zones.findIndex((z) => m < z.endM);
      const Z = w.specs[i < 0 ? w.specs.length - 1 : i];
      return Z === undefined ? null : { url: urlOf(Z.sky.file), widthPx: Z.sky.widthPx, heightPx: Z.sky.heightPx, skyHigh: Z.skyHigh ?? '#77aee6' };
    },
  };
  lands.set(day, land);
  return land;
}

/** The chunk (tile) indices of a strip that cover world metres a..b. */
function tilesFor(sp: StripSpec, pxPerM: number, a: number, b: number): number[] {
  const u0 = Math.max(0, Math.floor((a * pxPerM * sp.parallax + sp.originPx) / sp.tileW));
  const u1 = Math.min(sp.tiles.length - 1, Math.floor((b * pxPerM * sp.parallax + sp.originPx) / sp.tileW));
  const out: number[] = [];
  for (let i = u0; i <= u1; i++) out.push(i);
  return out;
}

/** Image URLs by their path under assets/landscape ('strip-far-<hash>.png', 'fen/sky.png'). */
const URLS = new Map(Object.entries(IMAGES).map(([p, url]) => [p.slice(p.indexOf('/landscape/') + '/landscape/'.length), url]));

function urlOf(file: string): string {
  const url = URLS.get(file);
  if (url === undefined) throw new Error(`assets/landscape: missing image ${file}`);
  return url;
}

/** Zones whose props and clouds load before the first frame; the rest load after it. */
const FIRST_ZONES = 2;

/**
 * The files of the first view: the strip tiles around the catapult, the
 * skies, and the props and clouds of the first zones, for `day` (the device's
 * day before init answers; a tile of another day's order loads on demand).
 */
export function preloadWorld(scene: Phaser.Scene, day: string): void {
  for (const [file, url] of worldPreloadFiles(day)) scene.load.image(`landraw:${file}`, url);
}

/** The files preloadWorld loads for `day`, with their URLs (also fetched early by game.ts). */
export function worldPreloadFiles(day: string): [string, string][] {
  const f = zonesFile();
  const w = dayWorld(f, day);
  const files = new Set<string>();
  // Only the first zones' skies: the others load after the first frame (the sky waits for its file).
  w.specs.forEach((z, zi) => {
    if (zi >= FIRST_ZONES) return;
    files.add(z.sky.file);
    for (const c of z.clouds) files.add(c.file);
    for (const p of z.props) files.add(p.file);
  });
  for (const sp of Object.values(w.strips)) for (const i of tilesFor(sp, f.pxPerM, HOME_M[0], HOME_M[1])) files.add(sp.tiles[i] ?? '');
  files.delete('');
  return [...files].map((file) => [file, urlOf(file)]);
}

/** Share of the screen height over which the aerial haze fades in above its full-strength top. */
const HAZE_FADE = 0.12;
/**
 * Rows of the haze texture, and the rows at its top that hold its fade (the rest are opaque). Not a power of two: a
 * power-of-two texture repeats, and the linear filter then bled its opaque bottom row into the clear top row.
 */
const HAZE_ROWS = 500;
const HAZE_FADE_ROWS = 16;

/** A 1 x HAZE_ROWS white texture: alpha rises smoothly over its top HAZE_FADE_ROWS rows, then stays opaque. Made once. */
function hazeTexture(scene: Phaser.Scene): string {
  const key = 'world:haze';
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, 1, HAZE_ROWS);
  if (t === null) throw new Error('cannot create the haze texture');
  const ctx = t.getContext();
  const grad = ctx.createLinearGradient(0, 0, 0, HAZE_FADE_ROWS);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1, HAZE_FADE_ROWS);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, HAZE_FADE_ROWS, 1, HAZE_ROWS - HAZE_FADE_ROWS);
  t.refresh();
  t.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/** The low veil at height: its full height (share of the screen), its strongest alpha, how far toward white, and the drop (screens of ground below the bottom edge) at which it is full. */
const LOW_HAZE = { height: 0.3, alpha: 0.75, white: 0.55, fullAt: 0.6 };

/** A 1 x 64 white texture whose alpha rises smoothly from the top row (clear) to the bottom row (opaque), made once. */
function lowHazeTexture(scene: Phaser.Scene): string {
  const key = 'world:lowHaze';
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, 1, 64);
  if (t === null) throw new Error('cannot create the low haze texture');
  const ctx = t.getContext();
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1, 64);
  t.refresh();
  // Smooth, not pixel steps: it is light, not art.
  t.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

export type WorldView = {
  width: number;
  height: number;
  /** Screen row of the ground line. */
  groundY: number;
  /** World metre at the screen's left edge, and pixels per metre. */
  leftM: number;
  scale: number;
  shakeX: number;
  shakeY: number;
  time: number;
  wind: number;
  /** The ground height in metres at a world x: the terrain profile and its craters. */
  ground: (m: number) => number;
  /** The knight's screen row while he flies, else null: the sun keeps out of his band. */
  knightY?: number | null;
};

export class World {
  private readonly file: ZonesFile;
  private readonly scene: Phaser.Scene;
  /** Enlarged textures made so far, by file. */
  private readonly made = new Set<string>();
  private readonly skies: Phaser.GameObjects.TileSprite[] = [];
  /** The sun's fade (1 shown, 0 gone while the knight passes through its band). */
  private sunAlpha = 1;
  private readonly skyFill: Phaser.GameObjects.Rectangle;
  private readonly skyBands: Phaser.GameObjects.Graphics;
  private readonly skyStreaks: Phaser.GameObjects.Graphics;
  /** The Storm Coast's cloud bank and lightning (behind the planes) and rain (in front of them). */
  private readonly weatherBack: Phaser.GameObjects.Graphics;
  private readonly weatherFront: Phaser.GameObjects.Graphics;
  /** Reduced motion turns lightning off. */
  reducedMotion = false;
  private readonly groundFill: Phaser.GameObjects.Graphics;
  private readonly props = new Map<string, Phaser.GameObjects.Image>();
  private readonly clouds = new Map<string, Phaser.GameObjects.Image>();
  /**
   * Sky cloud images that went off screen, for reuse: each layout slot along the journey made its own image and
   * kept it hidden after, so the display list grew by several hundred images over a long throw (docs/perf.md).
   */
  private readonly cloudFree: Phaser.GameObjects.Image[] = [];

  /** The day's slots, their biome specs, and the strips of the day's order. */
  private readonly day: DayWorld;

  constructor(scene: Phaser.Scene, day: string) {
    this.scene = scene;
    this.file = zonesFile();
    this.day = dayWorld(this.file, day);
    this.skyFill = scene.add.rectangle(0, 0, 10, 10, 0x000000).setOrigin(0, 0).setDepth(-10);
    this.skyBands = scene.add.graphics().setDepth(-9.95);
    // Aerial haze between the far and mid planes and the play plane (see drawHaze).
    this.haze = scene.add.image(0, 0, hazeTexture(scene)).setOrigin(0, 0).setDepth(-7.4).setAlpha(0);
    this.lowHaze = scene.add.image(0, 0, lowHazeTexture(scene)).setOrigin(0, 1).setDepth(-7.35).setVisible(false);
    this.skyStreaks = scene.add.graphics().setDepth(-9.6);
    this.weatherBack = scene.add.graphics().setDepth(-9.4);
    this.weatherFront = scene.add.graphics().setDepth(-5.4);
    for (let i = 0; i < 2; i++) this.skies.push(scene.add.tileSprite(0, 0, 10, 10, '__DEFAULT').setOrigin(0, 1).setDepth(-9.9 + i * 0.01));
    this.groundFill = scene.add.graphics().setDepth(-5.5);
    for (const sp of Object.values(this.day.strips)) for (const i of tilesFor(sp, this.file.pxPerM, HOME_M[0], HOME_M[1])) this.homeKeys.add(`chunk:${sp.tiles[i] ?? ''}`);
    // The skies were preloaded for the device's day; a post of another day can hold other biomes (not every order
    // holds every biome): load their skies now. Until one arrives, its zone draws with the sky fill only.
    const missing = [...new Set(this.day.specs.map((z) => z.sky.file))].filter((f) => !scene.textures.exists(`landraw:${f}`));
    for (const f of missing) scene.load.image(`landraw:${f}`, urlOf(f));
    if (missing.length > 0 && !scene.load.isLoading()) scene.load.start();
    if (import.meta.env.DEV) Object.assign(window, { __stripMisses: () => this.misses });
    const onError = (f: Phaser.Loader.File): void => {
      const file = f.key.startsWith('landraw:') ? f.key.slice('landraw:'.length) : null;
      if (file !== null && this.asked.has(file)) this.asked.set(file, this.scene.time.now);
    };
    scene.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onError));
  }

  /**
   * The enlarged texture of a landscape file, made on first use. `haze`
   * blends every pixel that share toward `hazeColour` (the zone's horizon):
   * depth by value and saturation, so the far and mid planes recede and
   * lose their dark outlines while the play plane keeps full contrast.
   */
  private tex(file: string, haze = 0, hazeColour = 0, tones = 0): string {
    const key = `land:${file}:${haze}:${tones}`;
    this.landSeen.set(key, this.scene.time.now);
    if (this.made.has(key)) return key;
    const src = this.scene.textures.get(`landraw:${file}`).getSourceImage() as HTMLImageElement;
    bakeTexture(this.scene, key, src.width * BG_UPSCALE, src.height * BG_UPSCALE, (ctx) => {
      const h = this.hazed.get(key);
      const from = haze <= 0 ? src : h !== undefined ? this.hazeFinish(h, haze, hazeColour) : this.hazeSource(src, haze, hazeColour, tones);
      ctx.drawImage(from, 0, 0, src.width * BG_UPSCALE, src.height * BG_UPSCALE);
    });
    this.hazed.delete(key);
    // The loaded file is only the source of the enlarged layers: its GPU copy is never drawn.
    dropGpuCopy(this.scene, `landraw:${file}`);
    this.made.add(key);
    return key;
  }

  /**
   * Hazed sources for a bake, made in two idle slices before it (perf6), keyed like the land texture: the pixels and
   * their tone stats after the first, the finished canvas after the second.
   */
  private readonly hazed = new Map<string, { c: HTMLCanvasElement; d: ImageData | null; st: ToneStats | null }>();

  /** The first half of a hazed source: the pixels at the loaded size (a pixel read) and their tone stats. */
  private hazeStart(src: HTMLImageElement, tones: number): { c: HTMLCanvasElement; d: ImageData; st: ToneStats | null } {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const cx = c.getContext('2d', { willReadFrequently: true });
    if (cx === null) throw new Error('no 2d context');
    cx.drawImage(src, 0, 0);
    const d = cx.getImageData(0, 0, c.width, c.height);
    return { c, d, st: toneStats(d.data, tones) };
  }

  /** The second half: the band colours and the haze, written back to the canvas. */
  private hazeFinish(h: { c: HTMLCanvasElement; d: ImageData | null; st: ToneStats | null }, haze: number, hazeColour: number): HTMLCanvasElement {
    if (h.d !== null) {
      recolourApply(h.d.data, h.st, haze, hazeColour);
      h.c.getContext('2d', { willReadFrequently: true })?.putImageData(h.d, 0, 0);
      h.d = null;
      h.st = null;
    }
    return h.c;
  }

  /** The source at its loaded size with the haze recolour, all at once (a draw before its idle slices ran). */
  private hazeSource(src: HTMLImageElement, haze: number, hazeColour: number, tones: number): HTMLCanvasElement {
    return this.hazeFinish(this.hazeStart(src, tones), haze, hazeColour);
  }

  /** Land textures to make in idle time (key -> its tex() call), one per idle slot. */
  private readonly landAhead = new Map<string, () => void>();
  private landPending = false;
  /** When the land queue started to wait for its next idle slice (0: not waiting). */
  private landSince = 0;

  /**
   * Makes a land texture ahead, in idle time, so its first draw does not bake in that frame. One already made is
   * marked as seen, so LAND_FREE_MS does not free it before it shows.
   */
  private warmLand(file: string, haze = 0, hazeColour = 0, tones = 0): void {
    const key = `land:${file}:${haze}:${tones}`;
    if (this.made.has(key)) {
      this.landSeen.set(key, this.scene.time.now);
      return;
    }
    if (this.landAhead.has(key) || this.landAhead.has(`${key}:haze`) || !this.loaded(file)) return;
    // A hazed prop takes three idle slices: the pixel read and the tone stats, the band colours and the haze, then the
    // enlarge and the upload (the recolour alone was 10 to 18 ms for the windmill at 4x CPU).
    if (haze > 0 && !this.hazed.has(key)) {
      const measure = (what: string, t0: number): void => {
        if (import.meta.env.DEV || import.meta.env.VITE_PERF === '1') performance.measure(`moe:${what} ${key}`, { start: t0, end: performance.now() });
      };
      this.landAhead.set(`${key}:haze`, () => {
        if (!this.loaded(file) || this.made.has(key)) return;
        const src = this.scene.textures.get(`landraw:${file}`).getSourceImage() as HTMLImageElement;
        const t0 = performance.now();
        this.hazed.set(key, this.hazeStart(src, tones));
        measure('haze1', t0);
      });
      this.landAhead.set(`${key}:haze2`, () => {
        const h = this.hazed.get(key);
        if (h === undefined || this.made.has(key)) return;
        const t0 = performance.now();
        this.hazeFinish(h, haze, hazeColour);
        measure('haze2', t0);
      });
    }
    this.landAhead.set(key, () => {
      if (this.loaded(file)) this.tex(file, haze, hazeColour, tones);
    });
    this.pumpLand();
  }

  private pumpLand(): void {
    if (this.landPending || this.landAhead.size === 0 || typeof window.requestIdleCallback !== 'function') return;
    if (this.landSince === 0) this.landSince = performance.now();
    this.landPending = true;
    window.requestIdleCallback(
      (d) => {
        this.landPending = false;
        if (this.scene.sys.isActive() === false) {
          this.landSince = 0;
          return;
        }
        const first = this.landAhead.entries().next();
        if (!first.done && idleTurn(d, this.landSince)) {
          this.landAhead.delete(first.value[0]);
          first.value[1]();
          this.landSince = 0;
        }
        this.pumpLand();
      },
      { timeout: IDLE_WAIT_MS },
    );
  }

  /** The next zone's sky and its sky things (sun, clouds, birds), made ahead of its blend (LAND_WARM_M). */
  private warmNextZone(centreM: number): void {
    const t = zoneListIndex(centreM);
    const next = this.day.zones[t + 1];
    const Z = this.day.specs[t + 1];
    if (next === undefined || Z === undefined || centreM < next.startM - SKY_BLEND / 2 - LAND_WARM_M) return;
    // The colour rows read from the sky (pixel reads) are part of the first draw too.
    if (this.loaded(Z.sky.file)) {
      this.horizon(t + 1);
      this.rowColour(Z.sky.file, false);
    }
    this.warmLand(Z.sky.file);
    for (const c of Z.clouds) this.warmLand(c.file);
  }

  private haze!: Phaser.GameObjects.Image;

  /**
   * Aerial haze over the far and mid planes, in the zone's horizon colour, so
   * the backdrop stays pale and calm behind the play plane. It thickens where
   * the mid plane has tall, dark shapes (the Old Wood's canopies, the Moor's
   * rock spires) and as the view climbs, where those shapes would fill the frame.
   */
  private drawHaze(v: WorldView, zone: number): void {
    const id = this.day.specs[zone]?.id ?? '';
    const base = HAZE_BY_ZONE[id] ?? HAZE_BASE;
    const climb = Math.max(0, Math.min(1, (v.groundY - v.height * 0.8) / v.height));
    const hazeTop = v.groundY - (ALT_BANDS.low + 2) * v.scale;
    // The veil fades in over HAZE_FADE of the screen above hazeTop: tall far shapes (the Banquet's wall and banners,
    // the Temple's trunks) cross that line, and a hard edge cut them into a light and a dark half.
    const fade = v.height * HAZE_FADE;
    const top = hazeTop - fade;
    const bottom = Math.min(v.height, v.groundY);
    const h = Math.max(0, bottom - top);
    this.haze
      // The horizon colour lifted halfway to white: a pale veil, not a colour wash.
      .setTint(mixWhite(this.horizon(zone), 0.5))
      .setAlpha(Math.min(0.7, base + HAZE_CLIMB * climb))
      // Only over the land: the sky bands above the low sky keep their own colours (skyBands.ts).
      .setPosition(0, top)
      .setVisible(h > 0 && bottom > 0);
    // The texture's fade is its top HAZE_FADE_ROWS rows: crop it so the fade spans `fade` px whatever h is.
    const rows = Math.max(HAZE_FADE_ROWS + 1, Math.min(HAZE_ROWS, Math.round((HAZE_FADE_ROWS * h) / Math.max(1, fade))));
    this.haze.setCrop(0, 0, 1, rows).setScale(v.width, h / rows);
  }

  private readonly lowHaze: Phaser.GameObjects.Image;

  /**
   * While the ground is below the view: a soft veil along the bottom edge in the zone's horizon colour (lifted toward
   * white), so the land below reads as lost in haze, not as a cut edge. It grows as the ground drops away and is gone
   * when the ground line reaches the screen bottom, so the real ground comes back with no pop. The altitude gauge and
   * the bottom-edge marker (hudFlight.ts) say where the ground is.
   */
  private drawLowHaze(v: WorldView, zone: number): void {
    const below = (v.groundY - v.height) / v.height;
    if (below <= 0) {
      this.lowHaze.setVisible(false);
      return;
    }
    const u = Math.min(1, below / LOW_HAZE.fullAt);
    const ease = u * u * (3 - 2 * u);
    const h = v.height * LOW_HAZE.height * (0.5 + 0.5 * ease);
    this.lowHaze
      .setVisible(true)
      .setTint(mixWhite(this.horizon(zone), LOW_HAZE.white))
      .setAlpha(LOW_HAZE.alpha * ease)
      .setPosition(0, v.height)
      .setDisplaySize(v.width, h);
  }

  /** The zone's horizon colour: the bottom row of its sky. */
  private horizon(zi: number): number {
    const Z = this.day.specs[zi];
    return Z === undefined || !this.loaded(Z.sky.file) ? 0xffffff : this.rowColour(Z.sky.file, true);
  }

  private zoneStart(i: number): number {
    return this.day.zones[i]?.startM ?? 0;
  }

  /** The colour of a texture's pixel row (sky top, ground bottom), read once. */
  private readonly rowColours = new Map<string, number>();
  private rowColour(file: string, fromBottom: boolean): number {
    const key = `${file}:${fromBottom ? 'b' : 't'}`;
    const have = this.rowColours.get(key);
    if (have !== undefined) return have;
    const src = this.scene.textures.get(`landraw:${file}`).getSourceImage() as HTMLImageElement;
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d');
    if (ctx === null) throw new Error('no 2d context');
    ctx.drawImage(src, 0, fromBottom ? src.height - 1 : 0, 1, 1, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const v = ((d[0] ?? 0) << 16) | ((d[1] ?? 0) << 8) | (d[2] ?? 0);
    this.rowColours.set(key, v);
    return v;
  }

  /**
   * Loads the later zones' props and clouds in the background; they show once
   * loaded. The strip tiles are only fetched into the browser cache (a few
   * hundred kilobytes, not decoded), so the later on-demand loads are quick.
   */
  loadRest(): void {
    // In journey order (by the world metre where each tile starts), two at a time, so on a slow link the near tiles come first.
    const pxPerM = this.file.pxPerM;
    const queue = Object.values(this.day.strips)
      .flatMap((sp) => sp.tiles.map((file, i) => ({ url: urlOf(file), m: (i * sp.tileW - sp.originPx) / (pxPerM * sp.parallax) })))
      .filter((t) => !t.url.startsWith('data:'))
      .sort((a, b) => a.m - b.m);
    const next = (): void => {
      const t = queue.shift();
      if (t !== undefined) void fetch(t.url).catch(() => undefined).finally(next);
    };
    next();
    next();
    const load = this.scene.load;
    this.day.specs.forEach((z, zi) => {
      if (zi < FIRST_ZONES) return;
      for (const c of z.clouds) if (!this.scene.textures.exists(`landraw:${c.file}`)) load.image(`landraw:${c.file}`, urlOf(c.file));
      for (const p of z.props) if (!this.scene.textures.exists(`landraw:${p.file}`)) load.image(`landraw:${p.file}`, urlOf(p.file));
    });
    load.start();
  }

  private loaded(file: string): boolean {
    return this.scene.textures.exists(`landraw:${file}`);
  }

  /** Whether a screen point is inside a visible cloud (for the knight's wisp). */
  cloudAt(sx: number, sy: number): boolean {
    for (const [id, img] of this.clouds) {
      if (!img.visible || id.startsWith('fixed:')) continue;
      const w = img.displayWidth * 0.35;
      const h = img.displayHeight * 0.3;
      if (Math.abs(sx - img.x) < w && Math.abs(sy - img.y) < h) return true;
    }
    return false;
  }

  /** Screen pixels per ground-strip texel now (for the one-scale check). */
  groundTexel(): number {
    const img = this.slices.find((i) => i.visible);
    return img === undefined ? -1 : img.scaleX * BG_UPSCALE;
  }

  /** Landscape pixels per world metre at parallax 1. */
  get pxPerM(): number {
    return this.file.pxPerM;
  }

  update(v: WorldView): void {
    const pxPerM = this.file.pxPerM;
    // Screen pixels per landscape pixel: the landscape is drawn at the world's zoom.
    const k = v.scale / pxPerM;
    const centreM = v.leftM + v.width / 2 / v.scale;
    const here = zoneListIndex(centreM);
    this.drawSky(v, k, centreM);
    const used = new Set<string>();
    const st = this.day.strips;
    this.drawStrip('far', st.far, v, k, centreM, -8, used);
    this.drawStrip('mid', st.mid, v, k, centreM, -7.5, used);
    this.drawHaze(v, here);
    this.drawLowHaze(v, here);
    for (const [id, img] of this.chunks) if (!used.has(id)) img.setVisible(false);
    this.drawGround(st.ground, v, k, centreM);
    this.freeChunks();
    void here;
    this.warmNextZone(centreM);
    this.drawProps(v, k);
    this.drawClouds(v, k, here);
    this.drawWeather(v, centreM);
  }

  /** Slice images of the ground strip, pooled. */
  private readonly slices: Phaser.GameObjects.Image[] = [];

  /**
   * The ground follows the terrain: the ground strip is drawn in slices of
   * SLICE layer pixels, each lifted to the surface height at its middle,
   * with the zone's soil colour below it to the screen bottom. Slices are
   * aligned in strip space, so none crosses a chunk edge.
   */
  private drawGround(sp: StripSpec, v: WorldView, k: number, centreM: number): void {
    const pxPerM = this.file.pxPerM;
    const camU = centreM * pxPerM;
    const x0 = camU - v.width / 2 / k + sp.originPx;
    const x1 = camU + v.width / 2 / k + sp.originPx;
    const baseBottom = v.groundY + sp.baseline * k + v.shakeY;
    for (const pc of wrapPieces(sp, pxPerM, x0, x1)) {
      const sh = wrapShift(sp, pxPerM, pc.v0);
      if (pc.v0 - sh < 0 || pc.v1 - sh > sp.widthPx) throw new Error(`ground strip too short for the view: ${Math.round(pc.v0 - sh)}..${Math.round(pc.v1 - sh)} of ${sp.widthPx}`);
      this.prefetch(sp, pc.v0 - sh, pc.v1 - sh);
    }
    this.groundFill.clear();
    let n = 0;
    for (let u = Math.floor(x0 / SLICE) * SLICE; u < x1; u += SLICE) {
      // The slice's place in the baked strip: past a seam, one or more periods back (the period is whole slices and chunks).
      const sh = wrapShift(sp, pxPerM, u);
      const i = Math.floor((u - sh) / CHUNK);
      const m = (u - sp.originPx + SLICE / 2) / pxPerM;
      const lift = v.ground(m) * v.scale;
      const key = this.chunkTexture(sp, i);
      const chunkX = v.width / 2 + (i * CHUNK + sh - sp.originPx - camU) * k + v.shakeX;
      // A tile still loading: no slice, only the soil below.
      if (key !== null) {
        let img = this.slices[n];
        if (img === undefined) {
          img = this.scene.add.image(0, 0, key).setOrigin(0, 1).setDepth(-6);
          this.slices.push(img);
        }
        n++;
        img
          .setTexture(key)
          .setVisible(true)
          .setScale(k / BG_UPSCALE)
          .setPosition(chunkX, baseBottom - lift)
          .setCrop((u - sh - i * CHUNK) * BG_UPSCALE, 0, (SLICE + 0.5) * BG_UPSCALE, sp.heightPx * BG_UPSCALE);
      }
      const bottom = baseBottom - lift - 1;
      if (bottom < v.height) this.drawSoil(chunkX + (u - sh - i * CHUNK) * k, SLICE * k + 1, bottom, v.height + 2, m, sp, k);
    }
    for (let j = n; j < this.slices.length; j++) this.slices[j]?.setVisible(false);
    this.drawSoilDetails(sp, v, k, camU, baseBottom, x0, x1);
  }

  /**
   * Sparse, calm details in the deep soil (review: after a landing the lower screen was flat soil bands): a stone, a
   * root, a buried sword or helmet, a fossil fish, a lost bomb, frozen bits in the Frost Ridge. Hand-typed grids in
   * the soil's own darker ramp, one seeded slot each SOIL_DETAIL_M metres (most filled), never the same kind twice
   * in a row, clear of zone joins; they move with the world.
   */
  private drawSoilDetails(sp: StripSpec, v: WorldView, k: number, camU: number, baseBottom: number, x0: number, x1: number): void {
    const pxPerM = this.file.pxPerM;
    const g = this.groundFill;
    const m0 = Math.floor((x0 - sp.originPx) / pxPerM / SOIL_DETAIL_M) - 1;
    const m1 = Math.ceil((x1 - sp.originPx) / pxPerM / SOIL_DETAIL_M) + 1;
    let prev = '';
    for (let slot = m0; slot <= m1; slot++) {
      const h = hash01(slot * 7919 + 13);
      const h2 = hash01(slot * 104729 + 7);
      const m = (slot + 0.15 + 0.7 * h2) * SOIL_DETAIL_M;
      const zi = zoneListIndex(m);
      const Z = this.day.specs[zi];
      if (Z === undefined) continue;
      const near = [zi, zi + 1].some((q) => q > 0 && Math.abs(m - (this.day.zones[q]?.startM ?? -1e9)) < 10);
      const kinds = SOIL_KINDS[Z.id] ?? SOIL_KINDS['default'] ?? [];
      let kind = kinds[Math.floor(h * kinds.length)] ?? 'stone';
      if (kind === prev) kind = kinds[(Math.floor(h * kinds.length) + 1) % kinds.length] ?? 'stone';
      prev = kind;
      if (near || h2 > 0.72) continue;
      const grid = SOIL_GRIDS[kind];
      if (grid === undefined) continue;
      // See-through marks, so a detail reads in the soil's own ramp on whichever band it lies (darker and lighter).
      const cols: Record<string, [number, number]> = { d: [0x000000, 0.34], m: [0xffffff, 0.1], l: [0xffffff, 0.26], i: [0xe0faff, 0.55] };
      // Depth from the surface (layer px): under the lip and the roots of the strip's own art, into the deep soil.
      const surface = baseBottom - v.ground(m) * v.scale - sp.baseline * k;
      const depth = 34 + hash01(slot * 31 + 3) * 100;
      const sx = Math.round(v.width / 2 + (m * pxPerM - camU) * k + v.shakeX);
      const sy = Math.round(surface + depth * k);
      if (sy > v.height || sx < -40 * k || sx > v.width + 40 * k) continue;
      const flip = hash01(slot * 17 + 1) < 0.5;
      const w = grid[0]?.length ?? 0;
      grid.forEach((row, ry) => {
        for (let rx = 0; rx < w; rx++) {
          const ch = row[flip ? w - 1 - rx : rx] ?? '.';
          if (ch === '.') continue;
          const [col, al] = cols[ch] ?? [0x000000, 0.34];
          g.fillStyle(col, al).fillRect(Math.round(sx + rx * k), Math.round(sy + ry * k), Math.ceil(k), Math.ceil(k));
        }
      });
    }
  }

  /**
   * The soil under the ground strip, one slice from y0 down to y1 (screen px) at world metre m. Across a join it
   * continues the strip's fault line (art/zones/strips.ts): the line leans SOIL_LEAN layer px per row of depth (the
   * other way out of the fen), so the old zone's soil fills the deep part below a slope and a dark crack marks it.
   * Never a vertical step or a colour blend.
   */
  private drawSoil(x: number, w: number, y0: number, y1: number, m: number, sp: StripSpec, k: number): void {
    const zi = zoneListIndex(m);
    const Z = this.day.specs[zi];
    if (Z === undefined) return;
    const g = this.groundFill;
    const pxPerM = this.file.pxPerM;
    // Soil rows inside the strip above y0 (the strip's soil starts LIP_ROWS under its top edge).
    const d0 = sp.baseline - SOIL_LIP_ROWS;
    for (const kk of [zi, zi + 1]) {
      const start = this.day.zones[kk]?.startM;
      const A = this.day.specs[kk - 1];
      const B = this.day.specs[kk];
      if (kk === 0 || start === undefined || A === undefined || B === undefined || Math.abs(m - start) > 60) continue;
      const lean = this.day.zones[kk - 1]?.id === 'fen' ? -1 : 1;
      const du = (m - start) * pxPerM;
      const a = this.soil(A);
      const b = this.soil(B);
      // The depth (layer px of soil) at which this column crosses the fault line, as a screen y.
      const split = y0 + ((lean * du) / SOIL_LEAN - d0) * k;
      const upper = lean > 0 ? (du < 0 ? a : b) : du >= 0 ? b : a;
      const lower = lean > 0 ? a : b;
      const ys = Math.max(y0, Math.min(y1, split));
      if (ys > y0) g.fillStyle(upper, 1).fillRect(x, y0, w, ys - y0);
      if (ys < y1) g.fillStyle(lower, 1).fillRect(x, ys, w, y1 - ys);
      if (split > y0 && split < y1) g.fillStyle(mixColour(lower, 0x000000, 0.45), 1).fillRect(x, ys - k, w, Math.max(1, Math.round(k)));
      return;
    }
    g.fillStyle(this.soil(Z), 1).fillRect(x, y0, w, y1 - y0);
  }

  /** The soil colour of a zone (zones.json), parsed once. */
  private readonly soils = new Map<string, number>();
  private soil(Z: ZoneSpec): number {
    let c = this.soils.get(Z.id);
    if (c === undefined) {
      c = parseInt(Z.ground.soil.slice(1), 16);
      this.soils.set(Z.id, c);
    }
    return c;
  }

  /** Chunk images of the far and mid strips, by strip name and chunk index. */
  private readonly chunks = new Map<string, Phaser.GameObjects.Image>();
  /** When each chunk texture was last used on screen (ms), by texture key. */
  private readonly chunkSeen = new Map<string, number>();
  /** Chunk textures of the opening view: never freed, so the return to the aim never rebuilds them. */
  private readonly homeKeys = new Set<string>();
  /** Times a chunk on screen was not drawn because its tile was still loading (dev check: window.__stripMisses()). */
  private misses = 0;
  /** Tiles asked from the loader and not arrived yet, with the time of a failed load (0 while loading). */
  private readonly asked = new Map<string, number>();

  /**
   * Frees chunk textures unused on screen for CHUNK_FREE_MS: the far and mid
   * images that show them and the textures. Ground slices that last showed
   * one are hidden and let go of it.
   */
  /** When each enlarged land texture was last asked for (ms), by key (tex()). */
  private readonly landSeen = new Map<string, number>();
  /** The land files of the opening zones (FIRST_ZONES): their textures are never freed. */
  private homeLand: Set<string> | null = null;

  /**
   * Frees the enlarged land textures unused for LAND_FREE_MS, outside the opening zones, with the images that showed
   * them (an image left on a freed texture would draw a destroyed one when shown again).
   */
  private freeLand(): void {
    const now = this.scene.time.now;
    this.homeLand ??= new Set(this.day.specs.slice(0, FIRST_ZONES).flatMap((z) => [z.sky.file, ...z.clouds.map((c) => c.file), ...z.props.map((p) => p.file)]));
    for (const [key, seen] of this.landSeen) {
      if (now - seen < LAND_FREE_MS) continue;
      this.landSeen.delete(key);
      const file = key.slice('land:'.length, key.lastIndexOf(':', key.lastIndexOf(':') - 1));
      if (this.homeLand.has(file)) continue;
      for (const [id, img] of this.props)
        if (img.texture.key === key) {
          img.destroy();
          this.props.delete(id);
        }
      for (const [id, img] of this.clouds)
        if (img.texture.key === key) {
          img.destroy();
          this.clouds.delete(id);
        }
      for (let i = this.cloudFree.length - 1; i >= 0; i--)
        if (this.cloudFree[i]!.texture.key === key) this.cloudFree.splice(i, 1)[0]!.destroy();
      for (const sk of this.skies) if (sk.texture.key === key) sk.setTexture('__DEFAULT').setVisible(false);
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      this.made.delete(key);
    }
  }

  private freeChunks(): void {
    this.freeLand();
    const now = this.scene.time.now;
    for (const [key, seen] of this.chunkSeen) {
      if (this.homeKeys.has(key) || now - seen < CHUNK_FREE_MS) continue;
      for (const [id, img] of this.chunks)
        if (img.texture.key === key) {
          img.destroy();
          this.chunks.delete(id);
        }
      for (const s of this.slices) if (s.texture.key === key) s.setTexture('__DEFAULT').setVisible(false);
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      this.made.delete(key);
      this.chunkSeen.delete(key);
    }
  }

  /** Asks the loader for a strip tile unless it is here, on its way, or failed less than RETRY_MS ago. */
  private requestTile(file: string): void {
    if (this.scene.textures.exists(`landraw:${file}`)) return;
    const failed = this.asked.get(file);
    if (failed !== undefined && (failed === 0 || this.scene.time.now - failed < RETRY_MS)) return;
    this.asked.set(file, 0);
    const load = this.scene.load;
    load.image(`landraw:${file}`, urlOf(file));
    if (!load.isLoading()) load.start();
  }

  /** Starts loading the tiles of strip x range x0..x1 (layer pixels), one tile behind and PREFETCH ahead. */
  private prefetch(sp: StripSpec, x0: number, x1: number): void {
    const a = Math.max(0, Math.floor(x0 / CHUNK) - 1);
    const b = Math.min(sp.tiles.length - 1, Math.floor(x1 / CHUNK) + PREFETCH);
    for (let i = a; i <= b; i++) if (!this.made.has(`chunk:${sp.tiles[i] ?? ''}`)) this.requestTile(sp.tiles[i] ?? '');
    // The chunk at the right edge and the next one past it are built ahead in idle time, one at a time, so a chunk's
    // enlargement and texture upload rarely land in the frame it first shows (several in one frame made 60-170 ms
    // hitches). Only one past the edge (perf6): with the idle queue running in flight, two kept about 50 MB more
    // texture memory alive.
    const ahead = Math.floor(x1 / CHUNK);
    for (let i = ahead; i <= Math.min(sp.tiles.length - 1, ahead + 1); i++) {
      const file = sp.tiles[i];
      if (file !== undefined && !this.made.has(`chunk:${file}`)) this.aheadQueue.set(`${file}`, { sp, i });
    }
    this.pumpAhead();
  }

  private aheadQueue = new Map<string, { sp: StripSpec; i: number }>();
  private aheadPending = false;
  /** When the chunk queue started to wait for its next idle slice (0: not waiting). */
  private aheadSince = 0;

  private pumpAhead(): void {
    if (this.aheadPending || this.aheadQueue.size === 0 || typeof window.requestIdleCallback !== 'function') return;
    if (this.aheadSince === 0) this.aheadSince = performance.now();
    this.aheadPending = true;
    window.requestIdleCallback(
      (d) => {
        this.aheadPending = false;
        let first = true;
        for (const [file, job] of this.aheadQueue) {
          // The first job also runs once the queue has waited IDLE_WAIT_MS (a busy flight has no 8 ms idle slot).
          if (first ? !idleTurn(d, this.aheadSince) : d.timeRemaining() < 8) break;
          first = false;
          this.aheadSince = 0;
          this.aheadQueue.delete(file);
          // Only when its raw tile has arrived; otherwise the next prefetch queues it again.
          if (this.scene.textures.exists(`landraw:${file}`)) this.chunkTexture(job.sp, job.i);
        }
        if (this.aheadQueue.size > 0) this.pumpAhead();
        else this.aheadSince = 0;
      },
      { timeout: IDLE_WAIT_MS },
    );
  }

  /**
   * Draws the on-screen chunks of one strip. Layer pixel u is at screen
   * x = W/2 + (u - camU) * k, with camU the camera centre in the strip's
   * scroll space, so a zone's join in every plane reaches the screen centre
   * when the camera reaches the zone's start.
   */
  private drawStrip(name: string, sp: StripSpec, v: WorldView, k: number, centreM: number, depth: number, used: Set<string>): void {
    const p = sp.parallax;
    const camU = centreM * this.file.pxPerM * p;
    // Strip x of the screen's left and right edges.
    const x0 = camU - v.width / 2 / k + sp.originPx;
    const x1 = camU + v.width / 2 / k + sp.originPx;
    const bottom = v.groundY + sp.baseline * k + v.shakeY * p;
    const tex = stripUpscale(sp, this.day.strips.far);
    // Between seams the strip is drawn as it is; past a seam it wraps back (wrapPieces). A chunk cut by a seam is cropped.
    for (const pc of wrapPieces(sp, this.file.pxPerM, x0, x1)) {
      const sh = wrapShift(sp, this.file.pxPerM, pc.v0);
      const b0 = pc.v0 - sh;
      const b1 = pc.v1 - sh;
      if (b0 < 0 || b1 > sp.widthPx) throw new Error(`strip ${name} too short for the view: ${Math.round(b0)}..${Math.round(b1)} of ${sp.widthPx}`);
      this.prefetch(sp, b0, b1);
      const first = Math.max(0, Math.floor(b0 / CHUNK));
      const last = Math.min(Math.ceil(sp.widthPx / CHUNK) - 1, Math.floor(b1 / CHUNK));
      for (let i = first; i <= last; i++) {
        const id = `${name}:${i}:${pc.n}`;
        // A tile still loading shows nothing yet.
        const key = this.chunkTexture(sp, i);
        if (key === null) continue;
        used.add(id);
        let img = this.chunks.get(id);
        if (img === undefined) {
          img = this.scene.add.image(0, 0, key).setOrigin(0, 1).setDepth(depth);
          this.chunks.set(id, img);
        }
        const left = i * CHUNK;
        // A chunk cut by a seam is cropped there; a cut at the view's own edges needs none (it is off screen).
        const cutL = pc.v0 > x0 ? Math.max(0, b0 - left) : 0;
        const cutR = pc.v1 < x1 ? Math.max(0, left + CHUNK + 1 - b1) : 0;
        const sx = v.width / 2 + (left + sh - sp.originPx - camU) * k;
        img.setVisible(true).setScale(k / tex).setPosition(sx + v.shakeX * p, bottom);
        if (cutL > 0 || cutR > 0) img.setCrop(cutL * tex, 0, Math.max(0, CHUNK + 1 - cutL - cutR) * tex, sp.heightPx * tex);
        else if (img.isCropped) img.setCrop();
      }
    }
  }

  /**
   * The enlarged texture of strip chunk i (its tile, one pixel wider than
   * CHUNK so chunks overlap and never show a gap), made on first use and
   * marked as seen now. Null while the tile is still loading.
   */
  private chunkTexture(sp: StripSpec, i: number): string | null {
    const file = sp.tiles[i];
    if (file === undefined) return null;
    const key = `chunk:${file}`;
    // A chunk made by an earlier run of the scene is still in the texture manager.
    if (!this.made.has(key) && this.scene.textures.exists(key)) this.made.add(key);
    if (!this.made.has(key)) {
      const raw = `landraw:${file}`;
      if (!this.scene.textures.exists(raw)) {
        this.requestTile(file);
        this.misses++;
        return null;
      }
      if (sp.tileW !== CHUNK) throw new Error(`strip tiles are ${sp.tileW} px, chunks ${CHUNK}`);
      const src = this.scene.textures.get(raw).getSourceImage() as HTMLImageElement;
      const up = stripUpscale(sp, this.day.strips.far);
      bakeTexture(this.scene, key, src.width * up, src.height * up, (ctx) => ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, src.width * up, src.height * up));
      // The raw tile is only the source of the chunk: free it.
      this.scene.textures.remove(raw);
      this.asked.delete(file);
      this.made.add(key);
    }
    this.chunkSeen.set(key, this.scene.time.now);
    return key;
  }

  /**
   * Weather for the Storm Coast: a dark cloud bank in three soft bands with
   * lighter underbellies high in the sky, slanted rain in two depths, and a
   * rare distant lightning flicker. It fades in and out with the zone, by
   * place, over SKY_BLEND metres.
   */
  private drawWeather(v: WorldView, centreM: number): void {
    // The coast zone around the view (the loop repeats it).
    const coast = this.day.zones.find((z) => z.id === 'coast' && centreM > z.startM - SKY_BLEND && centreM < z.endM + SKY_BLEND);
    const start = coast?.startM ?? Infinity;
    const end = coast?.endM ?? Infinity;
    const inside = Math.min(1, Math.max(0, (centreM - start + SKY_BLEND / 2) / SKY_BLEND), Math.max(0, (end + SKY_BLEND / 2 - centreM) / SKY_BLEND));
    const g = this.weatherBack;
    const r = this.weatherFront;
    g.clear();
    r.clear();
    this.drawSnow(v, centreM);
    if (inside <= 0) return;
    const W = v.width;
    // The cloud bank: three wavy bands from the top, dark above, each with a lighter underbelly.
    const bands = [0x4a4466, 0x5d5880, 0x77739c];
    const belly = [0x6e6a92, 0x8a86ad, 0xa3a0c4];
    const top = Math.min(v.groundY * 0.5, v.height * 0.45);
    for (let b = 0; b < 3; b++) {
      const base = top * (0.45 + b * 0.25);
      for (let x = 0; x < W; x += 6) {
        const wave = Math.sin((x + b * 97 + centreM * 3) / 37) * 10 + Math.sin((x + b * 53) / 13) * 4;
        const y = base + wave;
        g.fillStyle(bands[b] ?? 0x5d5880, inside).fillRect(x, 0, 6, y);
        g.fillStyle(belly[b] ?? 0x8a86ad, inside).fillRect(x, y - 4, 6, 4);
      }
    }
    // Lightning: rare, far, a short flicker of the bank and a thin bolt.
    const cycle = (v.time % 7.3) / 7.3;
    if (!this.reducedMotion && cycle > 0.97) {
      const bx = W * (0.3 + 0.4 * ((Math.floor(v.time / 7.3) * 0.618) % 1));
      g.fillStyle(0xffffff, 0.18 * inside).fillRect(0, 0, W, top);
      g.lineStyle(2, 0xfff9b2, 0.8 * inside);
      let y0 = top * 0.6;
      let x0 = bx;
      for (let i = 0; i < 5; i++) {
        const x1 = x0 + ((i % 2 === 0 ? 1 : -1) * 12);
        const y1 = y0 + (v.groundY - y0) * 0.15;
        g.lineBetween(x0, y0, x1, y1);
        x0 = x1;
        y0 = y1;
      }
    }
    // Rain: slanted streaks in two depths, the near ones longer and faster.
    for (let depth = 0; depth < 2; depth++) {
      const n = depth === 0 ? 40 : 24;
      const len = depth === 0 ? 10 : 18;
      const speed = depth === 0 ? 260 : 420;
      r.lineStyle(depth === 0 ? 1 : 2, depth === 0 ? 0xc7c4e0 : 0xe6e4f5, (depth === 0 ? 0.35 : 0.5) * inside);
      for (let i = 0; i < n; i++) {
        const seed = ((i * 0.618 + depth * 0.31) % 1);
        const x = ((seed * W * 1.3 - v.time * speed * 0.35) % (W * 1.3) + W * 1.3) % (W * 1.3) - W * 0.15;
        const y = ((seed * 7.7 * v.height + v.time * speed) % v.height);
        r.lineBetween(x, y, x - len * 0.4, y + len);
      }
    }
  }

  /**
   * Light snow over the Frost Ridge: sparse flakes in two depths drifting
   * slowly down and a little sideways, the near ones larger. It fades in and
   * out with the zone over SKY_BLEND metres, like the coast's rain. Drawn into
   * the front weather layer (cleared by drawWeather each frame).
   */
  private drawSnow(v: WorldView, centreM: number): void {
    const ridge = this.day.zones.find((z) => z.id === 'ridge' && centreM > z.startM - SKY_BLEND && centreM < z.endM + SKY_BLEND);
    if (ridge === undefined) return;
    const inside = Math.min(1, Math.max(0, (centreM - ridge.startM + SKY_BLEND / 2) / SKY_BLEND), Math.max(0, (ridge.endM + SKY_BLEND / 2 - centreM) / SKY_BLEND));
    if (inside <= 0) return;
    const r = this.weatherFront;
    const W = v.width;
    const H = v.height;
    const px = Math.max(1, Math.round(v.scale / this.file.pxPerM));
    for (let depth = 0; depth < 2; depth++) {
      const n = depth === 0 ? 34 : 16;
      const fall = depth === 0 ? 14 : 26;
      const size = px * (depth === 0 ? 1 : 2);
      r.fillStyle(0xffffff, (depth === 0 ? 0.55 : 0.8) * inside);
      for (let i = 0; i < n; i++) {
        const seed = (i * 0.618 + depth * 0.37) % 1;
        const sway = Math.sin(v.time * 0.8 + i) * 6;
        const x = ((((seed * 1.7 * W - v.time * fall * 0.4 + sway) % W) + W) % W);
        const y = (seed * 9.1 * H + v.time * fall) % H;
        r.fillRect(Math.round(x), Math.round(y), size, size);
      }
    }
  }

  /** The sky: one tile per zone anchored on the ground line, blended over SKY_BLEND metres around a boundary. */
  private drawSky(v: WorldView, k: number, centreM: number): void {
    const lapTint = lapSkyTint(centreM);
    const t = zoneListIndex(centreM);
    const next = this.day.zones[t + 1];
    const toNext = next === undefined ? 1 : Math.max(0, Math.min(1, (centreM - (next.startM - SKY_BLEND / 2)) / SKY_BLEND));
    const fromPrev = t === 0 ? 1 : Math.max(0, Math.min(1, (centreM - (this.zoneStart(t) - SKY_BLEND / 2)) / SKY_BLEND));
    const a = fromPrev < 1 ? t - 1 : t;
    const b = fromPrev < 1 ? t : t + 1;
    const mix = fromPrev < 1 ? fromPrev : toNext;
    const pair: [number, number][] = [
      [a, 1],
      [b, mix],
    ];
    const tk = k / BG_UPSCALE;
    // The high sky above the picture takes the colour of the zone that dominates the blend.
    const top = mix > 0.5 ? b : a;
    const firstSky = this.day.specs[top]?.sky.file;
    if (firstSky !== undefined && this.loaded(firstSky)) {
      const topCol = mulColour(this.rowColour(firstSky, false), lapTint);
      this.skyFill.setFillStyle(topCol).setSize(v.width, v.height);
      // Above the sky picture: bands that deepen a little with altitude, anchored in the world, with a dithered
      // seam between bands, so the high sky has a sense of height instead of one flat colour.
      const g = this.skyBands;
      g.clear();
      const Zs = this.day.specs[top];
      const tileTop = v.groundY - (Zs?.sky.heightPx ?? 0) * k;
      const bandPx = SKY_BAND_M * v.scale;
      const dot = Math.max(1, Math.round(k * 2));
      for (let i = 0; i < 40; i++) {
        const y1 = tileTop - i * bandPx;
        const y0 = y1 - bandPx;
        if (y1 < 0) break;
        if (y0 > v.height) continue;
        const col = mixColour(topCol, SKY_DEEP, Math.min(0.6, (i + 1) * 0.07));
        g.fillStyle(col, 1).fillRect(0, Math.max(0, y0), v.width, Math.min(v.height, y1) - Math.max(0, y0) + 1);
        // The seam: a checker row of the band below.
        const below = i === 0 ? topCol : mixColour(topCol, SKY_DEEP, Math.min(0.6, i * 0.07));
        g.fillStyle(below, 1);
        for (let x = (i % 2) * dot; x < v.width; x += dot * 2) g.fillRect(x, y1 - dot, dot, dot);
      }
    }
    pair.forEach(([zi, alpha], i) => {
      const img = this.skies[i];
      const Z = this.day.specs[zi];
      if (img === undefined) return;
      if (Z === undefined || alpha <= 0 || !this.loaded(Z.sky.file)) {
        img.setVisible(false);
        return;
      }
      img.setTexture(this.tex(Z.sky.file)).setVisible(true).setAlpha(alpha).setPosition(0, v.groundY + v.shakeY * 0.05).setSize(v.width, Z.sky.heightPx * k);
      img.setTileScale(tk, tk);
      if (lapTint === 0xffffff) img.clearTint();
      else img.setTint(lapTint);
      // The sky does not scroll: speed shows on the ground, never in the sky.
      img.tilePositionX = 0;
    });
  }

  /** The props kept in the mid plane: at least PROP_GAP metres apart in each zone, so the landmarks have room. */
  private readonly keptProps = new Map<number, number[]>();
  private propsOf(zi: number): number[] {
    const have = this.keptProps.get(zi);
    if (have !== undefined) return have;
    const Z = this.day.specs[zi];
    const order = (Z?.props ?? []).map((p, i) => ({ p, i })).sort((a, b) => a.p.xM - b.p.xM);
    const kept: number[] = [];
    let last = -1e9;
    for (const { p, i } of order) {
      if (!LANDMARKS.has(propName(p.file)) || p.xM - last < PROP_GAP) continue;
      kept.push(i);
      last = p.xM;
    }
    this.keptProps.set(zi, kept);
    return kept;
  }

  /**
   * Props stand in the mid plane, behind the play line: smaller, slower
   * (parallax PROP_PARALLAX), lighter, and on a low hill line, so nothing
   * decorative competes with the bombs on the play line.
   */
  private drawProps(v: WorldView, k: number): void {
    const used = new Set<string>();
    const pk = k * PROP_SCALE;
    const centreM = v.leftM + v.width / 2 / v.scale;
    for (let zi = 0; zi < this.day.specs.length; zi++) {
      const Z = this.day.specs[zi];
      // A prop is hazed toward its zone's horizon (the sky's bottom row) once: wait for the sky.
      if (Z === undefined || !this.loaded(Z.sky.file)) continue;
      for (const pi of this.propsOf(zi)) {
        const p = Z.props[pi];
        if (p === undefined || !this.loaded(p.file)) continue;
        // In the mid plane's scroll space, about the camera centre, like the layers.
        const x = v.width / 2 + (p.xM - centreM) * v.scale * PROP_PARALLAX;
        if (x > v.width + 300 && x < v.width + 300 + LAND_WARM_M * v.scale * PROP_PARALLAX) this.warmLand(p.file, MID.haze, this.horizon(zi), MID.tones);
        if (x < -300 || x > v.width + 300) continue;
        const id = `${zi}:${pi}`;
        used.add(id);
        let img = this.props.get(id);
        const key = this.tex(p.file, MID.haze, this.horizon(zi), MID.tones);
        const src = this.scene.textures.get(`landraw:${p.file}`).getSourceImage() as HTMLImageElement;
        const fw = src.width / p.frames;
        if (img === undefined) {
          const t = this.scene.textures.get(key);
          for (let f = 0; f < p.frames; f++) if (!t.has(`f${f}`)) t.add(`f${f}`, 0, f * fw * BG_UPSCALE, 0, fw * BG_UPSCALE, src.height * BG_UPSCALE);
          img = this.scene.add.image(0, 0, key, 'f0').setDepth(-7.4).setOrigin(0.5, 1);
          this.props.set(id, img);
        }
        // Nothing moves behind the action except the windmill's slow sails.
        const frame = propName(p.file) === 'windmill' ? Math.floor(v.time * 1.5) % p.frames : 0;
        const hill = PROP_HILL * k;
        img.setVisible(true).setFrame(`f${frame}`).setScale(pk / BG_UPSCALE).setPosition(x + v.shakeX * PROP_PARALLAX, v.groundY - hill + p.baseline * pk + v.shakeY * PROP_PARALLAX);
      }
    }
    for (const [id, img] of this.props) if (!used.has(id)) img.setVisible(false);
  }

  /** Clouds spread over the whole sky height and drift; fixed sky objects stay in one screen place. */
  private drawClouds(v: WorldView, k: number, here: number): void {
    const Z = this.day.specs[here];
    const used = new Set<string>();
    if (Z !== undefined) {
      // Fixed sky objects (the sun, a planet) keep one calm screen place: the upper left quarter under the HUD row
      // (24% across, 27% down) with a very slow drift, behind every cloud. They shrink by a fifth as the view climbs
      // (the ground leaves the bottom), and fade out while the knight flies within 20% of the height of them.
      const climb = Math.max(0, Math.min(1, (v.groundY - v.height * 0.8) / (v.height * 0.6)));
      const sunX = v.width * (0.24 + 0.015 * Math.sin(v.time / 37));
      const sunY = v.height * (0.27 + 0.01 * Math.sin(v.time / 53));
      const near = v.knightY === undefined || v.knightY === null ? 9 : Math.abs(v.knightY - sunY) / (v.height * 0.2);
      const want = Math.max(0, Math.min(1, (near - 1) / 0.5));
      this.sunAlpha += (want - this.sunAlpha) * Math.min(1, 0.05);
      Z.clouds.forEach((c, ci) => {
        if (!this.loaded(c.file) || c.parallax !== 0 || c.speed !== 0) return;
        const id = `fixed:${here}:${ci}`;
        used.add(id);
        let img = this.clouds.get(id);
        if (img === undefined) {
          img = this.scene.add.image(0, 0, this.tex(c.file)).setDepth(-9.55).setOrigin(0.5, 0.5);
          this.clouds.set(id, img);
        }
        // One sun size for every zone: an art sun wider than 56 px (the Fen's striped disc is 118) is drawn down to
        // 56 and a little fainter, so no far sky object outshines the knight.
        const artW = img.width / BG_UPSCALE;
        const fit = Math.min(1, 56 / Math.max(1, artW));
        img.setVisible(true).setAlpha(this.sunAlpha * (fit < 1 ? 0.7 : 1)).setScale((k * fit * (1 - 0.2 * climb)) / BG_UPSCALE).setPosition(sunX, sunY);
      });
      // Sky things at height, from a seeded layout along the whole journey: a far cloud layer and a near one
      // (larger, paler, passing faster), birds now and then, and thin streaks higher up. Tinted per zone.
      const files = Z.clouds.filter((c) => this.loaded(c.file) && (c.parallax !== 0 || c.speed !== 0) && /cloud|island|stars/.test(c.file)).map((c) => c.file);
      const birds = Z.clouds.find((c) => this.loaded(c.file) && /birds/.test(c.file))?.file;
      const tint = SKY_TINT[Z.id];
      const centreM = v.leftM + v.width / 2 / v.scale;
      const halfM = v.width / 2 / v.scale;
      for (const layer of SKY_LAYERS) {
        if (files.length === 0) break;
        const camU = centreM * layer.parallax;
        for (let band = 0; band < layer.bands; band++) {
          const alt = layer.low + band * layer.step;
          // Thin air and space are clear (skyBands.ts): no puffy cloud above the cloud sea's top.
          if (alt > ALT_BANDS.thin - 6) continue;
          const y = v.groundY - alt * v.scale;
          if (y < -120 || y > v.height + 120) continue;
          const drift = v.time * CLOUD_DRIFT * 0.05 * (band % 2 === 0 ? 1 : -1);
          const first = Math.floor((camU - halfM / layer.parallax - layer.gap) / layer.gap);
          const last = Math.ceil((camU + halfM / layer.parallax + layer.gap) / layer.gap);
          for (let j = first; j <= last; j++) {
            const seed = (((j * 2654435761 + band * 40503 + layer.salt) >>> 0) % 1000) / 1000;
            if (seed < layer.skip) continue;
            const u = j * layer.gap + seed * layer.gap * 0.6 + drift;
            const x = v.width / 2 + (u - camU) * v.scale;
            const id = `${layer.name}:${band}:${j}`;
            const isBird = birds !== undefined && layer.name === 'near' && seed > 0.93;
            const file = isBird ? birds : (files[Math.floor(seed * 997) % files.length] ?? files[0] ?? '');
            used.add(id);
            let img = this.clouds.get(id);
            if (img === undefined || img.texture.key !== this.tex(file)) {
              if (img !== undefined) this.cloudFree.push(img.setVisible(false));
              img = this.cloudFree.pop()?.setTexture(this.tex(file)).setDepth(layer.depth) ?? this.scene.add.image(0, 0, this.tex(file)).setDepth(layer.depth).setOrigin(0.5, 0.5);
              this.clouds.set(id, img);
            }
            img.setVisible(true).setScale((k * layer.scale) / BG_UPSCALE).setAlpha(isBird ? 1 : layer.alpha).setPosition(x + v.shakeX * 0.3, y + (seed - 0.5) * 6 * v.scale);
            if (tint !== undefined && !isBird) img.setTint(tint);
            else img.clearTint();
          }
        }
      }
      // High streaks: thin pale lines in thin air (ALT_BANDS.thin to space).
      const hg = this.skyStreaks;
      hg.clear();
      for (let band = 0; band < (quality.decor ? 6 : 0); band++) {
        const alt = ALT_BANDS.thin + 4 + band * 5;
        const y = v.groundY - alt * v.scale;
        if (y < -20 || y > v.height + 20) continue;
        const camU = centreM * 0.7;
        for (let j = Math.floor((camU - halfM / 0.7) / 30) - 1; j <= Math.ceil((camU + halfM / 0.7) / 30) + 1; j++) {
          const seed = (((j * 2246822519 + band * 3266489917) >>> 0) % 1000) / 1000;
          if (seed < 0.5) continue;
          const x = v.width / 2 + (j * 30 + seed * 18 - camU) * v.scale;
          const len = (8 + seed * 14) * v.scale;
          hg.fillStyle(tint ?? 0xffffff, 0.35).fillRect(x, y + seed * 4 * v.scale, len, Math.max(1, 0.4 * v.scale));
        }
      }
    }
    for (const [id, img] of this.clouds) {
      if (used.has(id)) continue;
      img.setVisible(false);
      // A sky slot left behind goes back to the pool; the fixed sky objects keep their images.
      if (!id.startsWith('fixed:')) {
        this.clouds.delete(id);
        this.cloudFree.push(img);
      }
    }
  }
}

/** A landscape file's base name: 'camp/windmill.png' gives 'windmill'. */
function propName(file: string): string {
  return (file.split('/').pop() ?? file).replace(/\.png$/, '');
}

/** A colour between a and b (0xRRGGBB), t from 0 to 1. */
/**
 * The loop's laps (zones.ts LOOP) read in the sky: from the first Beyond bridge each lap leans the sky a little further
 * toward evening (warm, then rose, then violet, and round again), eased in over LAP_TINT_M metres after the lap starts
 * (inside the bridge's night sky), so the repeat of the day's lands never looks quite the same twice. Lap 1 is untinted.
 */
const LAP_TINTS = [0xfff0e2, 0xffe2ee, 0xeae2ff] as const;
const LAP_TINT_M = 300;
function lapTintOf(lap: number): number {
  return lap < 2 ? 0xffffff : (LAP_TINTS[(lap - 2) % LAP_TINTS.length] ?? 0xffffff);
}
export function lapSkyTint(m: number): number {
  if (m < LOOP.start) return 0xffffff;
  const n = Math.floor((m - LOOP.start) / LOOP.period);
  const f = Math.min(1, (m - LOOP.start - n * LOOP.period) / LAP_TINT_M);
  return f >= 1 ? lapTintOf(n + 2) : mixColour(lapTintOf(n + 1), lapTintOf(n + 2), f);
}

/** Two colours multiplied channel by channel (a tint). */
function mulColour(a: number, b: number): number {
  if (b === 0xffffff) return a;
  const r = Math.round((((a >> 16) & 255) * ((b >> 16) & 255)) / 255);
  const g = Math.round((((a >> 8) & 255) * ((b >> 8) & 255)) / 255);
  const bl = Math.round(((a & 255) * (b & 255)) / 255);
  return (r << 16) | (g << 8) | bl;
}

function mixColour(a: number, b: number, t: number): number {
  const ch = (sh: number): number => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** A stable hash of an integer to [0, 1). */
function hash01(n: number): number {
  return (((Math.imul(n | 0, 2654435761) ^ (n >>> 13)) >>> 0) % 100000) / 100000;
}
