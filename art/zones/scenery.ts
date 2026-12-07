/**
 * The far and mid planes of the whole journey, designed per zone so that the
 * land grows more dramatic with distance:
 *
 *   camp     small pale mountains, low rolling hills            (far  ~100 px, mid ~50 px)
 *   fields   long golden swells, field stripes                    (far  ~130,    mid ~75)
 *   village  snowy mountains, a castle on a crag, terraces       (far  ~240,    mid ~110)
 *   wood     giant trunks and canopies over the play line        (far  ~690,    mid ~440)
 *   fen      a flat mirror horizon, stark dead trees, mist        (far   ~40,    mid ~250)
 *   moor     jagged peaks to the strip top, a valley, a waterfall (far  ~760,    mid ~250)
 *   coast    black cliffs, sea stacks, a lighthouse beam, waves   (far  ~560,    mid ~200)
 *   edge     the sea falling off the rim, floating islands with
 *            waterfalls, glowing crystal spires                   (far  ~740,    mid ~420)
 *
 * Heights are layer pixels above the ground line; at rest the view shows
 * about 200 px above it, and a knight 80 m up sees 470 to 760 px.
 * Rules: flat hazed tones (each plane blends toward its zone's horizon, less
 * so in later zones, so value contrast rises), no outlines, few landmarks,
 * nothing small and bright near the ground line in the mid plane.
 * Every zone eases its tall shapes down near its joins; a drawn piece stands
 * on each join (a pass between crags, a cliff edge, a crumbling shore).
 */
import { CREAM, WHITE, ramp } from './pal';
import { type Plane, type Rgb, bayer4, fbm, hash1, noise, rgbOf, smooth01 } from './backdrop';
import { rng } from './canvas';
import { PAINTERS_5A, enterForge, enterReef } from './scenery5a';
import { JOINS5, PAINTERS5 } from './scenery5';

const S = ramp('sky');
const B = ramp('blue');
const G = ramp('grass');
const GO = ramp('gold');
const F = ramp('fire');
const R = ramp('red');
const PU = ramp('purple');
const SK = ramp('skin');
const ST = ramp('stone');
const E = ramp('earth');
const W = ramp('wood');
const INK = ramp('ink');
const EM = ramp('ember');
const BA = ramp('basalt');
const CV = ramp('cave');
const TE = ramp('teal');
const GM = ramp('gem');
const SL = ramp('slate');

export type Kind = 'far' | 'mid';

export interface Ctx {
  P: Plane;
  kind: Kind;
  /** Zone length in layer px. */
  len: number;
  /** Local clip range (may extend into the strip margins for the first and last zones). */
  xa: number;
  xb: number;
  /** Local x of the landmark props the game stands on this plane (mid only). */
  seats: number[];
  first: boolean;
  last: boolean;
}

/** 1 inside the zone, easing to `min` over `ramp` px at each join (not at the journey's ends). */
export function taper(c: Ctx, x: number, ramp: number, min: number, rampR = ramp, minR = min): number {
  const l = c.first ? 1 : min + (1 - min) * smooth01(x / ramp);
  const r = c.last ? 1 : minR + (1 - minR) * smooth01((c.len - x) / rampR);
  return Math.min(l, r);
}

/** Raises a profile to at least `h` near each seat, so the game's landmark props stand on land. */
function seated(c: Ctx, f: (x: number) => number, h = 27, half = 34): (x: number) => number {
  return (x) => {
    let v = f(x);
    for (const s of c.seats) {
      const d = Math.abs(x - s);
      if (d < half + 24) v = Math.max(v, h * (1 - smooth01((d - half) / 24)) + v * smooth01((d - half) / 24));
    }
    return v;
  };
}

/** A hill body with a lit top band. */
export function hills(c: Ctx, f: (x: number) => number, body: Rgb, light?: Rgb, band = 2, shade?: Rgb): void {
  const { P } = c;
  P.profile(c.xa, c.xb, f, (x, h) => {
    const top = f(x);
    if (light !== undefined && h > top - band) return light;
    if (shade !== undefined && f(x + 3) > f(x - 3) + 3 && h > top - 10) return shade;
    if (shade !== undefined && f(x - 4) > top + 6 && h > top - 20) return shade;
    return body;
  });
}

interface RangeOpts {
  seed: number;
  /** Peak spacing range in px. */
  gap: [number, number];
  /** Peak height at x (already including any envelope). */
  height: (x: number, r: number) => number;
  /** Slope range (px of height per px across). */
  slope: [number, number];
  /** Jaggedness 0..1: notches on the ridges. */
  jag: number;
  lit: Rgb;
  shade: Rgb;
  snow?: Rgb;
  snowShade?: Rgb;
  snowLine?: number;
  snowDepth?: number;
  rim?: Rgb;
  /** Gullies on the faces and a paler mist on the lower slopes, for very tall ranges. */
  facets?: boolean;
}

/** A mountain range: per column the highest peak profile; the face left of the dominant summit is lit. */
function range(c: Ctx, o: RangeOpts): (x: number) => number {
  const r = rng(o.seed);
  type Peak = { x: number; h: number; sl: number; sr: number; skew: number };
  const peaks: Peak[] = [];
  for (let x = c.xa - o.gap[1] * 2; x < c.xb + o.gap[1] * 2; x += o.gap[0] + r() * (o.gap[1] - o.gap[0])) {
    const rr = r();
    peaks.push({
      x,
      h: o.height(x, rr),
      sl: o.slope[0] + r() * (o.slope[1] - o.slope[0]),
      sr: o.slope[0] + r() * (o.slope[1] - o.slope[0]),
      skew: (r() - 0.5) * 6,
    });
  }
  const jagN = fbm(o.seed + 5, [
    [9, 1],
    [4, 0.5],
  ]);
  const snowN = noise(o.seed + 9, 5);
  const gully = noise(o.seed + 13, 7);
  const mistN = noise(o.seed + 17, 90);
  const at = (x: number): { h: number; p: Peak | undefined } => {
    let best = -Infinity;
    let bp: Peak | undefined;
    for (const p of peaks) {
      const d = x - p.x;
      const h = p.h - (d < 0 ? -d * p.sl : d * p.sr);
      if (h > best) {
        best = h;
        bp = p;
      }
    }
    if (bp !== undefined) {
      // Notches grow toward the summits.
      const k = Math.max(0, best / Math.max(1, bp.h));
      best += jagN(x) * o.jag * bp.h * 0.12 * k;
    }
    return { h: best, p: bp };
  };
  const H = new Float64Array(Math.ceil(c.xb - c.xa) + 2);
  const dom: (Peak | undefined)[] = new Array(H.length);
  for (let i = 0; i < H.length; i++) {
    const a = at(c.xa + i);
    H[i] = a.h;
    dom[i] = a.p;
  }
  const hOf = (x: number): number => H[Math.round(x - c.xa)] ?? -Infinity;
  c.P.profile(c.xa, c.xb, hOf, (x, h) => {
    const i = Math.round(x - c.xa);
    const top = H[i] ?? 0;
    const p = dom[i];
    // The ridge runs down from the summit and leans right: the lit face is left of it.
    const isLit = p !== undefined && x < p.x + p.skew + (p.h - h) * (0.18 + Math.abs(p.skew) * 0.03);
    if (o.snow !== undefined && top > (o.snowLine ?? Infinity) && top - h < (o.snowDepth ?? 14) * (0.7 + 0.5 * snowN(x)) * Math.min(1, (top - (o.snowLine ?? 0)) / 30))
      return isLit ? o.snow : (o.snowShade ?? o.snow);
    if (o.rim !== undefined && isLit && top - h < 1.5) return o.rim;
    if (o.facets === true && p !== undefined) {
      // Mist on the lower slopes: two paler steps toward the horizon, with a dithered edge.
      const low = h / Math.max(1, p.h);
      const wob = mistN(x) * 0.05;
      const step = low < 0.22 + wob ? 2 : low < 0.4 + wob ? 1 : 0;
      const base = isLit ? o.lit : o.shade;
      // Gullies: darker channels fanning out from the summit on the lit faces, like ribs of rock.
      if (isLit && top - h > 24 && gully(((x - p.x) / (p.h - h + 40)) * 260) > 0.6) return lighten(base, o.shade, 0.5);
      if (step > 0) {
        const t = step === 2 ? 0.36 : 0.18;
        return lighten(base, c.P.hz, t);
      }
      return base;
    }
    return isLit ? o.lit : o.shade;
  });
  return hOf;
}

/** A round broadleaf tree in two flat tones (camp, fields, village). */
function roundTree(c: Ctx, x: number, h0: number, size: number, body: Rgb, light: Rgb, trunk: Rgb): void {
  const { P } = c;
  P.rect(Math.round(x - 1), h0 + size * 0.9, 2, size * 0.9 + 2, trunk);
  const blobs: [number, number, number][] = [
    [x - size * 0.45, h0 + size * 1.1, size * 0.55],
    [x + size * 0.45, h0 + size * 1.05, size * 0.55],
    [x, h0 + size * 1.45, size * 0.65],
  ];
  for (const [bx, bh, br] of blobs)
    P.ellipse(bx, bh, br, br * 0.9, (px, ph) => ((px - bx) + (ph - bh) * -1 < -br * 0.5 ? light : body));
}

/* =================================================================== camp */

function campFar(c: Ctx): void {
  const { P } = c;
  range(c, {
    seed: 101,
    gap: [64, 120],
    height: (x, r) => (62 + r * 44) * taper(c, x, 90, 0.35),
    slope: [1.0, 1.4],
    jag: 0.05,
    lit: P.t(S[2], 0.4),
    shade: P.t(S[1], 0.45),
    snow: P.t(WHITE, 0.15),
    snowShade: P.t(S[3], 0.3),
    snowLine: 74,
    snowDepth: 11,
  });
  const f = fbm(102, [
    [150, 8],
    [55, 3],
  ]);
  hills(c, (x) => 30 + f(x), P.t(G[2], 0.55), P.t(G[3], 0.5));
}

function campMid(c: Ctx): void {
  const { P } = c;
  const f = fbm(111, [
    [230, 12],
    [80, 5],
  ]);
  const back = (x: number): number => 46 + f(x) * taper(c, x, 80, 0.5);
  hills(c, back, P.t(G[2], 0.42), P.t(G[3], 0.42));
  const r = rng(112);
  for (let x = c.xa + 40; x < c.xb - 30; x += 120 + r() * 160) {
    if (x > c.len - 70) break;
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) roundTree(c, x + k * 13, back(x + k * 13) - 3, 7 + r() * 3, P.t(G[1], 0.4), P.t(G[2], 0.4), P.t(W[1], 0.45));
  }
  const g = fbm(113, [
    [170, 7],
    [60, 3],
  ]);
  hills(c, seated(c, (x) => 22 + g(x)), P.t(G[2], 0.28), P.t(G[3], 0.28));
}

/* ================================================================= fields */

function fieldsFar(c: Ctx): void {
  const { P } = c;
  range(c, {
    seed: 201,
    gap: [70, 130],
    height: (x, r) => (90 + r * 44) * taper(c, x, 70, 0.55),
    slope: [1.0, 1.5],
    jag: 0.05,
    lit: P.t(S[2], 0.5),
    shade: P.t(S[1], 0.55),
    snow: P.t(WHITE, 0.2),
    snowShade: P.t(S[3], 0.35),
    snowLine: 92,
    snowDepth: 13,
  });
  const f = fbm(202, [
    [260, 14],
    [90, 4],
  ]);
  hills(c, (x) => 52 + f(x) * taper(c, x, 60, 0.4), P.t(GO[2], 0.45), P.t(GO[3], 0.4), 3);
}

function fieldsMid(c: Ctx): void {
  const { P } = c;
  const f = fbm(211, [
    [300, 20],
    [100, 6],
  ]);
  const top = (x: number): number => 62 + f(x) * taper(c, x, 90, 0.4);
  // Field stripes that run down the slope: wide bands in two flat tones, a hedge line between some.
  const gold = P.t(GO[2], 0.3);
  const goldL = P.t(GO[3], 0.3);
  const green = P.t(G[2], 0.3);
  const hedge = P.t(G[1], 0.3);
  P.profile(c.xa, c.xb, top, (x, h) => {
    const t = top(x);
    if (h > t - 2) return goldL;
    const s = (x * 0.55 + (t - h) * 2.1) / 34;
    const band = Math.floor(s);
    const frac = s - band;
    if (frac < 0.06 && hash1(band, 7) < 0.6) return hedge;
    return hash1(band, 3) < 0.55 ? gold : green;
  });
  // A few round hedgerow trees on the crests.
  const r = rng(212);
  for (let x = c.xa + 60; x < c.xb - 40; x += 180 + r() * 200) {
    if (x > c.len - 60) break;
    roundTree(c, x, top(x) - 3, 8 + r() * 3, P.t(G[1], 0.32), P.t(G[2], 0.32), P.t(W[1], 0.35));
  }
  const g = fbm(213, [
    [200, 6],
    [70, 3],
  ]);
  hills(c, seated(c, (x) => 22 + g(x)), P.t(G[2], 0.22), P.t(G[3], 0.22));
}

/* ================================================================ village */

function villageFar(c: Ctx): void {
  const { P } = c;
  range(c, {
    seed: 301,
    gap: [80, 140],
    height: (x, r) => (160 + r * 80) * taper(c, x, 100, 0.4),
    slope: [1.25, 1.8],
    jag: 0.12,
    lit: P.t(PU[3], 0.35),
    shade: P.t(B[2], 0.42),
    snow: P.t(CREAM, 0.05),
    snowShade: P.t(SK[3], 0.25),
    snowLine: 150,
    snowDepth: 22,
  });
  // A castle on a crag, far off: one landmark.
  const cx = c.len * 0.55;
  const crag = P.t(ST[1], 0.42);
  const cragL = P.t(ST[2], 0.4);
  P.poly(
    [
      [cx - 42, 40],
      [cx - 22, 96],
      [cx - 8, 112],
      [cx + 14, 110],
      [cx + 30, 82],
      [cx + 46, 40],
    ],
    (x) => (x < cx - 6 ? cragL : crag)
  );
  const wall = P.t(ST[2], 0.35);
  const wallS = P.t(ST[1], 0.38);
  P.rect(cx - 14, 128, 30, 18, wall);
  for (let i = 0; i < 30; i += 5) P.rect(cx - 14 + i, 131, 3, 3, wall);
  for (const [tx, th, tw] of [
    [cx - 18, 150, 7],
    [cx + 13, 146, 7],
    [cx - 3, 164, 8],
  ] as const) {
    P.rect(tx, th, tw, th - 108, wall);
    P.rect(tx + tw - 2, th, 2, th - 108, wallS);
    P.poly(
      [
        [tx - 1, th],
        [tx + tw / 2, th + 9],
        [tx + tw + 1, th],
      ],
      P.t(R[1], 0.35)
    );
  }
  P.rect(cx - 1, 140, 2, 3, P.t(GO[3], 0));
  const f = fbm(302, [
    [180, 14],
    [60, 5],
  ]);
  hills(c, (x) => 58 + f(x) * taper(c, x, 70, 0.5), P.t(G[2], 0.45), P.t(GO[3], 0.35), 2, P.t(G[1], 0.45));
}

function villageMid(c: Ctx): void {
  const { P } = c;
  const f = fbm(311, [
    [260, 34],
    [90, 10],
  ]);
  const g = (x: number): number => 72 + f(x) * taper(c, x, 110, 0.35);
  // Terraces: the slope quantised into steps, each step's lip lit warm, each riser in shadow.
  const step = 11;
  const top = (x: number): number => Math.floor(g(x) / step) * step + 2;
  const body = P.t(G[2], 0.3);
  const lip = P.t(GO[3], 0.25);
  const riser = P.t(G[1], 0.3);
  const longShadow = P.t(G[1], 0.36);
  P.profile(c.xa, c.xb, top, (x, h) => {
    const t = top(x);
    if (h > t - 2) return lip;
    // The steps below each lip: a riser where the level changes.
    const lvl = Math.floor((h - 2) / step);
    const atLeft = top(x - 2) > top(x) + 1 || top(x + 2) > top(x) + 1;
    if (atLeft && t - h < step) return riser;
    if ((h - 2) % step > step - 3) return riser;
    // Long late-afternoon shadows: down-slopes facing right are darker.
    if (g(x + 6) < g(x - 6) - 6) return longShadow;
    void lvl;
    return body;
  });
  const r = rng(312);
  for (let x = c.xa + 80; x < c.xb - 40; x += 200 + r() * 160) {
    if (x > c.len - 70) break;
    roundTree(c, x, top(x) - 3, 9 + r() * 4, P.t(G[1], 0.3), P.t(G[2], 0.3), P.t(W[1], 0.3));
  }
  const h2 = fbm(313, [
    [160, 6],
    [60, 3],
  ]);
  hills(c, seated(c, (x) => 22 + h2(x)), P.t(G[2], 0.2), P.t(GO[3], 0.2));
}

