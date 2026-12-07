import {
  Canvas,
  Mask,
  bayer,
  outlineOf,
  paint,
  rng,
  wave,
  type Tones,
} from './canvas';
import { c, WHITE } from './pal';

/* ------------------------------------------------------------------ sky */

export interface Band {
  col: number;
  /** First row of this band (the first band starts at 0). */
  y: number;
}

export interface SkyOpts {
  w?: number;
  h?: number;
  bands: Band[];
  seed: number;
  /** Wave amplitude of the band edges in px. */
  edgeAmp?: number;
  /** Thin light streaks inside bands: [colour, inside band index, count]. */
  wisps?: [number, number, number][];
  /** A row of round cumulus along the horizon: flat bottom row, puff tones. */
  bank?: { y: number; t: CloudTones; size: number };
  /** Stars: count and colours. */
  stars?: { count: number; cols: number[]; maxY: number };
}

/**
 * Banded gradient, at most 5 bands. Each band edge is a soft wave with a
 * 3-row ordered dither, so no edge is a ruler line.
 */
export function sky(input: SkyOpts): Canvas {
  // Calm skies: no thin streaks, and at most four wide bands; the darkest top band goes, so no hard dark cap shows.
  const o: SkyOpts = {
    ...input,
    wisps: [],
    bands: input.bands.length >= 4 ? [{ ...(input.bands[1] ?? input.bands[0]!), y: 0 }, ...input.bands.slice(2)] : input.bands,
  };
  const w = o.w ?? 512;
  const h = o.h ?? 512;
  if (o.bands.length > 5) throw new Error('sky: at most 5 bands');
  const cv = new Canvas(w, h, true);
  const amp = o.edgeAmp ?? 4;
  const r = rng(o.seed);
  const phases = o.bands.map(() => r());
  for (let x = 0; x < w; x++) {
    const edges = o.bands.map((b, i) =>
      i === 0
        ? 0
        : b.y +
          wave(x, w, [
            [2, amp * 0.6, phases[i] ?? 0],
            [5, amp * 0.4, (phases[i] ?? 0) * 3],
          ])
    );
    for (let y = 0; y < h; y++) {
      let band = 0;
      for (let i = 1; i < edges.length; i++) if (y >= (edges[i] ?? 0)) band = i;
      // Dither: the 3 rows above an edge take some of the next band.
      const next = edges[band + 1];
      let col = o.bands[band]?.col ?? 0;
      if (next !== undefined) {
        const d = next - y;
        const lvl = d <= 1 ? 8 : d <= 2 ? 4 : d <= 3 ? 2 : 0;
        if (bayer(x, y) < lvl) col = o.bands[band + 1]?.col ?? col;
      }
      cv.set(x, y, col);
    }
  }
  for (const [col, bi, n] of o.wisps ?? []) {
    const b0 = o.bands[bi]?.y ?? 0;
    const b1 = o.bands[bi + 1]?.y ?? h;
    for (let k = 0; k < n; k++) {
      const len = 18 + Math.floor(r() * 40);
      const x0 = Math.floor(r() * w);
      const y0 = Math.floor(b0 + 8 + r() * Math.max(1, b1 - b0 - 16));
      // A lens: a long row, a shorter row above, a short tail row below.
      for (let i = 0; i < len; i++) cv.set(x0 + i, y0, col);
      for (let i = Math.floor(len * 0.2); i < Math.floor(len * 0.75); i++)
        cv.set(x0 + i + 2, y0 - 1, col);
      for (let i = Math.floor(len * 0.45); i < Math.floor(len * 0.6); i++)
        cv.set(x0 + i + 4, y0 - 2, col);
      for (let i = Math.floor(len * 0.6); i < len + 6; i++) cv.set(x0 + i + 2, y0 + 1, col);
    }
  }
  if (o.bank) {
    const b = o.bank;
    let x = 0;
    while (x < w) {
      const rr = b.size * (0.5 + r() * 0.6);
      const m = new Mask(w, h, true).circle(x, b.y - rr * 0.35, rr);
      m.rect(0, b.y, w, h, false);
      paint(cv, m, { base: b.t.base, light: b.t.light, shadow: b.t.shadow }, {
        light: Math.max(2, Math.round(rr * 0.25)),
        shadow: 2,
        top: false,
        bottom: false,
      });
      x += Math.round(rr * (0.9 + r() * 0.6));
    }
    for (let x2 = 0; x2 < w; x2++) {
      cv.set(x2, b.y - 1, b.t.shadow);
      cv.set(x2, b.y - 2, b.t.shadow);
    }
  }
  if (o.stars) {
    for (let k = 0; k < o.stars.count; k++) {
      const x = Math.floor(r() * w);
      const y = 5 + Math.floor(r() * (o.stars.maxY - 5));
      const col = o.stars.cols[Math.floor(r() * o.stars.cols.length)] ?? WHITE;
      const big = r() < 0.12;
      cv.set(x, y, col);
      if (big) {
        cv.set(x - 1, y, col);
        cv.set(x + 1, y, col);
        cv.set(x, y - 1, col);
        cv.set(x, y + 1, col);
        cv.set(x, y, WHITE);
      }
    }
  }
  // The game extends the top row upward, so the top rows stay one colour.
  for (let y = 0; y < 4; y++) for (let x = 0; x < w; x++) cv.set(x, y, o.bands[0]?.col ?? 0);
  return cv;
}

