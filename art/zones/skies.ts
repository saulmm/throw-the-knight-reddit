/**
 * The skies of the journey, escalating from a calm noon to an unreal night:
 * one sky picture per zone (opaque, 512 px wide, tiles horizontally, bottom
 * row on the ground line), the cloud sprites the game scatters over the
 * whole sky height, and one fixed sky object per zone (sun, planet).
 *
 * The game draws a fixed object centred at (0.6 W, 0.2 groundY), which is
 * high in the view. A low sun or planet is therefore drawn low inside a tall,
 * mostly empty canvas (lowered()), so it hangs near the horizon at rest and
 * sinks behind the far plane (the far strip is drawn in front of it).
 *
 * Escalation: camp small puffs and a small sun; fields cumulus towers and a
 * high sun; village big warm cumulus and a late sun; wood only light motes in
 * the canopy gaps; fen long pink mist streaks and a huge low sun; moor long
 * dark streaks lit orange from below and a red sun behind the peaks; coast a
 * black wall with a torn bright gap and storm scud; edge an aurora, a star
 * field, nebula wisps, and a ringed planet with two moons.
 */
import { Canvas, Mask, bayer, paint, rng, wave } from './canvas';
import { cloud, type CloudTones } from './common';
import { c, ramp, WHITE, CREAM } from './pal';

const S = ramp('sky');
const B = ramp('blue');
const G = ramp('grass');
const GO = ramp('gold');
const F = ramp('fire');
const R = ramp('red');
const P = ramp('purple');
const SK = ramp('skin');
const ST = ramp('stone');
const INK = ramp('ink');
const EM = ramp('ember');
const ASH = ramp('ash');
const CV = ramp('cave');
const TE = ramp('teal');
const GM = ramp('gem');

/* ------------------------------------------------------------ sky picture */

export interface SkyBand {
  col: number;
  /** Height of the band's lower edge above the horizon, px. The first band starts at 0. */
  from: number;
}

export interface SkySpec {
  h: number;
  /** Bands from the horizon up. */
  bands: SkyBand[];
  seed: number;
  /** Wave amplitude of band edges. */
  amp?: number;
}

/** A banded sky with soft wavy, dithered edges; rows counted from the bottom. Tiles at 512. */
export function skyPicture(o: SkySpec): Canvas {
  const w = 512;
  const cv = new Canvas(w, o.h, true);
  const r = rng(o.seed);
  const ph = o.bands.map(() => r());
  const amp = o.amp ?? 4;
  for (let x = 0; x < w; x++) {
    const edges = o.bands.map((b, i) => (i === 0 ? -1 : b.from + wave(x, w, [[2, amp * 0.6, ph[i] ?? 0], [5, amp * 0.4, (ph[i] ?? 0) * 3]])));
    for (let y = 0; y < o.h; y++) {
      const hgt = o.h - 1 - y;
      let bi = 0;
      for (let i = 1; i < edges.length; i++) if (hgt >= (edges[i] ?? 0)) bi = i;
      let col = o.bands[bi]?.col ?? 0;
      const next = edges[bi + 1];
      if (next !== undefined) {
        const d = next - hgt;
        const lvl = d <= 1 ? 8 : d <= 2 ? 4 : d <= 3 ? 2 : 0;
        if (bayer(x, y) < lvl) col = o.bands[bi + 1]?.col ?? col;
      }
      cv.set(x, y, col);
    }
  }
  return cv;
}

/** Keeps the top 4 rows one flat colour: the game extends the top row upward. */
export function capTop(cv: Canvas): Canvas {
  const col = cv.get(0, 0);
  for (let y = 0; y < 4; y++) for (let x = 0; x < cv.w; x++) cv.set(x, y, col);
  return cv;
}

/** Long flat streak clouds across a sky picture: [height above horizon, length, thickness, body, lit underside]. */
export function streaks(cv: Canvas, seed: number, rows: readonly [number, number, number, number, number][]): void {
  const r = rng(seed);
  for (const [hgt, len, th, body, lit] of rows) {
    const x0 = Math.floor(r() * cv.w);
    const y0 = cv.h - 1 - hgt;
    for (let i = 0; i < len; i++) {
      // A lens: thick in the middle, thin at both ends.
      const t = i / len;
      const half = Math.round(th * Math.sin(t * Math.PI) ** 0.6);
      if (half < 1) continue;
      for (let k = 0; k < half; k++) cv.set(x0 + i, y0 - k, body);
      if (half >= 2) cv.set(x0 + i, y0 + 1, lit);
    }
  }
}

/** Stars: single pixels, a few plus-shaped. */
/** Sparse spores in a band of the sky (heights lo..hi over the bottom): single soft dots, a few with a glow cross. */
export function spores(cv: Canvas, seed: number, lo: number, hi: number, n: number, cols: number[]): void {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    const x = Math.floor(r() * cv.w);
    const y = cv.h - 1 - Math.floor(lo + r() * (hi - lo));
    const col = cols[Math.floor(r() * cols.length)] ?? WHITE;
    cv.set(x, y, col);
    if (r() < 0.25) {
      cv.set(x - 1, y, col);
      cv.set(x + 1, y, col);
      cv.set(x, y - 1, col);
      cv.set(x, y + 1, col);
    }
  }
}

function stars(cv: Canvas, seed: number, n: number, minH: number, cols: number[]): void {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    const x = Math.floor(r() * cv.w);
    const y = Math.floor(r() * (cv.h - minH - 6)) + 5;
    const col = cols[Math.floor(r() * cols.length)] ?? WHITE;
    cv.set(x, y, col);
    if (r() < 0.08) {
      cv.set(x - 1, y, col);
      cv.set(x + 1, y, col);
      cv.set(x, y - 1, col);
      cv.set(x, y + 1, col);
      cv.set(x, y, WHITE);
    }
  }
}

/* ------------------------------------------------------------ sky objects */