/* =================================================================== wood */

/** Light shafts: diagonal bands of pale light from canopy gaps down to the ground. */
function shafts(c: Ctx, seed: number, every: [number, number], width: [number, number], top: number, air: Rgb, onLand: (base: Rgb) => Rgb): void {
  const { P } = c;
  const r = rng(seed);
  for (let x = c.xa + r() * every[0]; x < c.xb; x += every[0] + r() * (every[1] - every[0])) {
    const w = width[0] + r() * (width[1] - width[0]);
    const slant = 0.42;
    for (let h = 0; h < top; h++) {
      const cx = x + (top - h) * slant;
      const k = h / top;
      const ww = w * (0.6 + 0.4 * (1 - k));
      for (let dx = -ww / 2; dx < ww / 2; dx++) {
        const px = Math.round(cx + dx);
        const edge = Math.abs(dx) > ww / 2 - 2;
        if (edge && bayer4(px, h) < 8) continue;
        // The top of a shaft fades into the air instead of starting on a flat edge.
        if (k > 0.55 && bayer4(px, h) < ((k - 0.55) / 0.45) * 16) continue;
        const ax = P.col(px);
        if (ax < 0) continue;
        const rr = P.row(h) - 1;
        const i = (rr * P.W + ax) * 4;
        if ((P.d[i + 3] ?? 0) > 0) P.setAbs(ax, rr, onLand([P.d[i] ?? 0, P.d[i + 1] ?? 0, P.d[i + 2] ?? 0]));
        else P.setAbs(ax, rr, air);
      }
    }
  }
}

function lighten(a: Rgb, toward: Rgb, t: number): Rgb {
  return [Math.round(a[0] + (toward[0] - a[0]) * t), Math.round(a[1] + (toward[1] - a[1]) * t), Math.round(a[2] + (toward[2] - a[2]) * t)];
}

/** Tones of a wood tree: crown light, base, and shadow (light from the upper left), and the trunk's two tones. */
interface TreeTones {
  light: Rgb;
  base: Rgb;
  shadow: Rgb;
  trunk: Rgb;
  trunkL: Rgb;
}

/**
 * A rounded GBA-style tree: a short trunk and a crown of four overlapping
 * blobs, shaded in three tones as one round mass lit from the upper left.
 * `size` is the crown's radius in layer px; the tree stands on height h0.
 */
function gbaTree(c: Ctx, x: number, h0: number, size: number, t: TreeTones): void {
  const { P } = c;
  const tw = Math.max(3, Math.round(size * 0.3));
  const th = size * 1.1;
  for (let dx = 0; dx < tw; dx++) P.vspan(Math.round(x - tw / 2 + dx), h0 + th, dx < Math.max(1, tw / 3) ? t.trunkL : t.trunk, h0 - 2);
  const cx = x;
  const ch = h0 + th + size * 0.45;
  const R = size * 1.15;
  const blobs: [number, number, number][] = [
    [cx - size * 0.5, ch - size * 0.1, size * 0.62],
    [cx + size * 0.5, ch - size * 0.15, size * 0.6],
    [cx, ch + size * 0.35, size * 0.72],
    [cx + size * 0.1, ch - size * 0.25, size * 0.66],
  ];
  for (const [bx, bh, br] of blobs)
    P.ellipse(bx, bh, br, br * 0.92, (px, ph) => {
      // One light for the whole crown: upper left is lit, lower right is in shade.
      const u = ((px - cx) - (ph - ch)) / R;
      // Each blob keeps a thin lit rim on its own upper left, so the blobs read as separate puffs.
      const own = ((px - bx) - (ph - bh)) / br;
      if (u < -0.55 || own < -1.05) return t.light;
      if (u > 0.5) return t.shadow;
      return t.base;
    });
}

function woodFar(c: Ctx): void {
  const { P } = c;
  const r = rng(401);
  const tones: TreeTones = { light: P.t(G[2], 0.42), base: P.t(G[1], 0.4), shadow: P.t(G[0], 0.36), trunk: P.t(W[0], 0.4), trunkL: P.t(W[1], 0.42) };
  // Far wooded ridges: pale flat silhouettes in two bands, so the sky above the wood is never one empty band.
  const ridge = fbm(404, [
    [260, 40],
    [90, 12],
  ]);
  hills(c, (x) => (150 + ridge(x)) * taper(c, x, 160, 0.5), P.t(G[1], 0.66), P.t(G[2], 0.62), 2);
  const ridge2 = fbm(405, [
    [180, 26],
    [60, 8],
  ]);
  hills(c, (x) => (90 + ridge2(x)) * taper(c, x, 160, 0.5), P.t(G[1], 0.54), P.t(G[2], 0.5), 2);
  // A distant tree line: small rounded trees with sky between them.
  for (let x = c.xa + r() * 30; x < c.xb + 30; x += 46 + r() * 60) {
    const tp = taper(c, x, 120, 0.3, 160, 0.3);
    if (r() > 0.35 + 0.5 * tp) continue;
    gbaTree(c, x, 18, (9 + r() * 8) * (0.7 + 0.3 * tp), tones);
  }
  shafts(c, 402, [180, 320], [8, 12], 110, P.t(G[2], 0.55), (b) => lighten(b, [215, 240, 115], 0.2));
  // Undergrowth humps.
  const u = fbm(403, [
    [70, 8],
    [25, 4],
  ]);
  hills(c, (x) => 22 + u(x), P.t(G[0], 0.24), P.t(G[1], 0.28), 2);
  // Glowing mushrooms far off: tiny caps in the undergrowth.
  for (let x = c.xa + 30; x < c.xb; x += 50 + r() * 80) {
    const col = [P.t(S[3], 0), P.t(PU[3], 0), P.t(GO[3], 0)][Math.floor(r() * 3)] ?? P.t(S[3], 0);
    const h = 22 + u(x) - 2;
    P.rect(Math.round(x), h + 2, 3, 2, col);
    P.px(Math.round(x) + 1, h, P.t(CREAM, 0.2));
  }
}

function woodMid(c: Ctx): void {
  const { P } = c;
  const r = rng(411);
  // One tone darker than the far trees, with trunks that show under the crowns.
  const tones: TreeTones = { light: P.t(G[1], 0.2), base: P.t(G[0], 0.24), shadow: P.t(G[0], 0.08), trunk: P.t(W[0], 0.18), trunkL: P.t(W[1], 0.22) };
  // Groves: 4 to 6 clusters of 3 to 5 trees along the zone, with sky between the groves.
  const groves = c.len < 700 ? 4 : c.len < 900 ? 5 : 6;
  for (let g = 0; g < groves; g++) {
    const gx = c.len * ((g + 0.5) / groves) + (r() - 0.5) * (c.len / groves) * 0.3;
    const n = 3 + Math.floor(r() * 3);
    const tp = taper(c, gx, 160, 0.4, 200, 0.4);
    // Smaller trees at the sides of a grove, the biggest near its middle; back trees drawn first.
    const trees = Array.from({ length: n }, (_, i) => {
      const off = (i - (n - 1) / 2) * (22 + r() * 8);
      const mid = 1 - Math.abs(i - (n - 1) / 2) / n;
      return { x: gx + off, size: (11 + r() * 5 + mid * 7) * (0.7 + 0.3 * tp) };
    }).sort((p, q) => p.size - q.size);
    for (const t of trees) gbaTree(c, t.x, 22, t.size, tones);
  }
  // Fern banks, low, over the tree feet.
  const u = fbm(413, [
    [110, 9],
    [36, 4],
  ]);
  hills(c, seated(c, (x) => 24 + u(x)), P.t(G[0], 0.2), P.t(G[1], 0.2), 2);
}

/* ==================================================================== fen */

function fenWater(c: Ctx, bank: (x: number) => number, tones: Rgb[], glint: Rgb, seed: number): void {
  const { P } = c;
  const r = rng(seed);
  P.profile(c.xa, c.xb, bank, (x, h) => {
    const b = bank(x);
    const t = (b - h) / Math.max(1, b + 4);
    const i = Math.min(tones.length - 1, Math.floor(t * tones.length));
    return tones[i] ?? glint;
  });
  // Ripple glints: flat dashes reflecting the sun.
  for (let k = 0; k < (c.xb - c.xa) / 9; k++) {
    const x = c.xa + r() * (c.xb - c.xa);
    const h = 1 + r() * (bank(x) - 3);
    const len = 4 + r() * 16;
    for (let i = 0; i < len; i++) P.px(Math.round(x + i), Math.round(h), glint);
  }
}

/** A stark dead tree: a tapering trunk and bare angled branches. */
function deadTree(c: Ctx, x: number, h0: number, height: number, col: Rgb, seed: number, reflect?: Rgb, waterTop = 0): void {
  const { P } = c;
  const r = rng(seed);
  const segs: [number, number, number, number, number][] = [];
  const lean = (r() - 0.5) * 0.25;
  const w0 = Math.max(3, height / 30);
  segs.push([x, h0, x + lean * height, h0 + height, w0]);
  const branch = (bx: number, bh: number, ang: number, len: number, w: number, depth: number): void => {
    const ex = bx + Math.sin(ang) * len;
    const eh = bh + Math.cos(ang) * len;
    segs.push([bx, bh, ex, eh, w]);
    if (depth > 0)
      for (let k = 0; k < 2; k++) {
        const t = 0.45 + r() * 0.4;
        branch(bx + (ex - bx) * t, bh + (eh - bh) * t, ang + (k === 0 ? -1 : 1) * (0.35 + r() * 0.4), len * (0.4 + r() * 0.25), Math.max(1, w - 1), depth - 1);
      }
  };
  const nb = 3 + Math.floor(r() * 3);
  for (let k = 0; k < nb; k++) {
    const t = 0.38 + (k / nb) * 0.55 + r() * 0.05;
    const side = k % 2 === 0 ? -1 : 1;
    branch(x + lean * height * t, h0 + height * t, side * (0.5 + r() * 0.5), height * (0.22 + r() * 0.18) * (1 - t * 0.4), Math.max(1, Math.round(w0 * 0.5)), 1);
  }
  for (const [xa, ha, xb, hb, w] of segs) {
    const n = Math.ceil(Math.hypot(xb - xa, hb - ha));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const ww = Math.max(1, Math.round(w * (1 - t * 0.6)));
      const px = Math.round(xa + (xb - xa) * t);
      const ph = Math.round(ha + (hb - ha) * t);
      for (let d = 0; d < ww; d++) P.px(px + d - Math.floor(ww / 2), ph, col);
      // The mirror: the trunk's lower part reflected under the water line, broken by ripples.
      if (reflect !== undefined && segs[0] !== undefined && xa === segs[0][0] && ha === segs[0][1]) {
        const mh = 2 * h0 - ph;
        if (mh > waterTop - (h0 - waterTop) * 0 - 40 && mh >= 0 && mh < h0 && (h0 - mh) % 4 !== 3)
          for (let d = 0; d < ww; d++) P.px(px + d - Math.floor(ww / 2) + Math.round((h0 - mh) * 0.05), mh, reflect);
      }
    }
  }
}

/** A pale mist band with ragged ends, veiling what is behind. */
function mist(c: Ctx, h: number, thick: number, col: Rgb, seed: number, cover: number): void {
  const { P } = c;
  const n = noise(seed, 70);
  const n2 = noise(seed + 1, 18);
  for (let x = c.xa; x < c.xb; x++) {
    const v = n(x) + 0.3 * n2(x);
    if (v < 1 - 2 * cover) continue;
    const k = Math.min(1, (v - (1 - 2 * cover)) * 3);
    const th = thick * k;
    const mid = h + n2(x) * 2;
    for (let hh = Math.round(mid - th / 2); hh < mid + th / 2; hh++) {
      const edge = hh < mid - th / 2 + 1.5 || hh > mid + th / 2 - 1.5;
      if (edge && bayer4(x, hh) < 8) continue;
      P.px(x, hh, col);
    }
  }
}

function fenFar(c: Ctx): void {
  const { P } = c;
  const n = fbm(501, [
    [120, 3],
    [40, 1.5],
  ]);
  const bank = (x: number): number => 15 + n(x);
  // The far shore: a dark low line with tiny dead spikes.
  const shore = P.t(PU[1], 0.32);
  P.profile(c.xa, c.xb, (x) => bank(x) + 3, shore);
  const r = rng(502);
  for (let x = c.xa + 10; x < c.xb; x += 22 + r() * 60) {
    const hh = 6 + r() * 16;
    P.rect(Math.round(x), bank(x) + 3 + hh, 1, hh, shore);
    P.px(Math.round(x) + 1, bank(x) + 3 + hh * 0.7, shore);
    P.px(Math.round(x) - 1, bank(x) + 3 + hh * 0.55, shore);
  }
  // Mirror water: the sunset's bands, bright near the shore.
  fenWater(c, bank, [P.t(F[3], 0.15), P.t(SK[2], 0.2), P.t(PU[3], 0.2), P.t(PU[2], 0.22)], P.t(WHITE, 0.15), 503);
  mist(c, 24, 7, P.t(SK[3], 0.25), 504, 0.55);
  mist(c, 9, 4, P.t(PU[3], 0.2), 505, 0.4);
  // Will-o'-the-wisps far away: a few small cold lights.
  for (let x = c.xa + 40; x < c.xb; x += 140 + r() * 160) {
    const h = 20 + r() * 14;
    P.rect(Math.round(x), h, 2, 2, P.t(S[3], 0));
    P.px(Math.round(x), h - 2, P.t(G[3], 0.2));
  }
}

function fenMid(c: Ctx): void {
  const { P } = c;
  const waterTop = 24;
  const n = fbm(511, [
    [90, 2],
    [30, 1],
  ]);
  const water = (x: number): number => waterTop + n(x) * 0.5;
  fenWater(c, water, [P.t(SK[3], 0.2), P.t(PU[3], 0.2), P.t(PU[2], 0.2), P.t(PU[1], 0.22)], P.t(F[3], 0.1), 512);
  const r = rng(513);
  const hummock = P.t(PU[0], 0.25);
  const reflect = P.t(PU[1], 0.3);
  const tree = P.t(INK[1], 0.12);
  // Dead trees on hummocks, tallest in the middle of the fen.
  for (let x = c.xa + 30 + r() * 40; x < c.xb; x += 110 + r() * 170) {
    const tp = taper(c, x, 140, 0.25);
    const hgt = (110 + r() * 150) * tp;
    if (hgt < 40) continue;
    const hw = 16 + r() * 18;
    P.ellipse(x, waterTop + 1, hw, 5, hummock);
    deadTree(c, x, waterTop + 3, hgt, tree, 514 + Math.round(x), reflect, waterTop);
  }
  // Hummocks under the landmark props.
  for (const s of c.seats) P.ellipse(s, waterTop + 1, 34, 4, hummock);
  mist(c, 44, 9, P.t(SK[3], 0.12), 515, 0.5);
  mist(c, 82, 6, P.t(PU[3], 0.1), 516, 0.35);
}

/* =================================================================== moor */

function moorFar(c: Ctx): void {
  const { P } = c;
  const vx = c.len * 0.56;
  const valley = (x: number): number => 1 - 0.8 * Math.exp(-(((x - vx) / 80) ** 2));
  // The far range seen through the valley.
  range(c, {
    seed: 601,
    gap: [60, 110],
    height: (x, r) => (95 + r * 55) * taper(c, x, 160, 0.3),
    slope: [1.4, 2.2],
    jag: 0.3,
    lit: P.t(PU[2], 0.62),
    shade: P.t(PU[1], 0.6),
    snow: P.t(SK[3], 0.45),
    snowShade: P.t(PU[3], 0.5),
    snowLine: 125,
    snowDepth: 12,
  });
  // The giant range: jagged peaks about twice as tall as anything before, low enough that a view at height
  // still sees sky above them.
  const big = range(c, {
    seed: 602,
    gap: [150, 250],
    height: (x, r) => (150 + r * 70) * valley(x) * taper(c, x, 420, 0.15, 300, 0.4),
    slope: [2.7, 3.8],
    facets: true,
    jag: 0.9,
    lit: P.t(PU[1], 0.16),
    shade: P.t(PU[0], 0.1),
    snow: P.t(SK[3], 0.08),
    snowShade: P.t(SK[1], 0.2),
    snowLine: 170,
    snowDepth: 18,
    rim: P.t(F[2], 0.12),
  });
  // A far waterfall down the valley's left wall, with spray at its foot.
  const wx = vx - 92;
  const wTop = Math.min(big(wx) - 14, 300);
  for (let h = 60; h < wTop; h++)
    for (let d = 0; d < 3; d++) {
      const col = d === 1 ? P.t(WHITE, 0.08) : (h + d * 5) % 9 < 3 ? P.t(S[2], 0.25) : P.t(S[3], 0.15);
      P.px(Math.round(wx + d + (wTop - h) * 0.03), h, col);
    }
  P.ellipse(wx + 2, 62, 12, 6, P.t(CREAM, 0.3));
  // Nearer ridges of the far plane.
  const f = fbm(603, [
    [200, 36],
    [70, 12],
  ]);
  hills(c, (x) => 58 + f(x) * 0.6 * taper(c, x, 120, 0.4), P.t(PU[0], 0.32), P.t(R[1], 0.3), 1);
}