/* --------------------------------------------------------------- clouds */

export interface CloudTones {
  base: number;
  light: number;
  shadow: number;
  under: number;
}

/**
 * A chunky cloud: round puffs drawn back to front, each with its own light
 * crescent, then a flat bottom with an underside band.
 */
export function cloud(
  puffs: readonly [number, number, number][],
  w: number,
  h: number,
  t: CloudTones,
  underRows = 3
): Canvas {
  const cv = new Canvas(w, h);
  const flat = h - 1;
  const all = new Mask(w, h);
  for (const [x, y, r] of puffs) {
    const m = new Mask(w, h).circle(x, y, r);
    m.rect(0, flat + 1, w, h, false);
    all.union(m);
    paint(cv, m, { base: t.base, light: t.light, shadow: t.shadow }, {
      light: Math.max(2, Math.round(r * 0.3)),
      shadow: 2,
      top: false,
      bottom: false,
    });
  }
  // Flat underside band.
  all.each((x, y) => {
    if (y > flat - underRows) cv.set(x, y, t.shadow);
    if (y === flat) cv.set(x, y, t.under);
  });
  // Underside also darkens the last row of each step of the outline.
  all.each((x, y) => {
    if (!all.has(x, y + 1) && y < flat && y > flat - underRows - 4)
      cv.set(x, y, t.shadow);
  });
  return cv;
}

/** Three cloud shapes reused by every zone with its own tones. */
export function cloudSet(t: CloudTones): Canvas[] {
  return [
    cloud(
      [
        [18, 30, 13],
        [38, 20, 18],
        [62, 18, 16],
        [82, 27, 13],
        [100, 32, 9],
        [50, 32, 12],
      ],
      112,
      42,
      t,
      4
    ),
    cloud(
      [
        [14, 20, 10],
        [30, 13, 13],
        [48, 16, 11],
        [62, 22, 7],
      ],
      72,
      30,
      t
    ),
    cloud(
      [
        [9, 12, 7],
        [21, 8, 9],
        [33, 12, 6],
      ],
      42,
      19,
      t,
      2
    ),
  ];
}

/** A loose flock of four birds, wings in different phases. */
export function birds(col: number): Canvas {
  const cv = new Canvas(40, 18);
  const up = ['K...K', '.K.K.', '..K..'];
  const flat = ['.....', 'KK.KK', '..K..'];
  cv.patch(0, 6, up, { K: col });
  cv.patch(10, 0, flat, { K: col });
  cv.patch(20, 9, up, { K: col });
  cv.patch(31, 4, flat, { K: col });
  return cv;
}

/* ---------------------------------------------------------------- faces */

/** Tall eyes, 2 x 3, with a glint, the given gap between them. */
export function eyes(
  cv: Canvas,
  x: number,
  y: number,
  gap: number,
  dark: number,
  mode: 'open' | 'blink' | 'happy' | 'sleepy' = 'open'
): void {
  for (const ex of [x, x + 2 + gap]) {
    if (mode === 'open') {
      cv.patch(ex, y, ['KW', 'KK', 'KK'], { K: dark, W: WHITE });
    } else if (mode === 'blink' || mode === 'sleepy') {
      cv.patch(ex, y + 2, ['KK'], { K: dark });
    } else {
      cv.patch(ex - 1, y, ['.KK.', 'K..K'], { K: dark });
    }
  }
}

