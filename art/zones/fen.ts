/**
 * Zone 5, The Fen, 650 to 880 m. Golden hour: pink and peach sky.
 * Landmark: a stilt hut with round window eyes over the water.
 * Far: violet mountains with pink snow, a calm lake with gold glints, reed
 * islands and willows.
 * Mid: reed beds with cattails, drooping willows, pools with lily pads,
 * stilt huts.
 * Near: a frog prince on a lily pad, a heron on one leg, the stilt hut, a
 * friendly will-o'-wisp, cattails with dragonflies, a signpost to the moor.
 * Ground: a plank boardwalk over clear water with fish, weed and bubbles.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, mountains, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { fenSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const E = ramp('earth');
const R = ramp('red');
const B = ramp('blue');
const GO = ramp('gold');
const SK = ramp('skin');
const P = ramp('purple');
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

function willow(cv: Canvas, x: number, base: number, size: number, t: { base: number; light: number; shadow: number }): void {
  cv.rect(x - 1, base - size, 3, size, W[2]);
  const m = new Mask(cv.w, cv.h, cv.wrapX).ellipse(x, base - size, size * 0.8, size * 0.55);
  paint(cv, m, t, { light: 2, shadow: 0, top: false });
  // Drooping strands.
  for (let k = -Math.floor(size * 0.7); k <= size * 0.7; k += 3) {
    const len = Math.round(size * 0.7 - Math.abs(k) * 0.4);
    for (let i = 0; i < len; i++) cv.set(x + k, base - size + Math.round(size * 0.3) + i, i < len / 2 ? t.base : t.shadow);
  }
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  mountains(
    cv,
    hz - 30,
    [
      [60, 120, 90],
      [190, 160, 110],
      [330, 100, 80],
      [470, 140, 100],
      [620, 110, 80],
      [760, 170, 120],
      [900, 120, 90],
    ],
    { lit: P[3], dark: P[2], snow: WHITE, snowDark: SK[3] },
    0.3
  );
  // Lake: calm bands with gold glints.
  const lakeTop = hz - 32;
  for (let y = lakeTop; y < h; y++)
    for (let x = 0; x < w; x++) cv.set(x, y, y < lakeTop + 2 ? WHITE : y < lakeTop + 10 ? SK[3] : S[2]);
  const r = rng(121);
  for (let k = 0; k < 70; k++) {
    const x = Math.floor(r() * w);
    const y = lakeTop + 3 + Math.floor(r() * 26);
    const len = 3 + Math.floor(r() * 6);
    for (let i = 0; i < len; i++) cv.set(x + i, y, y < lakeTop + 10 ? GO[3] : S[3]);
  }
  // Reed islands and willows on the lake.
  for (const [ix, iw] of [
    [40, 140],
    [260, 90],
    [420, 180],
    [700, 120],
    [880, 110],
  ] as const) {
    const m = new Mask(w, h, true);
    for (let x = ix; x < ix + iw; x++) {
      const t = hz + 2 - Math.round(Math.sqrt(Math.sin(((x - ix) / iw) * Math.PI)) * 24) + Math.round(wave(x, w, [[13, 1.5, 0.6]]));
      for (let y = t; y < hz + 4; y++) m.set(x, y);
    }
    paint(cv, m, { base: G[3], light: CREAM, shadow: G[2] }, { light: 1, shadow: 0 });
    for (let x = ix + 8; x < ix + iw - 8; x += 3) {
      const t = hz + 2 - Math.round(Math.sqrt(Math.sin(((x - ix) / iw) * Math.PI)) * 24) + Math.round(wave(x, w, [[13, 1.5, 0.6]]));
      cv.set(x, t - 1, G[2]);
      if (x % 2 === 0) cv.set(x, t - 2, G[2]);
    }
    willow(cv, ix + Math.floor(iw * 0.35), hz - 18, 22, { base: G[2], light: G[3], shadow: G[1] });
    if (iw > 120) willow(cv, ix + Math.floor(iw * 0.7), hz - 16, 16, { base: G[2], light: G[3], shadow: G[1] });
  }
  // A far stilt village on the water.
  for (const hx of [560, 590, 612]) {
    cv.rect(hx, hz - 22, 12, 9, SK[3]);
    cv.rect(hx + 10, hz - 22, 2, 9, S[2]);
    for (let i = 0; i < 6; i++) cv.rect(hx - 1 + i, hz - 23 - i, 14 - i * 2, 1, i < 3 ? R[3] : F[3]);
    cv.rect(hx + 1, hz - 13, 1, 8, W[3]);
    cv.rect(hx + 10, hz - 13, 1, 8, W[3]);
    cv.set(hx + 4, hz - 19, GO[3]);
  }
  // Water continues to the bottom.
  for (let y = hz; y < h; y++) for (let x = 0; x < w; x++) if (cv.get(x, y) < 0) cv.set(x, y, S[2]);
  return cv;
}

/* ---------------------------------------------------------------- mid */

