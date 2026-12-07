/**
 * The sky he flies through, presentation only (CLAUDE.md: the extremes are polished too; user, 2026-11-18: "as you
 * climb in height it is quite homogeneous"). Four altitude bands over the terrain (ALT_BANDS, the same table as the
 * sim), each with its own sky colour, set piece and things to hit, anchored in the world so a band slides in as he
 * climbs (no fades):
 * - low sky (ALT_BANDS.low): warm bright blue, kites on long strings, the gulls and mines;
 * - the cloud sea (ALT_BANDS.clouds): a white cloud floor he rises out of, a luminous pale sky, bouncy clouds;
 * - thin air (ALT_BANDS.thin): deep blue, a far hot-air balloon, faint wind lines, the geese and the tail-wind streams;
 * - the edge of space (ALT_BANDS.space): navy to black, the curve of the world below, stars, meteors.
 * The day's zone tints every band. A band's name shows by the altitude gauge the first time he enters it.
 * Everything is seeded by place, so it is the same on every throw of the day.
 */
import * as Phaser from 'phaser';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { fillDisc } from './shared';
import { UPSCALE } from '../gba/art';
import { bakeTexture } from '../gba/bake';
import { ALT_BANDS, HIGH_SKY } from '../../shared/sim/tuning';
import { altBandAt, type AltBand } from '../../shared/sim/sky';
import { biomeAt, zoneOrder, type BiomeId } from '../../shared/sim/zones';
import { quality } from '../quality';
import { stackClaim, stackLastFrame, type StackBox } from './hudStack';

/** A cloud bitmap: overlapping round blobs on a pixel grid, white on top, pale blue below, a soft base line. */
function cloudGrid(w: number, h: number, seed: number): string[] {
  const rows: string[][] = Array.from({ length: h }, () => Array.from({ length: w }, () => '.'));
  let r = seed;
  const rand = (): number => {
    r = (r * 1103515245 + 12345) % 2147483648;
    return r / 2147483648;
  };
  const blobs = 3 + Math.floor(w / 9);
  const circles: [number, number, number][] = [];
  for (let i = 0; i < blobs; i++) {
    const cx = ((i + 0.5) / blobs) * w + (rand() - 0.5) * 4;
    const rad = h * (0.35 + 0.3 * rand()) * (1 - Math.abs(i / (blobs - 1) - 0.5) * 0.8);
    circles.push([cx, h - rad - 1, rad]);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = circles.some(([cx, cy, rad]) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad) || (y >= h - 3 && x > 2 && x < w - 3);
      if (!inside) continue;
      const row = rows[y];
      if (row !== undefined) row[x] = y >= h - 1 ? 'b' : y >= h - 3 ? 'l' : 'w';
    }
  return rows.map((row) => row.join(''));
}

const HOT_AIR = [
  '....kkkkk....',
  '..kkrrwrrkk..',
  '.krrrwwwrrrk.',
  'krrrrwwwrrrrk',
  'krrrrwwwrrrrk',
  'kyyyyyyyyyyyk',
  'krrrrwwwrrrrk',
  '.krrrwwwrrrk.',
  '..krrwwwrrk..',
  '...krwwwrk...',
  '....krrrk....',
  '.....k.k.....',
  '.....k.k.....',
  '....kbbbk....',
  '....kbbbk....',
  '.....kkk.....',
];
const COLOURS: Record<string, string> = { w: '#ffffff', l: '#e0faff', b: '#afe3fa', k: '#3f3f61', o: '#ffb726', r: '#e04848', y: '#fac832', B: '#a0603a', g: '#8a8fa8' };

function texture(gs: GameScene, key: string, rows: readonly string[], map: Record<string, string> = COLOURS): string {
  if (gs.textures.exists(key)) return key;
  bakeTexture(gs, key, (rows[0]?.length ?? 1) * UPSCALE, rows.length * UPSCALE, (ctx) =>
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx] ?? '.';
        if (ch === '.') continue;
        ctx.fillStyle = map[ch] ?? '#ffffff';
        ctx.fillRect(rx * UPSCALE, ry * UPSCALE, UPSCALE, UPSCALE);
      }
    })
  );
  return key;
}

/** A kite (7 x 13), typed by hand: k ink, r red, y gold, w white; the tail's bows hang below. */
const KITE = ['...k...', '..krk..', '.krryk.', 'krrryyk', '.kyyrk.', '..kyk..', '...k...', '...k...', '..y.y..', '...k...', '...k...', '..r.r..', '...k...'];

type Layer = { key: string; p: number; span: number; low: number; high: number; depth: number; alpha: number; skip: number; front: boolean };

const pools = new Map<string, Phaser.GameObjects.Image[]>();
/** When each pool was last drawn (ms): a band's images are freed once it has been out of view for FREE_MS. */
const poolUsed = new Map<string, number>();
const FREE_MS = 8000;
let poolScene: GameScene | null = null;
let puffs: { x: number; y: number; t0: number }[] = [];
let lastAlt = 0;
let starG: Phaser.GameObjects.Graphics | null = null;
let backG: Phaser.GameObjects.Graphics | null = null;
let seaBackG: Phaser.GameObjects.Graphics | null = null;
let seaG: Phaser.GameObjects.Graphics | null = null;
let windG: Phaser.GameObjects.Graphics | null = null;
let decoG: Phaser.GameObjects.Graphics | null = null;

function pool(name: string): Phaser.GameObjects.Image[] {
  let p = pools.get(name);
  if (p === undefined) {
    p = [];
    pools.set(name, p);
  }
  return p;
}

/** Frees the images of pools not drawn for FREE_MS (a band far below or above the view): nothing kept for nothing. */
function freeIdle(gs: GameScene): void {
  const now = gs.time.now;
  for (const [name, imgs] of pools) {
    if (imgs.length === 0 || now - (poolUsed.get(name) ?? now) < FREE_MS) continue;
    for (const img of imgs) img.destroy();
    imgs.length = 0;
  }
}