/** One pink blush pixel pair under the outer eye corners. */
export function blush(cv: Canvas, x: number, y: number, span: number): void {
  const p = c('red', 3);
  cv.set(x, y, p);
  cv.set(x + span, y, p);
}

/* ---------------------------------------------------------------- flags */

/**
 * A waving flag, frames of w x h. fill(x, y) gives the colour at flag pixel
 * (x, y) before the wave; the wave shifts columns up and down and grows with
 * the distance from the pole on the left.
 */
export function flagFrames(
  w: number,
  h: number,
  frames: number,
  fill: (x: number, y: number) => number,
  shape: (x: number, y: number) => boolean,
  amp = 2
): Canvas[] {
  const out: Canvas[] = [];
  for (let f = 0; f < frames; f++) {
    const cv = new Canvas(w, h + amp * 2 + 2);
    for (let x = 0; x < w; x++) {
      const k = x / w;
      const off = Math.round(
        Math.sin((x / w) * Math.PI * 1.5 - (f / frames) * Math.PI * 2) * amp * k
      );
      for (let y = 0; y < h; y++) {
        if (!shape(x, y)) continue;
        // Faces of the cloth that tilt away from the light are darker.
        cv.set(x, y + amp + 1 + off, fill(x, y));
      }
    }
    // Shade the down-slope of each wave with the step-down tone.
    out.push(cv);
  }
  return out;
}

/* ---------------------------------------------------------------- trees */

export interface TreeTones {
  canopy: Tones;
  trunk?: Tones;
}

/**
 * A big round tree: 3 to 5 overlapping circles drawn back to front, each with
 * light top-left and shadow bottom-right; a short trunk darker at its base.
 */
export function roundTree(
  cv: Canvas,
  x: number,
  base: number,
  size: number,
  t: TreeTones,
  seed: number,
  outlined: boolean
): void {
  const r = rng(seed);
  const trunkH = Math.round(size * 0.45);
  const trunkW = Math.max(3, Math.round(size * 0.18));
  if (t.trunk) {
    const m = new Mask(cv.w, cv.h, cv.wrapX).rect(
      x - Math.floor(trunkW / 2),
      base - trunkH - 4,
      trunkW,
      trunkH + 4
    );
    // Root flare.
    m.rect(x - Math.floor(trunkW / 2) - 1, base - 2, trunkW + 2, 2);
    paint(cv, m, t.trunk, { light: 1, shadow: 1, top: false, right: true });
  }
  const cy = base - trunkH - size * 0.55;
  const blobs: [number, number, number][] = [
    [x - size * 0.42, cy + size * 0.12, size * 0.42],
    [x + size * 0.4, cy + size * 0.1, size * 0.45],
    [x - size * 0.05, cy - size * 0.28, size * 0.55],
    [x + size * 0.1, cy + size * 0.18, size * 0.55],
  ];
  if (size > 10) blobs.splice(2, 0, [x - size * 0.2 + r() * 2, cy - size * 0.05, size * 0.5]);
  for (const [bx, by, br] of blobs) {
    const m = new Mask(cv.w, cv.h, cv.wrapX).circle(bx, by, br);
    const tones = t.canopy;
    const clean: Tones = { base: tones.base };
    if (tones.light !== undefined) clean.light = tones.light;
    if (tones.shadow !== undefined) clean.shadow = tones.shadow;
    if (tones.hi !== undefined) clean.hi = tones.hi;
    if (outlined && t.canopy.outline !== undefined) clean.outline = t.canopy.outline;
    paint(cv, m, clean, {
      light: Math.max(1, Math.round(br * 0.25)),
      shadow: Math.max(1, Math.round(br * 0.3)),
      top: false,
    });
  }
}