function moorMid(c: Ctx): void {
  const { P } = c;
  const f = fbm(611, [
    [320, 70],
    [110, 22],
    [40, 6],
  ]);
  const ridge = (x: number): number => (70 + f(x) * 0.5) * taper(c, x, 200, 0.3, 260, 0.6);
  // Heather purple, little haze: toward the orange horizon a stronger haze turns it brown.
  hills(c, ridge, P.t(PU[1], 0.12), undefined, 1, P.t(PU[0], 0.1));
  // Standing stones on the crests: dark slabs against the sky.
  const stone = P.t(INK[1], 0.15);
  let last = -1e9;
  for (let x = Math.ceil(c.xa) + 30; x < c.xb - 30; x++) {
    const h = ridge(x);
    if (h < 80 || x - last < 260) continue;
    if (!(h >= ridge(x - 12) && h >= ridge(x + 12))) continue;
    last = x;
    const r = rng(612 + x);
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const sx = x - (n * 9) / 2 + k * 9 + (r() - 0.5) * 3;
      const sw = 4 + Math.floor(r() * 3);
      const sh = 10 + r() * 12;
      const base = ridge(sx) - 3;
      P.poly(
        [
          [sx, base],
          [sx + 0.5, base + sh],
          [sx + sw - 0.5, base + sh - 1.5],
          [sx + sw, base],
        ],
        stone
      );
    }
    if (n >= 4) P.rect(x - 9, ridge(x) + 18, 16, 3, stone);
  }
  // A front band of dark heather.
  const g = fbm(613, [
    [150, 10],
    [50, 4],
  ]);
  hills(c, seated(c, (x) => 34 + g(x)), P.t(G[0], 0.2), P.t(PU[2], 0.2), 2);
}

/* ================================================================== coast */

function sea(c: Ctx, top: number, deep: Rgb, light: Rgb, glint: Rgb, seed: number): void {
  const { P } = c;
  P.profile(c.xa, c.xb, () => top, (_, h) => (h > top - 2 ? light : deep));
  const r = rng(seed);
  for (let k = 0; k < (c.xb - c.xa) / 7; k++) {
    const x = c.xa + r() * (c.xb - c.xa);
    const h = top - 2 - r() * Math.min(top, 30) * r();
    const len = 3 + r() * 14;
    for (let i = 0; i < len; i++) P.px(Math.round(x + i), Math.round(h), glint);
  }
}

/** A wrecked mast leaning out of the sea, with a yard and a torn sail. */
function mast(c: Ctx, x: number, h0: number, len: number, lean: number, col: Rgb, sail: Rgb, thick: number): void {
  const { P } = c;
  const ex = x + Math.sin(lean) * len;
  const eh = h0 + Math.cos(lean) * len;
  P.line(x, h0, ex, eh, col, thick);
  const yx = x + Math.sin(lean) * len * 0.72;
  const yh = h0 + Math.cos(lean) * len * 0.72;
  P.line(yx - len * 0.22, yh + len * 0.06, yx + len * 0.22, yh - len * 0.06, col, Math.max(1, thick - 1));
  P.poly(
    [
      [yx - len * 0.2, yh + len * 0.05],
      [yx + len * 0.05, yh - len * 0.01],
      [yx - len * 0.02, yh - len * 0.2],
      [yx - len * 0.12, yh - len * 0.14],
      [yx - len * 0.17, yh - len * 0.24],
    ],
    sail
  );
}

function coastFar(c: Ctx): void {
  const { P } = c;
  const top = 34;
  sea(c, top, P.t(B[0], 0.25), P.t(ST[2], 0.2), P.t(F[3], 0.25), 701);
  const rock = P.t(INK[1], 0.14);
  const rockL = P.t(ST[0], 0.12);
  const turf = P.t(G[0], 0.22);
  // The headland: tall black cliffs where the coast begins, a sheer face toward the sea.
  const hl = c.len * 0.17;
  const n = fbm(702, [
    [80, 30],
    [24, 10],
  ]);
  const head = (x: number): number => {
    if (x > hl + 40) return -Infinity;
    const plateau = 150 + n(x) * 0.5 + 70 * smooth01((hl - x) / 220);
    const face = x > hl ? plateau * (1 - smooth01((x - hl) / 40) ** 0.5) : plateau;
    // The headland rises out of whatever land comes before it: from sea level at the join, never a cut wall.
    const rise = c.first ? 1 : smooth01(x / 140);
    return Math.max(top, (face + n(x * 3) * 0.3) * rise);
  };
  P.profile(c.xa, c.xb, head, (x, h) => {
    const t = head(x);
    if (t - h < 3) return turf;
    // Strata: a few long ledges catching the light from the gap.
    const ledge = Math.round(h + x * 0.08) % 58;
    if (ledge < 2 && hash1(Math.floor((h + x * 0.08) / 58), Math.floor(x / 70)) < 0.6) return rockL;
    return rock;
  });
  // Sea stacks across the bay, some with arches.
  const r = rng(703);
  for (let x = hl + 120; x < c.xb - 30; x += 110 + r() * 170) {
    const tp = taper(c, x, 1, 1, 220, 0.3);
    const hh = (40 + r() * 90) * tp;
    const w = 14 + r() * 22;
    P.poly(
      [
        [x - w / 2 - 6, top - 2],
        [x - w / 2, hh * 0.85],
        [x - w / 4, hh],
        [x + w / 3, hh - 4],
        [x + w / 2, hh * 0.7],
        [x + w / 2 + 4, top - 2],
      ],
      (px) => (px < x - w / 4 ? rockL : rock)
    );
    P.rect(Math.round(x - w / 4), hh, Math.round(w / 2), 2, turf);
  }
  // The lighthouse on its own stack, with a long beam over the sea.
  const lx = c.len * 0.44;
  P.poly(
    [
      [lx - 26, top - 2],
      [lx - 16, 118],
      [lx + 14, 122],
      [lx + 24, top - 2],
    ],
    (px) => (px < lx - 6 ? rockL : rock)
  );
  const tw = 12;
  for (let h = 120; h < 186; h++) {
    const k = (h - 120) / 66;
    const half = tw / 2 - k * 2;
    const band = Math.floor((h - 120) / 9) % 2 === 0;
    for (let dx = -half; dx < half; dx++) P.px(Math.round(lx + dx), h, band ? P.t(WHITE, 0.25) : P.t(R[1], 0.25));
  }
  P.rect(lx - 4, 196, 8, 10, P.t(GO[3], 0));
  P.poly(
    [
      [lx - 7, 196],
      [lx, 206],
      [lx + 7, 196],
    ],
    rock
  );
  P.rect(lx - 6, 187, 12, 2, rock);
  // The beam: a long pale wedge drawn only into empty sky, so it passes behind the stacks.
  const beam = (dir: number, len: number, spread: number, col: Rgb): void => {
    for (let i = 4; i < len; i++) {
      const half = 2 + (i / len) * spread;
      const ch = 191 - i * 0.12;
      for (let d = -half; d <= half; d++) {
        const x = Math.round(lx + dir * i);
        const h = Math.round(ch + d);
        const edge = Math.abs(d) > half - 1.5;
        if (edge && bayer4(x, h) < 8) continue;
        // The beam fades out over its last half instead of ending on a flat edge.
        const fade = (i / len - 0.5) * 2;
        if (fade > 0 && bayer4(x, h) < fade * 16) continue;
        if (!P.has(x, h)) P.px(x, h, col);
      }
    }
  };
  // In a short coast the beam stays inside the zone.
  beam(1, Math.max(60, Math.min(330, c.len - lx - 30)), 24, P.t(GO[3], 0.35));
  beam(-1, 110, 10, P.t(GO[3], 0.5));
  // Wrecked masts out in the bay.
  for (const [t, len, lean] of [
    [0.62, 92, 0.32],
    [0.71, 64, -0.24],
    [0.86, 110, 0.18],
  ] as const)
    mast(c, c.len * t, top - 4, len, lean, rock, P.t(ST[2], 0.3), 2);
}

function coastMid(c: Ctx): void {
  const { P } = c;
  const base = 26;
  const deep = P.t(B[0], 0.12);
  const body = P.t(B[1], 0.14);
  const face = P.t(B[0], 0.05);
  const foam = P.t(WHITE, 0.06);
  const foamS = P.t(S[3], 0.12);
  sea(c, base, deep, foamS, foamS, 711);
  const r = rng(712);
  // Huge waves as bold shapes: a long back slope, a steep dark face, a curling foam lip.
  for (let xc = c.xa + 60 + r() * 80; xc < c.xb + 60; xc += 110 + r() * 170) {
    let calm = taper(c, xc, 200, 0.3);
    for (const s of c.seats) calm = Math.min(calm, smooth01((Math.abs(xc - s) - 40) / 120));
    const big = r();
    const A = (20 + big * big * 60) * calm;
    if (A < 24) continue;
    const wl = A * (1.8 + r() * 0.6);
    const wr = A * 0.42;
    const hAt = (x: number): number => {
      if (x < xc - wl || x > xc + wr) return -Infinity;
      if (x <= xc) return base + A * (1 - ((xc - x) / wl) ** 1.7);
      return base + A * (1 - ((x - xc) / wr) ** 0.75);
    };
    P.profile(Math.floor(xc - wl), Math.ceil(xc + wr), hAt, (x, h) => {
      const t = hAt(x);
      if (t - h < 4 + A * 0.03 && x > xc - wl * 0.45) return foam;
      if (x > xc - 2) return face;
      return body;
    });
    // The lip curls forward over the face.
    const lr = A * 0.11;
    P.ellipse(xc + lr * 0.9, base + A - lr * 0.6, lr * 1.25, lr, (x, h) => (h < base + A - lr * 1.0 && x > xc + lr * 0.6 ? null : foam));
    // Spray thrown above the crest.
    for (let k = 0; k < 3; k++) P.ellipse(xc + (r() - 0.3) * A * 0.4, base + A + 4 + r() * A * 0.2, 1.5 + r() * 2.5, 1.5 + r() * 2, foam);
  }
  // Black rocks between the waves.
  const rock = P.t(INK[1], 0.1);
  for (let x = c.xa + 200 + r() * 200; x < c.xb; x += 500 + r() * 500) {
    const hh = 36 + r() * 40;
    P.poly(
      [
        [x - 22, base - 4],
        [x - 12, hh * 0.8],
        [x - 2, hh],
        [x + 10, hh * 0.75],
        [x + 20, base - 4],
      ],
      rock
    );
  }
  // One great wreck: a broken hull ridge and a tall leaning mast.
  const wx = c.len * 0.62;
  P.ellipse(wx, base + 4, 34, 10, rock);
  mast(c, wx - 6, base + 8, 170, 0.28, rock, P.t(ST[2], 0.15), 3);
}

/* =================================================================== edge */

/** A floating island: a flat top, an inverted jagged cone, maybe a waterfall into nothing. */
function island(c: Ctx, x: number, h: number, w: number, seed: number, t: { top: Rgb; topL: Rgb; lit: Rgb; shade: Rgb; fall: Rgb; fall2: Rgb }, falls: boolean): void {
  const { P } = c;
  const r = rng(seed);
  const depth = w * (0.7 + r() * 0.5);
  const tipx = x + (r() - 0.5) * w * 0.3;
  P.poly(
    [
      [x - w / 2, h],
      [x + w / 2, h],
      [x + w * 0.32, h - depth * 0.45],
      [tipx + w * 0.08, h - depth * 0.8],
      [tipx, h - depth],
      [tipx - w * 0.12, h - depth * 0.7],
      [x - w * 0.36, h - depth * 0.35],
    ],
    (px) => (px < tipx - w * 0.05 ? t.lit : t.shade)
  );
  P.ellipse(x, h, w / 2 + 1, Math.max(2, w * 0.07), (px, ph) => (ph > h && px < x ? t.topL : t.top));
  if (falls) {
    const fx = Math.round(x + w * 0.38);
    const L = 50 + r() * 180;
    for (let k = 0; k < L; k++) {
      const hh = h - 2 - k;
      const fade = k / L;
      for (let d = 0; d < 2; d++) {
        if (fade > 0.5 && bayer4(fx + d, hh) < (fade - 0.5) * 32) continue;
        P.px(fx + d, hh, d === 0 ? t.fall : t.fall2);
      }
    }
  }
}

/** A glowing crystal spire: lit and shaded halves, a white core line, a bright tip. */
function spire(c: Ctx, x: number, h0: number, height: number, w: number, lit: Rgb, shade: Rgb, core: Rgb): void {
  const { P } = c;
  P.poly(
    [
      [x - w / 2, h0],
      [x - w * 0.3, h0 + height * 0.85],
      [x, h0 + height],
      [x + w * 0.35, h0 + height * 0.8],
      [x + w / 2, h0],
    ],
    (px) => (Math.abs(px - x) < 1 ? core : px < x ? lit : shade)
  );
}

/*
 * The Edge's planes (review 5, r5-04: a flat grey slab and tall pink pillars).
 * - What: the finale. A calm horizon of crystal mountains, a few giant crystal clusters as its landmark, islands above.
 * - Far: a continuous range (30 to 120 px) of faceted peaks, so no bare sky band shows at rest; three clusters up to
 *   about 210 px, broad based (width at least a quarter of the height), never needles. All blended 44 to 66% toward
 *   the sky colour at their height, so they sit back in the haze (the game adds its own haze on top).
 * - Mid: a continuous violet plateau with crystal tufts; it breaks into islands only over its last stretch before the
 *   rim. Clusters on it up to about 120 px, blended 30%: one clear value step darker than the far plane.
 * - Light from the upper left: each crystal has a lit left face, a pale core face, and a shaded right face.
 * - Read test: "crystal mountains at the end of the world, the sea falling off the edge".
 */

