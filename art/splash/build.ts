/**
 * Bakes the splash art: one shared atlas (logo, icons, pennant, and frames
 * copied from the game sheets) and one backdrop sheet per zone (the zone's
 * sky, far, mid, and ground layers composed into one picture, plus its sun,
 * clouds, and one critter). Writes the rectangles to src/client/splash/atlas.ts.
 *
 * Run: npx tsx art/splash/build.ts
 * Reads assets/sprites/gba/ and assets/landscape/; never writes there.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Img, hex } from '../image';
import type { RGB } from '../palette';
import { SPARKS, SPARK_KEY, WHOOSH, WHOOSH_KEY } from './glyphs';
import { bakeLogo } from './logo';
import { SLOT_STARTS } from '../zones/types';

const OUT = 'assets/sprites/splash';
const DOCS = 'docs/splash';
const TS_OUT = 'src/client/splash/atlas.ts';

type Rect = [number, number, number, number];
type SheetJson = {
  frames: Record<string, { x: number; y: number; w: number; h: number }>;
  anims: Record<string, { frames: string[]; holds: number[] }>;
  points: Record<string, unknown>;
};

// ---------- small image helpers ----------

function crop(src: Img, x: number, y: number, w: number, h: number): Img {
  const out = new Img(w, h);
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const sx = x + xx;
      const sy = y + yy;
      if (sx < 0 || sy < 0 || sx >= src.w || sy >= src.h) continue;
      const si = (sy * src.w + sx) * 4;
      if ((src.data[si + 3] ?? 0) === 0) continue;
      out.set(xx, yy, [src.data[si] ?? 0, src.data[si + 1] ?? 0, src.data[si + 2] ?? 0]);
    }
  return out;
}

function pixel(img: Img, x: number, y: number): RGB | null {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return null;
  const i = (y * img.w + x) * 4;
  if ((img.data[i + 3] ?? 0) === 0) return null;
  return [img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0];
}

/** A hand-typed grid to an image. Unknown keys and '.' stay transparent. */
function grid(rows: readonly string[], key: Readonly<Record<string, string>>, name: string): Img {
  const w = rows[0]?.length ?? 0;
  rows.forEach((r, i) => {
    if (r.length !== w) throw new Error(`${name}: row ${i} has ${r.length} columns, expected ${w}`);
  });
  const img = new Img(w, rows.length);
  rows.forEach((r, y) => {
    for (let x = 0; x < w; x++) {
      const k = key[r[x] ?? '.'];
      if (k !== undefined) img.set(x, y, hex(k));
    }
  });
  return img;
}

const loadJson = (path: string): SheetJson => JSON.parse(readFileSync(path, 'utf8')) as SheetJson;

/** Frames of one animation of a game sheet. */
function sheetFrames(name: string, anim: string): { frames: Img[]; holds: number[] } {
  const img = Img.load(`assets/sprites/gba/${name}.png`);
  const json = loadJson(`assets/sprites/gba/${name}.json`);
  const a = json.anims[anim];
  if (a === undefined) throw new Error(`${name}: no anim ${anim}`);
  const frames = a.frames.map((k) => {
    const f = json.frames[k];
    if (f === undefined) throw new Error(`${name}: no frame ${k}`);
    return crop(img, f.x, f.y, f.w, f.h);
  });
  return { frames, holds: a.holds };
}

// ---------- packing ----------

type Entry = { name: string; img: Img };

function pack(entries: readonly Entry[], width: number): { sheet: Img; rects: Record<string, Rect> } {
  const sorted = [...entries].sort((a, b) => b.img.h - a.img.h);
  const rects: Record<string, Rect> = {};
  let x = 1;
  let y = 1;
  let rowH = 0;
  for (const e of sorted) {
    if (e.img.w + 2 > width) throw new Error(`${e.name} is wider than the sheet`);
    if (x + e.img.w + 1 > width) {
      x = 1;
      y += rowH + 1;
      rowH = 0;
    }
    rects[e.name] = [x, y, e.img.w, e.img.h];
    x += e.img.w + 1;
    rowH = Math.max(rowH, e.img.h);
  }
  const sheet = new Img(width, y + rowH + 1);
  for (const e of entries) {
    const r = rects[e.name];
    if (r !== undefined) sheet.blit(e.img, r[0], r[1]);
  }
  return { sheet, rects };
}

// ---------- the zone backdrops ----------