const hash = (i: number, j: number): number => (((i * 2654435761) ^ (j * 40503)) >>> 0) / 4294967296;
/** A well-mixed hash to [0, 1) (no lines when two draws of the same i are paired, as for star positions). */
function mixHash(i: number, j: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(j + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** A colour between a and b (0xRRGGBB), t from 0 to 1. */
function mix(a: number, b: number, t: number): number {
  const u = Math.max(0, Math.min(1, t));
  const ch = (sh: number): number => Math.round(((a >> sh) & 255) * (1 - u) + ((b >> sh) & 255) * u);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** The presentation clouds' tint over the zones of DEEP: dark ash over the Ember Foothills, cave slate over the Crystal Canyon. */
const CLOUD_DARK: Partial<Record<BiomeId, number>> = { ember: 0x6e4c56, crystal: 0x2c5468, reef: 0x5cb0e8, forge: 0x4a526e };
/** The low sky's haze line over a DEEP zone: a warm glow over Ember, a teal crystal glow over the canyon. */
const DEEP_GLOW: Partial<Record<BiomeId, number>> = { ember: 0xffb070, crystal: 0x6cf0dc, reef: 0x9ae6ff, forge: 0xffd070 };

/** Each band's sky: colour at its floor and at its top (base, before the zone's tint), and the tint share. */
const BAND_SKY: Record<Exclude<AltBand, 'ground'>, { lo: number; hi: number; tint: number }> = {
  low: { lo: 0x8ccdf6, hi: 0x6fb4ee, tint: 0.2 },
  clouds: { lo: 0xb4e2fc, hi: 0xd2efff, tint: 0.18 },
  thin: { lo: 0x4a8ae4, hi: 0x2a55c6, tint: 0.14 },
  space: { lo: 0x1f2a86, hi: 0x0c0b2a, tint: 0.1 },
};
/** The day's zone tints the bands: its hue family, mixed in by each band's share. */
const ZONE_TINT: Record<BiomeId, number> = {
  camp: 0xffe6a8,
  fields: 0xfff0a0,
  village: 0xffd2a0,
  wood: 0xa8f0b0,
  fen: 0xffa8d0,
  moor: 0xc8a8f0,
  coast: 0x8890b8,
  edge: 0xb8a0ff,
  beyond: 0x9878ff,
  dunes: 0xffdc96,
  grove: 0xffb0e0,
  ridge: 0xb0f0ff,
  ember: 0xb02a3c,
  crystal: 0x0c3048,
  // zones5a: deep cobalt water; the forge's smoky slate-teal air (advisor, 2026-11-26: amber read as the Dune Sea).
  reef: 0xb8ecff,
  forge: 0x2c5a5a,
  banquet: 0x7e4024,
  temple: 0x226c3c,
};
/** Metres of altitude per colour step in a band (a GBA ramp, not a smooth gradient). */
const STEP_M = 2;
/** The space band's top colour is reached this far over its floor. */
const SPACE_DEPTH = 60;
/** The curve of the world: metres the limb falls at the screen's sides. */
const CURVE_SAG = 4;

/** The band colour at an altitude over the terrain (m), for the zone tint `tint`; null under the low sky (the zone's own sky shows). */
function skyColour(alt: number, tint: number): number | null {
  const band = altBandAt(alt);
  if (band === 'ground') return null;
  const spec = BAND_SKY[band];
  const floor = ALT_BANDS[band];
  const top = band === 'space' ? floor + SPACE_DEPTH : band === 'thin' ? ALT_BANDS.space : band === 'clouds' ? ALT_BANDS.thin : ALT_BANDS.clouds;
  const t = Math.floor((alt - floor) / STEP_M) / Math.max(1, Math.floor((top - floor) / STEP_M));
  return mix(mix(spec.lo, spec.hi, t), tint, spec.tint + (HOT_SHARE[band] - spec.tint) * heatNow);
}

/**
 * Over the Ember Foothills the bands lean far more into the zone's crimson (ember2, 2026-11-19: a pale blue low sky
 * and a white cloud sea cut hard across Ember's red dusk): each band's tint share, at full heat.
 */
const HOT_SHARE: Record<Exclude<AltBand, 'ground'>, number> = { low: 0.8, clouds: 0.62, thin: 0.45, space: 0.22 };
/** How much of the view is over a DEEP zone (DEEP_GLOW: the Ember Foothills, the Crystal Canyon) this frame (0..1, blended over 150 m like the tint). */
let heatNow = 0;
/** The haze line's glow colour under the camera (DEEP_GLOW, blended like heatNow). */
let glowNow = 0xffb070;

export function drawSkyBands(gs: GameScene, runner: ThrowRunner | null): void {
  if (poolScene !== gs) {
    pools.clear();
    poolUsed.clear();
    puffs = [];
    starG = null;
    backG = null;
    seaBackG = null;
    seaG = null;
    windG = null;
    decoG = null;
    poolScene = gs;
  }
  const c = gs.camera;
  const W = gs.scale.width;
  const H = gs.scale.height;
  const T = gs.worldT();
  const L = c.liftNow();
  const baseY = c.sy(L);
  const baseX = c.sx(c.x);
  const px = (wx: number, p: number): number => baseX + (c.sx(wx) - baseX) * p + gs.shake.x;
  const py = (wy: number, p: number): number => baseY + (c.sy(wy) - baseY) * p + gs.shake.y;
  const kb = runner !== null && gs.phase.kind === 'flight' ? gs.sKnight.getBounds() : null;
  const alt = runner !== null ? runner.state.y - gs.groundH(runner.state.x) : 0;
  const now = gs.time.now / 1000;
  const dot = Math.max(1, Math.round(T));
  const q = (v: number): number => Math.round(v / dot) * dot;
  // The bands follow the ground only broadly (sampled every 40 m and blended), so their edges never step.
  const smooth = (m: number): number => {
    const a = Math.floor(m / 40) * 40;
    const u = (m - a) / 40;
    return gs.groundH(a) * (1 - u) + gs.groundH(a + 40) * u;
  };
  const ref = smooth(c.x);
  // Screen y of an altitude over the (smoothed) ground, and the altitude at a screen y.
  const yAt = (a: number): number => c.sy(ref + a) + gs.shake.y;
  const altAt = (y: number): number => (c.sy(ref) + gs.shake.y - y) / Math.max(1e-6, c.scale);
  const viewTop = altAt(0);
  const viewBottom = altAt(H);
  // The zone under the camera tints the bands, blended over 150 m around a zone change.
  const order = zoneOrder(gs.field.day);
  const zt = (m: number): number => ZONE_TINT[biomeAt(order, m)];
  const tint = mix(zt(c.x - 75), zt(c.x + 75), 0.5);
  const bl = biomeAt(order, c.x - 75);
  const br = biomeAt(order, c.x + 75);
  heatNow = (Number(DEEP_GLOW[bl] !== undefined) + Number(DEEP_GLOW[br] !== undefined)) / 2;
  glowNow = mix(DEEP_GLOW[bl] ?? DEEP_GLOW[br] ?? 0xffb070, DEEP_GLOW[br] ?? DEEP_GLOW[bl] ?? 0xffb070, 0.5);
  // Long flat wisps between two altitudes, seeded by place, at parallax p: a drawn border feature, never a dither.
  const wisps = (g: Phaser.GameObjects.Graphics, aLo: number, aHi: number, col: number, p: number, salt: number): void => {
    if (!quality.decor) return;
    const cu = c.x * p;
    const halfM = W / 2 / Math.max(1e-6, c.scale);
    for (let j = Math.floor((cu - halfM) / 16) - 2; j <= Math.ceil((cu + halfM) / 16) + 1; j++) {
      const sd = mixHash(j, salt);
      if (sd < 0.35) continue;
      const x = W / 2 + (j * 16 + sd * 9 - cu) * c.scale + gs.shake.x * p;
      const y = yAt(aLo + mixHash(j, salt + 1) * (aHi - aLo));
      const len = (6 + sd * 10) * c.scale;
      g.fillStyle(col, 1).fillRect(q(x), q(y), q(len), dot).fillRect(q(x + len * 0.2), q(y) - dot, q(len * 0.5), dot);
    }
  };

  // 1. The band backdrop, behind the land: GBA ramps in 2 m steps, a dithered seam into the zone's own sky under the
  // low sky, and into thin air; the curve of the world under space.
  if (backG === null) backG = gs.add.graphics().setDepth(-9.88);
  backG.clear();
  if (viewTop > ALT_BANDS.low - 8) {
    const from = Math.max(ALT_BANDS.low, Math.floor(viewBottom / STEP_M) * STEP_M);
    for (let a = from; a < viewTop + STEP_M; a += STEP_M) {
      const col = skyColour(a, tint);
      if (col === null) continue;
      // The space band waits above the curve (drawn below).
      const y0 = yAt(a + STEP_M);
      const y1 = yAt(a);
      if (y1 < 0 || y0 > H) continue;
      backG.fillStyle(col, 1).fillRect(0, Math.floor(Math.max(0, y0)), W, Math.ceil(Math.min(H, y1) - Math.max(0, y0)) + 1);
    }
    // The low sky's floor: a thin pale haze line over the zone's sky, with long wisps (far plane, behind the land).
    const lowCol = skyColour(ALT_BANDS.low, tint) ?? 0x8ccdf6;
    const ly = yAt(ALT_BANDS.low);
    if (ly > -4 * c.scale && ly < H + 4 * c.scale) {
      // Over Ember the haze line is a warm glow, not a pale stripe across the dusk.
      const pale = 1 - 0.6 * heatNow;
      backG.fillStyle(mix(lowCol, mix(0xffffff, glowNow, heatNow), 0.35 * pale + 0.15 * heatNow), 1).fillRect(0, q(ly), W, Math.max(dot, q(0.9 * c.scale)));
      backG.fillStyle(mix(lowCol, mix(0xffffff, glowNow, heatNow), 0.6 * pale + 0.2 * heatNow), 1).fillRect(0, q(ly), W, dot);
      wisps(backG, ALT_BANDS.low - 2.5, ALT_BANDS.low + 2.5, mix(lowCol, 0xffffff, 0.55), 0.5, 11);
    }
    // The curve of the world: under the space band's floor, the limb falls toward the sides; space fills down to it,
    // with a pale rim of air along it.
    const sy = yAt(ALT_BANDS.space);
    if (sy > -CURVE_SAG * c.scale && sy - 0 < H + 4 * c.scale) {
      const spaceCol = skyColour(ALT_BANDS.space, tint) ?? 0x1f2a86;
      const rim = mix(0xbfeaff, tint, 0.15);
      const glow = mix(skyColour(ALT_BANDS.space - 1, tint) ?? 0x2a55c6, 0xbfeaff, 0.45);
      const colW = 3 * dot;
      for (let x = 0; x < W; x += colW) {
        const u = (x + colW / 2 - W / 2) / (W / 2);
        const sag = CURVE_SAG * u * u;
        const yc = yAt(ALT_BANDS.space - sag);
        backG.fillStyle(spaceCol, 1).fillRect(x, Math.floor(sy), colW, Math.ceil(yc - sy) + 1);
        backG.fillStyle(rim, 1).fillRect(x, q(yc), colW, dot);
        backG.fillStyle(glow, 1).fillRect(x, q(yc) + dot, colW, Math.max(dot, q(1.6 * c.scale)));
      }
    }
  }

  // 2. The cloud layers (presentation clouds), under thin air only: thin air and space are clear.
  const clouds = {
    near: gs.textures.exists('sky-near') ? 'sky-near' : texture(gs, 'sky-near', cloudGrid(44, 14, 7)),
    mid: gs.textures.exists('sky-mid') ? 'sky-mid' : texture(gs, 'sky-mid', cloudGrid(28, 10, 3)),
    far: texture(gs, 'sky-far', ['..wwwwwwwwww....', 'wwwwwwwwwwwwwwww', '..llllllllllll..']),
  };
  const layers: Layer[] = [
    { key: clouds.far, p: 0.2, span: 40, low: 20, high: ALT_BANDS.clouds - 8, depth: -9.4, alpha: 0.55, skip: 0.35, front: false },
    { key: clouds.mid, p: 0.55, span: 30, low: 18, high: ALT_BANDS.thin - 6, depth: -7.1, alpha: 0.85, skip: 0.4, front: false },
    { key: clouds.near, p: 1.5, span: 46, low: 22, high: ALT_BANDS.thin - 4, depth: 1.25, alpha: 0.92, skip: 0.55, front: true },
  ];
  for (const ly of layers) {
    const imgs = pool(ly.key);
    let used = 0;
    // The world x range this layer shows: the view widened by its parallax.
    const half = W / Math.max(1e-6, c.scale * ly.p);
    const cx = c.x;
    for (let i = Math.floor((cx - half) / ly.span) - 1; i <= Math.ceil((cx + half) / ly.span) + 1; i++)
      for (let j = 0; j < 4; j++) {
        const sd = hash(i, j + Math.round(ly.p * 100));
        if (sd < ly.skip) continue;
        const wx = i * ly.span + sd * ly.span * 0.8;
        const wy = ly.low + ((sd * 7.31 + j * 0.37) % 1) * (ly.high - ly.low);
        const x = px(wx, ly.p);
        const y = py(wy + gs.groundH(wx) * 0.5, ly.p);
        const sz = ((ly.key === clouds.near ? 44 : ly.key === clouds.mid ? 28 : 16) * T * ly.p) / 1;
        if (x < -sz * 1.2 || x > W + sz * 0.2 || y < -40 * T || y > H + 40 * T) continue;
        let img = imgs[used];
        if (img === undefined) {
          img = gs.add.image(0, 0, ly.key).setOrigin(0.5, 1).setDepth(ly.depth);
          imgs.push(img);
        }
        let a = ly.alpha;
        const scale = (T * Math.max(1, Math.round(ly.p * 2) / 2)) / UPSCALE;
        img.setTexture(ly.key).setScale(scale).setPosition(Math.round(x), Math.round(y));
        // Over the Ember Foothills these clouds are dark ash, never white (advisor, 2026-11-19: a white cloud over a crater).
        const dark = CLOUD_DARK[biomeAt(order, wx)];
        if (dark !== undefined) img.setTint(dark);
        else img.clearTint();
        if (ly.front) {
          // Never over the knight's band: faded where his box would be, and only once he is clear of the ground action.
          const b = img.getBounds();
          if (kb !== null && b.bottom > kb.top - 30 * T && b.top < kb.bottom + 30 * T) a = 0.18;
          a *= Math.max(0, Math.min(1, (alt - 18) / 12));
        }
        img.setVisible(a > 0.02).setAlpha(a);
        used++;
      }
    for (let n = used; n < imgs.length; n++) imgs[n]?.setVisible(false);
  }

  // 3. The cloud sea: a white floor at ALT_BANDS.clouds he rises out of (a pale back row with a little parallax, a
  // bright front row behind the play line), scalloped on top, a blue-grey belly underneath. Seen from below it is a
  // ceiling; from above, a sea.
  if (seaBackG === null) seaBackG = gs.add.graphics().setDepth(-7.05);
  if (seaG === null) seaG = gs.add.graphics().setDepth(0.06);
  seaBackG.clear();
  seaG.clear();
  const sea = ALT_BANDS.clouds;
  const [vl, vr] = c.visibleX();
  const row = (g: Phaser.GameObjects.Graphics, p: number, topAlt: number, botAlt: number, step: number, rad: number, fill: number, rim: number, under: number, phase: number): void => {
    const cxm = c.x;
    const span = (vr - vl) / p;
    for (let m = Math.floor((cxm - span) / step) * step - step; m <= cxm + span + step; m += step) {
      const sd = hash(Math.round(m / step), phase);
      const x = baseX + (m - cxm) * c.scale * p + gs.shake.x * p;
      if (x < -step * c.scale * 2 || x > W + step * c.scale * 2) continue;
      const top = yAt(topAlt + sd * rad * 0.45);
      const bot = yAt(botAlt);
      const r = rad * c.scale * (0.8 + 0.45 * sd);
      const w = step * c.scale * p + 2;
      g.fillStyle(fill, 1).fillRect(Math.floor(x - w / 2) - dot, q(top), Math.ceil(w) + 2 * dot, Math.max(1, q(bot - top)));
      fillDisc(g.fillStyle(fill, 1), q(x), q(top), q(r));
      fillDisc(g.fillStyle(rim, 1), q(x - r * 0.18), q(top - r * 0.22), q(r * 0.72));
      fillDisc(g.fillStyle(fill, 1), q(x + r * 0.12), q(top + r * 0.18), q(r * 0.66));
      // The underside: a solid blue-grey band with round lobes hanging from it.
      const ub = Math.min(2.2, (topAlt - botAlt) * 0.35) * c.scale;
      g.fillStyle(under, 1).fillRect(Math.floor(x - w / 2) - dot, q(bot - ub), Math.ceil(w) + 2 * dot, q(ub));
      fillDisc(g.fillStyle(under, 1), q(x), q(bot - ub * 0.3), q(Math.min(r * 0.45, ub * 1.4)));
    }
  };
  if (viewTop > sea - 12 && viewBottom < sea + 12) {
    // Over Ember the sea is warm ash-rose, lit from below by the lava glow, not white.
    const h = heatNow;
    const t = mix(0xffffff, tint, 0.08 + 0.4 * h);
    row(seaBackG, 0.85, sea + 4, sea - 3, 7, 3.4, mix(0xdcefff, tint, 0.1 + 0.45 * h), mix(0xf2faff, tint, 0.08 + 0.35 * h), mix(0xa6c8ec, tint, 0.12 + 0.5 * h), 41);
    row(seaG, 1, sea + 1.5, sea - 6, 5, 2.6, t, mix(0xffffff, tint, 0.24 * h), mix(0xb8d8f2, tint, 0.12 + 0.55 * h), 29);
  }
  // Thin air's floor: the top of a thin, high cloud layer (far plane), where the pale sky turns deep blue.
  const thinF = ALT_BANDS.thin;
  if (viewTop > thinF - 6 && viewBottom < thinF + 6) {
    const thinCol = skyColour(thinF - 1, tint) ?? 0xd2efff;
    row(seaBackG, 0.7, thinF + 0.8, thinF - 1.6, 4, 1.1, mix(0xf2faff, tint, 0.06 + 0.35 * heatNow), mix(0xffffff, tint, 0.25 * heatNow), mix(thinCol, 0x8fb8e8, 0.4), 77);
    wisps(seaBackG, thinF + 1.5, thinF + 5, mix(skyColour(thinF + 2, tint) ?? 0x4a8ae4, 0xffffff, 0.4), 0.7, 91);
  }
  // Crossing the cloud sea (up or down): a puff of cloud around him.
  if (runner !== null && gs.phase.kind === 'flight') {
    const deck = sea - 1;
    if ((lastAlt < deck && alt >= deck) || (lastAlt > deck && alt <= deck)) {
      puffs.push({ x: runner.state.x, y: runner.state.y, t0: gs.time.now });
      gs.sfxMap.sfx.play('cloudPoof');
    }
    lastAlt = alt;
  } else lastAlt = 0;
  puffs = puffs.filter((f) => gs.time.now - f.t0 < 700);
  const g = gs.gfx;
  for (const f of puffs) {
    const t = (gs.time.now - f.t0) / 700;
    const e = 1 - (1 - t) * (1 - t);
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2;
      const d = (6 + 26 * e) * T;
      const r = Math.max(1, Math.round((7 - 4 * t) * T));
      const x = Math.round(c.sx(f.x) + Math.cos(ang) * d);
      const y = Math.round(c.sy(f.y) + Math.sin(ang) * d * 0.6);
      g.fillStyle(0xe0faff, 0.9 * (1 - t)).fillRect(x - r, y - r, 2 * r, 2 * r);
      g.fillStyle(0xffffff, 0.9 * (1 - t)).fillRect(x - r, y - r, r, r);
    }
  }

  // 4. Set pieces per band, in the far plane (parallax under 1, no faces, slow): kites in the low sky, the hot-air
  // balloon in thin air.
  if (decoG === null) decoG = gs.add.graphics().setDepth(-7.06);
  decoG.clear();
  const counts: Record<string, number> = {};
  const put = (poolName: string, key: string, wx: number, wa: number, p: number, sc: number, alpha: number, depth: number): Phaser.GameObjects.Image | null => {
    const x = px(wx, p);
    const y = yAt(wa);
    if (x < -40 * T || x > W + 40 * T || y < -40 * T || y > H + 40 * T) return null;
    const imgs = pool(poolName);
    poolUsed.set(poolName, gs.time.now);
    const i = counts[poolName] ?? 0;
    counts[poolName] = i + 1;
    let img = imgs[i];
    if (img === undefined) {
      img = gs.add.image(0, 0, key).setOrigin(0.5, 0.5).setDepth(depth);
      imgs.push(img);
    }
    img.setVisible(true).setTexture(key).setAlpha(alpha).setScale((T * sc) / UPSCALE).setPosition(Math.round(x), Math.round(y));
    return img;
  };
  const P_KITE = 0.75;
  if (viewTop > ALT_BANDS.low && viewBottom < ALT_BANDS.clouds) {
    const kite = texture(gs, 'sky-kite', KITE);
    const kiteBlue = texture(gs, 'sky-kite-b', KITE, { ...COLOURS, r: '#5584e0', y: '#ffffff' });
    const span = 85;
    const half = W / Math.max(1e-6, c.scale * P_KITE);
    for (let i = Math.floor((c.x - half) / span) - 1; i <= Math.ceil((c.x + half) / span) + 1; i++) {
      const sd = hash(i, 9191);
      const wx = i * span + 30 + sd * 80;
      const wa = ALT_BANDS.low + 6 + sd * (ALT_BANDS.clouds - ALT_BANDS.low - 14);
      const sway = Math.sin(now * 0.7 + i) * 0.6;
      const img = put('kites', sd > 0.5 ? kite : kiteBlue, wx + sway, wa, P_KITE, 1, 0.95, -7.04);
      if (img === null) continue;
      img.setRotation(Math.sin(now * 0.9 + i * 2) * 0.12);
      // The string: a short tail down and back that fades out (REVIEW-12 #4: the old 140-texel line from a kite above
      // the view crossed the whole sky as a stray line). Only while the kite itself is in view.
      const kh = img.displayHeight / 2;
      if (img.y - kh < 0 || img.y + kh > H || img.x < 0 || img.x > W) continue;
      const seg = 6;
      for (let k = 0; k < seg; k++) {
        const a0 = k / seg;
        const a1 = (k + 1) / seg;
        decoG.lineStyle(Math.max(1, 0.5 * T), 0x3f3f61, 0.5 * (1 - a0)).lineBetween(img.x - 18 * T * a0, img.y + 2 * T + 42 * T * a0, img.x - 18 * T * a1, img.y + 2 * T + 42 * T * a1);
      }
    }
  }
  for (let n = counts.kites ?? 0; n < pool('kites').length; n++) pool('kites')[n]?.setVisible(false);
  if (viewTop > ALT_BANDS.thin && viewBottom < ALT_BANDS.space + 10) {
    const balloon = gs.textures.exists('sky-hotair') ? 'sky-hotair' : texture(gs, 'sky-hotair', HOT_AIR.map((r) => r.replace(/b/g, 'B')));
    const span = 70;
    const P = 0.5;
    const half = W / Math.max(1e-6, c.scale * P);
    for (let i = Math.floor((c.x - half) / span) - 1; i <= Math.ceil((c.x + half) / span) + 1; i++) {
      const sd = hash(i, 777);
      put('balloons', balloon, i * span + 110 + sd * 120, ALT_BANDS.thin + 10 + sd * 16 + Math.sin(now * 0.8 + i) * 0.6, P, 1, 0.9, -7.03);
    }
  }
  for (let n = counts.balloons ?? 0; n < pool('balloons').length; n++) pool('balloons')[n]?.setVisible(false);
  // Far flocks, small and hazed toward the band's sky (background, never targets): little birds in the low sky,
  // a high V of geese in thin air. They drift slowly left.
  const flock = (aLo: number, aHi: number, span: number, p: number, n: number, col: number, salt: number, vee: boolean): void => {
    if (viewTop < aLo || viewBottom > aHi) return;
    const cu = c.x * p;
    const halfM = W / 2 / Math.max(1e-6, c.scale);
    const u = dot;
    for (let j = Math.floor((cu - halfM) / span) - 1; j <= Math.ceil((cu + halfM) / span) + 1; j++) {
      const sd = mixHash(j, salt);
      const wx = j * span + sd * span * 0.6 - ((now * 1.5) % span);
      const x0 = W / 2 + (wx - cu) * c.scale + gs.shake.x * p;
      const y0 = yAt(aLo + 3 + mixHash(j, salt + 1) * (aHi - aLo - 6));
      if (x0 < -40 * u || x0 > W + 40 * u || y0 < -20 * u || y0 > H + 20 * u) continue;
      for (let b = 0; b < n; b++) {
        const side = b === 0 ? 0 : b % 2 === 1 ? 1 : -1;
        const rank = Math.ceil(b / 2);
        const bx = q(x0 + (vee ? rank * 4 : (b - n / 2) * 4 + Math.sin(b * 2.1) * 2) * u);
        const by = q(y0 + (vee ? side * rank * 2 : Math.cos(b * 1.7) * 2) * u);
        const up = Math.floor(now * 3 + b * 0.7 + j) % 2 === 0;
        decoG!.fillStyle(col, 1).fillRect(bx - u, by + (up ? -u : 0), u, u).fillRect(bx, by, u, u).fillRect(bx + u, by + (up ? -u : 0), u, u);
      }
    }
  };
  flock(ALT_BANDS.low, ALT_BANDS.clouds, 34, 0.55, 4, mix(skyColour(ALT_BANDS.low + 10, tint) ?? 0x8ccdf6, 0x3f3f61, 0.55), 301, false);
  flock(ALT_BANDS.thin, ALT_BANDS.space, 30, 0.4, 5, mix(skyColour(ALT_BANDS.thin + 12, tint) ?? 0x4a8ae4, 0x1b192e, 0.4), 401, true);
  // Thin air's faint wind lines, still, in the far plane.
  if (quality.decor && viewTop > ALT_BANDS.thin && viewBottom < ALT_BANDS.space) {
    const P = 0.6;
    const cu = c.x * P;
    const halfM = W / 2 / c.scale;
    for (let band = 0; band < 3; band++) {
      const a = ALT_BANDS.thin + 6 + band * 9;
      const y = yAt(a);
      if (y < -10 || y > H + 10) continue;
      for (let j = Math.floor((cu - halfM) / 26) - 1; j <= Math.ceil((cu + halfM) / 26) + 1; j++) {
        const sd = hash(j, band + 501);
        if (sd < 0.7) continue;
        const x = W / 2 + (j * 26 + sd * 14 - cu) * c.scale + gs.shake.x * P;
        decoG.fillStyle(0xe0faff, 0.16).fillRect(q(x), q(y + sd * 2 * c.scale), q((7 + sd * 12) * c.scale), dot);
      }
    }
  }

  // 5. The tail-wind streams (sim HIGH_SKY.streams), in the world on the play line: bright dashes racing right in
  // their lane, with chevrons, so a stream reads as a thing that pushes. Their ends taper.
  if (windG === null) windG = gs.add.graphics().setDepth(0.55);
  windG.clear();
  {
    const [left, right] = c.visibleX();
    const half = HIGH_SKY.streams.half;
    const flow = (now * 34) % 10;
    for (const st of gs.field.streams ?? []) {
      if (st.x1 < left - 10 || st.x0 > right + 10) continue;
      const yTop = c.sy(st.y + half) + gs.shake.y;
      const yBot = c.sy(st.y - half) + gs.shake.y;
      if (yBot < -10 || yTop > H + 10) continue;
      // A clear lane: a faint band, three bright lines of racing dashes, and arrows at its start to say "enter here".
      const lx0 = c.sx(st.x0) + gs.shake.x;
      const lx1 = c.sx(st.x1) + gs.shake.x;
      windG.fillStyle(0xe0faff, 0.12).fillRect(lx0, yTop, lx1 - lx0, yBot - yTop);
      const lw = Math.max(dot, q(0.45 * c.scale));
      for (let r = 0; r < 3; r++) {
        const ly = st.y + (r - 1) * half * 0.6;
        const sy = q(c.sy(ly) + gs.shake.y);
        const off = (r % 2) * 5;
        for (let m = st.x0 - 10 + flow + off; m < st.x1; m += 10) {
          const a0 = Math.max(st.x0, m);
          const a1 = Math.min(st.x1, m + 6.5);
          if (a1 <= a0 || a1 < left || a0 > right) continue;
          const edge = Math.min(1, (st.x1 - a1) / 10);
          windG.fillStyle(0xffffff, 0.95 * Math.max(0.2, edge)).fillRect(q(c.sx(a0) + gs.shake.x), sy, q((a1 - a0) * c.scale), lw);
        }
        // The arrow at the lane's start on each line, pulsing gently.
        const ax = c.sx(st.x0 + 2) + gs.shake.x;
        const s2 = 1.1 * c.scale;
        const pulse = 0.7 + 0.3 * Math.sin(now * 5 + r);
        windG.lineStyle(lw, 0xffffff, pulse).beginPath().moveTo(ax - s2, sy - s2).lineTo(ax, sy).lineTo(ax - s2, sy + s2).strokePath();
      }
    }
  }

  // 6. The edge of space: stars come out over the curve, a little parallax, slow twinkles, a few bright sparkles.
  if (starG === null) starG = gs.add.graphics().setDepth(-9.35);
  starG.clear();
  const sa = Math.max(0, Math.min(1, (viewTop - ALT_BANDS.space + 4) / 12));
  if (sa > 0) {
    for (let i = 0; i < 90; i++) {
      const sx = (((mixHash(i, 1) * W * 3 - c.x * c.scale * 0.04) % W) + W) % W;
      const altStar = ALT_BANDS.space + 2 + mixHash(i, 2) * 90;
      const sy = py(ref + altStar, 0.35);
      if (sy < 0 || sy > H || sy > yAt(ALT_BANDS.space)) continue;
      const tw = 0.65 + 0.35 * Math.sin(gs.time.now / (700 + mixHash(i, 3) * 900) + i);
      const u = dot;
      if (mixHash(i, 4) > 0.9) {
        // A bright four-point sparkle.
        starG.fillStyle(0xfff9b2, sa * tw).fillRect(q(sx) - u, q(sy), 3 * u, u).fillRect(q(sx), q(sy) - u, u, 3 * u);
      } else starG.fillStyle(0xffffff, sa * tw * (mixHash(i, 5) > 0.5 ? 1 : 0.6)).fillRect(q(sx), q(sy), u, u);
    }
  }

  // Space's own things, far away: slow satellites (a body, two blue panels, a blinking light) and the long pale trails
  // of far meteors. Screen-anchored with a little parallax, slow.
  if (sa > 0) {
    const u = dot;
    for (let i = 0; i < 3; i++) {
      const sx = q((((mixHash(i, 31) * W + now * (4 + 3 * mixHash(i, 32)) * u - c.x * c.scale * 0.03) % W) + W) % W);
      const sy = q(H * (0.14 + 0.55 * mixHash(i, 33)));
      if (sy < 0 || sy > H || sy > yAt(ALT_BANDS.space) - 2 * u) continue;
      starG.fillStyle(0x5584e0, sa).fillRect(sx - 4 * u, sy, 3 * u, 2 * u).fillRect(sx + 2 * u, sy, 3 * u, 2 * u);
      starG.fillStyle(0xdde5eb, sa).fillRect(sx - u, sy - u, 2 * u, 3 * u);
      if (Math.floor(now * 1.5 + i) % 2 === 0) starG.fillStyle(0xeb493b, sa).fillRect(sx, sy - 2 * u, u, u);
    }
    for (let i = 0; i < 2; i++) {
      const sx = (((mixHash(i, 41) * W * 2 - c.x * c.scale * 0.05) % (W * 1.4)) + W * 1.4) % (W * 1.4) - W * 0.2;
      const sy = H * (0.2 + 0.45 * mixHash(i, 42));
      if (sy < 0 || sy > H || sy > yAt(ALT_BANDS.space)) continue;
      // A trail falling down-left: a bright head and a fading tail up-right.
      for (let k = 0; k < 14; k++) starG.fillStyle(k === 0 ? 0xfff9b2 : 0xffb726, sa * (1 - k / 14) * 0.8).fillRect(q(sx + k * 2 * u), q(sy - k * u), k === 0 ? 2 * u : u, k === 0 ? 2 * u : u);
    }
  }

  drawBandName(gs, runner, alt);
  freeIdle(gs);
}

/** The bands' names on the gauge's side, shown the first time he enters each band (this page session). */
const BAND_NAME: Record<Exclude<AltBand, 'ground'>, string> = { low: 'Low Sky', clouds: 'Cloud Sea', thin: 'Thin Air', space: 'Edge of Space' };
const BAND_MS = 2400;
const seenBands = new Set<AltBand>();
let bandLabel: Phaser.GameObjects.Text | null = null;
let bandShown: { band: AltBand; at: number } | null = null;
/** The band name's box as last claimed (it skips its own box among the last frame's words). */
let bandBox: StackBox | null = null;

function drawBandName(gs: GameScene, runner: ThrowRunner | null, alt: number): void {
  if (bandLabel === null || bandLabel.scene !== gs) {
    bandLabel = gs.add
      .text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: '28px', fontStyle: '700', color: '#fffae6', stroke: '#1b192e', strokeThickness: 7 })
      .setOrigin(0, 0.5)
      .setDepth(3.02)
      .setVisible(false);
    bandShown = null;
  }
  // Not on the first throw ever: its first seconds already carry the tutorial, the day's banner and the zone title.
  const flying = runner !== null && gs.phase.kind === 'flight' && !runner.state.grounded && !runner.state.atRest && gs.demo === null && !gs.firstEver;
  if (flying) {
    const band = altBandAt(alt);
    if (band !== 'ground' && !seenBands.has(band)) {
      seenBands.add(band);
      bandShown = { band, at: gs.time.now };
      bandLabel.setText(BAND_NAME[band]);
    }
  }
  const age = bandShown === null ? Infinity : gs.time.now - bandShown.at;
  if (!flying || age > BAND_MS) {
    bandLabel.setVisible(false);
    return;
  }
  // Left, over the altitude gauge (hudFlight: the middle third of the left edge), small.
  const Ht = gs.hudT();
  const scale = (10 * Ht) / Math.max(1, bandLabel.height);
  const fade = Math.min(1, age / 160, (BAND_MS - age) / 300);
  const pop = 1 + 0.12 * Math.max(0, 1 - age / 200);
  bandLabel.setVisible(true).setScale(scale * pop).setPosition(Math.round(Math.max(4 * Ht, (10 * gs.scale.width) / Math.max(1, gs.canvasRect().width))), Math.round(gs.scale.height * 0.36 - 12 * Ht)).setAlpha(Math.max(0, fade));
  // A place name: it steps under a top-band word that reached its corner last frame (the big combo words are wide),
  // and the zone title and the ribbons stack clear of it this frame (hudStack.ts; REVIEW-9 #9).
  const b = bandLabel.getBounds();
  let y = b.top;
  for (const o of stackLastFrame(gs)) if (o !== bandBox && o.r > b.left && o.l < b.right && o.b > y && o.t < y + b.height) y = o.b + 2 * Ht;
  if (y !== b.top) bandLabel.setY(Math.round(y + b.height / 2));
  // Wholly inside the screen with a margin, its stroke too (REVIEW-14 #7: "Low Sky" was cut at the left edge).
  const css = gs.scale.width / Math.max(1, gs.canvasRect().width);
  const lb = bandLabel.getBounds();
  if (lb.left < 8 * css) bandLabel.setX(Math.round(bandLabel.x + 8 * css - lb.left));
  const nb = bandLabel.getBounds();
  bandBox = { l: nb.left, r: nb.right, t: nb.top, b: nb.bottom };
  stackClaim(gs, bandBox);
}