/** The Edge sky's colour at a height above the horizon (skies.ts edgeSky, smoothed): the haze target of its planes. */
function edgeSkyAt(h: number): Rgb {
  const stops: [number, Rgb][] = [
    [0, rgbOf(PU[3])],
    [40, rgbOf(S[2])],
    [120, rgbOf(S[1])],
    [320, rgbOf(B[2])],
    [520, rgbOf(B[1])],
  ];
  if (h <= 0) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [h1, c1] = stops[i]!;
    const [h0, c0] = stops[i - 1]!;
    if (h <= h1) {
      const t = (h - h0) / (h1 - h0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return stops[stops.length - 1]![1];
}

/** A palette tone blended `k` toward the Edge sky behind height h. */
function edgeTone(idx: number, k: number, h: number): Rgb {
  const a = rgbOf(idx);
  const b = edgeSkyAt(h);
  return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
}

/** The tones of one Edge plane: the share each crystal face keeps of the sky. */
interface EdgeHaze {
  lit: number;
  core: number;
  shade: number;
}

/**
 * One crystal prism: a pointed hexagonal column seen from the side, leaning `lean` radians (positive to the right),
 * standing at (x, h0). The lit left face, a narrow pale core face, and the shaded right face meet along the axis.
 */
function prism(c: Ctx, x: number, h0: number, height: number, w: number, lean: number, hz: EdgeHaze): void {
  const sx = Math.sin(lean);
  const sy = Math.cos(lean);
  const at = (u: number, v: number): [number, number] => [x + u * sy + v * sx, h0 - u * sx + v * sy];
  const pts = [at(-w / 2, -8), at(-w / 2, height * 0.74), at(-w * 0.1, height), at(w / 2, height * 0.7), at(w / 2, -8)];
  c.P.poly(pts, (px, ph) => {
    const u = (px - x) * sy - (ph - h0) * sx;
    const v = (px - x) * sx + (ph - h0) * sy;
    // The tip's two small faces catch the most light: the core runs from the axis to the tip.
    if (u < -w * 0.16 + (v > height * 0.74 ? (v - height * 0.74) * 0.25 : 0)) return edgeTone(B[3], hz.lit, ph);
    if (u < w * 0.1) return edgeTone(WHITE, hz.core, ph);
    return edgeTone(PU[2], hz.shade, ph);
  });
}

/** A cluster: one tall prism and smaller ones leaning out from its foot, like a geode's crown. */
function crystalCluster(c: Ctx, x: number, h0: number, height: number, seed: number, hz: EdgeHaze): void {
  const r = rng(seed);
  const w = height * (0.24 + r() * 0.06);
  // Back prisms first, so the main one stands in front.
  prism(c, x - w * 0.75, h0, height * (0.5 + r() * 0.12), w * 0.62, -0.32 - r() * 0.12, hz);
  prism(c, x + w * 0.8, h0, height * (0.42 + r() * 0.12), w * 0.56, 0.28 + r() * 0.12, hz);
  prism(c, x, h0, height, w, (r() - 0.5) * 0.08, hz);
  prism(c, x + w * 0.42, h0, height * 0.26, w * 0.4, 0.5, hz);
  prism(c, x - w * 0.5, h0, height * 0.2, w * 0.36, -0.55, hz);
}

/**
 * A range of faceted crystal peaks, drawn back to front: each peak a sharp tent with a lit left face, a pale core
 * wedge from the apex, and a shaded right face, over a low base band in the shade tone. Nothing where env is 0.
 */
function crystalRange(c: Ctx, seed: number, base: number, amp: [number, number], gap: [number, number], env: (x: number) => number, hz: EdgeHaze, endX = Infinity): void {
  const { P } = c;
  const r = rng(seed);
  // The base band runs at full height to endX and stops there as a cliff.
  const baseTop = (x: number): number => {
    if (x >= endX || env(Math.min(x, endX - 200)) < 0.05) return -Infinity;
    const b = base * env(Math.min(x, endX - 200));
    // The last px before the cliff break off in two steps, down the cliff face.
    const d = endX - x;
    return d > 24 ? b : d > 10 ? b + 6 - (24 - d) * 0.3 : b - (10 - d) * 2.4;
  };
  P.profile(c.xa, c.xb, baseTop, (_x, h) => edgeTone(PU[2], hz.shade, h));
  for (let x = c.xa - gap[1]; x < c.xb + gap[1]; x += gap[0] + r() * (gap[1] - gap[0])) {
    const e = env(x);
    const hh = (amp[0] + r() * (amp[1] - amp[0])) * e;
    const wl = hh * (1.0 + r() * 0.5) + 10;
    const wr = hh * (0.8 + r() * 0.4) + 10;
    const coreW = wr * (0.3 + r() * 0.2);
    if (hh < 6) continue;
    const top = base * e + hh;
    P.poly(
      [
        [x - wl, base * e - 4],
        [x, top],
        [x + wr, base * e - 4],
      ],
      (px, ph) => {
        if (px < x) return top - ph < 2 && Math.abs(px - x) < 3 ? edgeTone(WHITE, hz.core, ph) : edgeTone(B[3], hz.lit, ph);
        // The core wedge widens from the apex down.
        if (px - x < coreW * ((top - ph) / Math.max(1, hh))) return edgeTone(WHITE, hz.core, ph);
        return edgeTone(PU[2], hz.shade, ph);
      }
    );
  }
}

/** A drifting crystal shard: two prisms tip to tip (one up, one down), so it floats with no ground under it. */
function shard(c: Ctx, x: number, h: number, height: number, lean: number, hz: EdgeHaze): void {
  prism(c, x, h, height, height * 0.42, lean, hz);
  prism(c, x, h + 2, height * 0.55, height * 0.36, Math.PI + lean, hz);
}

/**
 * The mid-sky band of the Edge (a 30 m-high flight frame was mostly pale sky): calm, hazed floating islands crowned
 * with crystals, and small crystal shards drifting between them. Few and spread out, hazed toward the sky, never over
 * the first join, and none past the rim. `band` is the height range in px above the horizon.
 */
function edgeSkyBand(c: Ctx, seed: number, band: [number, number], islandGap: [number, number], shardGap: [number, number], isl: { top: Rgb; topL: Rgb; lit: Rgb; shade: Rgb; fall: Rgb; fall2: Rgb }, hz: EdgeHaze, rimX: number): void {
  const r = rng(seed);
  for (let x = c.xa + 60 + r() * islandGap[0]; x < Math.min(c.xb, rimX + 200); x += islandGap[0] + r() * (islandGap[1] - islandGap[0])) {
    const alt = band[0] + r() * (band[1] - band[0]);
    const w = 22 + r() * 18;
    const top = r() < 0.5;
    if (!c.first && x < 180) continue;
    island(c, x, alt, w, seed + Math.round(x), isl, r() < 0.3);
    // A small crystal crown on the island's top, leaning a little.
    if (top) crystalCluster(c, x + (r() - 0.5) * w * 0.3, alt - 1, w * (0.6 + r() * 0.3), seed + 7 + Math.round(x), hz);
    else prism(c, x - w * 0.15, alt - 1, w * (0.5 + r() * 0.3), w * 0.2, (r() - 0.5) * 0.4, hz);
  }
  for (let x = c.xa + 30 + r() * shardGap[0]; x < Math.min(c.xb, rimX + 120); x += shardGap[0] + r() * (shardGap[1] - shardGap[0])) {
    const alt = band[0] - 20 + r() * (band[1] - band[0] + 60);
    if (!c.first && x < 160) continue;
    shard(c, x, alt, 6 + r() * 8, (r() - 0.5) * 0.9, hz);
  }
}

/** The far plane: crystal mountains along the horizon, three giant clusters behind them, and hazed islands. */
function edgeFar(c: Ctx): void {
  const { P } = c;
  const hz: EdgeHaze = { lit: 0.54, core: 0.52, shade: 0.5 };
  // Where the world ends on this plane: the range drops into a cliff and the sea pours off it.
  const rimX = P.m(2800);
  const env = (x: number): number => (c.first ? 1 : 0.35 + 0.65 * smooth01((x + 20) / 220)) * smooth01((rimX - x) / 50);
  const r = rng(801);
  // The giant clusters, the finale's landmark, rising from behind the range; the last and tallest near the rim.
  for (const [m, hh] of [
    [2040, 150],
    [2330, 175],
    [2640, 210],
  ] as const) {
    const x = P.m(m);
    if (x < c.xa - 100 || x > c.xb + 100) continue;
    crystalCluster(c, x, 30, hh * env(x), 820 + m, { lit: 0.48, core: 0.44, shade: 0.46 });
  }
  // A back range, paler, and the front range, one step stronger.
  crystalRange(c, 803, 30, [30, 80], [70, 130], env, { lit: 0.66, core: 0.64, shade: 0.62 }, rimX);
  crystalRange(c, 804, 18, [14, 44], [60, 120], env, hz, rimX - 10);
  // The sea pours off the rim of the world: a curtain from the cliff top that thins into the stars.
  const fallA = edgeTone(WHITE, 0.3, 20);
  const fallB = edgeTone(S[2], 0.35, 20);
  for (let x = Math.floor(rimX); x < rimX + 16; x++) {
    const top = 30 - (x - rimX) * 0.5;
    for (let h = Math.round(top); h > -P.base; h--) {
      const fade = (top - h) / (top + P.base);
      if (bayer4(x, h) < fade * 20) continue;
      const s = Math.floor((h + x * 3) / 3) % 5;
      P.px(x, h, s < 2 ? fallA : fallB);
    }
  }
  // Islands, few and pale, smaller higher up; none over the first join.
  const isl = {
    top: edgeTone(G[2], 0.55, 300),
    topL: edgeTone(G[3], 0.5, 300),
    lit: edgeTone(PU[2], 0.6, 300),
    shade: edgeTone(PU[1], 0.6, 300),
    fall: edgeTone(WHITE, 0.4, 300),
    fall2: edgeTone(S[3], 0.45, 300),
  };
  for (let x = c.xa + 120 + r() * 80; x < Math.min(c.xb, rimX + 300); x += 150 + r() * 170) {
    if (!c.first && x < 160) continue;
    const alt = 170 + r() * 480;
    const w = (40 - alt * 0.03) * (0.6 + r() * 0.5);
    island(c, x, alt, w, 802 + Math.round(x), isl, r() < 0.4);
  }
  // The mid-sky band: pale crowned islands and drifting shards, behind the mid plane's.
  edgeSkyBand(c, 840, [140, 360], [120, 200], [55, 95], isl, { lit: 0.62, core: 0.6, shade: 0.58 }, rimX);
}

/** The mid plane: a continuous plateau with crystal tufts and clusters, breaking into islands just before the rim. */
function edgeMid(c: Ctx): void {
  const { P } = c;
  const endX = P.m(2834);
  const breakX = P.m(2700);
  const n = fbm(811, [
    [90, 7],
    [30, 3],
  ]);
  const gaps = noise(812, 46);
  // A plateau with a gentle rise and fall; past breakX the gaps grow until the land is gone past the rim.
  const land = (x: number): number => {
    if (x > endX) return -Infinity;
    if (x > breakX) {
      const k = (x - breakX) / Math.max(1, endX - breakX);
      if (gaps(x) > 0.75 - 0.6 * k) return -Infinity;
      return 36 + n(x) - 14 * k;
    }
    return 38 + n(x);
  };
  const f = seated(c, land);
  const hz = { lit: 0.3, core: 0.28, shade: 0.26 };
  // Clusters on the plateau, clear of the landmark seats; their feet sink into the land drawn after them.
  const r = rng(813);
  for (const [m, hh] of [
    [1930, 80],
    [2160, 110],
    [2420, 95],
    [2600, 120],
  ] as const) {
    let x = P.m(m);
    for (const s of c.seats) if (Math.abs(x - s) < 70) x = s + (x < s ? -70 : 70);
    if (x < c.xa || x > c.xb || x > breakX) continue;
    crystalCluster(c, x, f(x) - 6, hh * taper(c, x, 300, 0.4), 830 + m, hz);
  }
  const body = edgeTone(PU[1], 0.3, 20);
  const cap = edgeTone(PU[2], 0.28, 40);
  const capL = edgeTone(B[3], 0.3, 40);
  P.profile(c.xa, c.xb, f, (x, h) => {
    const t = f(x);
    if (t - h < 2) return capL;
    if (t - h < 5) return cap;
    return body;
  });
  // Small crystal tufts along the plateau top, so its edge is never one flat line.
  for (let x = c.xa + 40 + r() * 60; x < Math.min(c.xb, breakX); x += 70 + r() * 90) {
    if (c.seats.some((s) => Math.abs(x - s) < 40)) continue;
    const t = f(x);
    if (t === -Infinity) continue;
    const hh = 10 + r() * 16;
    prism(c, x, t - 3, hh, hh * 0.45, (r() - 0.5) * 0.5, hz);
    prism(c, x + hh * 0.35, t - 3, hh * 0.55, hh * 0.32, 0.45, hz);
  }
  // Islands broken off the rim, larger and nearer than the far plane's, high enough to clear the rest view.
  const isl = {
    top: edgeTone(G[2], 0.3, 260),
    topL: edgeTone(G[3], 0.25, 260),
    lit: edgeTone(PU[2], 0.32, 260),
    shade: edgeTone(PU[1], 0.32, 260),
    fall: edgeTone(WHITE, 0.2, 260),
    fall2: edgeTone(S[3], 0.25, 260),
  };
  for (let x = c.xa + 200 + r() * 100; x < c.xb; x += 320 + r() * 300) {
    if (!c.first && x < 260) continue;
    const alt = 200 + r() * 200;
    const w = 30 + r() * 30;
    island(c, x, alt, w, 814 + Math.round(x), isl, r() < 0.5);
  }
  // The mid-sky band, one value step stronger than the far plane's, and sparser.
  edgeSkyBand(c, 860, [130, 320], [240, 340], [100, 150], isl, { lit: 0.36, core: 0.34, shade: 0.32 }, endX);
}

/* ================================================================= beyond */

/** The Beyond's tones for 400 m cycle k: violet, blue, teal, rose, then again. */
function beyondTones(P: Plane, k: number, haze: number): { top: Rgb; topL: Rgb; lit: Rgb; shade: Rgb; fall: Rgb; fall2: Rgb; spireL: Rgb; spireS: Rgb } {
  const sets = [
    { top: G[2], topL: G[3], lit: PU[1], shade: PU[0], spireL: S[3], spireS: PU[2] },
    { top: S[2], topL: S[3], lit: B[1], shade: B[0], spireL: S[3], spireS: B[2] },
    { top: G[3], topL: WHITE, lit: G[1], shade: G[0], spireL: G[3], spireS: S[1] },
    { top: GO[3], topL: WHITE, lit: PU[2], shade: R[0], spireL: PU[3], spireS: R[1] },
  ];
  const t = sets[((k % sets.length) + sets.length) % sets.length] ?? sets[0]!;
  return {
    top: P.t(t.top, haze),
    topL: P.t(t.topL, haze),
    lit: P.t(t.lit, haze),
    shade: P.t(t.shade, haze),
    fall: P.t(S[3], haze * 0.5),
    fall2: P.t(WHITE, haze * 0.6),
    spireL: P.t(t.spireL, haze * 0.5),
    spireS: P.t(t.spireS, haze),
  };
}

/** World metre of local x in the current frame. */
function metreOf(P: Plane, x: number): number {
  return (x + P.ox - P.origin) / P.ppm;
}

/** Far plane of the Beyond: islands at every height and thin crystal spires, cycling hue each 400 m. */
function beyondFar(c: Ctx): void {
  const { P } = c;
  const r = rng(851);
  for (let x = c.xa + r() * 80; x < c.xb; x += 90 + r() * 130) {
    const k = Math.floor((metreOf(P, x) - 2800) / 400);
    const t = beyondTones(P, k, 0.3);
    const alt = 90 + r() * 560;
    const w = (64 - alt * 0.05) * (0.5 + r() * 0.6);
    island(c, x, alt, w, 852 + Math.round(x), t, r() < 0.5);
  }
  for (let x = c.xa + 140 + r() * 140; x < c.xb; x += 420 + r() * 380) {
    const t = beyondTones(P, Math.floor((metreOf(P, x) - 2800) / 400), 0.3);
    spire(c, x, 30, 60 + r() * 55, 10 + r() * 6, t.spireL, t.spireS, P.t(WHITE, 0.1));
  }
}

/** Mid plane of the Beyond: a low chain of island tops (the landmarks stand on them) and nearer islands above. */
function beyondMid(c: Ctx): void {
  const { P } = c;
  const n = fbm(861, [
    [80, 7],
    [28, 3],
  ]);
  const gaps = noise(862, 70);
  const land = (x: number): number => (gaps(x) > 0.45 ? -Infinity : 30 + n(x));
  const f = seated(c, land);
  P.profile(c.xa, c.xb, f, (x, h) => {
    const t = beyondTones(P, Math.floor((metreOf(P, x) - 2800) / 400), 0.16);
    const top = f(x);
    if (top - h < 2) return t.topL;
    if (top - h < 4) return t.top;
    return top - h > 22 ? t.shade : t.lit;
  });
  const r = rng(863);
  for (let x = c.xa + 120 + r() * 120; x < c.xb; x += 200 + r() * 240) {
    const t = beyondTones(P, Math.floor((metreOf(P, x) - 2800) / 400), 0.14);
    island(c, x, 120 + r() * 220, 26 + r() * 30, 864 + Math.round(x), t, r() < 0.6);
  }
}


/* ================================================================== dunes */

/**
 * A dune field: each dune a gentle windward slope up to a sharp crest and a
 * steep slip face behind it. Returns the height profile; the colour reads the
 * slope, so windward faces (lit from the upper left) are light and slip faces
 * are in shade, with a 1 px bright crest line.
 */
function duneField(c: Ctx, seed: number, base: number, amp: [number, number], gap: [number, number], tones: { lit: Rgb; body: Rgb; shade: Rgb; crest: Rgb }, env: (x: number) => number): (x: number) => number {
  const r = rng(seed);
  type Dune = { x: number; h: number; wl: number; wr: number };
  const dunes: Dune[] = [];
  for (let x = c.xa - gap[1]; x < c.xb + gap[1]; x += gap[0] + r() * (gap[1] - gap[0])) {
    const h = (amp[0] + r() * (amp[1] - amp[0])) * env(x);
    dunes.push({ x, h, wl: h * (3.2 + r() * 1.4), wr: h * (1.1 + r() * 0.4) });
  }
  const f = (x: number): number => {
    let best = base;
    for (const d of dunes) {
      const t = x < d.x ? 1 - (d.x - x) / d.wl : 1 - (x - d.x) / d.wr;
      if (t <= 0) continue;
      const v = base + d.h * (x < d.x ? smooth01(t) : t ** 0.8);
      if (v > best) best = v;
    }
    return best;
  };
  c.P.profile(c.xa, c.xb, f, (x, h) => {
    const top = f(x);
    const slip = f(x + 2) < top - 0.8;
    if (top - h < 1.2) return slip ? tones.body : tones.crest;
    if (slip) return tones.shade;
    return top - h < 6 ? tones.lit : tones.body;
  });
  return f;
}

/** A palm: a leaning trunk and five drooping fronds, in two flat tones. */
function palm(c: Ctx, x: number, h0: number, height: number, lean: number, trunk: Rgb, leaf: Rgb, leafL: Rgb): void {
  const { P } = c;
  for (let h = 0; h < height; h++) {
    const px = x + lean * (h / height) ** 1.5 * height * 0.3;
    P.rect(Math.round(px - 1), h0 + h, 3, 1, h % 5 === 0 ? leaf : trunk);
  }
  const tx = x + lean * height * 0.3;
  const th = h0 + height;
  for (const [dir, len, droop] of [
    [-1, 1, 0.5],
    [1, 1, 0.5],
    [-1, 0.7, 0.15],
    [1, 0.75, 0.2],
    [0.2, 0.55, -0.4],
  ] as const) {
    const L = height * 0.42 * len;
    for (let i = 0; i < L; i++) {
      const t = i / L;
      const fx = tx + dir * i;
      const fh = th - droop * L * t * t + (1 - t) * 2 - (dir === 0.2 ? -i * 0.6 : 0);
      const w = Math.max(1, Math.round(3 * (1 - t)));
      P.rect(Math.round(fx), Math.round(fh) + w, 1, w + 1, i < L * 0.4 ? leafL : leaf);
    }
  }
}

function dunesFar(c: Ctx): void {
  const { P } = c;
  // Flat-topped mesas, far and pale, with a darker band where the cap rock overhangs.
  const r = rng(1401);
  for (let x = c.xa + 40 + r() * 80; x < c.xb; x += 140 + r() * 180) {
    const tp = taper(c, x, 120, 0.3);
    const mh = (90 + r() * 80) * tp;
    if (mh < 30) continue;
    const mw = 60 + r() * 90;
    const lit = P.t(SK[2], 0.5);
    const shade = P.t(E[2], 0.5);
    const cap = P.t(SK[3], 0.45);
    P.poly(
      [
        [x - mw / 2 - mh * 0.35, 0],
        [x - mw / 2, mh],
        [x + mw / 2, mh],
        [x + mw / 2 + mh * 0.45, 0],
      ],
      (px, ph) => (ph > mh - 3 ? cap : px > x + mw / 2 - 2 ? shade : ph > mh - 9 ? shade : lit)
    );
  }
  // One ruined tower far off, on a low rise: the zone's landmark in the far plane.
  const tx = c.len * 0.62;
  const stone = P.t(SK[2], 0.42);
  const stoneS = P.t(E[2], 0.42);
  P.poly(
    [
      [tx - 9, 30],
      [tx - 8, 104],
      [tx - 3, 110],
      [tx + 1, 104],
      [tx + 4, 116],
      [tx + 9, 100],
      [tx + 9, 30],
    ],
    (px) => (px > tx + 4 ? stoneS : stone)
  );
  P.rect(tx - 2, 92, 3, 6, P.t(E[1], 0.4));
  duneField(c, 1402, 22, [16, 34], [90, 170], { lit: P.t(CREAM, 0.4), body: P.t(E[3], 0.45), shade: P.t(GO[3], 0.4), crest: P.t(WHITE, 0.35) }, (x) => taper(c, x, 80, 0.4));
}

function dunesMid(c: Ctx): void {
  const { P } = c;
  const f = duneField(c, 1411, 22, [40, 78], [160, 300], { lit: P.t(CREAM, 0.3), body: P.t(E[3], 0.36), shade: P.t(E[2], 0.38), crest: P.t(WHITE, 0.3) }, (x) => taper(c, x, 160, 0.35));
  // A few palms in the hollows: an oasis now and then.
  const r = rng(1412);
  for (let x = c.xa + 120 + r() * 200; x < c.xb - 40; x += 360 + r() * 420) {
    if (x > c.len - 100) break;
    const h0 = f(x) - 2;
    palm(c, x, h0, 34 + r() * 14, 0.5, P.t(W[1], 0.3), P.t(G[1], 0.3), P.t(G[2], 0.3));
    palm(c, x + 14, h0, 26 + r() * 10, -0.4, P.t(W[1], 0.3), P.t(G[1], 0.3), P.t(G[2], 0.3));
  }
  // A low front ridge of sand where the landmarks stand.
  const g = fbm(1413, [
    [160, 6],
    [60, 3],
  ]);
  hills(c, seated(c, (x) => 22 + g(x)), P.t(E[3], 0.3), P.t(CREAM, 0.3), 2, P.t(GO[3], 0.3));
}

/* ================================================================== grove */

/** A toadstool on the plane: a pale stem and a domed cap lit from the upper left, with round spots. */
function toadstoolOn(c: Ctx, x: number, h0: number, height: number, capR: number, t: GroveTones, seed: number): void {
  const { P } = c;
  const sw = Math.max(3, capR * 0.32);
  for (let dx = -sw / 2; dx < sw / 2; dx++) {
    const lean = 0;
    P.vspan(Math.round(x + dx + lean), h0 + height, dx > sw / 2 - Math.max(1, sw / 3) ? t.stemS : t.stem, h0 - 2);
  }
  const capH = capR * 0.62;
  // The gills: a flat darker band under the cap rim.
  P.ellipse(x, h0 + height, capR * 0.92, Math.max(2, capR * 0.12), t.gill);
  P.ellipse(x, h0 + height, capR, capH, (px, ph) => {
    if (ph < h0 + height) return null;
    const u = ((px - x) / capR - (ph - h0 - height) / capH) * 0.7;
    if (u < -0.42) return t.capL;
    if ((px - x) / capR > 0.5) return t.capS;
    return t.cap;
  });
  const r = rng(seed);
  const n = Math.max(2, Math.round(capR / 7));
  for (let k = 0; k < n; k++) {
    const sx = x + (r() - 0.5) * capR * 1.2;
    const sh = h0 + height + capH * (0.25 + r() * 0.5);
    const sr = Math.max(1.5, capR * (0.08 + r() * 0.06));
    if (P.has(sx, sh)) P.ellipse(sx, sh, sr, sr * 0.8, (px, ph) => (P.has(px, ph) ? t.spot : null));
  }
}

type GroveTones = { cap: Rgb; capL: Rgb; capS: Rgb; stem: Rgb; stemS: Rgb; spot: Rgb; gill: Rgb };

/**
 * Toadstool tones: four candy caps (red, violet, sky, gold), hazed toward the horizon.
 * `deep` moves the cap and stem ramps one step darker (the mid plane), so its toadstools stand clear of the pale far plane.
 */
function groveTones(P: Plane, haze: number, k: number, deep = false): GroveTones {
  const caps = [
    [R[2], R[3], R[1], R[1], R[2], R[0]],
    [PU[2], PU[3], PU[1], PU[1], PU[2], PU[0]],
    [S[1], S[2], S[0], B[2], S[1], B[1]],
    [GO[2], GO[3], F[2], F[1], GO[2], GO[0]],
  ] as const;
  const cap = caps[((k % caps.length) + caps.length) % caps.length] ?? caps[0];
  if (deep) return { cap: P.t(cap[3], haze), capL: P.t(cap[4], haze), capS: P.t(cap[5], haze), stem: P.t(SK[2], haze), stemS: P.t(SK[1], haze), spot: P.t(SK[3], haze), gill: P.t(SK[0], haze) };
  return { cap: P.t(cap[0], haze), capL: P.t(cap[1], haze), capS: P.t(cap[2], haze), stem: P.t(CREAM, haze), stemS: P.t(SK[3], haze), spot: P.t(WHITE, haze * 0.8), gill: P.t(SK[2], haze) };
}

/**
 * The far plane: hazed lilac hills with sparse, low toadstool trees, then a pale mint moss ridge.
 * Every tone is half way to the horizon, so this plane is the palest after the sky's glow.
 */
function groveFar(c: Ctx): void {
  const { P } = c;
  const f = fbm(1501, [
    [220, 22],
    [80, 8],
  ]);
  const back = (x: number): number => (64 + f(x)) * taper(c, x, 120, 0.5);
  hills(c, back, P.t(PU[2], 0.55), P.t(PU[3], 0.45), 2);
  // Far toadstool trees standing on the hills: few, low, and pale.
  const r = rng(1502);
  for (let x = c.xa + 30 + r() * 60; x < c.xb; x += 140 + r() * 180) {
    const tp = taper(c, x, 160, 0.3);
    const ht = (26 + r() * 30) * tp;
    if (ht < 22) continue;
    toadstoolOn(c, x, back(x) - 6, ht, (12 + r() * 10) * (0.7 + 0.3 * tp), groveTones(P, 0.58, Math.floor(r() * 4)), 1503 + Math.round(x));
  }
  const g = fbm(1504, [
    [120, 8],
    [40, 3],
  ]);
  hills(c, (x) => 30 + g(x), P.t(S[2], 0.4), P.t(S[3], 0.3), 2);
  // Firefly lights over the far moss.
  for (let x = c.xa + 20; x < c.xb; x += 40 + r() * 70) {
    const h = 40 + r() * 60;
    P.rect(Math.round(x), h, 2, 2, P.t(GO[3], 0.05));
  }
}

/**
 * The mid plane: lone toadstools with one small one at the foot, wide gaps of far plane between them,
 * in the deep ramp; then a mint moss bank, the strongest backdrop tone, under the play line.
 */
function groveMid(c: Ctx): void {
  const { P } = c;
  const r = rng(1511);
  const n = Math.max(2, Math.round(c.len / 340));
  for (let g = 0; g < n; g++) {
    const gx = c.len * ((g + 0.5) / n) + (r() - 0.5) * (c.len / n) * 0.3;
    const tp = taper(c, gx, 180, 0.35, 220, 0.35);
    const big = (38 + r() * 22) * tp;
    const k = Math.floor(r() * 4);
    const side = r() < 0.5 ? -1 : 1;
    toadstoolOn(c, gx, 22, big, (16 + r() * 6) * (0.7 + 0.3 * tp), groveTones(P, 0.16, k, true), 1512 + g);
    toadstoolOn(c, gx + side * (22 + r() * 8), 22, big * 0.42, 10 * (0.7 + 0.3 * tp), groveTones(P, 0.16, k + 1, true), 1520 + g);
  }
  // Moss mounds over the stems' feet, where the landmarks stand.
  const u = fbm(1513, [
    [110, 8],
    [36, 4],
  ]);
  hills(c, seated(c, (x) => 24 + u(x)), P.t(G[1], 0.48), P.t(G[2], 0.42), 2, P.t(G[1], 0.4));
  // A nearer, lower bank one step deeper, so the band over the play line steps toward the ground instead of lying flat.
  const v = fbm(1514, [
    [70, 4],
    [24, 2],
  ]);
  hills(c, (x) => 6 + v(x), P.t(G[1], 0.36), P.t(G[2], 0.34), 2);
  // The moss bank, broken up gently (review: a plain mint band): a soft texture ramp of lighter speckles on the high
  // bank and deeper ones low down, low moss clumps along the near bank, and small toadstools between them.
  const hi = seated(c, (x) => 24 + u(x));
  for (let x = c.xa; x < c.xb; x += 3) {
    const top = hi(x);
    for (let h = -60; h < top - 3; h += 3) {
      const q = r();
      const up = Math.max(0, (h + 60) / Math.max(1, top + 60));
      if (q < 0.22 * up) P.rect(Math.round(x + r() * 2), h, 1, 1, P.t(G[2], 0.4));
      else if (q > 1 - 0.18 * (1 - up)) P.rect(Math.round(x + r() * 2), h, 1, 1, P.t(G[0], 0.42));
    }
  }
  // Low clumps on two rows: along the near bank's top, and lower down on the bank's face.
  for (let x = c.xa + 20; x < c.xb - 20; x += 40 + r() * 60) {
    const low = r() < 0.5;
    const w = (low ? 14 : 10) + r() * 10;
    const hh = (low ? 4 : 3) + r() * 4;
    const base = low ? -18 - r() * 24 : 6 + v(x) - 1;
    for (let dx = -w / 2; dx <= w / 2; dx++) {
      const t = 2 * dx / w;
      const top = base + hh * Math.sqrt(Math.max(0, 1 - t * t));
      P.vspan(Math.round(x + dx), top, dx < 0 ? P.t(G[2], 0.32) : P.t(G[1], 0.32), base - 1);
      if (dx < 0 && dx > -w / 2 + 1) P.rect(Math.round(x + dx), Math.round(top), 1, 1, P.t(G[3], 0.3));
    }
    if (r() < 0.45) {
      const sx = x + (r() < 0.5 ? -1 : 1) * (w / 2 + 6 + r() * 8);
      toadstoolOn(c, sx, low ? base : 6 + v(sx) - 1, 7 + r() * 5, 3.5 + r() * 2, groveTones(P, 0.2, Math.floor(r() * 4), true), 1530 + Math.round(x));
    }
  }
  for (let x = c.xa + 10; x < c.xb; x += 30 + r() * 50) P.rect(Math.round(x), 40 + r() * 60, 2, 2, P.t(GO[3], 0));
}

/* ================================================================== ridge */

/** A snow-laden pine: three stacked tiers, lit on the left, each tier's top under snow. */
function snowPine(c: Ctx, x: number, h0: number, height: number, t: { lit: Rgb; shade: Rgb; snow: Rgb; snowS: Rgb; trunk: Rgb }): void {
  const { P } = c;
  P.rect(Math.round(x - 1), h0 + height * 0.18, 3, height * 0.18 + 2, t.trunk);
  const w = height * 0.62;
  for (let i = 0; i < 3; i++) {
    const bot = h0 + height * (0.14 + i * 0.25);
    const top = bot + height * (0.48 - i * 0.06);
    const hw = (w / 2) * (1 - i * 0.24);
    P.poly(
      [
        [x - hw, bot],
        [x, top],
        [x + hw, bot],
      ],
      (px, ph) => {
        const snowy = top - ph < (top - bot) * 0.34 || (ph - bot < 2.5 && Math.abs(px - x) > hw * 0.35 && (Math.round(px) & 3) !== 0);
        if (snowy) return px < x + 1 ? t.snow : t.snowS;
        return px < x ? t.lit : t.shade;
      }
    );
  }
}

function ridgeFar(c: Ctx): void {
  const { P } = c;
  // Tall peaks under deep snow, pale and far: icy blue rock, white caps.
  range(c, {
    seed: 1601,
    gap: [90, 170],
    height: (x, r) => (170 + r * 130) * taper(c, x, 220, 0.25),
    slope: [1.5, 2.3],
    jag: 0.35,
    lit: P.t(S[2], 0.4),
    shade: P.t(S[1], 0.42),
    snow: P.t(WHITE, 0.15),
    snowShade: P.t(ST[3], 0.3),
    snowLine: 130,
    snowDepth: 60,
  });
  // Nearer white shoulders with dark pine bands along their feet.
  const f = fbm(1602, [
    [200, 24],
    [70, 8],
  ]);
  hills(c, (x) => (70 + f(x)) * taper(c, x, 120, 0.5), P.t(ST[3], 0.32), P.t(WHITE, 0.25), 2, P.t(S[2], 0.35));
  const r = rng(1603);
  for (let x = c.xa + r() * 20; x < c.xb; x += 8 + r() * 14) {
    if (r() < 0.3) continue;
    snowPine(c, x, 22, 18 + r() * 12, { lit: P.t(G[1], 0.45), shade: P.t(G[0], 0.45), snow: P.t(WHITE, 0.25), snowS: P.t(ST[3], 0.3), trunk: P.t(W[0], 0.45) });
  }
  hills(c, (x) => 22 + fbm(1604, [[90, 3]])(x), P.t(ST[3], 0.3), P.t(WHITE, 0.25), 1);
}

function ridgeMid(c: Ctx): void {
  const { P } = c;
  const f = fbm(1611, [
    [300, 40],
    [110, 14],
  ]);
  const slope = (x: number): number => (60 + f(x) * 0.8) * taper(c, x, 180, 0.4);
  hills(c, slope, P.t(ST[3], 0.16), P.t(WHITE, 0.12), 2, P.t(S[2], 0.18));
  // Groves of snowy pines climbing the slopes, the tallest near each grove's middle, sky and snow between groves.
  const r = rng(1612);
  const tones = { lit: P.t(G[1], 0.2), shade: P.t(G[0], 0.18), snow: P.t(WHITE, 0.1), snowS: P.t(ST[3], 0.16), trunk: P.t(W[0], 0.2) };
  const groves = Math.max(3, Math.round(c.len / 200));
  for (let g = 0; g < groves; g++) {
    const gx = c.len * ((g + 0.5) / groves) + (r() - 0.5) * (c.len / groves) * 0.3;
    const n = 4 + Math.floor(r() * 4);
    const trees = Array.from({ length: n }, (_, i) => {
      const off = (i - (n - 1) / 2) * (12 + r() * 6);
      const mid = 1 - Math.abs(i - (n - 1) / 2) / n;
      return { x: gx + off, h: (34 + r() * 14 + mid * 26) * taper(c, gx + off, 160, 0.5) };
    }).sort((a, b) => a.h - b.h);
    for (const t of trees) snowPine(c, t.x, slope(t.x) - 8 - r() * 6, t.h, tones);
  }
  const u = fbm(1613, [
    [130, 6],
    [44, 3],
  ]);
  hills(c, seated(c, (x) => 24 + u(x)), P.t(S[3], 0.2), P.t(WHITE, 0.16), 2, P.t(S[2], 0.24));
}


/* ================================================================== ember */

/*
 * The Ember Foothills (rework 2026-11-19, advisor: the first cut lost the
 * mock's drama). Dark crimson volcano cones fill about a third of the view,
 * each with a glowing crater and bright lava rivers; a dark smoke plume
 * leans off the tallest; a glowing lava sea lies on the horizon, right behind
 * the play line, so the light is behind the actors. In the mid plane basalt
 * column clusters with red-hot caps and lobes of cooled lava stand in that
 * sea. Nothing pale, no flat bands.
 */

/** A volcano cone: steep top, flared foot, dark crimson faces, a hot crater with a glow over it, lava rivers. */
function volcano(c: Ctx, x: number, hgt: number, seed: number, haze: number): void {
  const { P } = c;
  const base = hgt * 1.15;
  const top = Math.max(5, hgt * 0.08);
  const nn = fbm(seed, [
    [23, 4],
    [7, 1.5],
  ]);
  const f = (px: number): number => {
    const d = Math.abs(px - x);
    if (d > base) return -Infinity;
    if (d < top) return hgt - 1 - (d > top - 2 ? 0 : 1);
    const t = (d - top) / (base - top);
    return hgt * (1 - t) ** 1.55 + nn(px) * (1 - t) * 0.9;
  };
  const rim = P.t(EM[2], haze);
  const lit = P.t(EM[1], haze);
  const mid = P.t(EM[0], haze);
  const shade = P.t(BA[1], haze);
  const gul = noise(seed + 7, 5);
  P.profile(x - base, x + base, f, (px, h) => {
    const top0 = f(px);
    const rel = h / hgt;
    // A thin rim of dusk light along the left skyline.
    if (px < x && top0 - h < 1.5) return rim;
    const litSide = px < x - top * 0.3 - (1 - rel) * base * 0.3;
    // Gullies: darker ribs running down the lit flank.
    if (litSide && top0 - h > 6 && gul(((px - x) / (hgt - h + 30)) * 200) > 0.55) return mid;
    if (litSide) return lit;
    if (px > x + top * 0.5 + (1 - rel) * base * 0.28) return shade;
    return mid;
  });
  // The crater's glow: the underside of the smoke lit hot, two flat lobes over the mouth.
  P.ellipse(x, hgt + top * 0.9, top * 1.6, top * 0.75, P.t(F[1], haze * 0.4));
  P.ellipse(x, hgt + top * 0.6, top * 1.0, top * 0.45, P.t(F[2], haze * 0.3));
  // The crater: a white-hot lip.
  P.rect(Math.round(x - top), Math.round(hgt + 1), Math.round(top * 2), 2, P.t(F[2], haze * 0.3));
  P.rect(Math.round(x - top + 2), Math.round(hgt + 1), Math.round(top * 2 - 4), 1, P.t(F[3], haze * 0.2));
  // Lava rivers: 2 to 3 px wide, a yellow core near the top cooling to red, forking now and then.
  const r = rng(seed + 3);
  const rivers = hgt < 80 ? 1 : 2 + Math.floor(r() * 2);
  const river = (x0: number, h0: number, len: number, drift: number, w0: number): void => {
    let px = x0;
    for (let i = 0; i < len; i++) {
      const h = h0 - i;
      px += (r() - 0.5) * 1.1 + drift;
      const t = i / len;
      const w = Math.max(1, Math.round(w0 * (1 - t * 0.6)));
      const core = t < 0.35 ? F[3] : t < 0.7 ? F[2] : F[1];
      const edge = t < 0.5 ? F[1] : F[0];
      P.px(Math.round(px) - 1, h, P.t(edge, haze * 0.3));
      for (let k = 0; k < w; k++) P.px(Math.round(px) + k, h, P.t(core, haze * 0.3));
      P.px(Math.round(px) + w, h, P.t(edge, haze * 0.3));
    }
  };
  for (let k = 0; k < rivers; k++) {
    const x0 = x + (k - (rivers - 1) / 2) * top * 0.8;
    const drift = (x0 - x) * 0.01 + (k - (rivers - 1) / 2) * 0.12;
    const len = hgt * (0.55 + r() * 0.3);
    river(x0, hgt, len, drift, hgt > 110 ? 3 : 2);
    // A fork part way down.
    if (hgt > 100 && r() < 0.7) river(x0 + drift * len * 0.4, hgt - len * 0.4, len * 0.45, drift + (r() < 0.5 ? -0.3 : 0.3), 2);
  }
}

/**
 * A dark smoke plume rising from a crater and leaning downwind: soft stacked
 * puffs, each a lumpy cluster of round blobs, lit from the upper left with a
 * dithered falloff into a dark lower right; the low puffs glow hot underneath.
 * The higher puffs are drawn first, so each lower one sits in front.
 */
function plume(c: Ctx, x: number, h0: number, size: number, seed: number, haze: number): void {
  const { P } = c;
  const r = rng(seed);
  const puffs: { cx: number; ch: number; rr: number; k: number }[] = [];
  for (let k = 0; k < 7; k++) {
    const rr = size * (0.6 + k * 0.22);
    puffs.push({ cx: x + k * k * size * 0.22 + k * size * 0.3 + (r() - 0.5) * 3, ch: h0 + size * 0.5 + k * size * 1.15, rr, k });
  }
  for (const p of puffs.reverse()) {
    const hz = haze + p.k * 0.03;
    const t = { light: P.t(BA[3], hz), body: P.t(BA[2], hz), dark: P.t(BA[1], hz), under: P.t(p.k < 2 ? F[1] : EM[2], hz + 0.02) };
    // Three to four blobs: a big one and smaller ones on its shoulders, so the outline is lumpy, never a disc.
    const blobs: [number, number, number][] = [[p.cx, p.ch, p.rr]];
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 1.4 + 0.3 + r() * 0.4;
      blobs.push([p.cx + Math.cos(a) * p.rr * 0.65, p.ch + Math.sin(a) * p.rr * 0.45, p.rr * (0.5 + r() * 0.2)]);
    }
    const lx = p.cx - p.rr * 0.4;
    const lh = p.ch + p.rr * 0.45;
    for (const [bx, bh, br] of blobs)
      P.ellipse(bx, bh, br, br * 0.85, (px, ph) => {
        const d = Math.hypot(px - lx, ph - lh) / (p.rr * 1.25);
        const th = bayer4(Math.round(px), Math.round(ph)) / 16;
        if (p.k < 4 && ph < p.ch - p.rr * (0.35 + th * 0.25)) return t.under;
        if (d + (th - 0.5) * 0.18 < 0.5) return t.light;
        if (d + (th - 0.5) * 0.18 < 0.95) return t.body;
        return t.dark;
      });
  }
}

/** The lava sea on the horizon: a glowing band with drifting crust and bright ripples, down to the strip bottom. */
function lavaSea(c: Ctx, seaTop: (x: number) => number, haze: number): void {
  const { P } = c;
  const crust = noise(1705, 9);
  P.profile(c.xa, c.xb, seaTop, (x, h) => {
    const t = seaTop(x);
    const d = t - h;
    if (d < 1) return P.t(F[3], haze * 0.4);
    if (d < 3) return P.t(F[2], haze * 0.6);
    // Ripples: short bright dashes in rows; crust: darker drifting plates deeper down.
    const row = Math.floor(h / 3);
    const dash = hash1(Math.floor((x + row * 7) / 6) * 31 + row, 1704);
    if (h % 3 === 0 && dash < 0.22) return P.t(d < 8 ? F[3] : F[2], haze * 0.6);
    if (d > 5 && crust(x + h * 4) > 0.45 && dash > 0.5) return P.t(F[0], haze * 0.6);
    return P.t(d < 7 ? F[2] : F[1], haze * 0.6);
  });
}

function emberFar(c: Ctx): void {
  const { P } = c;
  // Cones close enough that one always stands in a phone view: tall ones behind, smaller ones in front.
  const r = rng(1701);
  const cones: { x: number; h: number; back: boolean }[] = [];
  let big = true;
  for (let x = c.xa + 40 + r() * 60; x < c.xb + 200; x += 110 + r() * 90) {
    const h = (big ? 135 + r() * 45 : 70 + r() * 35) * taper(c, x, 220, 0.25);
    cones.push({ x, h, back: big });
    big = !big;
  }
  const order = [...cones.filter((k) => k.back), ...cones.filter((k) => !k.back)];
  for (const [i, k] of order.entries()) {
    volcano(c, k.x, k.h, 1710 + i * 7, k.back ? 0.1 : 0.04);
    if (k.back && k.h > 120) plume(c, k.x + 3, k.h, 9 + k.h * 0.04, 1740 + i, 0.06);
  }
  // Dark rock islands on the sea's far shore, rim-lit by it.
  const f = fbm(1702, [
    [90, 10],
    [30, 4],
  ]);
  const shore = (x: number): number => (f(x) > 2 ? 16 + f(x) * 1.6 : -Infinity);
  hills(c, shore, P.t(EM[0], 0.04), P.t(F[1], 0.05), 1, P.t(BA[1], 0.04));
  const g = fbm(1703, [[40, 1.5]]);
  lavaSea(c, (x) => 13 + g(x), 0.05);
}

/**
 * A cluster of basalt columns standing in the lava sea: dark hexagonal pillars
 * of uneven height, joints between them, a lit left face, and caps that glow
 * red-hot (the sea's light from below and behind); a rim of lava light runs
 * up some right edges.
 */
function basaltCluster(c: Ctx, x: number, h0: number, n: number, tall: number, seed: number, haze: number): void {
  const { P } = c;
  const r = rng(seed);
  const cw = 9;
  const x0 = x - (n * cw) / 2;
  const t = {
    joint: P.t(BA[0], haze),
    left: P.t(BA[3], haze),
    body: P.t(BA[2], haze),
    right: P.t(BA[1], haze),
    cap: P.t(F[1], haze),
    capHot: P.t(F[2], haze),
    capEdge: P.t(EM[2], haze),
    rim: P.t(F[1], haze + 0.05),
  };
  for (let i = 0; i < n; i++) {
    const mid = 1 - Math.abs(i - (n - 1) / 2) / ((n + 1) / 2);
    const h = Math.round(h0 + tall * (0.35 + mid * 0.65) * (0.6 + r() * 0.55));
    const cx = Math.round(x0 + i * cw);
    for (let dx = 0; dx < cw; dx++) {
      const col = dx === 0 ? t.joint : dx <= 2 ? t.left : dx >= cw - 3 ? t.right : t.body;
      P.vspan(cx + dx, h, col, h0 - 8);
    }
    // Horizontal joints now and then: the columns are stacked blocks.
    for (let jh = h - 10 - Math.floor(r() * 8); jh > h0 + 4; jh -= 14 + Math.floor(r() * 12)) P.rect(cx + 1, jh, cw - 1, 1, t.joint);
    if (i % 3 === 1) P.vspan(cx + cw - 1, h - 3, t.rim, h0);
    // The cap: a hot top with a darker edge row under it.
    P.rect(cx, h + 2, cw, 1, t.capEdge);
    P.rect(cx + 1, h + 3, cw - 2, 1, t.cap);
    P.rect(cx + 2, h + 3, cw - 5, 1, t.capHot);
    P.rect(cx, h + 1, cw, 1, t.cap);
  }
}

/** A lobe of cooled lava: a dark rounded hummock with a hot rim along its top and glowing cracks. */
function lavaLobe(c: Ctx, x: number, w: number, hh: number, seed: number, haze: number): void {
  const { P } = c;
  const r = rng(seed);
  const top = (px: number): number => {
    const d = (px - x) / (w / 2);
    if (Math.abs(d) >= 1) return -Infinity;
    return hh * Math.sqrt(1 - d * d) + Math.sin(px * 0.35 + seed) * 0.8;
  };
  const fold = noise(seed + 11, 13);
  const cracks = new Set<number>();
  for (let k = 0; k < Math.max(1, Math.round(w / 18)); k++) cracks.add(Math.round(x - w * 0.35 + r() * w * 0.7));
  P.profile(x - w / 2, x + w / 2, top, (px, h) => {
    const d = top(px) - h;
    if (d < 1) return P.t(F[1], haze);
    if (d < 2) return P.t(EM[2], haze);
    // Ropy folds: darker arcs across the lobe.
    if (d > 3 && Math.round(h + Math.abs(px - x) * 0.45 + fold(px) * 2.5) % 7 === 0) return P.t(BA[1], haze);
    for (const k of cracks) if (Math.abs(px - k - Math.round(Math.sin(h * 0.7) * 1.2)) < 1 && h > 0 && d > 2) return P.t(h < hh * 0.5 ? F[2] : F[1], haze);
    return px < x - w * 0.15 ? P.t(BA[3], haze) : P.t(BA[2], haze);
  });
}

function emberMid(c: Ctx): void {
  const { P } = c;
  const r = rng(1722);
  // Clusters and lobes alternate along the zone, with open sea between them behind the play line.
  const step = 150;
  for (let x = c.xa + 40 + r() * 60; x < c.xb + 60; x += step * (0.7 + r() * 0.6)) {
    const k = taper(c, x, 170, 0.3);
    if (r() < 0.6) {
      const n = 3 + Math.floor(r() * 4);
      basaltCluster(c, x, 6, n, (45 + r() * 70) * k, 1730 + Math.floor(x), 0.05);
      lavaLobe(c, x + (r() - 0.5) * 10, n * 9 + 26, 8 + r() * 4, 1760 + Math.floor(x), 0.05);
    } else lavaLobe(c, x, 40 + r() * 40, 9 + r() * 7, 1790 + Math.floor(x), 0.05);
    // An ember vent on some lobes: a glowing pip with sparks over it.
    if (r() < 0.5) {
      const vx = Math.round(x + (r() - 0.5) * 40);
      P.rect(vx - 1, 10, 3, 2, P.t(F[2], 0.03));
      P.px(vx, 11, P.t(F[3], 0.02));
      for (let s = 0; s < 4; s++) P.px(vx + Math.round((r() - 0.5) * 6), 14 + Math.floor(r() * 12), P.t(s % 2 === 0 ? F[2] : F[3], 0.05));
    }
  }
  // Under the ground line the sea continues (the play surface covers it; dips in the terrain show it glowing).
  P.profile(c.xa, c.xb, () => -6, P.t(F[1], 0.05));
}

/* ================================================================ crystal */

/*
 * The Crystal Canyon (added 2026-11-19; zone concept art/zones3/new.py). A
 * night chasm lit from below: dark canyon walls with strata stand as tall
 * mesas, natural rock arches span between them with stalactites hanging under
 * them (crystal tipped), giant faceted crystal spires three times the height
 * of anything else rise in front, teal with a magenta one now and then, and a
 * glowing crystal lake lies on the horizon right behind the play line, so the
 * light is behind the actors. Its hue family is night cave blue with teal and
 * magenta glow; nothing pale, no violet (the Edge, the Grove), no white (the
 * Frost Ridge).
 */

type SpireTones = { out: Rgb; dark: Rgb; base: Rgb; lit: Rgb; glint: Rgb; edge: Rgb; cap: Rgb; glow: Rgb };

/**
 * Spire tones hazed toward the horizon, then sunk `dim` toward the night cave blue: the backdrop crystals glow less
 * than the actors (the mirror crystal, the creature), so the landmark that acts stands out from the scenery.
 */
function spireTones(P: Plane, R: readonly number[], haze: number, dim = 0): SpireTones {
  const night = rgbOf(CV[0]);
  const t = (i: number, k: number): Rgb => {
    const c = P.t(i, k);
    return [Math.round(c[0] + (night[0] - c[0]) * dim), Math.round(c[1] + (night[1] - c[1]) * dim), Math.round(c[2] + (night[2] - c[2]) * dim)];
  };
  // The cap and the hard edge are the ramp's light blended toward white; the inner glow sits between base and light.
  const white = rgbOf(WHITE);
  const mixW = (a: Rgb, k: number): Rgb => [Math.round(a[0] + (white[0] - a[0]) * k), Math.round(a[1] + (white[1] - a[1]) * k), Math.round(a[2] + (white[2] - a[2]) * k)];
  const base = t(R[2] ?? 0, haze);
  const lit = t(R[3] ?? 0, haze);
  const glow: Rgb = [Math.round((base[0] + lit[0]) / 2), Math.round((base[1] + lit[1]) / 2), Math.round((base[2] + lit[2]) / 2)];
  return { out: t(R[0] ?? 0, haze), dark: t(R[1] ?? 0, haze), base, lit, glint: mixW(lit, 0.85 - dim * 0.4), edge: mixW(lit, 0.55 - dim * 0.4), cap: mixW(lit, 0.3 - dim * 0.2), glow };
}

/**
 * A faceted hexagonal crystal standing at local x on height h0, leaning by
 * `tilt` (px across per px up), with a cut top: a flat sloped cap plane, high
 * on the left and low on the right, in the lightest tone. The body shows three
 * planes: a lit left facet, the middle facet with an inner glow rising from
 * its foot (dithered), and a dark right facet; a hard light edge (near white)
 * runs between the lit and middle facets, a one-pixel outline in the ramp's
 * darkest tone, and a white glint and star on the lit facet near the cap.
 */
function crystalSpire(c: Ctx, x: number, h0: number, hgt: number, hw: number, t: SpireTones, tilt = 0, glint = true): void {
  const { P } = c;
  const ax = (h: number): number => x + tilt * (h - h0);
  const top = h0 + hgt;
  // The cap plane: from (left edge, capL) up to its peak a third in, then down to (right edge, capR).
  const capL = top - hw * 0.55;
  const peakU = -0.35;
  const capR = top - hw * 1.25;
  const capTop = (u: number): number => (u < peakU ? capL + ((top - capL) * (u + 1)) / (peakU + 1) : top - ((top - capR) * (u - peakU)) / (1 - peakU));
  const capLow = (u: number): number => capL - 2 + (capR - capL) * ((u + 1) / 2) - 1;
  const f = (px: number, h: number): Rgb | null => {
    const d = px + 0.5 - ax(h);
    if (Math.abs(d) > hw) return null;
    const u = d / hw;
    const ct = capTop(u);
    if (h > ct) return null;
    if (Math.abs(d) > hw - 1 || h > ct - 1 || h < h0 + 1) return t.out;
    if (h > capLow(u)) return t.cap;
    if (Math.abs(u + 0.36) < 0.5 / hw + 0.06) return t.edge;
    if (u < -0.36) return t.lit;
    if (u > 0.38) return t.dark;
    // The inner glow: the middle facet lightens toward its foot, dithered.
    const glow = 1 - (h - h0) / Math.max(1, hgt * 0.55);
    if (glow > 0 && bayer4(Math.round(px), Math.round(h)) / 16 < glow * 0.75) return t.glow;
    return t.base;
  };
  P.poly(
    [
      [x - hw - 1, h0 - 2],
      [ax(capL) - hw - 1, capL],
      [ax(top) + hw * peakU, top + 1],
      [ax(capR) + hw + 1, capR],
      [x + hw + 1, h0 - 2],
    ],
    f
  );
  if (glint && hgt > 20) {
    const gh = capL - 4;
    for (let k = 0; k < Math.min(5, hgt * 0.08); k++) P.px(Math.round(ax(gh - k) - hw * 0.66 + k * 0.4), gh - k * 2, t.glint);
    if (hgt > 40) {
      const sx = Math.round(ax(top) + hw * peakU);
      P.px(sx, top + 2, t.glint);
      P.px(sx - 1, top + 1, t.edge);
      P.px(sx + 1, top + 1, t.edge);
      P.px(sx, top + 3, t.edge);
    }
  }
}

/** A cluster of spires: a tall broad middle one, two shorter companions leaning a little, and a small one of the other colour in front. */
function spireCluster(c: Ctx, x: number, h0: number, hgt: number, hw: number, main: SpireTones, other: SpireTones): void {
  crystalSpire(c, x - hw * 1.3, h0, hgt * 0.5, hw * 0.75, main, -0.12);
  crystalSpire(c, x + hw * 1.4, h0, hgt * 0.6, hw * 0.8, main, 0.14);
  crystalSpire(c, x, h0, hgt, hw, main, 0.02);
  crystalSpire(c, x + hw * 0.7, h0 - 1, hgt * 0.3, hw * 0.55, other, 0.1);
}

/** The glowing crystal lake on the horizon: a luminous teal band with light ripples and darker drifting shoals, down to the strip bottom. */
function crystalLake(c: Ctx, top: (x: number) => number, haze: number): void {
  const { P } = c;
  const shoal = noise(1825, 11);
  P.profile(c.xa, c.xb, top, (x, h) => {
    const d = top(x) - h;
    if (d < 1) return P.t(TE[3], haze * 0.4);
    if (d < 3) return P.t(TE[2], haze * 0.6);
    const row = Math.floor(h / 3);
    const dash = hash1(Math.floor((x + row * 7) / 6) * 31 + row, 1826);
    if (h % 3 === 0 && dash < 0.2) return P.t(d < 8 ? TE[3] : TE[2], haze * 0.6);
    if (h % 3 === 0 && dash > 0.94) return P.t(GM[2], haze * 0.6);
    if (d > 5 && shoal(x + h * 4) > 0.45 && dash > 0.5) return P.t(TE[0], haze * 0.6);
    return P.t(d < 7 ? TE[2] : TE[1], haze * 0.6);
  });
}

/**
 * Canyon walls: flat-topped mesas of night rock with strata, a teal rim of
 * crystal light along the lit skyline, and arches between close neighbours
 * with stalactites (some crystal tipped) hanging under them.
 */
function canyonWalls(c: Ctx, haze: number): { x: number; w: number; h: number }[] {
  const { P } = c;
  const r = rng(1811);
  const mesas: { x: number; w: number; h: number }[] = [];
  for (let x = c.xa - 60 + r() * 80; x < c.xb + 160; x += 150 + r() * 130) {
    const w = 50 + r() * 70;
    mesas.push({ x, w, h: (230 + r() * 170) * taper(c, x, 240, 0.2) });
  }
  const body = P.t(CV[2], haze);
  const lit = P.t(CV[3], haze);
  const strata = P.t(CV[1], haze);
  const shadow = P.t(CV[0], haze);
  const rim = P.t(TE[2], haze * 0.6);
  const ledgeLit = P.t(SL[3], haze);
  const vein = P.t(TE[2], haze * 0.6);
  const nn = fbm(1812, [
    [17, 3],
    [6, 1.2],
  ]);
  for (const m of mesas) {
    // A mesa of two or three stacked tiers, each narrower than the one under it and set off-centre: terraces of rock
    // with a lit lip where a wider tier stands out under a narrower one (no flat slab, no shelves drawn on a face).
    const tiers: { cx: number; half: number; top: number }[] = [];
    const n = m.h > 300 ? 3 : 2;
    for (let k = 0; k < n; k++) tiers.push({ cx: m.x + (r() - 0.5) * m.w * 0.25 * k, half: (m.w / 2) * (1 - 0.24 * k) + (k === 0 ? 8 : 0), top: m.h * (k + 1) / n });
    const f = (px: number): number => {
      let best = -Infinity;
      for (const t of tiers) {
        const d = Math.abs(px - t.cx);
        if (d <= t.half) best = Math.max(best, t.top + nn(px) * 0.8 - (d > t.half - 3 ? 2 : 0));
        else if (d <= t.half + 10) best = Math.max(best, t.top * (1 - (d - t.half) / 10) ** 0.4 * 0.96);
      }
      return best;
    };
    const fiss = [m.x - m.w * 0.25 + r() * m.w * 0.5, m.x + m.w * 0.1 + r() * m.w * 0.3];
    P.profile(m.x - m.w / 2 - 22, m.x + m.w / 2 + 22, f, (px, h) => {
      const t = f(px);
      if (t - h < 1.5) return px < m.x + m.w * 0.15 ? rim : ledgeLit;
      if (t - h < 4) return lit;
      for (const fx of fiss) {
        const d = Math.abs(px - fx - Math.sin(h * 0.09) * 3);
        if (t - h > 12 && h > 20 && d < 0.8) return vein;
        if (t - h > 12 && h > 20 && d < 1.8) return shadow;
      }
      if (Math.round(h + Math.sin(px * 0.13) * 1.5) % 23 === 0 && t - h > 6) return strata;
      // Under each tier's lip, the shade it casts on the tier below.
      for (const tr of tiers) if (Math.abs(px - tr.cx) > tr.half && Math.abs(px - tr.cx) < tr.half + 10 && h < tr.top && h > tr.top - 40 && t < tr.top) return shadow;
      const left = tiers.reduce((a, tr) => (Math.abs(px - tr.cx) <= tr.half + 10 && h <= tr.top ? tr : a), tiers[0]);
      return left !== undefined && px < left.cx - left.half * 0.4 ? lit : body;
    });
    // Crystal clusters on some tier tops.
    for (const tr of tiers) if (r() < 0.55) spireCluster(c, tr.cx - tr.half * 0.6 + r() * tr.half * 0.4, tr.top - 1, 16 + r() * 18, 3.5, spireTones(P, r() < 0.7 ? TE : GM, haze, 0.12), spireTones(P, GM, haze, 0.12));
  }
  // Arches between close neighbours, with stalactites under them.
  const under = P.t(CV[0], haze);
  for (let i = 0; i + 1 < mesas.length; i++) {
    const a = mesas[i];
    const b = mesas[i + 1];
    if (a === undefined || b === undefined) continue;
    const x0 = a.x + a.w / 2 - 6;
    const x1 = b.x - b.w / 2 + 6;
    const span = x1 - x0;
    if (span > 230 || span < 40 || r() < 0.25) continue;
    const topH = Math.min(a.h, b.h) - 10 - r() * 20;
    const thick = 20 + r() * 10;
    const sag = Math.min(40, span * 0.18);
    const bottom = (px: number): number => {
      const u = (px - x0) / span;
      return topH - thick + sag * 4 * u * (1 - u);
    };
    P.profile(x0, x1, (px) => topH + nn(px * 1.3) * 0.7, (px, h) => {
      if (h < bottom(px)) return null;
      if (h < bottom(px) + 2) return under;
      if (Math.round(h + Math.sin(px * 0.13) * 1.5) % 19 === 0) return strata;
      return body;
    });
    for (let sx = x0 + 6 + r() * 6; sx < x1 - 6; sx += 9 + r() * 10) {
      const len = 6 + r() * 20;
      const bh = bottom(sx) + 1;
      const crystal = r() < 0.45;
      P.poly(
        [
          [sx - 3, bh],
          [sx + 3, bh],
          [sx, bh - len],
        ],
        (px) => (px < sx ? lit : under)
      );
      if (crystal) {
        const t = r() < 0.7 ? TE : GM;
        P.poly(
          [
            [sx - 2, bh - len + 6],
            [sx + 2, bh - len + 6],
            [sx, bh - len - 3],
          ],
          (px) => P.t(px < sx ? (t[3] ?? 0) : (t[2] ?? 0), haze * 0.3)
        );
      }
    }
  }
  return mesas;
}

function crystalFar(c: Ctx): void {
  const { P } = c;
  canyonWalls(c, 0.06);
  // Giant spires in front of the walls: tall ones about a third of the view, close enough that one always stands in a phone view.
  const r = rng(1821);
  let k = 0;
  for (let x = c.xa + 30 + r() * 50; x < c.xb + 120; x += 95 + r() * 75, k++) {
    const tp = taper(c, x, 220, 0.25);
    const mag = k % 3 === 1;
    // Magenta hazes toward the teal horizon into a dusty violet: it takes less haze and dimming than teal.
    const main = mag ? spireTones(P, GM, 0.03, 0.08) : spireTones(P, TE, 0.08, 0.18);
    const other = mag ? spireTones(P, TE, 0.08, 0.18) : spireTones(P, GM, 0.03, 0.08);
    const big = k % 2 === 0;
    const hgt = (big ? 150 + r() * 90 : 70 + r() * 40) * tp;
    if (big) spireCluster(c, x, 18, hgt, 13 + r() * 4, main, other);
    else crystalSpire(c, x, 18, hgt, 9 + r() * 3, main, (r() - 0.5) * 0.1);
  }
  lightShafts(c);
  // Dark rock shore on the lake's far side, rim-lit by it.
  const f = fbm(1822, [
    [80, 9],
    [26, 3],
  ]);
  const shore = (x: number): number => (f(x) > 1 ? 16 + f(x) * 1.5 : -Infinity);
  hills(c, (x) => shore(x) + 26, P.t(SL[2], 0.04), P.t(TE[3], 0.05), 1, P.t(SL[1], 0.04));
  const g = fbm(1823, [[40, 1.5]]);
  crystalLake(c, (x) => 40 + g(x), 0.02);
}

/**
 * Light shafts from the upper left: slanting bands in which every painted
 * pixel of the far plane is lit toward pale teal (a share fading with depth
 * into the band), so the walls and spires behind the play line stand in light.
 * The sky picture has the same shafts (skies.ts crystalSky).
 */
function lightShafts(c: Ctx): void {
  const { P } = c;
  const light = rgbOf(TE[3]);
  const r = rng(1827);
  for (let x0 = c.xa + 60 + r() * 120; x0 < c.xb; x0 += 260 + r() * 220) {
    const w = 22 + r() * 30;
    for (let x = Math.floor(x0 - 400); x < x0 + w + 40; x++) {
      const ax = P.col(x);
      if (ax < 0) continue;
      for (let h = 10; h < 560; h++) {
        // The band leans right going down: at height h it covers x0 + (560 - h) * 0.5 .. + w.
        const u = (x - (x0 + (560 - h) * 0.5 - 280)) / w;
        if (u < 0 || u > 1) continue;
        const k = 0.22 * Math.sin(u * Math.PI) * Math.min(1, (560 - h) / 120);
        if (k <= 0.02 || bayer4(x, h) / 16 > k * 4) continue;
        const row = P.row(h) - 1;
        if (row < 0 || row >= P.H) continue;
        const i = (row * P.W + ax) * 4;
        if ((P.d[i + 3] ?? 0) === 0) continue;
        for (let q = 0; q < 3; q++) P.d[i + q] = Math.round((P.d[i + q] ?? 0) + ((light[q] ?? 0) - (P.d[i + q] ?? 0)) * k);
      }
    }
  }
}

/** A stalagmite of night rock rising from the lake, crystal tipped now and then. */
function stalagmite(c: Ctx, x: number, hgt: number, w: number, tip: SpireTones | null, haze: number): void {
  const { P } = c;
  const lit = P.t(SL[3], haze);
  const body = P.t(SL[2], haze);
  const out = P.t(SL[1], haze);
  P.poly(
    [
      [x - w, 0],
      [x - w * 0.35, hgt * 0.7],
      [x, hgt],
      [x + w * 0.4, hgt * 0.65],
      [x + w, 0],
    ],
    (px, h) => {
      if (Math.round(h * 0.5 + px * 0.2) % 9 === 0) return out;
      return px < x - w * 0.15 * (1 - h / hgt) ? lit : body;
    }
  );
  if (tip !== null) crystalSpire(c, x, hgt - 6, Math.max(10, hgt * 0.35), Math.max(3, w * 0.35), tip, 0.05);
}

function crystalMid(c: Ctx): void {
  const { P } = c;
  const r = rng(1832);
  // The glowing lake right behind the play line (art pass: the knight, bombs and posts stand against light).
  const g = fbm(1833, [[50, 1.2]]);
  // High enough to show over the terrain's rises in front of it (the planes stand on the camera's ground line).
  crystalLake(c, (x) => 22 + g(x), 0);
  // Clusters on dark ledges, stalagmites between them, open lake behind the play line.
  for (let x = c.xa + 40 + r() * 60; x < c.xb + 60; x += 140 * (0.7 + r() * 0.6)) {
    const k = taper(c, x, 170, 0.3);
    const mag = r() < 0.4;
    const main = spireTones(P, mag ? GM : TE, 0.03, 0.08);
    const other = spireTones(P, mag ? TE : GM, 0.03, 0.08);
    if (r() < 0.65) {
      // A ledge: a low slate shelf with a teal-lit lip, and the cluster on it.
      const w = 44 + r() * 30;
      const lh = 26 + r() * 6;
      const top = (px: number): number => {
        const d = Math.abs(px - x) / (w / 2);
        return d >= 1 ? -Infinity : lh * Math.sqrt(1 - d * d) ** 0.5 + Math.sin(px * 0.4) * 0.6;
      };
      P.profile(x - w / 2, x + w / 2, top, (px, h) => {
        const d = top(px) - h;
        if (d < 1) return P.t(TE[2], 0.04);
        if (d < 2) return P.t(SL[3], 0.04);
        return px < x - w * 0.2 ? P.t(SL[2], 0.04) : P.t(SL[1], 0.04);
      });
      spireCluster(c, x, lh - 2, (44 + r() * 50) * k, 9 + r() * 3, main, other);
    } else {
      stalagmite(c, x, (34 + r() * 40) * k, 8 + r() * 5, r() < 0.6 ? main : null, 0.04);
      if (r() < 0.6) stalagmite(c, x + 16 + r() * 8, (16 + r() * 16) * k, 5 + r() * 3, null, 0.04);
    }
    // Glow motes over some stretches.
    for (let s = 0; s < 3; s++) if (r() < 0.6) P.px(Math.round(x + (r() - 0.5) * 70), 14 + Math.floor(r() * 50), P.t(r() < 0.75 ? TE[3] : GM[3], 0.04));
  }
  // Under the ground line the lake continues (dips in the terrain show it glowing).
  P.profile(c.xa, c.xb, () => -6, P.t(TE[2], 0.05));
}

/* ================================================================== joins */

export interface JoinCtx {
  P: Plane;
  kind: Kind;
}

/** A broad hill standing on a join, in two flat tones. */
export function joinHill(j: JoinCtx, half: number, height: number, body: Rgb, light: Rgb): void {
  const { P } = j;
  P.profile(-half, half, (x) => height * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) ** 0.8, (x, h) => {
    const t = height * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) ** 0.8;
    // Under the ground line its ends dither into the zones' own fills (review 4: a vertical cut against the fen's water).
    if (h < 0 && bayer4(x, h) / 16 >= Math.min(1, (half - Math.abs(x)) / 28)) return null;
    return h > t - 2 ? light : body;
  });
}