/** Backdrop size in art px: wide and tall enough for a 700 x 510 card at the game's grain (about 1.5 CSS px per art px). */
const BG_W = 520;
const BG_ABOVE = 300;
const BG_BELOW = 72;
type ZonesJson = {
  zones: {
    id: string;
    sky: { file: string };
    clouds: { file: string; parallax: number; speed: number }[];
    layers: { file: string; baseline: number }[];
    ground: { file: string; topEdge: number };
    props: { file: string; frames: number; baseline: number }[];
  }[];
};

/** The critter or small prop that one daily detail can show, per zone. */
const CRITTER: Record<string, string> = {
  camp: 'campfire',
  fields: 'sheep',
  village: 'hens',
  wood: 'mushrooms',
  fen: 'frog',
  moor: 'goat',
  coast: 'crab',
  edge: 'fallen-star',
  dunes: 'cactus',
  grove: 'shroom',
  ridge: 'snowman',
  ember: 'emberling',
  crystal: 'gemling',
  reef: 'hermit',
  forge: 'clockmouse',
  banquet: 'mouse',
  temple: 'parrot',
};

type ZoneOut = {
  bg: Rect;
  ground: number;
  sun: Rect | null;
  clouds: Rect[];
  critter: { frames: Rect[]; baseline: number };
};

/** The game's aerial veil per land (src/client/gba/world.ts HAZE_BY_ZONE and HAZE_BASE): keep them in step. */
const HAZE_BASE = 0.18;
const HAZE_BY_ZONE: Record<string, number> = { wood: 0.24, fen: 0.28, moor: 0.14, grove: 0.22, ridge: 0.2, dunes: 0.16, ember: 0.1, crystal: 0.08, reef: 0.1, forge: 0.12, banquet: 0.06, temple: 0.12 };

type StripKind = 'far' | 'mid' | 'ground';
type StripsJson = {
  pxPerM: number;
  strips: Record<StripKind, { tileW: number; parallax: number; originPx: number; heightPx: number; baseline: number }>;
  tiles: string[];
  orders: Record<string, Record<StripKind, number[]>>;
};
const STRIPS = JSON.parse(readFileSync('assets/landscape/zones.json', 'utf8')) as StripsJson;

/** The strip tiles and the world metre at the middle of land `id`, from the first baked order that holds it. */
function stripsOf(id: string): { tiles: Record<StripKind, number[]>; m: number } {
  for (const [key, tiles] of Object.entries(STRIPS.orders)) {
    // An order key names slots 1 to 6; the Camp opens every day and the Edge closes it (art/zones/types.ts).
    const slot = ['camp', ...key.split(','), 'edge'].indexOf(id);
    const a = SLOT_STARTS[slot];
    const b = SLOT_STARTS[slot + 1];
    if (slot < 0 || a === undefined || b === undefined) continue;
    return { tiles, m: (a + b) / 2 };
  }
  throw new Error(`no baked order holds ${id}`);
}

const tileCache = new Map<string, Img>();
/** One plane of the strips, BG_W pixels around the land's middle, drawn with its baseline below ground row gy. */
function blitStrip(dst: Img, s: { tiles: Record<StripKind, number[]>; m: number }, kind: StripKind, gy: number): void {
  const sp = STRIPS.strips[kind];
  const u0 = Math.round(s.m * STRIPS.pxPerM * sp.parallax + sp.originPx - BG_W / 2);
  const top = gy + sp.baseline - sp.heightPx;
  for (let x = 0; x < BG_W; x++) {
    const u = u0 + x;
    const ti = Math.floor(u / sp.tileW);
    const file = STRIPS.tiles[s.tiles[kind][ti] ?? -1];
    if (file === undefined) continue;
    let img = tileCache.get(file);
    if (img === undefined) {
      img = Img.load(`assets/landscape/${file}`);
      tileCache.set(file, img);
    }
    const tx = u - ti * sp.tileW;
    for (let y = Math.max(0, top); y < dst.h; y++) {
      const c = pixel(img, tx, y - top);
      if (c !== null) dst.set(x, y, c);
    }
  }
}

