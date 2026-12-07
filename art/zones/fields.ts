/**
 * Zone 2, The Mill Fields, 205 to 320 m. Bright late morning, warmer horizon.
 * Landmark: a big windmill with a face whose sails turn (4 frames).
 * Far: patchwork hills of wheat, clover and ploughed strips with hedgerows,
 * tiny farms, a far village spire (the next zone).
 * Mid: a golden wheat hill with rows, fences, a red barn, a farmhouse,
 * sunflowers, round trees.
 * Near: windmill, sleepy haystack, sheep, a scarecrow with a crow, smiling
 * sunflowers, a signpost to the village.
 * Ground: grass with wheat ears, poppies and daisies; carrots and a sleeping
 * bunny underground.
 */
import { Canvas, Mask, paint, rng, wave, type Tones } from './canvas';
import { flowerBunch, grassDecor, ground, roundTree, type Decor } from './common';
import { fossil, worm } from './buried';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { fieldsSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const R = ramp('red');
const B = ramp('blue');
const GO = ramp('gold');
const E = ramp('earth');
const SK = ramp('skin');
const P = ramp('purple');

/* ---------------------------------------------------------------- far */

/** Crop colours of a patch: [base, stripe]. */
const CROPS: [number, number][] = [
  [GO[2], GO[3]],
  [G[2], G[3]],
  [G[3], CREAM],
  [E[3], E[2]],
  [GO[3], CREAM],
  [G[2], G[1]],
];

/** One patchwork hill: patches of crops in stripes along the slope, hedges between. */
function patchHill(cv: Canvas, top: (x: number) => number, seed: number, stripeGap: number): void {
  const r = rng(seed);
  const w = cv.w;
  // Patch borders.
  const borders: number[] = [];
  let x = Math.floor(r() * 40);
  while (x < w) {
    borders.push(x);
    x += 50 + Math.floor(r() * 80);
  }
  const crop = borders.map(() => CROPS[Math.floor(r() * CROPS.length)] as [number, number]);
  const lean = borders.map(() => (r() - 0.5) * 0.8);
  const patchAt = (px: number): number => {
    let k = borders.length - 1;
    for (let i = 0; i < borders.length; i++) if (px >= (borders[i] ?? 0)) k = i;
    return k;
  };
  const m = new Mask(w, cv.h, true).profile(top);
  m.each((px, py) => {
    const k = patchAt(px);
    const [a, b] = crop[k] ?? [G[2], G[3]];
    const bx = borders[k] ?? 0;
    const dx = px >= bx ? px - bx : px + w - bx;
    const v = py - top(px) + dx * (lean[k] ?? 0);
    const stripe = Math.floor(v / stripeGap) % 2 === 0;
    let col = stripe ? a : b;
    if (py - top(px) < 1.5) col = G[3];
    cv.set(px, py, col);
  });
  // A 1 px hedge line on each border, with one round bush on the crest.
  borders.forEach((bx, i) => {
    const t0 = Math.round(top(bx));
    for (let y = t0; y < cv.h; y++) {
      const xx = bx - Math.round((y - t0) * (lean[i] ?? 0));
      cv.set(xx, y, G[1]);
    }
    const mm = new Mask(w, cv.h, true).circle(bx, t0 - 1, 3.2);
    paint(cv, mm, { base: G[1], light: G[2] }, { light: 1, shadow: 0 });
  });
}

/** A tiny far farmhouse. */
function farFarm(cv: Canvas, x: number, y: number, roof: number): void {
  cv.rect(x - 4, y - 5, 9, 5, CREAM);
  cv.rect(x + 3, y - 5, 2, 5, ST[2]);
  for (let i = 0; i < 4; i++) cv.rect(x - 5 + i, y - 6 - i, 11 - i * 2, 1, roof);
  cv.set(x - 1, y - 3, B[1]);
  cv.set(x + 2, y - 3, B[1]);
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  // Low blue hills on the horizon.
  const blue = new Mask(w, h, true).profile(
    (x) => hz - 118 + wave(x, w, [[3, 18, 0.3], [7, 8, 0.1], [17, 3, 0.6]])
  );
  blue.belowInside = true;
  paint(cv, blue, { base: S[1], light: S[2] }, { light: 2, shadow: 0 });
  // Far village spire on the blue hills, at the right.
  const vx = 760;
  const vy = hz - 118 + Math.round(wave(vx, w, [[3, 18, 0.3], [7, 8, 0.1], [17, 3, 0.6]]));
  cv.rect(vx - 2, vy - 22, 5, 24, S[2]);
  for (let i = 0; i < 12; i++) cv.rect(vx - 2 + Math.floor(i / 5), vy - 22 - i, 5 - Math.floor(i / 5) * 2, 1, S[3]);
  for (const [dx, hh] of [
    [-14, 8],
    [-8, 10],
    [8, 9],
    [14, 7],
  ] as const) {
    cv.rect(vx + dx - 3, vy - hh, 6, hh + 2, S[2]);
    for (let i = 0; i < 4; i++) cv.rect(vx + dx - 4 + i, vy - hh - 1 - i, 8 - i * 2, 1, S[3]);
  }
  // Three rows of patchwork hills, back to front.
  const t1 = (x: number): number => hz - 92 + wave(x, w, [[2, 10, 0.1], [5, 7, 0.5], [11, 3, 0.2]]);
  const t2 = (x: number): number => hz - 64 + wave(x, w, [[3, 8, 0.7], [7, 5, 0.3], [13, 2, 0.9]]);
  const t3 = (x: number): number => hz - 38 + wave(x, w, [[4, 5, 0.4], [9, 3, 0.8]]);
  patchHill(cv, t1, 31, 2);
  const r = rng(32);
  for (let k = 0; k < 14; k++) {
    const x = Math.floor(r() * w);
    const m = new Mask(w, h, true).circle(x, t1(x) - 2, 3 + (k % 2));
    paint(cv, m, { base: G[1], light: G[2] }, { light: 1, shadow: 0 });
  }
  farFarm(cv, 120, Math.round(t1(120)) + 2, R[2]);
  farFarm(cv, 470, Math.round(t1(470)) + 2, R[3]);
  // A far windmill on the second row.
  const mx = 300;
  const my = Math.round(t2(mx)) + 1;
  const tower = new Mask(w, h, true).poly([
    [mx - 4, my],
    [mx + 5, my],
    [mx + 3, my - 16],
    [mx - 2, my - 16],
  ]);
  paint(cv, tower, { base: CREAM, shadow: ST[2] }, { light: 0, shadow: 2, right: true });
  cv.rect(mx - 2, my - 18, 6, 2, R[2]);
  for (let i = -8; i <= 8; i++) {
    cv.set(mx + i + 1, my - 17 + Math.round(i * 0.4), W[3]);
    cv.set(mx + 1 - Math.round(i * 0.4), my - 17 + i, W[3]);
  }
  patchHill(cv, t2, 41, 3);
  farFarm(cv, 620, Math.round(t2(620)) + 2, R[2]);
  farFarm(cv, 900, Math.round(t2(900)) + 2, B[2]);
  patchHill(cv, t3, 51, 3);
  const front = new Mask(w, h, true).rect(0, hz, w, h - hz);
  cv.mask(front, G[2]);
  return cv;
}

/* ---------------------------------------------------------------- mid */

function fence(cv: Canvas, x0: number, x1: number, top: (x: number) => number): void {
  for (let x = x0; x < x1; x++) {
    const y = Math.round(top(x));
    cv.set(x, y - 6, W[3]);
    cv.set(x, y - 5, W[2]);
    cv.set(x, y - 2, W[2]);
    if ((x - x0) % 9 === 0) {
      cv.rect(x, y - 9, 2, 9, W[2]);
      cv.set(x, y - 9, W[3]);
      cv.rect(x + 1, y - 8, 1, 8, W[1]);
    }
  }
}

function barn(cv: Canvas, x: number, y: number): void {
  const body = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x - 18, y],
    [x - 18, y - 18],
    [x, y - 32],
    [x + 18, y - 18],
    [x + 18, y],
  ]);
  body.each((px, py) => cv.set(px, py, px < x - 12 ? R[3] : px > x + 12 ? R[1] : R[2]));
  // White trim along the roof edge and an X door.
  for (let i = 0; i <= 18; i++) {
    cv.set(x - 18 + i, y - 18 - Math.round(i * 0.78), CREAM);
    cv.set(x + 18 - i, y - 18 - Math.round(i * 0.78), CREAM);
  }
  cv.rect(x - 7, y - 14, 14, 14, CREAM);
  cv.rect(x - 6, y - 13, 12, 13, R[1]);
  for (let i = 0; i < 12; i++) {
    cv.set(x - 6 + i, y - 13 + i, CREAM);
    cv.set(x + 5 - i, y - 13 + i, CREAM);
  }
  cv.rect(x - 3, y - 25, 6, 4, CREAM);
  cv.rect(x - 2, y - 24, 4, 2, W[1]);
}