function joinCampFields(j: JoinCtx): void {
  const far = j.kind === 'far';
  joinHill(j, far ? 60 : 90, far ? 52 : 66, j.P.t(G[2], far ? 0.5 : 0.36), j.P.t(GO[3], far ? 0.45 : 0.32));
}

function joinFieldsVillage(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  joinHill(j, far ? 64 : 100, far ? 66 : 84, P.t(G[2], far ? 0.48 : 0.32), P.t(GO[3], far ? 0.4 : 0.28));
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -200, xb: 200, seats: [], first: false, last: false };
  roundTree(c, far ? 8 : 14, (far ? 66 : 84) - 4, far ? 9 : 14, P.t(G[1], far ? 0.45 : 0.3), P.t(G[2], far ? 0.45 : 0.3), P.t(W[1], 0.35));
}

function joinVillageWood(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  joinHill(j, far ? 70 : 110, far ? 46 : 60, P.t(G[1], far ? 0.42 : 0.28), P.t(G[2], far ? 0.4 : 0.26));
  // The forest's first tree on the hill: a rounded one, as those inside.
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: false, last: false };
  const hz = far ? 0.42 : 0.28;
  gbaTree(c, far ? 10 : 18, (far ? 46 : 60) - 4, far ? 12 : 22, { light: P.t(G[2], hz), base: P.t(G[1], hz), shadow: P.t(G[0], hz - 0.02), trunk: P.t(W[0], hz), trunkL: P.t(W[1], hz) });
}