/** A small bird in two wing frames (5 x 3): k ink. */
const BIRD = [
  ['k...k', '.k.k.', '..k..'],
  ['.....', 'kk.kk', '..k..'],
];

/**
 * The low sky of every opening climb (review 5 defect 1: 3 to 6 s of empty pale sky): small flocks hang over the
 * first 200 m, 12 to 45 m up, seeded by the day; when the knight passes near a flock it scatters up and away.
 * Presentation only.
 */
export function drawLaunchFlocks(gs: GameScene, runner: ThrowRunner | null): void {
  const c = gs.camera;
  const T = gs.worldT();
  const g = gs.gfx;
  const H = gs.scale.height;
  const W = gs.scale.width;
  const now = gs.time.now / 1000;
  const day = gs.field.day;
  let seed = 0;
  for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
  const kx = runner?.position().x ?? -1e9;
  const ky = runner?.position().y ?? -1e9;
  for (let f = 0; f < 5; f++) {
    const h1 = hash(seed % 1000, f + 71);
    const h2 = hash(seed % 1000, f + 171);
    const fx = 35 + f * 36 + h1 * 22;
    const fy = gs.groundH(fx) + 12 + h2 * 33;
    // Scattered once the knight came within 9 m: the flock bursts up and drifts on.
    const dx = kx - fx;
    const passed = runner !== null && Math.abs(dx) < 9 && Math.abs(ky - fy) < 10;
    const key = `flock${f}`;
    if (passed && !scattered.has(key)) {
      scattered.set(key, gs.time.now);
      flockHooks.scatter?.(fx, fy);
    }
    const at = scattered.get(key);
    const since = at === undefined ? -1 : (gs.time.now - at) / 1000;
    const n = 3 + Math.floor(hash(f, seed % 997) * 3);
    for (let b = 0; b < n; b++) {
      const ox = (b - n / 2) * 2.2 + Math.sin(now * 0.7 + b + f) * 0.6;
      const oy = (b % 2) * 1.4 + Math.sin(now * 1.3 + b * 2) * 0.4;
      let wx = fx + ox - now * 1.2;
      let wy = fy + oy;
      if (since >= 0) {
        wx += since * (6 + b * 1.5);
        wy += since * (5 + (b % 3) * 2) + since * since * 4;
      }
      const sx = Math.round(c.sx(wx) + gs.shake.x);
      const sy = Math.round(c.sy(wy) + gs.shake.y);
      if (sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20) continue;
      const frame = BIRD[Math.floor(now * (since >= 0 ? 12 : 5) + b) % 2] ?? [];
      const u = Math.max(1, Math.round(T));
      frame.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) if (row[rx] === 'k') g.fillStyle(0x3f3f61, 0.85).fillRect(sx + (rx - 2) * u, sy + ry * u, u, u);
      });
    }
  }
}
const scattered = new Map<string, number>();
/** Listeners for a flock scattering (funSounds.ts chirps), at the flock's place. */
export const flockHooks: { scatter: ((x: number, y: number) => void) | null } = { scatter: null };
let flockOwner: ThrowRunner | null = null;

/** Clears the scattered flocks when a new throw starts. */
export function resetLaunchFlocks(runner: ThrowRunner | null): void {
  if (runner !== flockOwner) {
    flockOwner = runner;
    scattered.clear();
  }
}