/** A pointed conifer of stacked triangles. */
export function pine(
  cv: Canvas,
  x: number,
  base: number,
  h: number,
  t: Tones,
  snow?: number
): void {
  const tiers = 3;
  const w = h * 0.55;
  for (let i = 0; i < tiers; i++) {
    const top = base - h + (i * h) / (tiers + 0.6);
    const bot = top + h * 0.48;
    const hw = (w / 2) * (0.6 + (i / tiers) * 0.6);
    const m = new Mask(cv.w, cv.h, cv.wrapX).poly([
      [x, top],
      [x + hw, bot],
      [x - hw, bot],
    ]);
    paint(cv, m, t, { light: 1, shadow: 2, right: true, top: false });
    if (snow !== undefined) {
      for (let k = 0; k < 2; k++) cv.set(x - k, Math.floor(top + 1 + k), snow);
    }
  }
}

/* ------------------------------------------------------------ mountains */

export interface PeakTones {
  lit: number;
  dark: number;
  snow?: number;
  snowDark?: number;
}

/**
 * Mountain range: triangle peaks, left face lit, right face in shadow, snow
 * caps with a zigzag lower edge. Peaks: [x, height, half-width].
 */
export function mountains(
  cv: Canvas,
  baseY: number,
  peaks: readonly [number, number, number][],
  t: PeakTones,
  snowFrac = 0.28
): void {
  for (const [px, ph, hw] of peaks) {
    const top = baseY - ph;
    const m = new Mask(cv.w, cv.h, cv.wrapX).poly([
      [px, top],
      [px + hw, baseY + 2],
      [px - hw, baseY + 2],
    ]);
    m.each((x, y) => {
      // The ridge line from the summit wanders a little, so faces are not ruler-split.
      const ridge = px + Math.round(((y - top) / ph) * hw * 0.18);
      const lit = x < ridge;
      let col = lit ? t.lit : t.dark;
      const depth = (y - top) / ph;
      const zig = ((x * 7) % 5) / 5 - 0.5;
      if (t.snow !== undefined && depth < snowFrac + zig * 0.08)
        col = lit ? t.snow : (t.snowDark ?? t.lit);
      cv.set(x, y, col);
    });
    // Two foothills at the base give the face a second facet each.
    for (const side of [-1, 1]) {
      const fh = ph * 0.42;
      const fx = px + side * hw * 0.5;
      const ftop = baseY - fh;
      const fm = new Mask(cv.w, cv.h, cv.wrapX).poly([
        [fx, ftop],
        [fx + hw * 0.55, baseY + 2],
        [fx - hw * 0.55, baseY + 2],
      ]);
      fm.each((x, y) => {
        const ridge = fx + Math.round(((y - ftop) / fh) * hw * 0.1);
        cv.set(x, y, x < ridge ? t.lit : t.dark);
      });
    }
  }
}

/* --------------------------------------------------------------- ground */

export interface Decor {
  rows: readonly string[];
  legend: Record<string, number>;
  /** Add a coloured outline around the item. */
  outline?: boolean;
  weight?: number;
}

/** Draws a decor item with its bottom row on row y, outlined. */
export function placeDecor(cv: Canvas, d: Decor, x: number, yBottom: number): void {
  const h = d.rows.length;
  const w = d.rows[0]?.length ?? 0;
  const t = new Canvas(w + 2, h + 2);
  t.patch(1, 1, d.rows, d.legend);
  if (d.outline ?? true) t.outline(outlineOf);
  for (let y = 0; y < t.h; y++)
    for (let xx = 0; xx < t.w; xx++) {
      const v = t.get(xx, y);
      if (v >= 0) cv.set(x - 1 + xx, yBottom - h + y, v);
    }
}

export interface SoilBand {
  /** First row of the band. */
  y: number;
  col: number;
  /** Colour of short 2-3 px marks in small clusters. */
  speck?: number;
  amp?: number;
}