/** A faceless sun: a disc in two tones with short chunky rays. */
function sunDisc(r: number, rays: number, disc: [number, number, number], ray: number): Canvas {
  const s = Math.ceil(r + rays + 3) * 2;
  const cv = new Canvas(s, s);
  const cx = s / 2;
  if (rays > 0)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      const m = new Mask(s, s).poly([
        [cx + Math.cos(a - 0.14) * (r + 2), cx + Math.sin(a - 0.14) * (r + 2)],
        [cx + Math.cos(a) * (r + rays), cx + Math.sin(a) * (r + rays)],
        [cx + Math.cos(a + 0.14) * (r + 2), cx + Math.sin(a + 0.14) * (r + 2)],
      ]);
      cv.mask(m, ray);
    }
  const m = new Mask(s, s).circle(cx, cx, r);
  paint(cv, m, { base: disc[0], light: disc[1], shadow: disc[2] }, { light: Math.max(1, Math.round(r * 0.25)), shadow: Math.max(1, Math.round(r * 0.2)) });
  return cv;
}

/** The content drawn `drop` px below the canvas centre, in a taller transparent canvas. */
export function lowered(cv: Canvas, drop: number): Canvas {
  const out = new Canvas(cv.w, cv.h + drop * 2);
  out.blit(cv, 0, drop * 2);
  return out;
}

/** The huge low fen sun: banded from pale gold to deep orange, cut by sky-coloured bars in its lower half. */
function hugeSun(): Canvas {
  const r = 58;
  const s = r * 2 + 2;
  const cv = new Canvas(s, s);
  const cx = s / 2;
  const tones = [F[3], GO[3], GO[2], F[2], F[1]];
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cx;
      if (dx * dx + dy * dy > r * r) continue;
      const t = (dy + r) / (2 * r);
      // The bars: gaps that thicken toward the bottom.
      if (t > 0.55) {
        const k = (t - 0.55) / 0.45;
        const period = 9;
        const gap = 1 + Math.floor(k * 4);
        if ((y - Math.round(cx + r * 0.1)) % period < gap) continue;
      }
      const bi = Math.min(tones.length - 1, Math.floor(t * tones.length));
      cv.set(x, y, tones[bi] ?? F[2]);
    }
  return cv;
}

/** A dim red sun behind the moor's peaks, crossed by two dark streaks. */
function redSun(): Canvas {
  const r = 34;
  const s = r * 2 + 2;
  const cv = new Canvas(s, s);
  const m = new Mask(s, s).circle(s / 2, s / 2, r);
  paint(cv, m, { base: R[3], light: SK[3], shadow: SK[1] }, { light: 4, shadow: 5 });
  for (const [y, x0, x1] of [
    [Math.round(s * 0.42), 0, s - 10],
    [Math.round(s * 0.62), 8, s],
  ] as const)
    for (let x = x0; x < x1; x++) {
      if (cv.get(x, y) >= 0) cv.set(x, y, P[3]);
      if (cv.get(x, y + 1) >= 0) cv.set(x, y + 1, P[3]);
    }
  return cv;
}

/**
 * A ringed planet and two moons, faceless, `f` times the size of the first
 * drawing (236 x 132). `pale` lifts every tone one step toward the sky, so the
 * planet stays a far, calm shape behind the play plane.
 */
function planetAndMoons(f = 1, pale = false): Canvas {
  const w = Math.round(236 * f);
  const h = Math.round(132 * f);
  const cv = new Canvas(w, h);
  const px = 148 * f;
  const py = 66 * f;
  const pr = 46 * f;
  const t = (a: number, b: number): number => (pale ? b : a);
  const ring = (front: boolean): void => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - px) / (86 * f);
        const dy = (y + 0.5 - py) / (16 * f);
        const tilt = dx * 0.28;
        const ey = dy - tilt * 4.4;
        const d = dx * dx + ey * ey;
        if (d > 1 || d < 0.52) continue;
        const behind = ey < 0;
        if (front === behind) continue;
        cv.set(x, y, d > 0.8 ? P[3] : d > 0.66 ? t(GO[3], SK[3]) : t(SK[3], WHITE));
      }
  };
  ring(false);
  const body = new Mask(w, h).circle(px, py, pr);
  paint(cv, body, { base: t(P[2], P[3]), light: t(SK[2], SK[3]), shadow: t(P[1], P[2]) }, { light: Math.max(2, Math.round(7 * f)), shadow: Math.max(2, Math.round(9 * f)) });
  // Two broad bands across the planet.
  body.each((x, y) => {
    const v = (y - py + (x - px) * 0.28) / f;
    const shadow = cv.get(x, y) === t(P[1], P[2]);
    if (v > -8 && v < -1) cv.set(x, y, shadow ? t(P[0], P[1]) : t(R[3], SK[2]));
    if (v > 12 && v < 18) cv.set(x, y, shadow ? t(P[0], P[1]) : t(P[1], P[2]));
  });
  ring(true);
  const moon = (mx: number, my: number, mr: number, tones: [number, number, number]): void => {
    const m = new Mask(w, h).circle(mx * f, my * f, mr * f);
    paint(cv, m, { base: tones[0], light: tones[1], shadow: tones[2] }, { light: Math.max(1, Math.round(mr * f * 0.3)), shadow: Math.max(1, Math.round(mr * f * 0.35)) });
  };
  moon(40, 30, 15, [S[2], S[3], B[2]]);
  moon(72, 86, 8, [ST[3], WHITE, ST[2]]);
  return cv;
}

/* ----------------------------------------------------------------- clouds */

const WHITE_T: CloudTones = { base: S[3], light: WHITE, shadow: S[2], under: S[1] };

/** A tall cumulus tower: puffs stacked up from a flat base. */
function tower(w: number, h: number, t: CloudTones, seed: number): Canvas {
  const r = rng(seed);
  const puffs: [number, number, number][] = [];
  const cx = w / 2;
  for (let y = h - 8; y > 10; y -= 9) {
    const k = (y - 10) / (h - 18);
    const half = (w / 2 - 6) * (0.45 + 0.55 * k);
    puffs.push([cx - half * 0.55 + (r() - 0.5) * 4, y, 6 + half * 0.35]);
    puffs.push([cx + half * 0.55 + (r() - 0.5) * 4, y + 2, 6 + half * 0.33]);
  }
  puffs.push([cx, 14, Math.min(12, w * 0.2)]);
  return cloud(puffs, w, h, t, 4);
}