function bakeZone(z: ZonesJson['zones'][number]): ZoneOut {
  const L = 'assets/landscape';
  const H = BG_ABOVE + BG_BELOW;
  const bg = new Img(BG_W, H);
  // Sky: its bottom row on the ground line; above its top, its top colour.
  const sky = Img.load(`${L}/${z.sky.file}`);
  for (let y = 0; y < BG_ABOVE; y++) {
    const sy = sky.h - BG_ABOVE + y;
    for (let x = 0; x < BG_W; x++) {
      const c = pixel(sky, x % sky.w, Math.max(0, sy));
      if (c !== null) bg.set(x, y, c);
    }
  }
  // The far, mid, and ground planes come from the game's own baked strips (already flattened and hazed
  // there), cut at the middle of the land in a day order that holds it, and the game's aerial veil sits
  // between the far and mid planes and the play plane (src/client/gba/world.ts drawHaze).
  const horizon = pixel(sky, 0, sky.h - 1) ?? hex('#e0faff');
  const strips = stripsOf(z.id);
  for (const kind of ['far', 'mid'] as const) blitStrip(bg, strips, kind, BG_ABOVE);
  const veil = HAZE_BY_ZONE[z.id] ?? HAZE_BASE;
  const pale = horizon.map((v) => Math.round(v + (255 - v) * 0.5)) as unknown as RGB;
  for (let y = 0; y < BG_ABOVE; y++)
    for (let x = 0; x < BG_W; x++) {
      const c = pixel(bg, x, y);
      if (c !== null) bg.set(x, y, [0, 1, 2].map((i) => Math.round((c[i] ?? 0) * (1 - veil) + (pale[i] ?? 0) * veil)) as unknown as RGB);
    }
  blitStrip(bg, strips, 'ground', BG_ABOVE);

  // Sprites under the backdrop in the same file.
  const sprites: Entry[] = [];
  const fixed = z.clouds.find((c) => c.parallax === 0 && c.speed === 0);
  if (fixed !== undefined) sprites.push({ name: 'sun', img: Img.load(`${L}/${fixed.file}`) });
  z.clouds
    .filter((c) => c.speed > 0 && /cloud/.test(c.file))
    .forEach((c, i) => sprites.push({ name: `cloud-${i}`, img: Img.load(`${L}/${c.file}`) }));
  const critterName = CRITTER[z.id] ?? '';
  const prop = z.props.find((p) => p.file.endsWith(`/${critterName}.png`));
  if (prop === undefined) throw new Error(`${z.id}: no prop ${critterName}`);
  const strip = Img.load(`${L}/${prop.file}`);
  const fw = strip.w / prop.frames;
  for (let i = 0; i < prop.frames; i++) sprites.push({ name: `critter-${i}`, img: crop(strip, i * fw, 0, fw, strip.h) });

  const packed = pack(sprites, BG_W);
  const file = new Img(BG_W, H + packed.sheet.h);
  file.blit(bg, 0, 0);
  // Opaque backdrop: blit copies only opaque pixels, so fill any hole with the sky top colour first.
  file.blit(packed.sheet, 0, H);
  file.save(`${OUT}/bg-${z.id}.png`);
  const shift = (r: Rect): Rect => [r[0], r[1] + H, r[2], r[3]];
  const rect = (n: string): Rect | null => {
    const r = packed.rects[n];
    return r === undefined ? null : shift(r);
  };
  const clouds = sprites.filter((s) => s.name.startsWith('cloud-')).map((s) => rect(s.name)).filter((r): r is Rect => r !== null);
  const critter = sprites.filter((s) => s.name.startsWith('critter-')).map((s) => rect(s.name)).filter((r): r is Rect => r !== null);
  return { bg: [0, 0, BG_W, H], ground: BG_ABOVE, sun: rect('sun'), clouds, critter: { frames: critter, baseline: prop.baseline } };
}

// ---------- main ----------

const entries: Entry[] = [];
const anims: Record<string, { frames: string[]; holds: number[] }> = {};

function addAnim(key: string, frames: Img[], holds: number[]): void {
  if (holds.length !== frames.length) throw new Error(`${key}: ${frames.length} frames, ${holds.length} holds`);
  const names = frames.map((f, i) => {
    const n = `${key}-${i}`;
    entries.push({ name: n, img: f });
    return n;
  });
  anims[key] = { frames: names, holds };
}

const logo = bakeLogo();
entries.push({ name: 'logo', img: logo.img });
addAnim('spark', SPARKS.map((s, i) => grid(s, SPARK_KEY, `spark-${i}`)), [4, 3, 5]);