export interface GroundOpts {
  w: number;
  h: number;
  top: number;
  seed: number;
  /** Surface material: outline is the top edge line. */
  surface: { outline: number; light: number; base: number; shadow: number };
  /** Rows of surface under the walking line. */
  depth: number;
  /** Rounded drips of the surface into the soil. */
  drips?: boolean;
  /** Short blade marks inside the surface band. */
  blades?: boolean;
  soil: SoilBand[];
  /** A stratum of chunky stones at a row. */
  rocks?: { y: number; tones: Tones; every?: number };
  /** Loose pebbles. */
  pebble?: Tones;
  pebbles?: number;
  /** Roots hanging from the surface. */
  roots?: { col: number; light: number; count: number };
  /** Items on top of the edge, placed in clusters by a seeded generator. */
  top_decor: Decor[];
  decorCount: number;
  /** Tiny 1-2 px blades along the top edge, every few px. */
  fringe?: number[];
  /** Buried things: each placed once per tile. */
  buried: { d: Decor; x: number; y: number }[];
  /** Flat last rows, so the game can extend the strip downward. */
  flatRows?: number;
  /** Extra pass for the surface (planks, cobbles) before the decor. */
  surfaceDetail?: (cv: Canvas) => void;
  /** Extra pass for the soil (code-drawn buried things) before the surface. */
  soilDetail?: (cv: Canvas) => void;
  /**
   * Draws soilDetail. The shared pass was cut to keep the old zones' soil quiet; zones made after
   * that (Ember, Beyond) opt in so their soil texture shows.
   */
  ownSoil?: boolean;
}