/** A flat lens of mist or streak cloud: body, lit underside. */
function lens(w: number, h: number, body: number, under: number, top?: number): Canvas {
  const cv = new Canvas(w, h);
  for (let x = 0; x < w; x++) {
    const t = (x + 0.5) / w;
    const th = Math.max(1, Math.round((h - 1) * Math.sin(t * Math.PI) ** 0.7));
    // The top edge steps up a little toward the left third (wind-drawn).
    const lean = Math.round(Math.sin(t * Math.PI * 2) * 0.6);
    for (let k = 0; k < th; k++) cv.set(x, h - 2 - k - Math.max(0, lean), body);
    if (th >= 2) cv.set(x, h - 1 - Math.max(0, lean), under);
    if (top !== undefined && th > 2) cv.set(x, h - 1 - th - Math.max(0, lean), top);
  }
  return cv;
}

/** Ragged storm scud: overlapping flat-bottomed blobs, dark belly, paler top. */
function scud(w: number, h: number, seed: number): Canvas {
  const r = rng(seed);
  const puffs: [number, number, number][] = [];
  for (let x = 10; x < w - 8; x += 9 + Math.floor(r() * 8)) puffs.push([x, h - 6 - r() * (h * 0.35), 7 + r() * (h * 0.32)]);
  return cloud(puffs, w, h, { base: ST[1], light: ST[2], shadow: ST[0], under: INK[1] }, 5);
}

/** A nebula wisp: two soft tones with a dithered rim. */
function nebula(w: number, h: number, seed: number, a: number, b: number): Canvas {
  const cv = new Canvas(w, h);
  const r = rng(seed);
  const ph = r() * 6;
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      const u = (x + 0.5) / w;
      const centre = h / 2 + Math.sin(u * Math.PI * 1.6 + ph) * h * 0.18;
      const half = h * 0.42 * Math.sin(u * Math.PI) ** 0.8;
      const d = Math.abs(y + 0.5 - centre) / Math.max(0.5, half);
      if (d > 1) continue;
      if (d > 0.75 && bayer(x, y) < 8) continue;
      cv.set(x, y, d < 0.4 ? b : a);
    }
  return cv;
}

/** A pinch of light motes for the wood's canopy gaps. */
function motes(): Canvas {
  const cv = new Canvas(28, 22);
  for (const [x, y, col] of [
    [3, 4, GO[3]],
    [11, 2, G[3]],
    [19, 7, GO[3]],
    [6, 13, CREAM],
    [15, 15, G[3]],
    [24, 18, GO[3]],
  ] as const) {
    cv.set(x, y, col);
    cv.set(x + 1, y, col);
    cv.set(x, y + 1, col);
    cv.set(x + 1, y + 1, col);
  }
  return cv;
}

/** A small star cluster sprite (the edge). */
function starPinch(): Canvas {
  const cv = new Canvas(40, 30);
  const r = rng(808);
  for (let k = 0; k < 9; k++) cv.set(Math.floor(r() * 40), Math.floor(r() * 30), [WHITE, CREAM, S[3], P[3]][k % 4] ?? WHITE);
  cv.patch(18, 12, ['.w.', 'wWw', '.w.'], { w: S[3], W: WHITE });
  return cv;
}

/** A small floating island drifting high in the edge's sky. */
function driftIsland(): Canvas {
  const cv = new Canvas(40, 30);
  const rock = new Mask(40, 30).poly([
    [2, 9],
    [38, 9],
    [26, 22],
    [20, 29],
    [14, 21],
  ]);
  paint(cv, rock, { base: P[1], light: P[2], shadow: P[0] }, { light: 1, shadow: 3, right: true });
  const top = new Mask(40, 30).ellipse(20, 8, 18, 3.5);
  paint(cv, top, { base: G[2], light: G[3], shadow: G[1] }, { light: 1, shadow: 1 });
  for (let y = 22; y < 30; y++) if (y % 3 !== 0) cv.set(29, y - 10, S[3]);
  return cv;
}

/** A tiny bird flock in a single colour. */
function birds(col: number): Canvas {
  const cv = new Canvas(30, 12);
  cv.patch(0, 4, ['K...K', '.K.K.', '..K..'], { K: col });
  cv.patch(12, 0, ['KK.KK', '..K..'], { K: col });
  cv.patch(22, 6, ['K...K', '.K.K.', '..K..'], { K: col });
  return cv;
}

/* ------------------------------------------------------------- per zone */

export interface SkySet {
  sky: Canvas;
  /** Fixed sky object (parallax 0, speed 0), or none. */
  object?: Canvas;
  clouds: { name: string; cv: Canvas; count: number; parallax: number; speed: number }[];
  /** Suggested colour for the game's bands above the sky picture (instead of SKY_DEEP). */
  high: number;
}

export function campSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 512,
      seed: 3,
      bands: [
        { col: S[3], from: 0 },
        { col: S[2], from: 60 },
        { col: S[1], from: 230 },
      ],
    })
  );
  // A few pale wisps, so no wide band of the sky is one flat colour.
  streaks(sky, 33, [[80, 92, 2, S[3], S[3]], [108, 105, 2, S[3], S[3]], [136, 127, 2, S[3], S[3]], [164, 63, 2, S[3], S[3]], [192, 119, 2, S[3], S[3]], [220, 91, 2, S[3], S[3]], [248, 66, 2, S[3], S[3]], [276, 80, 2, S[3], S[3]], [304, 74, 2, S[3], S[3]], [332, 107, 2, S[3], S[3]], [360, 120, 2, S[3], S[3]], [388, 91, 2, S[3], S[3]], [416, 108, 2, S[3], S[3]], [444, 129, 2, S[3], S[3]]]);
  return {
    sky,
    high: B[2],
    object: sunDisc(9, 6, [GO[2], GO[3], GO[1]], GO[3]),
    clouds: [
      { name: 'cloud-big', cv: cloud([[12, 14, 9], [26, 10, 11], [40, 14, 8]], 52, 22, WHITE_T, 3), count: 3, parallax: 0.06, speed: 2 },
      { name: 'cloud-mid', cv: cloud([[10, 10, 7], [21, 8, 8], [31, 11, 6]], 40, 17, WHITE_T, 2), count: 4, parallax: 0.1, speed: 3 },
      { name: 'cloud-small', cv: cloud([[8, 8, 6], [17, 7, 6]], 26, 13, WHITE_T, 2), count: 5, parallax: 0.14, speed: 4 },
      { name: 'birds', cv: birds(B[1]), count: 2, parallax: 0.3, speed: 9 },
    ],
  };
}