function joinWoodFen(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const s = far ? 0.5 : 0.8;
  // The last giant leans out over the water; its canopy hangs past the shore.
  const bark = P.t(far ? G[0] : W[0], far ? 0.36 : 0.3);
  for (let h = 0; h < 210 * s; h++) {
    const x = -24 * s + h * 0.28;
    const w = (14 - h / (30 * s)) * s;
    for (let d = -w / 2; d < w / 2; d++) P.px(Math.round(x + d), h, bark);
  }
  P.ellipse(36 * s, 214 * s, 70 * s, 34 * s, P.t(G[0], far ? 0.3 : 0.24));
  P.ellipse(70 * s, 236 * s, 46 * s, 24 * s, P.t(G[1], far ? 0.36 : 0.28));
  joinHill(j, far ? 50 : 80, far ? 28 : 34, P.t(G[0], 0.3), P.t(G[1], 0.3));
}

/** Into the fen from open land: a low bank that sinks into still water, with reeds on its lip. */
function enterFen(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const s = far ? 1 : 1.5;
  joinHill(j, (far ? 70 : 100), (far ? 34 : 42), P.t(G[0], far ? 0.32 : 0.26), P.t(G[1], far ? 0.3 : 0.24));
  // No water piece of its own (review 4: a flat blue slab with a hard end): the fen's own water meets the bank.
  const reed = P.t(G[1], far ? 0.32 : 0.24);
  const head = P.t(W[1], far ? 0.3 : 0.24);
  for (let k = 0; k < 9; k++) {
    const x = Math.round((8 + k * 7 + ((k * 13) % 5)) * s);
    const h = (far ? 26 : 34) + ((k * 11) % 9) * s;
    P.line(x, 6 * s, x + 1, h, reed);
    P.rect(x, h + 4 * s, 2, Math.round(5 * s), head);
  }
}