function reeds(cv: Canvas, x: number, base: number, hgt: number, seed: number): void {
  const r = rng(seed);
  for (let i = 0; i < 9; i++) {
    const rx = x + i * 2 + Math.floor(r() * 2);
    const rh = hgt - Math.floor(r() * hgt * 0.4);
    const lean = r() < 0.5 ? -1 : 1;
    for (let y = 0; y < rh; y++) cv.set(rx + (y > rh * 0.7 ? lean : 0), base - y, y < rh * 0.4 ? G[1] : G[2]);
    if (r() < 0.45) {
      cv.rect(rx - 1 + lean, base - rh - 4, 3, 5, W[1]);
      cv.set(rx - 1 + lean, base - rh - 4, W[2]);
    }
  }
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const bankTop = (x: number): number => gy - 34 + wave(x, w, [[3, 8, 0.3], [7, 5, 0.1], [15, 2, 0.8]]);
  const bank = new Mask(w, h, true).profile(bankTop);
  bank.belowInside = true;
  paint(cv, bank, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  const r = rng(131);
  // Willows on the bank.
  for (let x = 30; x < w; x += 110 + Math.floor(r() * 70))
    willow(cv, x, Math.round(bankTop(x)) + 4, 26 + Math.floor(r() * 10), { base: G[1], light: G[2], shadow: G[0] });
  // Pools cut into the front of the bank, with lily pads.
  for (let x = 60; x < w; x += 150 + Math.floor(r() * 80)) {
    const pw = 50 + Math.floor(r() * 40);
    const m = new Mask(w, h, true).ellipse(x, gy - 8, pw / 2, 7);
    m.each((px, py) => cv.set(px, py, py < gy - 12 ? S[3] : S[2]));
    for (let k = 0; k < 4; k++) {
      const lx = x - pw / 3 + Math.floor(r() * pw * 0.6);
      cv.patch(lx, gy - 10 + Math.floor(r() * 4), ['.ggg.', 'gGGg.', '.ggg.'], { g: G[1], G: G[2] });
    }
    cv.patch(x, gy - 12, ['.p.', 'pwp', '.p.'], { p: P[3], w: WHITE });
  }
  // Stilt huts.
  for (const hx of [240, 690]) {
    const y = gy - 10;
    for (const px of [hx - 10, hx + 10]) cv.rect(px, y - 12, 2, 14, W[1]);
    const wall = new Mask(w, h, true).rect(hx - 14, y - 32, 30, 20);
    paint(cv, wall, { base: W[3], light: CREAM, shadow: W[2] }, { light: 1, shadow: 2, right: true, top: false });
    for (let yy = y - 30; yy < y - 12; yy += 4) cv.rect(hx - 14, yy, 30, 1, W[2]);
    const roof = new Mask(w, h, true).poly([
      [hx - 19, y - 30],
      [hx + 1, y - 48],
      [hx + 21, y - 30],
    ]);
    roof.each((px, py) => cv.set(px, py, (py - y) % 3 === 0 ? GO[1] : px < hx ? GO[3] : GO[2]));
    cv.rect(hx - 6, y - 26, 5, 5, B[1]);
    cv.set(hx - 6, y - 26, GO[3]);
    cv.rect(hx + 4, y - 24, 5, 12, W[1]);
  }
  // Reed beds along the front.
  for (let x = 0; x < w; x += 22 + Math.floor(r() * 26)) reeds(cv, x, gy, 20 + Math.floor(r() * 12), 1300 + x);
  cv.rect(0, gy, w, h - gy, G[2]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function reedDecor(): Decor {
  return {
    rows: ['.c...', '.c.c.', 'gc.c.', 'g..g.', 'g.gg.', 'gGgG.', 'gGgGg'],
    legend: { c: W[1], g: G[1], G: G[2] },
    weight: 3,
  };
}

function fenGround(): Canvas {
  // Planks and mud: a boardwalk over dark mud with flat puddle glints and sunk posts.
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 47,
    surface: { outline: W[0], light: W[3], base: W[2], shadow: W[1] },
    depth: 7,
    drips: false,
    blades: false,
    soil: [
      { y: 0, col: E[1], speck: E[2] },
      { y: 46, col: W[1], speck: E[1], amp: 3 },
      { y: 104, col: E[0], speck: W[1], amp: 4 },
    ],
    top_decor: [reedDecor(), reedDecor()],
    decorCount: 14,
    buried: [],
    surfaceDetail: (cv) => {
      // Plank seams and nails.
      const r = rng(48);
      let x = 0;
      while (x < cv.w) {
        cv.rect(x, top + 1, 1, 7, W[1]);
        cv.set(x + 2, top + 3, ST[3]);
        cv.set(x + 2, top + 6, ST[3]);
        x += 14 + Math.floor(r() * 8);
      }
    },
    soilDetail: (cv) => {
      const r = rng(49);
      // Puddles in the mud: flat pools with a light top line.
      for (let k = 0; k < 26; k++) {
        const x = Math.floor(r() * cv.w);
        const y = top + 16 + Math.floor(r() * 70);
        const len = 10 + Math.floor(r() * 22);
        cv.rect(x, y, len, 2, P[2]);
        cv.rect(x + 2, y, len - 6, 1, SK[3]);
      }
      // Posts sunk into the mud.
      for (let x = 30; x < cv.w; x += 64) {
        const m = new Mask(cv.w, cv.h, true).rect(x, top + 8, 5, 40 + ((x * 7) % 20));
        paint(cv, m, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
      }
    },
    flatRows: 16,
  });
}

/* ---------------------------------------------------------------- props */

function frogPrince(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(44, 34);
    const base = 31;
    // Lily pad on the water line.
    const pad = new Mask(cv.w, cv.h).ellipse(22, base - 2, 21, 4);
    pad.poly([
      [22, base - 2],
      [30, base - 7],
      [34, base - 5],
    ], false);
    paint(cv, pad, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 1, shadow: 1 });
    const sq = f === 2 ? 1 : 0;
    // Body.
    const body = new Mask(cv.w, cv.h).ellipse(22, base - 11 + sq, 12 + sq, 8 - sq);
    paint(cv, body, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 2, shadow: 2 });
    const belly = new Mask(cv.w, cv.h).ellipse(22, base - 8 + sq, 7, 4);
    cv.mask(belly, CREAM);
    // Eye bumps.
    for (const ex of [14, 30]) {
      const e = new Mask(cv.w, cv.h).circle(ex, base - 19 + sq, 4.5);
      paint(cv, e, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 1, shadow: 1 });
      if (f === 1) cv.rect(ex - 2, base - 19 + sq, 4, 1, G[0]);
      else cv.patch(ex - 2, base - 21 + sq, ['.KK.', 'KWKK', 'KKKK'], { K: c('ink', 1), W: WHITE });
    }
    // Wide smile, blush, croak sac on frame 2, tongue on frame 3.
    cv.patch(16, base - 13 + sq, ['K..........K', '.KKKKKKKKKK.'], { K: G[0] });
    cv.patch(11, base - 15 + sq, ['pp...................pp'], { p: R[3] });
    if (f === 2) {
      const sac = new Mask(cv.w, cv.h).circle(22, base - 8, 4);
      paint(cv, sac, { base: SK[2], light: SK[3], outline: SK[1] }, { light: 1 });
    }
    if (f === 3) cv.patch(28, base - 13, ['rrrrrrrrrrrRR', '...........RR'], { r: R[2], R: R[3] });
    // Tiny crown.
    cv.patch(18, base - 27 + sq, ['g.g.g', 'ggggg', 'gGgGg'], { g: GO[2], G: R[2] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function heron(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(36, 60);
    const base = 57;
    shadowUnder(cv, 16, base + 1, 8, S[2]);
    // One thin leg, the other tucked.
    cv.rect(16, base - 20, 1, 20, GO[1]);
    cv.patch(13, base, ['ooo.o'].map((r) => r), { o: GO[1] });
    // Body: pale blue-grey teardrop.
    const body = new Mask(cv.w, cv.h).ellipse(15, base - 26, 9, 7);
    body.poly([
      [6, base - 26],
      [2, base - 22],
      [10, base - 22],
    ]);
    paint(cv, body, { base: S[3], light: WHITE, shadow: S[2], outline: S[0] }, { light: 2, shadow: 2 });
    cv.patch(6, base - 26, ['ssss....', '.sssss..'], { s: S[1] });
    // S-curved neck, head bobs on frame 1.
    const bob = f === 1 ? 2 : 0;
    const neck: [number, number][] = [
      [20, base - 31],
      [22, base - 34],
      [23, base - 37],
      [22, base - 40],
      [20, base - 43],
      [20, base - 46],
      [21, base - 48],
    ];
    for (const [nx, ny] of neck) {
      const m = new Mask(cv.w, cv.h).circle(nx + bob * 0.5, ny + (ny < base - 40 ? bob : 0), 1.8);
      paint(cv, m, { base: S[3], light: WHITE }, { light: 1, shadow: 0 });
    }
    const head = new Mask(cv.w, cv.h).ellipse(23 + bob * 0.5, base - 50 + bob, 4, 3);
    paint(cv, head, { base: S[3], light: WHITE, shadow: S[2] }, { light: 1, shadow: 1 });
    // Long beak and a plume.
    cv.patch(26 + bob * 0.5, base - 50 + bob, ['oooooooo', 'OOOOOO..'], { o: GO[2], O: GO[1] });
    cv.patch(15 + bob * 0.5, base - 53 + bob, ['kkk...', '...kk.'], { k: B[1] });
    if (f === 2) cv.rect(22 + bob * 0.5, base - 51 + bob, 2, 1, c('ink', 1));
    else cv.patch(22 + bob * 0.5, base - 52 + bob, ['WK', 'KK'], { W: WHITE, K: c('ink', 1) });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function stiltHut(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(64, 86);
    const base = 83;
    // Stilts and a ladder.
    for (const px of [12, 24, 40, 50]) {
      const p = new Mask(cv.w, cv.h).rect(px, 50, 3, base - 49);
      paint(cv, p, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    }
    for (let y = 56; y < base; y += 5) cv.rect(27, y, 10, 1, W[1]);
    cv.rect(27, 52, 1, base - 52, W[1]);
    cv.rect(36, 52, 1, base - 52, W[1]);
    // Platform.
    const plat = new Mask(cv.w, cv.h).rect(4, 48, 56, 5);
    paint(cv, plat, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    // Round hut body.
    const hut = new Mask(cv.w, cv.h).roundRect(10, 22, 44, 27, 8);
    paint(cv, hut, { base: W[3], light: CREAM, shadow: W[2], outline: W[0] }, { light: 2, shadow: 3, right: true });
    for (let y = 27; y < 48; y += 5) cv.rect(12, y, 40, 1, W[2]);
    // Thatch hat-roof, tipped.
    const roof = new Mask(cv.w, cv.h).poly([
      [4, 26],
      [30, 2],
      [36, 4],
      [60, 26],
    ]);
    paint(cv, roof, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 2, shadow: 2 });
    for (const [sx, sy] of [
      [16, 18],
      [28, 10],
      [42, 16],
      [50, 22],
    ] as const)
      cv.patch(sx, sy, ['l.', '.d'], { l: GO[3], d: GO[1] });
    // Window eyes (round, with lamp glow), door below between them.
    for (const ex of [16, 39]) {
      const win = new Mask(cv.w, cv.h).circle(ex + 4, 33, 4.5);
      paint(cv, win, { base: GO[3], light: WHITE, outline: W[0] }, { light: 1 });
      const look = f === 1 ? 1 : 0;
      if (f === 2) cv.rect(ex + 1, 33, 6, 1, W[0]);
      else cv.patch(ex + 3 + look, 31, ['KK', 'KK', 'KK'], { K: c('ink', 1) });
    }
    cv.patch(15, 39, ['pp........................pp'].map((r) => r), { p: R[3] });
    const door = new Mask(cv.w, cv.h).roundRect(27, 38, 10, 11, 4);
    paint(cv, door, { base: W[1], light: W[2], outline: W[0] }, { light: 1 });
    // A fishing rod off the platform and a lantern.
    for (let i = 0; i < 14; i++) cv.set(56 + Math.floor(i / 2), 47 - i, W[1]);
    for (let y = 34; y < 60; y++) cv.set(63, y, WHITE);
    cv.patch(4, 41, ['.k.', 'kyk', 'kyk', '.k.'], { k: W[0], y: f === 1 ? F[3] : GO[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function wisp(): Canvas[] {
  const frames: Canvas[] = [];
  const ys = [8, 6, 8, 10];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(24, 52);
    const y = ys[f] ?? 8;
    const glow = new Mask(cv.w, cv.h).circle(12, y + 8, 7.5);
    paint(cv, glow, { base: S[3], light: WHITE, shadow: S[2] }, { light: 2, shadow: 2 });
    // Tail flame flicks.
    cv.patch(9 + (f % 2), y + 15, ['sSs', '.s.', '.s.'], { s: S[2], S: S[3] });
    cv.patch(8, y + 6, ['KW..KW', 'KK..KK'], { K: B[1], W: WHITE });
    cv.patch(9, y + 10, f === 2 ? ['.KK.'] : ['K..K', '.KK.'].slice(0, 2), { K: B[1] });
    cv.set(6, y + 9, P[3]);
    cv.set(17, y + 9, P[3]);
    // Sparkles.
    const sp: [number, number][] = [
      [2, y + 2],
      [20, y + 12],
      [3, y + 20],
      [19, y],
    ];
    const s = sp[f] as [number, number];
    cv.patch(s[0] - 1, s[1] - 1, ['.w.', 'www', '.w.'], { w: WHITE });
    frames.push(cv);
  }
  for (const fr of frames) fr.outline((col) => (col === WHITE || col === S[3] || col === S[2] ? S[1] : Math.floor(col / 4) * 4));
  return frames;
}

function cattails(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(34, 50);
    const base = 47;
    shadowUnder(cv, 16, base + 1, 12, G[1]);
    for (const [x, hh] of [
      [6, 34],
      [12, 42],
      [18, 30],
      [24, 38],
    ] as const) {
      const sway = f === 1 && x % 12 === 0 ? 1 : 0;
      cv.rect(x, base - hh + 8, 1, hh - 8, G[1]);
      cv.rect(x + 1, base - hh + 14, 1, hh - 14, G[2]);
      const cat = new Mask(cv.w, cv.h).roundRect(x - 1 + sway, base - hh, 4, 9, 2);
      paint(cv, cat, { base: W[1], light: W[2], outline: W[0] }, { light: 1 });
      cv.set(x + 1 + sway, base - hh - 2, G[2]);
    }
    // Long leaves.
    cv.patch(1, base - 14, ['g......', '.g.....', '.gg....', '..gG...', '..gGg..', '...gGg.', '...ggGg'], { g: G[1], G: G[2] });
    cv.patch(25, base - 16, ['......g', '.....g.', '....gg.', '...Gg..', '..gGg..', '.gGg...', 'gGgg...'].map((r) => r), { g: G[1], G: G[2] });
    // A dragonfly.
    const dx = f === 0 ? 20 : 23;
    const dy = f === 0 ? 4 : 2;
    cv.patch(dx, dy, ['ww.ww', '.bbbbB', 'ww.ww'].map((r) => r.padEnd(6, '.')), { w: S[3], b: B[2], B: B[1] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function fen(): ZoneArt {
  return {
    id: 'fen',
    drama: 0.55,
    shadow: W[1],
    ...skyFields(fenSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: fenGround(), topEdge: 14 },
    props: [
      { name: 'stilt-hut', frames: stiltHut(), at: [720, 830], parallax: 1, baseline: 3 },
      { name: 'frog', frames: frogPrince(), at: [690, 786], parallax: 1, baseline: 3 },
      { name: 'heron', frames: heron(), at: [702, 852], parallax: 1, baseline: 2 },
      { name: 'wisp', frames: wisp(), at: [745, 812], parallax: 1, baseline: 0 },
      { name: 'cattails', frames: cattails(), at: [668, 760, 800, 868], parallax: 1, baseline: 2 },
      { name: 'sign-moor', frames: signpost('MOOR', W[1]), at: [876], parallax: 1, baseline: 2 },
    ],
  };
}