export function fieldsSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 512,
      seed: 13,
      bands: [
        { col: GO[3], from: 0 },
        { col: S[3], from: 26 },
        { col: S[2], from: 100 },
        { col: S[1], from: 260 },
      ],
      amp: 5,
    })
  );
  const t: CloudTones = { base: WHITE, light: CREAM, shadow: S[3], under: S[2] };
  // A few pale wisps, so no wide band of the sky is one flat colour.
  streaks(sky, 133, [[140, 60, 2, S[3], WHITE], [240, 90, 2, S[3], S[3]], [330, 50, 2, S[2], S[2]], [420, 80, 2, S[2], S[2]]]);
  return {
    sky,
    high: B[2],
    object: sunDisc(14, 9, [GO[2], GO[3], GO[1]], GO[3]),
    clouds: [
      { name: 'cloud-big', cv: tower(64, 78, t, 21), count: 3, parallax: 0.06, speed: 2 },
      { name: 'cloud-mid', cv: tower(52, 50, t, 22), count: 4, parallax: 0.1, speed: 3 },
      { name: 'cloud-small', cv: cloud([[10, 12, 8], [24, 9, 10], [38, 13, 7]], 48, 20, t, 3), count: 5, parallax: 0.14, speed: 5 },
      { name: 'birds', cv: birds(B[1]), count: 3, parallax: 0.3, speed: 10 },
    ],
  };
}

export function villageSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 512,
      seed: 23,
      bands: [
        { col: SK[2], from: 0 },
        { col: SK[3], from: 22 },
        { col: S[3], from: 70 },
        { col: S[2], from: 150 },
        { col: S[1], from: 290 },
      ],
      amp: 6,
    })
  );
  const t: CloudTones = { base: CREAM, light: WHITE, shadow: SK[3], under: SK[2] };
  // A few pale wisps, so no wide band of the sky is one flat colour.
  streaks(sky, 233, [[110, 70, 2, CREAM, SK[3]], [200, 90, 2, S[3], WHITE], [320, 60, 2, S[2], S[3]], [430, 100, 2, S[2], S[2]]]);
  return {
    sky,
    high: B[2],
    object: lowered(sunDisc(16, 8, [GO[2], GO[3], F[2]], GO[3]), 36),
    clouds: [
      {
        name: 'cloud-big',
        cv: cloud([[16, 34, 13], [36, 24, 18], [58, 16, 20], [80, 22, 17], [98, 32, 12], [48, 36, 14]], 112, 48, t, 5),
        count: 3,
        parallax: 0.06,
        speed: 2,
      },
      { name: 'cloud-mid', cv: tower(58, 56, t, 31), count: 4, parallax: 0.1, speed: 3 },
      { name: 'cloud-small', cv: cloud([[12, 14, 9], [28, 10, 12], [44, 15, 8]], 56, 22, t, 3), count: 5, parallax: 0.14, speed: 5 },
      { name: 'birds', cv: birds(c('wood', 1)), count: 3, parallax: 0.3, speed: 10 },
    ],
  };
}

export function woodSky(): SkySet {
  // A pale mint-to-blue sky with green only at the horizon; the leaf tint is on the clouds (world.ts SKY_TINT).
  const sky = capTop(
    skyPicture({
      h: 512,
      seed: 33,
      bands: [
        // Fresh and pale: a thin leaf-green glow just over the horizon, then pale mint-white into sky blue.
        // The bottom row stays pale, so the haze and the far planes take a pale, not a khaki, tone.
        { col: S[3], from: 0 },
        { col: G[3], from: 3 },
        { col: S[3], from: 24 },
        { col: S[2], from: 110 },
        { col: S[1], from: 250 },
      ],
      amp: 6,
    })
  );
  const t: CloudTones = { base: CREAM, light: WHITE, shadow: S[3], under: S[2] };
  return {
    sky,
    high: S[1],
    clouds: [
      { name: 'cloud-motes', cv: motes(), count: 6, parallax: 0.1, speed: 2 },
      { name: 'cloud-small', cv: cloud([[8, 8, 6], [17, 7, 6]], 26, 13, t, 2), count: 3, parallax: 0.14, speed: 3 },
      { name: 'birds', cv: birds(c('wood', 0)), count: 2, parallax: 0.3, speed: 10 },
    ],
  };
}

export function fenSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 43,
      bands: [
        { col: F[3], from: 0 },
        { col: GO[3], from: 14 },
        { col: SK[2], from: 46 },
        { col: P[3], from: 110 },
        { col: P[2], from: 230 },
        { col: P[1], from: 470 },
      ],
      amp: 7,
    })
  );
  // Long thin pink streaks low in the sunset.
  streaks(sky, 431, [
    [70, 120, 2, SK[3], F[3]],
    [96, 90, 2, P[3], SK[3]],
    [150, 140, 2, P[3], SK[2]],
    [190, 80, 2, SK[2], P[3]],
    [300, 160, 3, P[1], P[3]],
  ]);
  return {
    sky,
    high: P[0],
    object: lowered(hugeSun(), 128),
    clouds: [
      { name: 'cloud-big', cv: lens(126, 9, SK[3], P[3], WHITE), count: 3, parallax: 0.06, speed: 1 },
      { name: 'cloud-mid', cv: lens(84, 7, P[3], SK[2]), count: 4, parallax: 0.1, speed: 2 },
      { name: 'cloud-small', cv: lens(48, 5, SK[3], P[3]), count: 4, parallax: 0.14, speed: 3 },
      { name: 'birds', cv: birds(P[0]), count: 2, parallax: 0.3, speed: 10 },
    ],
  };
}