/** A ground strip that tiles horizontally. */
export function ground(o: GroundOpts): Canvas {
  const cv = new Canvas(o.w, o.h, true);
  const r = rng(o.seed);
  const flat = o.flatRows ?? 16;
  const lipY = o.top + o.depth;
  // Waves and counts are authored for a 512 px tile; wider tiles keep the same density.
  const kw = Math.max(1, Math.round(o.w / 512));
  // Soil bands with wavy, dithered boundaries.
  const ph = o.soil.map(() => r());
  for (let x = 0; x < o.w; x++) {
    const edges = o.soil.map((b, i) =>
      i === 0
        ? 0
        : Math.min(
            o.h - flat,
            b.y +
              wave(x, o.w, [
                [4 * kw, (b.amp ?? 3) * 0.7, ph[i] ?? 0],
                [11 * kw, (b.amp ?? 3) * 0.3, (ph[i] ?? 0) * 2],
              ])
          )
    );
    for (let y = o.top; y < o.h; y++) {
      let bi = 0;
      for (let i = 1; i < edges.length; i++) if (y >= (edges[i] ?? 0)) bi = i;
      let col = o.soil[bi]?.col ?? 0;
      const next = edges[bi + 1];
      if (next !== undefined && next - y <= 2 && bayer(x, y) < (next - y <= 1 ? 6 : 2))
        col = o.soil[bi + 1]?.col ?? col;
      cv.set(x, y, col);
    }
  }
  // Specks: short dashes in clusters of 2 to 4, never noise.
  o.soil.forEach((b, bi) => {
    if (b.speck === undefined) return;
    const next = o.soil[bi + 1]?.y ?? o.h - flat;
    const y0 = Math.max(b.y, lipY + 4);
    // Few specks: the soil is a calm surface behind the HUD.
    const n = Math.round((o.w * Math.max(0, next - y0)) / 14000);
    for (let k = 0; k < n; k++) {
      const x = Math.floor(r() * o.w);
      const y = Math.floor(y0 + 3 + r() * Math.max(1, next - y0 - 8));
      const m = 2 + Math.floor(r() * 3);
      for (let j = 0; j < m; j++) {
        const xx = x + Math.floor(r() * 9) - 4;
        const yy = y + Math.floor(r() * 5) - 2;
        if (yy >= o.h - flat - 1) continue;
        const len = 2 + Math.floor(r() * 2);
        for (let i = 0; i < len; i++) cv.set(xx + i, yy, b.speck);
      }
    }
  });
  // A stratum of chunky stones.
  if (o.rocks) {
    const every = (o.rocks.every ?? 11) * 5;
    let x = 0;
    while (x < o.w - 4) {
      const rx = 3 + Math.floor(r() * 4);
      const ry = 2 + Math.floor(r() * 2.5);
      const y = o.rocks.y + Math.round(wave(x, o.w, [[3 * kw, 3, 0.4]])) + Math.floor(r() * 4) - 2;
      const m = new Mask(o.w, o.h, true).ellipse(x + rx, y, rx + 0.5, ry + 0.5);
      paint(cv, m, o.rocks.tones, { light: 1, shadow: 1 });
      x += rx * 2 + Math.floor(r() * every);
    }
  }
  if (o.pebble) {
    for (let k = 0; k < Math.round((o.pebbles ?? 0) * 0.2 * kw); k++) {
      const x = Math.floor(r() * o.w);
      const y = Math.floor(lipY + 10 + r() * (o.h - flat - lipY - 18));
      const rx = 2.5 + Math.floor(r() * 2);
      const m = new Mask(o.w, o.h, true).ellipse(x, y, rx + 0.5, rx * 0.7 + 0.5);
      paint(cv, m, o.pebble, { light: 1, shadow: 1 });
    }
  }
  // At most two buried things per 512 px tile: about one small detail per 150 px with the specks.
  for (const b of o.buried.slice(0, 2)) placeDecor(cv, b.d, b.x, b.y);
  // The per-zone soil details (moles, chests, fossils) are left out: the soil stays quiet.
  // Only zones that opt in (ownSoil) draw their soil pass.
  if (o.ownSoil === true) o.soilDetail?.(cv);
  // Roots: thin wiggly lines from under the turf, with a light side.
  if (o.roots) {
    for (let k = 0; k < Math.round(o.roots.count * 0.3 * kw); k++) {
      let x = Math.floor(r() * o.w);
      const len = 6 + Math.floor(r() * 12);
      let dir = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < len; i++) {
        const y = lipY + 1 + i;
        cv.set(x, y, o.roots.col);
        if (i < len / 2) cv.set(x - 1, y, o.roots.light);
        if (i % 4 === 3) x += dir;
        if (i === Math.floor(len / 2) && r() < 0.6) {
          // A short side branch.
          for (let j = 1; j < 4; j++) cv.set(x + j * dir, y + j, o.roots.col);
          dir = -dir;
        }
      }
    }
  }
  // Surface band: edge line, light row, base, shadow lip, outline under the lip.
  const s = o.surface;
  const lipAt = (x: number): number =>
    lipY + Math.round(wave(x, o.w, [[16 * kw, 1.5, 0.2], [37 * kw, 1, 0.7]]));
  for (let x = 0; x < o.w; x++) {
    const lip = lipAt(x);
    for (let y = o.top; y <= lip; y++) {
      let col = s.base;
      if (y === o.top) col = s.outline;
      else if (y === o.top + 1) col = s.light;
      else if (y >= lip - 1) col = s.shadow;
      cv.set(x, y, col);
    }
    cv.set(x, lip + 1, s.outline);
  }
  if (o.drips ?? true) {
    let x = Math.floor(r() * 10);
    while (x < o.w - 8) {
      const dw = 4 + Math.floor(r() * 7);
      const dh = 2 + Math.floor(r() * 3);
      const m = new Mask(o.w, o.h, true).ellipse(x + dw / 2, lipY, dw / 2, dh + 1);
      m.rect(0, 0, o.w, lipY - 1, false);
      m.each((px, py) => cv.set(px, py, s.shadow));
      m.each((px, py) => {
        if (!m.has(px, py + 1)) cv.set(px, py + 1, s.outline);
      });
      x += dw + 12 + Math.floor(r() * 22);
    }
  }
  // Blade marks inside the turf: pairs of 1x2 dashes, light near the top.
  if (o.blades ?? true) {
    let x = Math.floor(r() * 6);
    while (x < o.w) {
      const y = o.top + 3 + Math.floor(r() * Math.max(1, o.depth - 6));
      const col = y < o.top + o.depth / 2 ? s.light : s.shadow;
      cv.set(x, y, col);
      cv.set(x, y + 1, col);
      cv.set(x + 2, y + 1, col);
      cv.set(x + 2, y + 2, col);
      x += 7 + Math.floor(r() * 12);
    }
  }
  o.surfaceDetail?.(cv);
  // Fringe: tiny blades on the top edge.
  if (o.fringe) {
    let x = 0;
    while (x < o.w) {
      const tall = r() < 0.4;
      cv.set(x, o.top - 1, o.fringe[0] ?? s.base);
      if (tall) {
        cv.set(x, o.top - 2, o.fringe[1] ?? s.light);
        cv.set(x + 1, o.top - 1, o.fringe[0] ?? s.base);
      }
      // Outline the blade on its right side so it reads against the sky.
      cv.set(x + (tall ? 2 : 1), o.top - 1, s.outline);
      cv.set(x, o.top - (tall ? 3 : 2), s.outline);
      if (tall) cv.set(x + 1, o.top - 2, s.outline);
      x += 3 + Math.floor(r() * 5);
    }
  }
  // Top decor in clusters of 2 to 5, about 40% of the edge left free.
  const weights = o.top_decor.map((d) => d.weight ?? 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const pick = (): Decor => {
    let v = r() * total;
    for (let i = 0; i < o.top_decor.length; i++) {
      v -= weights[i] ?? 1;
      if (v <= 0) return o.top_decor[i] as Decor;
    }
    return o.top_decor[0] as Decor;
  };
  const clusters = Math.max(1, Math.round((o.decorCount * kw) / 7));
  const used: [number, number][] = [];
  for (let k = 0; k < clusters; k++) {
    const cx = Math.floor(((k + r() * 0.5) / clusters) * o.w);
    const n = 2 + Math.floor(r() * 4);
    let prev: Decor | undefined;
    for (let i = 0; i < n; i++) {
      let d = pick();
      if (d === prev) d = pick();
      prev = d;
      const dw = d.rows[0]?.length ?? 3;
      const x = cx + Math.floor((r() - 0.3) * 30);
      if (used.some(([u, uw]) => x < u + uw + 1 && u < x + dw + 1)) continue;
      used.push([x, dw]);
      placeDecor(cv, d, x, o.top);
    }
  }
  // Flat bottom rows.
  const last = o.soil[o.soil.length - 1]?.col ?? 0;
  for (let y = o.h - flat; y < o.h; y++) for (let x = 0; x < o.w; x++) cv.set(x, y, last);
  return cv;
}