function farmhouse(cv: Canvas, x: number, y: number): void {
  const wall = new Mask(cv.w, cv.h, cv.wrapX).rect(x - 14, y - 16, 28, 16);
  paint(cv, wall, { base: CREAM, light: WHITE, shadow: SK[2] }, { light: 1, shadow: 3, right: true, top: false });
  const roof = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x - 18, y - 15],
    [x - 8, y - 30],
    [x + 8, y - 30],
    [x + 18, y - 15],
  ]);
  roof.each((px, py) => {
    const row = (py - (y - 30)) % 4 === 3;
    cv.set(px, py, row ? GO[1] : px < x ? GO[3] : GO[2]);
  });
  cv.rect(x + 6, y - 36, 4, 8, R[2]);
  for (let i = 0; i < 3; i++) {
    const m = new Mask(cv.w, cv.h, cv.wrapX).circle(x + 9 + i * 3, y - 40 - i * 6, 2 + i);
    paint(cv, m, { base: ST[3], light: WHITE }, { light: 1, shadow: 0 });
  }
  cv.rect(x - 10, y - 12, 5, 5, B[1]);
  cv.rect(x - 10, y - 12, 2, 2, B[3]);
  cv.rect(x + 5, y - 12, 5, 5, B[1]);
  cv.rect(x + 5, y - 12, 2, 2, B[3]);
  cv.rect(x - 2, y - 9, 5, 9, W[1]);
}