export function moorSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 53,
      // Calm dusk (review 4: the orange and purple were loud): a pale peach glow on the horizon, cool lilac greys
      // (not the fen's pink), then a clear evening blue. The moor keeps its low red sun and its long dark streaks.
      bands: [
        { col: SK[3], from: 0 },
        { col: SK[2], from: 24 },
        { col: ST[3], from: 76 },
        { col: ST[2], from: 170 },
        { col: S[1], from: 330 },
        { col: B[2], from: 520 },
      ],
      amp: 10,
    })
  );
  // Long brooding streaks: grey-violet bodies lit peach from below.
  streaks(sky, 531, [
    [60, 200, 3, SK[2], SK[3]],
    [110, 260, 3, P[2], SK[2]],
    [205, 300, 4, ST[1], P[3]],
    [330, 320, 4, ST[1], ST[2]],
    [440, 240, 3, B[1], S[1]],
  ]);
  stars(sky, 532, 24, 560, [WHITE, CREAM]);
  return {
    sky,
    high: B[1],
    object: lowered(redSun(), 104),
    clouds: [
      { name: 'cloud-big', cv: lens(190, 13, ST[1], SK[2], ST[2]), count: 3, parallax: 0.06, speed: 3 },
      { name: 'cloud-mid', cv: lens(130, 10, P[2], SK[3]), count: 4, parallax: 0.1, speed: 4 },
      { name: 'cloud-small', cv: lens(70, 7, ST[2], SK[3]), count: 4, parallax: 0.14, speed: 6 },
      { name: 'birds', cv: birds(P[0]), count: 2, parallax: 0.3, speed: 12 },
    ],
  };
}

export function coastSky(): SkySet {
  // A black cloud wall over a bright torn gap on the horizon.
  const h = 768;
  const sky = skyPicture({
    h,
    seed: 63,
    bands: [
      { col: ST[1], from: 0 },
      { col: F[3], from: 10 },
      { col: INK[3], from: 30 },
      { col: S[3], from: 64 },
      { col: ST[2], from: 104 },
      { col: ST[1], from: 128 },
      { col: ST[0], from: 190 },
      { col: ST[0], from: 330 },
    ],
    amp: 6,
  });
  // The wall's underside: a heavy scalloped edge hanging over the gap.
  const r = rng(631);
  for (let x = 0; x < 512; x += 1) {
    const sc = 132 - Math.abs(Math.sin((x / 512) * Math.PI * 9)) * 22 - wave(x, 512, [[3, 8, 0.2], [7, 4, 0.5]]);
    for (let hh = Math.round(sc); hh < 200; hh++) {
      const y = h - 1 - hh;
      sky.set(x, y, hh < sc + 3 ? ST[2] : ST[0]);
    }
  }
  // Torn shreds of dark cloud across the bright gap.
  streaks(sky, 632, [
    [44, 150, 3, ST[1], ST[2]],
    [70, 110, 2, ST[0], ST[1]],
    [88, 200, 4, ST[0], ST[1]],
    [24, 70, 2, ST[1], ST[2]],
  ]);
  void r;
  capTop(sky);
  return {
    sky,
    high: INK[1],
    clouds: [
      { name: 'cloud-big', cv: scud(150, 50, 71), count: 6, parallax: 0.06, speed: 8 },
      { name: 'cloud-mid', cv: scud(100, 38, 72), count: 7, parallax: 0.1, speed: 10 },
      { name: 'cloud-small', cv: scud(62, 24, 73), count: 7, parallax: 0.14, speed: 14 },
    ],
  };
}

export function edgeSky(): SkySet {
  const h = 768;
  const sky = skyPicture({
    h,
    seed: 73,
    // Calm night (review 4: the saturated purple was loud): a pale rose rim of the world's light, a pale glow
    // (review 5: a lilac grey band here read as a flat grey slab), a soft blue, then deep blue high up. The aurora
    // and the ringed planet keep the zone's identity.
    bands: [
      { col: P[3], from: 0 },
      { col: S[2], from: 34 },
      { col: S[1], from: 100 },
      { col: B[2], from: 300 },
      { col: B[1], from: 470 },
      { col: B[0], from: 640 },
    ],
    amp: 8,
  });
  stars(sky, 731, 220, 130, [WHITE, CREAM, S[3]]);
  // The aurora: curtains hanging from wavy tops, bright at the lower hem, in three colours.
  const curtains: [number, number, number, number, number[]][] = [
    // [hem height, length, phase, cycles, colours lower to upper]
    [300, 52, 0.1, 2, [S[3], S[2], B[2]]],
    [430, 38, 0.6, 1, [P[3], ST[2], B[2]]],
  ];
  for (const [hem, len, ph, cyc, cols] of curtains)
    for (let x = 0; x < 512; x++) {
      const hm = hem + wave(x, 512, [[cyc, 30, ph], [cyc * 2, 6, ph * 2]]);
      const ln = len * (0.55 + 0.45 * Math.abs(Math.sin((x / 512) * Math.PI * cyc * 2 + ph * 6)));
      // Vertical rays: some columns brighter, longer.
      const ray = 1;
      for (let k = 0; k < ln * ray; k++) {
        const y = h - 1 - Math.round(hm + k);
        const t = k / (ln * ray);
        if (t > 0.7 && bayer(x, y) < (t - 0.7) * 40) continue;
        const ci = Math.min(cols.length - 1, Math.floor(t * cols.length));
        sky.set(x, y, cols[ci] ?? WHITE);
      }
    }
  capTop(sky);
  return {
    sky,
    high: B[0],
    object: lowered(planetAndMoons(0.55, true), 10),
    clouds: [
      { name: 'cloud-nebula', cv: nebula(110, 34, 741, B[2], ST[2]), count: 3, parallax: 0.04, speed: 1 },
      { name: 'cloud-nebula-b', cv: nebula(80, 26, 742, B[1], B[2]), count: 3, parallax: 0.06, speed: 1 },
      { name: 'stars', cv: starPinch(), count: 8, parallax: 0.02, speed: 0.5 },
      { name: 'island', cv: driftIsland(), count: 3, parallax: 0.08, speed: 2 },
    ],
  };
}