/** Into the storm coast from inland: a pale dune with marram grass, and a wrecked mast beyond it. */
function enterCoast(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const s = far ? 1 : 1.4;
  joinHill(j, far ? 80 : 120, far ? 40 : 54, P.t(GO[2], far ? 0.42 : 0.3), P.t(GO[3], far ? 0.4 : 0.28));
  const grass = P.t(G[1], far ? 0.36 : 0.26);
  for (let k = 0; k < 14; k++) {
    const x = (-60 + k * 9 + ((k * 7) % 4)) * s;
    const top = (far ? 40 : 54) * Math.sqrt(Math.max(0, 1 - (x / ((far ? 80 : 120))) ** 2)) ** 0.8;
    P.line(x, top - 2, x + (k % 2 === 0 ? 3 : -2), top + 8 * s, grass);
  }
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: false, last: false };
  mast(c, 70 * s, 20 * s, 90 * s, 0.35, P.t(W[0], far ? 0.34 : 0.26), P.t(ST[2], far ? 0.34 : 0.26), far ? 2 : 3);
}

/** Two crags flanking a narrow pass: the way from the fen into the moor. */
function joinFenMoor(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  // The crags stand in the far plane, hazed; the mid plane keeps only two low rocks at the pass.
  const s = far ? 1 : 0.4;
  const lit = P.t(PU[1], far ? 0.45 : 0.2);
  const shade = P.t(PU[0], far ? 0.4 : 0.15);
  const rim = P.t(F[2], far ? 0.35 : 0.15);
  const n = fbm(901, [
    [14, 6],
    [5, 2],
  ]);
  const crag = (x0: number, x1: number, peakX: number, peakH: number): void => {
    const f = (x: number): number => {
      if (x < x0 || x > x1) return -Infinity;
      const t = x < peakX ? (x - x0) / (peakX - x0) : (x1 - x) / (x1 - peakX);
      return peakH * Math.pow(Math.max(0, t), 0.55) + n(x) * (t > 0.2 ? 1 : 0);
    };
    P.profile(x0, x1, f, (x, h) => {
      const t = f(x);
      if (x < peakX && t - h < 1.5) return rim;
      return x < peakX ? lit : shade;
    });
  };
  // Low enough that every view sees sky over the pass.
  crag(-80 * s, -4 * s, -30 * s, 60 * s);
  crag(4 * s, 100 * s, 40 * s, 75 * s);
  // The pass floor.
  P.profile(-12 * s, 12 * s, () => 20 * s, shade);
}