function midSunflower(cv: Canvas, x: number, y: number, hgt: number): void {
  cv.rect(x, y - hgt, 1, hgt, G[1]);
  cv.set(x + 1, y - Math.round(hgt / 2), G[2]);
  cv.set(x + 2, y - Math.round(hgt / 2) - 1, G[2]);
  cv.patch(x - 2, y - hgt - 2, ['.ggg.', 'gGbGg', 'gbbbg', 'gGbGg', '.ggg.'], { g: GO[2], G: GO[3], b: W[1] });
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const backTop = (x: number): number => gy - 52 + wave(x, w, [[2, 12, 0.5], [5, 8, 0.2], [11, 3, 0.7]]);
  const wheatTop = (x: number): number => gy - 34 + wave(x, w, [[3, 9, 0.1], [6, 5, 0.6], [14, 2, 0.3]]);
  const back = new Mask(w, h, true).profile(backTop);
  back.belowInside = true;
  paint(cv, back, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  // Hedge lines on the back hill: diagonal rows of bushes.
  for (const hx of [80, 330, 610, 880]) {
    for (let i = 0; i < 18; i++) {
      const x = hx + i * 4;
      const y = Math.round(backTop(x)) + 3 + i * 2;
      const m = new Mask(w, h, true).circle(x, y, 2.6);
      paint(cv, m, { base: G[1], light: G[2] }, { light: 1, shadow: 0 });
    }
  }
  const r = rng(61);
  const treeT = {
    canopy: { base: G[1], light: G[2], shadow: G[0], hi: G[3] },
    trunk: { base: W[1], light: W[2], shadow: W[0] },
  };
  for (const cx of [30, 190, 450, 700, 960]) {
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const x = cx + i * 14;
      roundTree(cv, x, Math.round(backTop(x)) + 3, 11 + Math.floor(r() * 8), treeT, 600 + cx + i, false);
    }
  }
  farmhouse(cv, 300, Math.round(backTop(300)) + 6);
  barn(cv, 780, Math.round(backTop(780)) + 6);
  // The wheat hill: rows following the contour, gold with light rows.
  const wheat = new Mask(w, h, true).profile(wheatTop);
  wheat.belowInside = true;
  wheat.each((x, y) => {
    const v = y - wheatTop(x);
    let col = Math.floor(v / 4) % 2 === 0 ? GO[2] : GO[3];
    if (v < 1) col = GO[3];
    if (Math.floor(v) % 4 === 3) col = GO[1];
    cv.set(x, y, col);
  });
  // Stalk marks in small clusters across the field.
  const rr = rng(62);
  for (let k = 0; k < 140; k++) {
    const x = Math.floor(rr() * w);
    const y = Math.round(wheatTop(x)) + 3 + Math.floor(rr() * 40);
    if (y >= gy) continue;
    cv.patch(x, y, ['l.l', 'g.g'], { l: GO[3], g: GO[1] });
  }
  // Wheat ears poking above the top of the field.
  for (let x = 0; x < w; x += 2 + ((x * 7) % 3)) {
    const y = Math.round(wheatTop(x));
    cv.set(x, y - 1, GO[3]);
    if ((x * 13) % 5 === 0) {
      cv.set(x, y - 2, GO[3]);
      cv.set(x + 1, y - 3, GO[2]);
    }
  }
  // A green meadow strip with fences in front.
  const meadowTop = (x: number): number => gy - 10 + wave(x, w, [[5, 3, 0.2], [12, 1.5, 0.5]]);
  const meadow = new Mask(w, h, true).profile(meadowTop);
  meadow.belowInside = true;
  paint(cv, meadow, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  fence(cv, 20, 260, meadowTop);
  fence(cv, 420, 700, meadowTop);
  fence(cv, 820, 1000, meadowTop);
  // Sunflower rows.
  for (const [sx, n] of [
    [270, 7],
    [720, 8],
  ] as const) {
    for (let i = 0; i < n; i++) midSunflower(cv, sx + i * 6, Math.round(meadowTop(sx + i * 6)) + 1, 12 + ((i * 5) % 4));
  }
  // Haystacks on the wheat.
  for (const x of [130, 560, 930]) {
    const y = Math.round(wheatTop(x)) + 8;
    const m = new Mask(w, h, true).ellipse(x, y, 9, 10);
    m.rect(0, y + 2, w, h, false);
    paint(cv, m, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 2, shadow: 2 });
  }
  // Low bushes meeting the ground.
  for (let x = 0; x < w; x += 10 + ((x * 13) % 9)) {
    const m = new Mask(w, h, true).ellipse(x, gy - 1, 6 + ((x * 5) % 4), 4 + ((x * 3) % 3));
    paint(cv, m, { base: G[1], light: G[2], hi: G[3] }, { light: 2, shadow: 0 });
    if ((x * 7) % 3 === 0) cv.set(x - 1, gy - 4, R[2]);
  }
  cv.rect(0, gy, w, h - gy, G[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function wheatDecor(): Decor {
  return {
    rows: ['.l...l.', 'lg..lg.', '.gl.gl.', 'lg..g..', '.g.lg..', '.g.g..d', 'dgdgdgd'],
    legend: { l: GO[3], g: GO[2], d: G[1] },
    weight: 3,
  };
}

/** A sleeping bunny in its burrow. (x, y) is the burrow centre. */
function bunny(cv: Canvas, x: number, y: number, cavity: number): void {
  const hole = new Mask(cv.w, cv.h, true).ellipse(x, y, 15, 9);
  cv.mask(hole, cavity);
  for (let i = 0; i < 16; i++) {
    const m = new Mask(cv.w, cv.h, true).circle(x + 13 + i, y - 4 - i * 1.3, 3);
    cv.mask(m, cavity);
  }
  const t = new Canvas(26, 18);
  const body = new Mask(26, 18).ellipse(12, 12, 9, 5.5);
  paint(t, body, { base: CREAM, light: WHITE, shadow: SK[2] }, { light: 2, shadow: 1 });
  const head = new Mask(26, 18).circle(6, 10, 4.5);
  paint(t, head, { base: CREAM, light: WHITE, shadow: SK[2] }, { light: 2, shadow: 1 });
  // Long ears lying back over the body.
  t.patch(7, 4, ['..cccccccc..', '.cpppppppcc.', 'cc.....ccc..'], { c: CREAM, p: SK[2] });
  t.patch(3, 10, ['KK.KK'], { K: c('ink', 1) });
  t.set(2, 12, R[3]);
  t.set(8, 12, R[3]);
  t.set(5, 12, SK[1]);
  t.patch(19, 9, ['ww', 'ww'], { w: WHITE });
  t.outline((col) => (col === WHITE || col === CREAM ? E[1] : Math.floor(col / 4) * 4));
  cv.blit(t, x - 13, y - 9);
}

function fieldsGround(): Canvas {
  // Stubble: a cut golden field, short straw stalks on the edge, warm earth.
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 17,
    surface: { outline: W[1], light: GO[3], base: GO[2], shadow: GO[1] },
    depth: 12,
    fringe: [GO[2], GO[3]],
    soil: [
      { y: 0, col: E[2], speck: E[3] },
      { y: 64, col: W[2], speck: E[2], amp: 5 },
      { y: 116, col: E[1], speck: W[2], amp: 4 },
    ],
    pebble: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] },
    pebbles: 6,
    roots: { col: W[1], light: W[3], count: 10 },
    top_decor: [wheatDecor(), wheatDecor(), ...grassDecor(G), flowerBunch(G, WHITE, GO[3])],
    decorCount: 50,
    buried: [],
    surfaceDetail: (cv) => {
      // Stubble rows: short dark stalk marks across the cut field.
      for (let x = 0; x < cv.w; x += 4) cv.rect(x + ((x * 7) % 3), 14 + 3 + ((x * 5) % 3), 1, 2, W[2]);
    },
    soilDetail: (cv) => {
      bunny(cv, 190, 90, W[1]);
      worm(cv, 1380, 60);
      fossil(cv, 2060, 120);
    },
  });
}