/**
 * The Beyond: past the rim the glow sinks into a deep starfield. Indigo to
 * violet with a pale band at the horizon (the light of the world behind),
 * twice the Edge's stars, no aurora, and a far ringed planet.
 */
export function beyondSky(): SkySet {
  const h = 768;
  const sky = skyPicture({
    h,
    seed: 91,
    bands: [
      { col: P[1], from: 0 },
      { col: B[1], from: 30 },
      { col: P[0], from: 120 },
      { col: B[0], from: 260 },
    ],
    amp: 6,
  });
  stars(sky, 911, 900, 30, [WHITE, CREAM, S[3], P[3], GO[3], S[2]]);
  capTop(sky);
  return {
    sky,
    high: B[0],
    object: lowered(planetAndMoons(0.55, true), 10),
    clouds: [
      { name: 'cloud-nebula', cv: nebula(130, 40, 951, B[1], P[1]), count: 3, parallax: 0.04, speed: 1 },
      { name: 'cloud-nebula-b', cv: nebula(90, 30, 952, P[1], P[2]), count: 3, parallax: 0.06, speed: 1 },
      { name: 'stars', cv: starPinch(), count: 10, parallax: 0.02, speed: 0.5 },
      { name: 'island', cv: driftIsland(), count: 4, parallax: 0.08, speed: 2 },
    ],
  };
}

/** A crescent moon: a pale disc with a second disc taken out of its right side, faceless. */
function crescent(r: number): Canvas {
  const s = r * 2 + 4;
  const cv = new Canvas(s, s);
  const m = new Mask(s, s).circle(s / 2, s / 2, r);
  m.subtract(new Mask(s, s).circle(s / 2 + r * 0.55, s / 2 - r * 0.25, r * 0.88));
  paint(cv, m, { base: CREAM, light: WHITE, shadow: SK[3] }, { light: 1, shadow: 2 });
  return cv;
}

/** A firefly pinch: a few warm lights for the grove's dusk. */
function fireflies(): Canvas {
  const cv = new Canvas(30, 24);
  for (const [x, y, col] of [
    [3, 5, GO[3]],
    [14, 2, G[3]],
    [24, 9, GO[3]],
    [8, 16, CREAM],
    [19, 19, G[3]],
  ] as const) {
    cv.set(x, y, col);
    cv.set(x + 1, y, col);
    cv.set(x, y + 1, col);
    cv.set(x + 1, y + 1, WHITE);
  }
  return cv;
}

/**
 * The Dune Sea: a hot, clear afternoon. A cream heat haze on the horizon, a
 * pale lemon band, then a clean deep sky; a small white-gold sun high up and
 * only thin wisps (a desert has few clouds).
 */
export function dunesSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 512,
      seed: 93,
      bands: [
        { col: CREAM, from: 0 },
        { col: GO[3], from: 12 },
        { col: S[3], from: 40 },
        { col: S[2], from: 150 },
        { col: S[1], from: 310 },
      ],
      amp: 4,
    })
  );
  streaks(sky, 931, [[90, 120, 2, CREAM, WHITE], [180, 150, 2, S[3], S[3]], [260, 90, 2, S[3], WHITE], [380, 130, 2, S[2], S[3]], [450, 80, 2, S[2], S[2]]]);
  const t: CloudTones = { base: CREAM, light: WHITE, shadow: SK[3], under: GO[3] };
  return {
    sky,
    high: B[2],
    object: sunDisc(11, 7, [GO[3], CREAM, GO[2]], CREAM),
    clouds: [
      { name: 'cloud-big', cv: lens(150, 8, CREAM, SK[3], WHITE), count: 2, parallax: 0.06, speed: 1 },
      { name: 'cloud-mid', cv: cloud([[10, 10, 7], [21, 8, 8], [31, 11, 6]], 40, 17, t, 2), count: 3, parallax: 0.1, speed: 2 },
      { name: 'cloud-small', cv: lens(60, 5, WHITE, S[3]), count: 4, parallax: 0.14, speed: 3 },
      { name: 'birds', cv: birds(c('wood', 1)), count: 2, parallax: 0.3, speed: 9 },
    ],
  };
}

/**
 * The Mushroom Grove: a candy twilight. A pale mint glow on the horizon, a
 * broad band of cotton-candy pink, a thin violet step, then a deep dusk blue
 * with stars; a cream crescent moon, pink puff clouds, and fireflies. The sky
 * is darker above than the far plane, so the hazed far hills read in front of it.
 */