/* ----------------------------------------------------------- decor kit */

/** Grass tufts. d dark, g base, l light; the outline is added. */
export function grassDecor(g: readonly number[]): Decor[] {
  const L = { d: g[1] ?? 0, g: g[2] ?? 0, l: g[3] ?? 0 };
  return [
    {
      rows: ['....l....', '..l.gl...', '..gldg.l.', 'l.gdgg.g.', 'gldgdgldg', 'ggdgggdgg'],
      legend: L,
      weight: 3,
    },
    { rows: ['...l...', '.l.g.l.', '.gdgdg.', 'lgdggdl', 'ggdgdgg'], legend: L, weight: 4 },
    { rows: ['.l.l.', 'lgdgl', 'gdggd'], legend: L, weight: 4 },
    { rows: ['l....l', 'g.l..g', 'gdg.lg', 'ggdgdg'], legend: L, weight: 3 },
  ];
}

/** A five-petal flower: p petal, P petal light, c centre. */
export function flowerDecor(g: readonly number[], petal: number, light: number, centre: number): Decor {
  return {
    rows: ['.Pp.', 'PcPp', '.pp.', '.g..', 'dg..', '.g..'],
    legend: { p: petal, P: light, c: centre, g: g[2] ?? 0, d: g[1] ?? 0 },
    weight: 2,
  };
}

/** A cluster of three small flowers on short stems. */
export function flowerBunch(g: readonly number[], petal: number, centre: number): Decor {
  return {
    rows: ['.p...p.', 'pcp.pcp', '.p.p.p.', '.gpcpg.', '.g.p.g.', 'dg.g.gd', 'ggdgdgg'],
    legend: { p: petal, c: centre, g: g[2] ?? 0, d: g[1] ?? 0 },
    weight: 2,
  };
}

/** A tall tulip. */
export function tulipDecor(g: readonly number[], petal: number, light: number): Decor {
  return {
    rows: ['p.p.p', 'PpPpp', 'PPppp', '.Ppp.', '..g..', 'g.g..', 'ggg.g', '.ggg.'],
    legend: { p: petal, P: light, g: g[2] ?? 0 },
    weight: 2,
  };
}

export function stoneDecor(): Decor {
  return {
    rows: ['.lls..', 'lssss2', 'ss2222'],
    legend: { l: c('stone', 3), s: c('stone', 2), '2': c('stone', 1) },
    weight: 1,
  };
}

export function mushroomDecor(cap: number, capLight: number): Decor {
  return {
    rows: ['.CCc.', 'CwCcc', 'cccc2', '.ss..', '.ss..'],
    legend: { C: capLight, c: cap, w: WHITE, '2': cap, s: c('ink', 3) },
    weight: 1,
  };
}