/* ---------------------------------------------------------------- props */

/** The windmill: cream tower with window eyes, red cap, sails at frame f of 4. */
function windmill(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(96, 112);
    const base = 108;
    const hx = 48;
    const hy = 36;
    shadowUnder(cv, 48, base + 1, 22, G[1]);
    // Tower.
    const tower = new Mask(cv.w, cv.h).poly([
      [30, base],
      [66, base],
      [59, hy + 6],
      [37, hy + 6],
    ]);
    paint(cv, tower, { base: CREAM, light: WHITE, shadow: SK[2], outline: E[1] }, { light: 3, shadow: 6, right: true });
    // Stone band at the foot.
    const foot = new Mask(cv.w, cv.h).rect(29, base - 7, 38, 7);
    paint(cv, foot, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 2, right: true });
    for (let x = 32; x < 64; x += 6) cv.rect(x, base - 4, 1, 3, ST[1]);
    // Door: a smile-shaped arch.
    const door = new Mask(cv.w, cv.h).roundRect(42, base - 18, 12, 18, 6);
    paint(cv, door, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    cv.rect(48, base - 17, 1, 16, W[1]);
    cv.set(51, base - 9, GO[3]);
    // Window eyes looking up at the sails, rosy cheeks.
    const ey = 72;
    for (const ex of [39, 52]) {
      const win = new Mask(cv.w, cv.h).roundRect(ex, ey, 6, 8, 3);
      paint(cv, win, { base: B[2], outline: E[1] }, {});
      cv.patch(ex + 2, ey + 1, ['WK', 'KK', 'KK'], { K: c('ink', 1), W: WHITE });
    }
    cv.rect(37, ey + 9, 3, 1, R[3]);
    cv.rect(57, ey + 9, 3, 1, R[3]);
    cv.patch(45, ey + 9, ['K....K', '.KKKK.'], { K: E[1] });
    // Red cap.
    const cap = new Mask(cv.w, cv.h).ellipse(48, hy + 6, 15, 12);
    cap.rect(0, hy + 6, cv.w, 30, false);
    cap.rect(32, hy + 3, 33, 4);
    paint(cv, cap, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 2, shadow: 2 });
    cv.rect(36, hy + 2, 2, 1, WHITE);
    // Sails: four arms, 22.5 degrees per frame, so a 4-frame loop covers 90.
    const a0 = (f / 4) * (Math.PI / 2) + 0.35;
    for (let k = 0; k < 4; k++) {
      const a = a0 + (k * Math.PI) / 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const px = -dy;
      const py = dx;
      const R0 = 9;
      const R1 = 39;
      const sw = 10;
      const sail = new Mask(cv.w, cv.h).poly([
        [hx + dx * R0, hy + dy * R0],
        [hx + dx * R1, hy + dy * R1],
        [hx + dx * R1 + px * sw, hy + dy * R1 + py * sw],
        [hx + dx * (R0 + 4) + px * sw, hy + dy * (R0 + 4) + py * sw],
      ]);
      sail.each((x, y) => {
        // Lattice: lines across the sail every 6 px and one along it.
        const rx = x + 0.5 - hx;
        const ry = y + 0.5 - hy;
        const along = rx * dx + ry * dy;
        const across = rx * px + ry * py;
        const line = Math.abs(((along + 1.5) % 7) - 1) < 0.9 || Math.abs(across - sw / 2) < 0.6;
        cv.set(x, y, line ? W[2] : across < 3 ? WHITE : CREAM);
      });
      sail.each((x, y) => {
        if (!sail.has(x - 1, y) || !sail.has(x + 1, y) || !sail.has(x, y - 1) || !sail.has(x, y + 1))
          cv.set(x, y, W[1]);
      });
      // The arm itself.
      for (let rr = 0; rr <= R1 + 1; rr += 0.5) {
        cv.set(Math.round(hx + dx * rr - 0.5), Math.round(hy + dy * rr - 0.5), W[1]);
        cv.set(Math.round(hx + dx * rr + px * 0.8 - 0.5), Math.round(hy + dy * rr + py * 0.8 - 0.5), W[2]);
      }
    }
    // Hub.
    const hub = new Mask(cv.w, cv.h).circle(hx, hy, 3.5);
    paint(cv, hub, { base: GO[2], light: GO[3], shadow: GO[1], outline: W[0] }, { light: 1, shadow: 1 });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function haystack(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(44, 38);
    const base = 35;
    const br = f === 1 || f === 2 ? 1 : 0;
    shadowUnder(cv, 22, base + 1, 19, G[1]);
    const m = new Mask(cv.w, cv.h).ellipse(22, base - 10 + br, 19 + br, 22 - br);
    m.rect(0, base + 1, cv.w, 10, false);
    paint(cv, m, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 3, shadow: 3 });
    // Straw strokes: short arcs in deliberate places.
    for (const [sx, sy] of [
      [12, 16],
      [26, 12],
      [32, 22],
      [9, 26],
      [20, 29],
    ] as const)
      cv.patch(sx, sy + br, ['l..', '.l.', '..d'], { l: GO[3], d: GO[1] });
    // A pitchfork stuck in the top.
    for (let i = 0; i < 12; i++) cv.set(31 + Math.floor(i / 3), 6 - i + 8 + br, W[2]);
    cv.patch(32, 0 + br, ['s.s.s', 's.s.s', 'sssss', '..s..'], { s: ST[2] });
    // Sleepy face with blush.
    cv.patch(12, 21 + br, ['K...K.....K...K', '.KKK.......KKK.'], { K: GO[0] });
    cv.patch(11, 24 + br, ['pp...........pp'], { p: R[3] });
    cv.patch(19, 26 + br, f === 2 ? ['.K.', 'K.K', '.K.'] : ['...', 'KKK', '...'], { K: GO[0] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function sheep(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(34, 28);
    const base = 25;
    shadowUnder(cv, 16, base + 1, 12, G[1]);
    const dark = ST[0];
    // Legs.
    for (const lx of [8, 12, 19, 23]) cv.rect(lx, base - 5, 2, 5, dark);
    // Wool body: puffs drawn back to front.
    const wool: Tones = { base: CREAM, light: WHITE, shadow: ST[3] };
    for (const [px, py, pr] of [
      [10, 12, 6],
      [17, 10, 7],
      [23, 13, 6],
      [9, 17, 5],
      [16, 17, 6],
      [24, 17, 5],
    ] as const) {
      const m = new Mask(cv.w, cv.h).circle(px, py, pr);
      paint(cv, m, wool, { light: 2, shadow: 1, top: false });
    }
    // Head: dark face, white glinting eyes, pink ear, wool tuft on top.
    const down = f === 1 ? 1 : 0;
    const head = new Mask(cv.w, cv.h).ellipse(28, 14 + down, 5, 5.5);
    paint(cv, head, { base: ST[1], light: ST[2], shadow: dark }, { light: 1, shadow: 1 });
    cv.patch(24, 9 + down, ['.www.', 'wWWWw'], { w: CREAM, W: WHITE });
    cv.patch(22, 13 + down, ['pp'], { p: SK[1] });
    if (f === 2) cv.patch(26, 14 + down, ['WW.WW'], { W: WHITE });
    else cv.patch(26, 13 + down, ['WK.WK', 'KK.KK'], { W: WHITE, K: c('ink', 1) });
    cv.set(29, 17 + down, SK[1]);
    // Tail.
    cv.patch(2, 12, ['ww', 'wW'], { w: CREAM, W: WHITE });
    if (f === 1) cv.patch(31, 19, ['g', 'g'], { g: G[2] });
    frames.push(cv);
  }
  for (const fr of frames)
    fr.outline((col) => (col === WHITE || col === CREAM || col === ST[3] ? ST[1] : Math.floor(col / 4) * 4));
  return frames;
}

function scarecrow(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(44, 58);
    const base = 55;
    shadowUnder(cv, 22, base + 1, 8, G[1]);
    const post = new Mask(cv.w, cv.h).rect(20, 30, 3, base - 29);
    paint(cv, post, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    // Shirt with a patch, arms out.
    const shirt = new Mask(cv.w, cv.h).poly([
      [14, 28],
      [30, 28],
      [32, 44],
      [12, 44],
    ]);
    shirt.rect(4, 28, 36, 6);
    paint(cv, shirt, { base: B[2], light: B[3], shadow: B[1], outline: B[0] }, { light: 1, shadow: 2 });
    cv.rect(16, 36, 5, 5, R[2]);
    cv.patch(16, 36, ['x...x', '.....', '.....', '.....', 'x...x'], { x: GO[3] });
    // Straw hands and feet.
    cv.patch(1, 28, ['gG.', 'GGg', 'gG.', '.g.'], { g: GO[3], G: GO[2] });
    cv.patch(40, 28, ['.Gg', 'gGG', '.Gg', '.g.'], { g: GO[3], G: GO[2] });
    cv.patch(15, 44, ['g.G.g.G.g.G.g'], { g: GO[3], G: GO[2] });
    // Head sack with a stitched grin.
    const head = new Mask(cv.w, cv.h).circle(22, 21, 7.5);
    paint(cv, head, { base: E[3], light: CREAM, shadow: E[2], outline: E[1] }, { light: 2, shadow: 2 });
    cv.patch(17, 19, ['KK...KK', 'KK...KK'], { K: W[0] });
    cv.patch(17, 24, ['K.K.K.K', '.KKKKK.'], { K: W[0] });
    // Straw hat with a wide brim.
    const brim = new Mask(cv.w, cv.h).roundRect(9, 13, 26, 4, 2);
    const crown = new Mask(cv.w, cv.h).roundRect(15, 6, 14, 9, 4);
    paint(cv, crown, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 1, shadow: 1 });
    cv.rect(16, 12, 12, 2, R[2]);
    paint(cv, brim, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 1, shadow: 1 });
    // A crow on the hat: hop on frame 1, caw on frame 2.
    const hop = f === 1 ? 2 : 0;
    cv.patch(23, 0 - hop + 2, [
      '..kkk...',
      '.kKKKk..',
      'kKKwKKoo',
      'kKKKKKk.',
      '.kKKKk..',
      '..o.o...',
    ].map((r) => r), { k: P[0], K: P[1], w: WHITE, o: GO[2] });
    if (f === 2) cv.patch(31, 3, ['o.', '.o'], { o: GO[2] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/** Three sunflowers with faces, swaying (2 frames). */
function sunflowers(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(46, 56);
    const base = 53;
    shadowUnder(cv, 23, base + 1, 16, G[1]);
    for (const [x, hgt, mood] of [
      [10, 34, 0],
      [24, 46, 1],
      [37, 30, 2],
    ] as const) {
      const sway = f === 1 ? (x === 24 ? 1 : -1) : 0;
      const top = base - hgt;
      cv.rect(x, top + 6, 2, hgt - 6, G[1]);
      cv.rect(x, top + 6, 1, hgt - 6, G[2]);
      // Leaves.
      cv.patch(x - 5, top + 18, ['.ggg.', 'gGGgg', '..ggg'], { g: G[1], G: G[2] });
      cv.patch(x + 2, top + 26, ['.ggg.', 'ggGGg', 'ggg..'], { g: G[1], G: G[2] });
      // Petals ring and face.
      const cx = x + 1 + sway;
      const cy = top + 4;
      const pet = new Mask(cv.w, cv.h).circle(cx, cy, 7.5);
      paint(cv, pet, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 2, shadow: 1 });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        cv.set(Math.round(cx + Math.cos(a) * 7 - 0.5), Math.round(cy + Math.sin(a) * 7 - 0.5), -1);
      }
      const face = new Mask(cv.w, cv.h).circle(cx, cy, 4.5);
      paint(cv, face, { base: W[2], light: W[3], shadow: W[1] }, { light: 1, shadow: 1 });
      if (mood === 1) cv.patch(Math.round(cx) - 3, Math.round(cy) - 2, ['K....K', 'K....K', '......', '.KKKK.'], { K: W[0] });
      else if (mood === 0) cv.patch(Math.round(cx) - 3, Math.round(cy) - 1, ['.K..K.', 'K.KK.K', '..KK..'].map((r) => r), { K: W[0] });
      else cv.patch(Math.round(cx) - 3, Math.round(cy) - 1, ['KK..KK', '......', '..KK..'], { K: W[0] });
    }
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function fields(): ZoneArt {
  return {
    id: 'fields',
    drama: 0.12,
    shadow: G[1],
    ...skyFields(fieldsSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: fieldsGround(), topEdge: 14 },
    props: [
      { name: 'windmill', frames: windmill(), at: [256], parallax: 1, baseline: 3 },
      { name: 'haystack', frames: haystack(), at: [234, 300], parallax: 1, baseline: 2 },
      { name: 'sheep', frames: sheep(), at: [211, 227, 278, 290], parallax: 1, baseline: 2 },
      { name: 'scarecrow', frames: scarecrow(), at: [270], parallax: 1, baseline: 2 },
      { name: 'sunflowers', frames: sunflowers(), at: [244, 292], parallax: 1, baseline: 2 },
      { name: 'sign-village', frames: signpost('VILLAGE', G[1]), at: [316], parallax: 1, baseline: 2 },
    ],
  };
}