export function groveSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 103,
      bands: [
        { col: S[3], from: 0 },
        { col: G[3], from: 5 },
        { col: S[3], from: 14 },
        { col: P[3], from: 44 },
        { col: P[2], from: 190 },
        { col: B[2], from: 260 },
      ],
      amp: 7,
    })
  );
  streaks(sky, 1031, [[70, 120, 2, CREAM, P[3]], [130, 150, 2, P[3], CREAM], [230, 110, 2, P[3], P[2]], [380, 160, 2, B[3], B[2]]]);
  // A soft second layer of thin cream wisps across the broad pink band, so it never lies flat (review: a plain pink band).
  streaks(sky, 1033, [[58, 90, 2, CREAM, P[3]], [84, 170, 3, CREAM, P[3]], [102, 70, 2, CREAM, P[3]], [126, 200, 2, CREAM, P[3]], [152, 110, 3, CREAM, P[3]], [176, 140, 2, CREAM, P[3]]]);
  streaks(sky, 1034, [[66, 130, 2, CREAM, P[3]], [114, 90, 2, CREAM, P[3]], [140, 160, 2, CREAM, P[3]], [168, 80, 2, CREAM, P[3]]]);
  // Spores hanging in the pink: sparse soft dots in cream and mint, a few with a small glow cross.
  spores(sky, 1035, 46, 186, 34, [CREAM, G[3]]);
  stars(sky, 1032, 40, 300, [WHITE, CREAM]);
  const t: CloudTones = { base: P[3], light: CREAM, shadow: P[2], under: SK[2] };
  return {
    sky,
    high: B[2],
    object: lowered(crescent(13), 30),
    clouds: [
      { name: 'cloud-big', cv: cloud([[14, 18, 11], [32, 12, 14], [52, 14, 12], [68, 20, 9]], 80, 30, t, 3), count: 3, parallax: 0.06, speed: 1 },
      { name: 'cloud-mid', cv: cloud([[10, 12, 8], [24, 9, 10], [38, 13, 7]], 48, 20, t, 3), count: 4, parallax: 0.1, speed: 2 },
      { name: 'cloud-small', cv: fireflies(), count: 6, parallax: 0.14, speed: 2 },
      { name: 'birds', cv: birds(P[1]), count: 1, parallax: 0.3, speed: 8 },
    ],
  };
}

/**
 * The Frost Ridge: a crisp, cold late afternoon. A pale silver-white horizon
 * over the snow, clear cyan, then a deep clean blue; a small low winter sun
 * and soft snow clouds.
 */
export function ridgeSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 113,
      bands: [
        { col: WHITE, from: 0 },
        { col: ST[3], from: 10 },
        { col: S[3], from: 40 },
        { col: S[2], from: 140 },
        { col: S[1], from: 320 },
      ],
      amp: 5,
    })
  );
  streaks(sky, 1131, [[70, 140, 2, WHITE, S[3]], [160, 110, 2, S[3], WHITE], [270, 170, 2, S[3], S[2]], [420, 120, 2, S[2], S[3]]]);
  const t: CloudTones = { base: WHITE, light: CREAM, shadow: ST[3], under: ST[2] };
  return {
    sky,
    high: B[2],
    object: lowered(sunDisc(10, 5, [CREAM, WHITE, GO[3]], WHITE), 40),
    clouds: [
      { name: 'cloud-big', cv: cloud([[14, 22, 12], [34, 14, 16], [56, 16, 14], [76, 22, 11], [44, 24, 12]], 90, 34, t, 4), count: 3, parallax: 0.06, speed: 2 },
      { name: 'cloud-mid', cv: cloud([[10, 12, 8], [24, 9, 10], [38, 13, 7]], 48, 20, t, 3), count: 4, parallax: 0.1, speed: 3 },
      { name: 'cloud-small', cv: cloud([[8, 8, 6], [17, 7, 6]], 26, 13, t, 2), count: 5, parallax: 0.14, speed: 4 },
      { name: 'birds', cv: birds(ST[0]), count: 2, parallax: 0.3, speed: 10 },
    ],
  };
}

/** A few embers: single hot pixels and one bright spark, drifting up very slowly (an almost still cloud sprite). */
function embers(): Canvas {
  const cv = new Canvas(40, 30);
  for (const [x, y, col] of [
    [4, 22, F[1]],
    [11, 9, F[2]],
    [19, 17, F[1]],
    [27, 4, F[2]],
    [33, 24, F[1]],
  ] as const)
    cv.set(x, y, col);
  cv.patch(20, 2, ['.y.', 'yWy', '.y.'], { y: F[2], W: F[3] });
  return cv;
}

/**
 * The Ember Foothills (band B, a hot dusk): a crimson-to-orange evening with a
 * big low red sun behind the volcanoes, long flat ash streaks lit orange from
 * below, slow ash clouds, and a few embers. The horizon is hot peach, so the
 * planes haze toward glow, not grey; the top is deep crimson, never black.
 */
export function emberSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 131,
      bands: [
        { col: F[2], from: 0 },
        { col: F[1], from: 40 },
        { col: R[2], from: 120 },
        { col: EM[2], from: 210 },
        { col: EM[1], from: 330 },
        { col: R[0], from: 500 },
      ],
      amp: 6,
    })
  );
  // Ash streaks: plum bodies with a hot underside, so no band of the sky is one flat colour.
  streaks(sky, 1311, [
    [60, 150, 2, R[3], F[3]],
    [120, 190, 3, EM[2], F[2]],
    [150, 90, 2, EM[2], F[2]],
    [210, 170, 3, EM[1], F[1]],
    [300, 210, 3, EM[1], R[2]],
    [340, 110, 2, EM[0], R[2]],
    [430, 160, 3, EM[0], EM[2]],
    [480, 220, 2, EM[2], EM[2]],
    [520, 120, 2, R[0], EM[2]],
    [590, 200, 3, EM[1], EM[2]],
    [640, 140, 2, EM[1], EM[2]],
    [700, 180, 2, EM[1], EM[2]],
  ]);
  spores(sky, 1312, 60, 740, 40, [F[1], F[2], F[3]]);
  const t: CloudTones = { base: ASH[1], light: ASH[2], shadow: EM[1], under: F[1] };
  return {
    sky,
    high: R[0],
    object: lowered(sunDisc(16, 0, [F[2], F[3], F[1]], F[1]), 46),
    clouds: [
      { name: 'cloud-big', cv: cloud([[16, 22, 13], [38, 15, 17], [62, 18, 14], [84, 23, 11], [50, 25, 12]], 98, 35, t, 4), count: 3, parallax: 0.05, speed: 1 },
      { name: 'cloud-mid', cv: cloud([[11, 13, 8], [26, 9, 11], [41, 13, 8]], 52, 21, t, 3), count: 4, parallax: 0.08, speed: 1.5 },
      { name: 'cloud-small', cv: cloud([[8, 8, 6], [18, 7, 6]], 27, 13, t, 2), count: 4, parallax: 0.12, speed: 2 },
      { name: 'cloud-embers', cv: embers(), count: 6, parallax: 0.2, speed: 1 },
    ],
  };
}