// The daily picture (2026-11-16): a calm starting tableau like the aim screen. Only the frames it uses.
// The castle on the left: its guards blink, and cheer when the flier leaves on a tap.
for (const a of ['idle', 'cheer']) {
  const s = sheetFrames('castle', a);
  addAnim(`castle-${a}`, s.frames, s.holds);
}
const castle = loadJson('assets/sprites/gba/castle.json');
const launcher = loadJson('assets/sprites/gba/launcher.json');
/** The catapult arm poses: loaded (arm down), mid-swing, and up; the tap swings it through all three. */
const ARM_POSES = [0, 5, 8];
for (const part of ['base', 'arm', 'front']) {
  const s = sheetFrames('launcher', part);
  addAnim(`launcher-${part}`, part === 'base' ? s.frames.slice(0, 1) : ARM_POSES.map((i) => s.frames[i] as Img), part === 'base' ? [1] : [1, 1, 1]);
}
// The operator at the crank: cranks, holds the hammer up, cheers, taps his foot, or sneezes; strikes on a tap.
const monk = loadJson('assets/sprites/gba/monk.json');
for (const a of ['idle', 'crank', 'raise', 'strike', 'celebrate']) {
  const s = sheetFrames('monk', a);
  addAnim(`monk-${a}`, s.frames, s.holds);
}
// His extra poses (32 x 42, the same feet row from the bottom).
for (const a of ['tap', 'sneeze']) {
  const s = sheetFrames('commander-extra', a);
  addAnim(`op-${a}`, s.frames, s.holds);
}
// The day's cast: sitting in the bucket (loaded), off on a tap (boost), or waiting beside with a thumbs up.
const CAST = ['knight', 'dragon', 'monk', 'pig', 'priest', 'king', 'jester', 'wizard'];
for (const v of CAST) {
  for (const a of ['loaded', 'boost']) {
    const s = sheetFrames(`knight-${v}`, a);
    addAnim(`knight-${v}-${a}`, s.frames, s.holds);
  }
  const d = sheetFrames(`gags-${v}`, 'thumbs');
  addAnim(`gag-${v}-thumbs`, d.frames, d.holds);
}
for (const b of ['bomb-small', 'bomb-big', 'bomb-giant', 'bomb-golden']) {
  for (const a of ['idle', 'look', 'panic']) {
    const s = sheetFrames(b, a);
    addAnim(a === 'idle' ? b : `${b}-${a}`, s.frames, s.holds);
  }
}
{
  const s = sheetFrames('sky-mine', 'idle');
  addAnim('mine', s.frames, s.holds);
}
{
  const s = sheetFrames('fx', 'sparkle');
  addAnim('fx-sparkle', s.frames, s.holds);
}
addAnim('whoosh', WHOOSH.map((s, i) => grid(s, WHOOSH_KEY, `whoosh-${i}`)), [5, 5, 5]);
const crater = sheetFrames('crater', 'idle');
addAnim('crater', crater.frames.slice(0, 1), [1]);
const balloon = sheetFrames('balloon', 'idle');
addAnim('balloon', balloon.frames, balloon.holds);
// Themes batch 3: Red Dragon Day's red dragon (cruising, facing left) and Meteor Day's meteor.
const redDragon = sheetFrames('dragon-ride-red', 'fly');
addAnim('dragon-red', redDragon.frames, redDragon.holds);
const meteor = sheetFrames('sky-meteor', 'idle');
addAnim('meteor', meteor.frames, meteor.holds);
// Themes batch 4: Stampede Day's herd (four creatures), Goose Day's V of geese, Firework Night's and Spring Day's bombs.
for (const c of ['cow', 'goat', 'pony', 'rooster']) {
  const s = sheetFrames(`creature-${c}`, 'idle');
  addAnim(`herd-${c}`, s.frames, s.holds);
}
const geese = sheetFrames('sky-geese', 'idle');
addAnim('geese', geese.frames, geese.holds);
const firework = sheetFrames('bomb-firework', 'idle');
addAnim('bomb-firework', firework.frames, firework.holds);
const springBomb = sheetFrames('bomb-spring', 'idle');
addAnim('bomb-spring', springBomb.frames, springBomb.holds);

const atlas = pack(entries, 512);
atlas.sheet.save(`${OUT}/atlas.png`);