/** The moor's high ground ends in a sheer cliff where the coast begins; spray at its foot. */
function joinMoorCoast(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const s = far ? 1 : 0.7;
  const n = fbm(911, [
    [30, 10],
    [9, 4],
  ]);
  const top = (x: number): number => {
    if (x < -260 * s || x > 14 * s + n(x * 2) * 0.6) return -Infinity;
    return 90 * s + n(x) * s * 0.9 - 50 * s * (1 - smooth01((x + 260 * s) / (160 * s)));
  };
  const turf = P.t(PU[1], 0.2);
  const lit = P.t(PU[0], far ? 0.2 : 0.12);
  const faceC = P.t(INK[1], 0.1);
  P.profile(-260 * s, 30 * s, top, (x, h) => {
    const t = top(x);
    if (t - h < 3) return turf;
    if (x > 0 || top(x + 3) === -Infinity) return faceC;
    return lit;
  });
  const foam = P.t(WHITE, 0.1);
  for (let k = 0; k < 9; k++) P.ellipse(16 * s + k * 5 * s + ((k * 7) % 5), (far ? 36 : 28) + ((k * 13) % 17) * s, 4 + (k % 3) * 2, 3 + (k % 2) * 2, foam);
}

/** The shore crumbles: the last headland breaks into rocks that lift off into the sky. */
/**
 * Out of the Beyond's bridge back onto land (the loop, src/shared/sim/zones.ts
 * LOOP): the last floating island comes down onto a green hill with a fall of
 * starlight from its edge, and a crystal spire of the Beyond stands on the hill's
 * shoulder, so the islands visibly land into the next zone.
 */
function joinBeyondLand(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const s = far ? 1 : 1.3;
  const hz = far ? 0.42 : 0.28;
  joinHill(j, (far ? 80 : 120) * s, (far ? 48 : 62) * s, P.t(G[1], hz), P.t(G[2], hz - 0.04));
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: false, last: false };
  const t = beyondTones(P, 0, far ? 0.3 : 0.16);
  // The landing island hangs over the hill's back slope, its starlight falling onto the grass.
  island(c, -70 * s, (far ? 110 : 140) * s, 46 * s, 941, t, true);
  spire(c, 30 * s, (far ? 40 : 52) * s, (far ? 70 : 96) * s, 12 * s, t.spireL, t.spireS, P.t(WHITE, 0.1));
}

function joinCoastEdge(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const s = far ? 1 : 1.3;
  const n = fbm(921, [
    [24, 8],
    [8, 3],
  ]);
  // Its tones carry the paler step the Edge's planes once took from strips.ts PALE (0.26).
  const rock = P.t(INK[1], 0.36);
  P.profile(-120 * s, -8 * s, (x) => 150 * s - 40 * s * smooth01((x + 120 * s) / (110 * s)) + n(x) * s, (x) => (x > -14 * s ? P.t(PU[0], 0.41) : rock));
  const r = rng(922);
  for (let k = 0; k < 7; k++) {
    const x = (8 + k * 24 + r() * 8) * s;
    const lift = (10 + k ** 1.6 * 14) * s;
    const w = (34 - k * 3.5) * s;
    const t = k / 6;
    const lit = t < 0.5 ? P.t(INK[1], 0.36) : P.t(PU[1], 0.41);
    const shade = t < 0.5 ? P.t(ST[0], 0.39) : P.t(PU[0], 0.39);
    P.poly(
      [
        [x - w / 2, lift + w * 0.5],
        [x + w / 2, lift + w * 0.45],
        [x + w * 0.2, lift],
        [x - w * 0.1, lift - w * 0.3],
      ],
      (px) => (px < x ? lit : shade)
    );
    P.ellipse(x, lift + w * 0.48, w / 2, Math.max(1.5, w * 0.06), t < 0.4 ? P.t(G[0], 0.41) : P.t(PU[3], 0.37));
  }
}


/** Into the dunes: a pale sand drift with a palm on its crest. */
function enterDunes(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.42 : 0.26;
  joinHill(j, far ? 70 : 110, far ? 40 : 56, P.t(E[3], hz), P.t(CREAM, hz - 0.04));
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: false, last: false };
  palm(c, far ? 10 : 18, (far ? 40 : 56) - 3, far ? 30 : 46, 0.5, P.t(W[1], hz), P.t(G[1], hz), P.t(G[2], hz));
}

/** Into the grove: a mint moss knoll where the first toadstool rises, in the plane's own ramp. */
function enterGrove(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.55 : 0.2;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: false, last: false };
  const s = far ? 0.7 : 1;
  toadstoolOn(c, 22 * s, 30 * s, 64 * s, 22 * s, groveTones(P, hz, 0, !far), 1531);
  toadstoolOn(c, -10 * s, 30 * s, 30 * s, 12 * s, groveTones(P, hz, 1, !far), 1532);
  joinHill(j, far ? 70 : 100, far ? 36 : 48, far ? P.t(S[2], 0.4) : P.t(G[1], 0.48), far ? P.t(S[3], 0.3) : P.t(G[2], 0.42));
}

/** Into the frost ridge: a snowy shoulder with the first pines on it. */
function enterRidge(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.4 : 0.2;
  joinHill(j, far ? 80 : 120, far ? 50 : 66, P.t(ST[3], hz), P.t(WHITE, hz - 0.05));
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: false, last: false };
  const t = { lit: P.t(G[1], hz), shade: P.t(G[0], hz), snow: P.t(WHITE, hz * 0.5), snowS: P.t(ST[3], hz), trunk: P.t(W[0], hz) };
  const s = far ? 0.65 : 1;
  snowPine(c, 6 * s, (far ? 46 : 62) - 6, 50 * s, t);
  snowPine(c, 24 * s, (far ? 42 : 58) - 6, 38 * s, t);
  snowPine(c, -14 * s, (far ? 44 : 60) - 6, 32 * s, t);
}

/** Into the Ember Foothills: a dark basalt shoulder, rim-lit by the lava glow, with a smoking cone behind it. */
function enterEmber(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.3 : 0.14;
  const half = far ? 80 : 120;
  const height = far ? 46 : 60;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: true, last: true };
  const s = far ? 0.7 : 1;
  // The cone stands behind the shoulder; only its upper part shows over it.
  volcano(c, 24 * s, height + 34 * s, 1791, hz * 0.5);
  plume(c, 27 * s, height + 34 * s, 6 * s, 1792, hz * 0.5);
  joinHill(j, half, height, P.t(BA[1], hz * 0.5), P.t(F[1], hz * 0.4));
}

/** Into the Crystal Canyon: a night-rock shoulder with a teal-lit lip, and a crystal cluster breaking out of it. */
function enterCrystal(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.3 : 0.14;
  const half = far ? 80 : 120;
  const height = far ? 46 : 60;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: true, last: true };
  const s = far ? 0.7 : 1;
  spireCluster(c, 20 * s, height - 14, 70 * s, 8 * s, spireTones(P, TE, hz * 0.5, 0.3), spireTones(P, GM, hz * 0.5, 0.3));
  // The shoulder: night rock with strata and a lit left flank under a teal-lit lip, never one flat tone.
  const top = (x: number): number => height * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) ** 0.8;
  P.profile(-half, half, top, (x, h) => {
    const t = top(x);
    if (h < 0 && bayer4(x, h) / 16 >= Math.min(1, (half - Math.abs(x)) / 28)) return null;
    if (t - h < 1.5) return P.t(TE[2], hz * 0.4);
    if (t - h < 3) return P.t(SL[3], hz * 0.5);
    if (Math.round(h + Math.sin(x * 0.13) * 1.5) % 13 === 0) return P.t(SL[0], hz * 0.5);
    return x < -half * 0.25 ? P.t(SL[2], hz * 0.5) : P.t(SL[1], hz * 0.5);
  });
}

/* ================================================================ tables */

export const PAINTERS: Record<string, Record<Kind, (c: Ctx) => void>> = {
  camp: { far: campFar, mid: campMid },
  fields: { far: fieldsFar, mid: fieldsMid },
  village: { far: villageFar, mid: villageMid },
  wood: { far: woodFar, mid: woodMid },
  fen: { far: fenFar, mid: fenMid },
  moor: { far: moorFar, mid: moorMid },
  coast: { far: coastFar, mid: coastMid },
  edge: { far: edgeFar, mid: edgeMid },
  beyond: { far: beyondFar, mid: beyondMid },
  dunes: { far: dunesFar, mid: dunesMid },
  grove: { far: groveFar, mid: groveMid },
  ridge: { far: ridgeFar, mid: ridgeMid },
  ember: { far: emberFar, mid: emberMid },
  crystal: { far: crystalFar, mid: crystalMid },
  ...PAINTERS_5A,
  banquet: PAINTERS5.banquet,
  temple: PAINTERS5.temple,
};

/**
 * Join pieces. A piece for one pair ('wood>fen') fits only that meeting; an
 * entry piece (by the id of the zone that starts at the join) fits any zone
 * before it. Every pair the daily bands allow gets one of the two. The Beyond
 * has none: the Edge's rim and falls run over its start.
 */
export const JOINS: Record<string, (j: JoinCtx) => void> = {
  // Pairs: the old giant leans out over the fen's water; the moor ends in a sheer sea cliff.
  'wood>fen': joinWoodFen,
  'moor>coast': joinMoorCoast,
  // Entries.
  fields: joinCampFields,
  village: joinFieldsVillage,
  wood: joinVillageWood,
  fen: enterFen,
  moor: joinFenMoor,
  coast: enterCoast,
  edge: joinCoastEdge,
  dunes: enterDunes,
  grove: enterGrove,
  ridge: enterRidge,
  ember: enterEmber,
  crystal: enterCrystal,
  // zones5a.
  reef: enterReef,
  forge: enterForge,
  banquet: JOINS5.banquet,
  temple: JOINS5.temple,
  // The loop: from the Beyond's bridge back into the first band.
  'beyond>fields': joinBeyondLand,
  'beyond>village': joinBeyondLand,
  'beyond>wood': joinBeyondLand,
  'beyond>dunes': joinBeyondLand,
  'beyond>temple': joinBeyondLand,
};

/** The piece for the join from zone `a` into zone `b`, if any. */
export function joinFor(a: string, b: string): ((j: JoinCtx) => void) | undefined {
  return JOINS[`${a}>${b}`] ?? JOINS[b];
}

/** Rows above the ground line in each strip. */
export const STRIP_ABOVE: Record<Kind, number> = { far: 768, mid: 448 };