/** A pale teal crescent moon, lit from the upper left, with two soft craters. */
function tealCrescent(r: number): Canvas {
  const s = Math.ceil(r) * 2 + 4;
  const cv = new Canvas(s, s);
  const cx = s / 2;
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cx);
      const cut = Math.hypot(x + 0.5 - cx - r * 0.55, y + 0.5 - cx + r * 0.3);
      if (d > r || cut < r * 0.92) continue;
      cv.set(x, y, d > r - 1.2 || cut < r * 0.92 + 1.2 ? TE[2] : TE[3]);
    }
  cv.set(Math.round(cx - r * 0.55), Math.round(cx + r * 0.2), TE[2]);
  cv.set(Math.round(cx - r * 0.35), Math.round(cx + r * 0.55), TE[2]);
  return cv;
}

/** A floating crystal shard: a small faceted diamond, lit left, with a glint (an almost still cloud sprite). */
function floatShard(col: readonly number[]): Canvas {
  const cv = new Canvas(9, 15);
  cv.patch(0, 0, ['....k....', '...kWk...', '...kAk...', '..kAAbk..', '..kAAbk..', '.kAAAbbk.', '.kAAbbbk.', '.kAAbbbk.', '..kAbbk..', '..kAbbk..', '...kbk...', '...kbk...', '....k....', '.........', '....A....'], {
    k: col[0] ?? 0,
    b: col[1] ?? 0,
    A: col[2] ?? 0,
    W: col[3] ?? 0,
  });
  return cv;
}

/** Glow motes: single crystal-lit pixels and a four-point twinkle, drifting very slowly. */
function glowMotes(): Canvas {
  const cv = new Canvas(44, 32);
  for (const [x, y, col] of [
    [3, 24, TE[2]],
    [12, 8, GM[2]],
    [20, 19, TE[3]],
    [31, 5, TE[2]],
    [39, 27, GM[3]],
    [27, 14, TE[1]],
  ] as const)
    cv.set(x, y, col);
  cv.patch(16, 1, ['.a.', 'aWa', '.a.'], { a: TE[2], W: TE[3] });
  return cv;
}

/**
 * The Crystal Canyon (band B, a glowing night chasm; added 2026-11-19): a deep
 * night-cave blue from a luminous teal horizon (the crystal light below) up to
 * near-black navy, never violet (the Edge and the Grove own violet and pink).
 * Slow mist veils lit teal from below, crystal motes, a pale teal crescent,
 * and floating shards that hang almost still. The horizon is teal, so the
 * planes haze toward glow, not grey.
 */
export function crystalSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 141,
      bands: [
        { col: TE[1], from: 0 },
        { col: TE[0], from: 34 },
        { col: CV[3], from: 90 },
        { col: CV[2], from: 180 },
        { col: CV[1], from: 300 },
        { col: CV[0], from: 470 },
      ],
      amp: 6,
    })
  );
  // Mist veils: dark bodies with a teal-lit underside, so no band of the sky is one flat colour.
  streaks(sky, 1411, [
    [50, 150, 2, TE[1], TE[2]],
    [80, 120, 2, TE[0], TE[1]],
    [130, 190, 3, CV[3], TE[1]],
    [170, 110, 2, CV[3], TE[0]],
    [240, 170, 3, CV[2], CV[3]],
    [320, 140, 2, CV[2], TE[0]],
    [400, 200, 3, CV[1], CV[3]],
    [520, 150, 2, CV[1], CV[2]],
    [620, 180, 2, CV[0], CV[2]],
  ]);
  spores(sky, 1412, 60, 760, 70, [TE[2], TE[3], GM[2], TE[1]]);
  // Light shafts from the upper left: slanting dithered bands one step lighter in their own ramp (the far strip has
  // the same, scenery.ts lightShafts).
  for (const [x0, w] of [
    [40, 44],
    [250, 30],
    [400, 52],
  ] as const)
    for (let y = 0; y < sky.h - 20; y++)
      for (let dx = 0; dx < w; dx++) {
        const x = (((x0 + dx + Math.round((y - sky.h) * -0.5)) % sky.w) + sky.w) % sky.w;
        const k = Math.sin((dx / w) * Math.PI) * Math.min(1, y / 200) * 0.5;
        if (bayer(x, y) / 16 > k) continue;
        const v = sky.get(x, y);
        if (v % 4 < 3) sky.set(x, y, v + 1);
      }
  const t: CloudTones = { base: CV[3], light: TE[1], shadow: CV[2], under: TE[2] };
  return {
    sky,
    high: CV[0],
    object: lowered(tealCrescent(11), 30),
    clouds: [
      { name: 'cloud-big', cv: cloud([[16, 22, 13], [38, 15, 17], [62, 18, 14], [84, 23, 11], [50, 25, 12]], 98, 35, t, 4), count: 1, parallax: 0.05, speed: 1 },
      { name: 'cloud-mid', cv: cloud([[11, 13, 8], [26, 9, 11], [41, 13, 8]], 52, 21, t, 3), count: 2, parallax: 0.08, speed: 1.5 },
      { name: 'cloud-shard', cv: floatShard(TE), count: 3, parallax: 0.16, speed: 0.6 },
      { name: 'cloud-shard-gem', cv: floatShard(GM), count: 2, parallax: 0.2, speed: 0.5 },
      { name: 'cloud-motes', cv: glowMotes(), count: 6, parallax: 0.22, speed: 1 },
    ],
  };
}

/** The zone fields from a sky set: the picture, the fixed object first (named 'sun' or 'planet'), then the clouds. */
export function skyFields(s: SkySet, objectName = 'sun'): Pick<ZoneArtSky, 'sky' | 'clouds' | 'skyHigh'> {
  return {
    sky: s.sky,
    skyHigh: s.high,
    clouds: [...(s.object !== undefined ? [{ name: objectName, cv: s.object, count: 1, parallax: 0, speed: 0 }] : []), ...s.clouds],
  };
}

type ZoneArtSky = { sky: Canvas; skyHigh: number; clouds: SkySet['clouds'] };