const zonesJson = JSON.parse(readFileSync('assets/landscape/zones.json', 'utf8')) as ZonesJson;
const zones: Record<string, ZoneOut> = {};
// The Beyond is never a splash zone: the feed shows the named zones only.
for (const z of zonesJson.zones) if (z.id !== 'beyond') zones[z.id] = bakeZone(z);

// Review images: the logo at 1x, 3x, and on two skies; the atlas at 2x.
{
  const l = logo.img;
  const pad = 6;
  const rev = new Img(l.w * 4 + pad * 3 + l.w, Math.max(l.h * 3, l.h * 2 + pad) + pad * 2);
  rev.fill(hex('#afe3fa'));
  rev.blit(l.scaled(3), pad, pad);
  rev.blit(l, l.w * 3 + pad * 2, pad);
  for (let y = l.h + pad * 2; y < rev.h; y++) for (let x = l.w * 3 + pad * 2; x < rev.w; x++) rev.set(x, y, hex('#f5b0e4'));
  rev.blit(l, l.w * 3 + pad * 2, l.h + pad * 2 + 2);
  rev.scaled(3).save(`${DOCS}/logo-review.png`);
  atlas.sheet.scaled(2).save(`${DOCS}/atlas-review.png`);
}

const num = (r: Rect): string => `[${r.join(', ')}]`;
let ts = `/* Generated by art/splash/build.ts. Do not edit by hand. */\n\nexport type Rect = readonly [number, number, number, number];\n\n`;
ts += `export const SPRITES = {\n${Object.entries(atlas.rects)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([k, r]) => `  '${k}': ${num(r)},`)
  .join('\n')}\n} as const satisfies Record<string, Rect>;\n\nexport type SpriteName = keyof typeof SPRITES;\n\n`;
ts += `/** Holds in 60 Hz ticks per frame; frame i of anim k is the sprite \`\${k}-\${i}\`. */\nexport const ANIMS = {\n${Object.entries(anims)
  .map(([k, a]) => `  '${k}': [${a.holds.join(', ')}],`)
  .join('\n')}\n} as const satisfies Record<string, readonly number[]>;\n\nexport type AnimName = keyof typeof ANIMS;\n\n`;
ts += `/** Anchor points copied from the game sheets. */\nexport const POINTS = {\n  logoSpark: [${logo.sparkAt.join(', ')}],\n  launcherPivot: ${JSON.stringify(launcher.points['pivot'])},\n  launcherGround: ${JSON.stringify(launcher.points['ground'])},\n  launcherCups: ${JSON.stringify(ARM_POSES.map((i) => ((launcher.points['cups'] as number[][])[i] ?? [0, 0]).map((v) => Math.round(v * 10) / 10)))},\n  monkFeet: ${JSON.stringify(monk.points['feet'])},\n  knightCentre: [12, 13],\n  castleGround: ${JSON.stringify(castle.points['ground'])},\n} as const;\n\n`;
ts += `export type ZoneArt = {\n  bg: Rect;\n  /** Row of the ground line in bg. */\n  ground: number;\n  sun: Rect | null;\n  clouds: readonly Rect[];\n  critter: { frames: readonly Rect[]; baseline: number };\n};\n\n`;
ts += `export const ZONE_ART: Record<string, ZoneArt> = {\n${Object.entries(zones)
  .map(
    ([k, z]) =>
      `  ${k}: {\n    bg: ${num(z.bg)},\n    ground: ${z.ground},\n    sun: ${z.sun === null ? 'null' : num(z.sun)},\n    clouds: [${z.clouds.map(num).join(', ')}],\n    critter: { frames: [${z.critter.frames.map(num).join(', ')}], baseline: ${z.critter.baseline} },\n  },`
  )
  .join('\n')}\n};\n`;
writeFileSync(TS_OUT, ts);
console.log(`atlas ${atlas.sheet.w}x${atlas.sheet.h}, ${Object.keys(zones).length} zones, logo ${logo.img.w}x${logo.img.h}`);

// Lossless palette recompression: the splash loads in the feed, so every byte counts. oxipng is optional;
// without it the files stay as pngjs wrote them (about 4 times larger, same pixels).
{
  const pngs = readdirSync(OUT).filter((f) => f.endsWith('.png')).map((f) => `${OUT}/${f}`);
  const r = spawnSync('oxipng', ['-o', '4', '--strip', 'all', '-q', ...pngs], { stdio: 'inherit' });
  if (r.error !== undefined) console.log('oxipng not found: the splash PNGs are not recompressed');
}
