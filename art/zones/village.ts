/**
 * Zone 3, The Village, 320 to 480 m. Warm afternoon, peach horizon.
 * Landmark: a stone church whose bell has a face and rings (4 frames).
 * Far: a hill town climbing to a castle spire, blue hills, a hamlet tower.
 * Mid: a dense street of half-timbered cottages with coloured roofs,
 * chimneys with smoke, flower boxes, trees between, a low stone wall.
 * Near: church, a well with a frog, a cottage with a face, a market stall
 * with a sleeping cat, a hen with chicks, a signpost to the Old Wood.
 * Ground: a cobbled road with grass between the stones; soil with a lost
 * pot, keys, and a worm.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { flowerBunch, flowerDecor, grassDecor, ground, roundTree, type Decor } from './common';
import { bone, chest, worm } from './buried';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { villageSky, skyFields } from './skies';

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
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

/** A tiny far house: wall, roof, one window. Low contrast, no outline. */
function farHouse(cv: Canvas, x: number, y: number, w: number, h: number, roof: number, roofLight: number): void {
  cv.rect(x, y - h, w, h, SK[3]);
  cv.rect(x + w - 2, y - h, 2, h, S[2]);
  const rh = Math.ceil(w / 2);
  for (let i = 0; i < rh; i++) {
    const x0 = x - 1 + i;
    const x1 = x + w - i;
    for (let xx = x0; xx <= x1; xx++) cv.set(xx, y - h - 1 - i, xx < x + w / 2 ? roofLight : roof);
  }
  cv.set(x + 2, y - h + 2, S[1]);
  if (w > 7) cv.set(x + w - 4, y - h + 2, S[1]);
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  const blueTop = (x: number): number => hz - 96 + wave(x, w, [[2, 18, 0.6], [5, 9, 0.2], [13, 3, 0.4]]);
  const blue = new Mask(w, h, true).profile(blueTop);
  blue.belowInside = true;
  paint(cv, blue, { base: S[1], light: S[2] }, { light: 2, shadow: 0 });
  const rf = rng(72);
  // Front hills with tree clumps.
  const t2 = (x: number): number => hz - 36 + wave(x, w, [[3, 8, 0.2], [8, 5, 0.6], [15, 2, 0.1]]);
  const front = new Mask(w, h, true).profile(t2);
  front.belowInside = true;
  paint(cv, front, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(rf() * w);
    const n = 1 + Math.floor(rf() * 3);
    for (let i = 0; i < n; i++) {
      const m = new Mask(w, h, true).circle(x + i * 6, t2(x + i * 6) - 1, 4 + (i % 2));
      paint(cv, m, { base: G[1], light: G[2] }, { light: 1, shadow: 0 });
    }
  }
  // The hill town: a big hill covered with houses climbing to a castle.
  const tx = 200;
  const hill = new Mask(w, h, true).ellipse(tx, hz + 10, 150, 120);
  paint(cv, hill, { base: G[3], light: CREAM, shadow: G[2] }, { light: 2, shadow: 0 });
  const r = rng(71);
  const hillTop = (x: number): number => hz + 10 - 120 * Math.sqrt(Math.max(0, 1 - ((x - tx) / 150) ** 2));
  // Houses in rows from the bottom up, so upper rows sit behind.
  for (let row = 5; row >= 0; row--) {
    const yRow = hz - 6 - row * 16;
    for (let x = tx - 140; x < tx + 140; x += 9 + Math.floor(r() * 6)) {
      if (hillTop(x + 4) > yRow - 6) continue;
      const roofs: [number, number][] = [
        [R[3], F[3]],
        [SK[1], SK[2]],
        [P[3], WHITE],
        [GO[3], CREAM],
        [S[1], S[2]],
      ];
      const [ro, rl] = roofs[Math.floor(r() * roofs.length)] as [number, number];
      farHouse(cv, x, yRow + Math.floor(r() * 3), 7 + Math.floor(r() * 4), 6 + Math.floor(r() * 4), ro, rl);
    }
  }
  // Castle on the summit.
  const cx = tx;
  const cy = Math.round(hillTop(cx)) + 6;
  const keep = new Mask(w, h, true).rect(cx - 12, cy - 30, 24, 30);
  for (let i = 0; i < 24; i += 4) keep.rect(cx - 12 + i, cy - 33, 2, 3);
  paint(cv, keep, { base: SK[3], light: WHITE, shadow: S[2] }, { light: 1, shadow: 4, right: true });
  for (const [dx, th] of [
    [-16, 44],
    [16, 38],
  ] as const) {
    const t = new Mask(w, h, true).rect(cx + dx - 4, cy - th, 8, th);
    paint(cv, t, { base: SK[3], light: WHITE, shadow: S[2] }, { light: 1, shadow: 2, right: true });
    const roof = new Mask(w, h, true).poly([
      [cx + dx, cy - th - 14],
      [cx + dx + 6, cy - th + 1],
      [cx + dx - 6, cy - th + 1],
    ]);
    roof.each((px, py) => cv.set(px, py, px < cx + dx ? B[3] : B[2]));
    cv.rect(cx + dx, cy - th - 19, 1, 5, ST[1]);
    cv.patch(cx + dx + 1, cy - th - 19, ['RRR', 'RR.'], { R: R[2] });
  }
  // A hamlet with a tower on the blue hills, far right.
  const hx = 680;
  const hy = Math.round(blueTop(hx)) + 4;
  for (const [dx, hw, hh] of [
    [-20, 8, 7],
    [-10, 9, 8],
    [8, 8, 6],
  ] as const)
    farHouse(cv, hx + dx, hy + 2, hw, hh, S[3], WHITE);
  cv.rect(hx - 2, hy - 26, 6, 28, S[2]);
  cv.rect(hx - 2, hy - 26, 2, 28, S[3]);
  for (let i = 0; i < 8; i++) cv.rect(hx - 3 + Math.floor(i / 3), hy - 27 - i, 8 - Math.floor(i / 3) * 2, 1, S[3]);
  return cv;
}

/* ---------------------------------------------------------------- mid */

interface HouseStyle {
  wall: number;
  wallLight: number;
  wallShadow: number;
  roof: [number, number, number];
  beams: boolean;
}

const STYLES: HouseStyle[] = [
  { wall: CREAM, wallLight: WHITE, wallShadow: SK[2], roof: [R[1], R[2], R[3]], beams: true },
  { wall: SK[3], wallLight: WHITE, wallShadow: SK[2], roof: [B[1], B[2], B[3]], beams: false },
  { wall: CREAM, wallLight: WHITE, wallShadow: SK[2], roof: [GO[1], GO[2], GO[3]], beams: true },
  { wall: E[3], wallLight: CREAM, wallShadow: E[2], roof: [P[1], P[2], P[3]], beams: false },
  { wall: SK[2], wallLight: SK[3], wallShadow: SK[1], roof: [R[1], R[2], R[3]], beams: false },
];

/** A mid-layer cottage. No outline; light from the left. */
function house(cv: Canvas, x: number, base: number, w: number, h: number, st: HouseStyle, seed: number): void {
  const r = rng(seed);
  const wall = new Mask(cv.w, cv.h, cv.wrapX).rect(x, base - h, w, h);
  paint(cv, wall, { base: st.wall, light: st.wallLight, shadow: st.wallShadow }, { light: 1, shadow: 2, right: true, top: false, bottom: false });
  if (st.beams) {
    for (const bx of [x, x + w - 1, x + Math.floor(w / 2)]) cv.rect(bx, base - h, 1, h, W[1]);
    cv.rect(x, base - h, w, 1, W[1]);
    cv.rect(x, base - Math.floor(h / 2), w, 1, W[1]);
  }
  // Roof: steep gable, a little overhang.
  const rh = Math.round(w * 0.55);
  const roof = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x - 3, base - h + 1],
    [x + w / 2, base - h - rh],
    [x + w + 3, base - h + 1],
  ]);
  roof.each((px, py) => {
    const ridge = px + 0.5 < x + w / 2;
    let col = ridge ? st.roof[2] : st.roof[1];
    if ((py - (base - h - rh)) % 4 === 3) col = st.roof[0];
    cv.set(px, py, col);
  });
  // Chimney.
  if (r() < 0.7) {
    const chx = x + Math.floor(w * 0.68);
    cv.rect(chx, base - h - rh + 2, 4, Math.round(rh * 0.6), ST[2]);
    cv.rect(chx, base - h - rh + 2, 1, Math.round(rh * 0.6), ST[3]);
    cv.rect(chx - 1, base - h - rh + 1, 6, 1, ST[1]);
    if (r() < 0.6)
      for (let i = 0; i < 3; i++) {
        const m = new Mask(cv.w, cv.h, cv.wrapX).circle(chx + 2 + i * 3, base - h - rh - 3 - i * 6, 2 + i);
        paint(cv, m, { base: ST[3], light: WHITE }, { light: 1, shadow: 0 });
      }
  }
  // Windows with flower boxes, and a door.
  const wy = base - h + 4;
  for (let wx = x + 3; wx + 5 < x + w - 1; wx += 9) {
    if (wx + 2 > x + w / 2 - 3 && wx < x + w / 2 + 3 && h > 18) continue;
    cv.rect(wx, wy, 5, 5, B[1]);
    cv.rect(wx, wy, 2, 2, B[3]);
    cv.rect(wx - 1, wy + 5, 7, 1, W[2]);
    cv.patch(wx, wy + 4, ['r.p.r'], { r: R[2], p: P[3] });
  }
  const dx = x + Math.floor(w / 2) - 2;
  cv.rect(dx, base - 9, 5, 9, W[1]);
  cv.rect(dx, base - 9, 5, 1, W[0]);
  cv.set(dx + 3, base - 5, GO[3]);
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const backTop = (x: number): number => gy - 46 + wave(x, w, [[2, 8, 0.1], [5, 6, 0.4], [12, 2, 0.7]]);
  const back = new Mask(w, h, true).profile(backTop);
  back.belowInside = true;
  paint(cv, back, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  const r = rng(81);
  const treeT = {
    canopy: { base: G[1], light: G[2], shadow: G[0], hi: G[3] },
    trunk: { base: W[1], light: W[2], shadow: W[0] },
  };
  // Back row of trees and roofs peeking.
  for (let x = 0; x < w; x += 26 + Math.floor(r() * 20)) {
    roundTree(cv, x, Math.round(backTop(x)) + 6, 12 + Math.floor(r() * 7), treeT, 800 + x, false);
  }
  // The street: houses packed side by side with small gaps for trees.
  let x = 4;
  let k = 0;
  while (x < w - 30) {
    const hw = 22 + Math.floor(r() * 14);
    const hh = 16 + Math.floor(r() * 16);
    house(cv, x, gy - 6, hw, hh, STYLES[k % STYLES.length] as HouseStyle, 900 + k);
    k++;
    x += hw + 6;
    if (r() < 0.35) {
      roundTree(cv, x + 6, gy - 6, 11 + Math.floor(r() * 5), treeT, 950 + k, false);
      x += 14;
    }
  }
  // A low stone wall along the street, then bushes.
  for (let xx = 0; xx < w; xx++) {
    const y = gy - 6;
    for (let yy = y; yy < gy + 4; yy++) {
      const row = Math.floor((yy - y) / 3);
      const brick = (xx + row * 3) % 7 === 0 || (yy - y) % 3 === 2;
      cv.set(xx, yy, brick ? ST[1] : yy === y ? ST[3] : ST[2]);
    }
  }
  for (let xx = 0; xx < w; xx += 12 + ((xx * 13) % 11)) {
    const m = new Mask(w, h, true).ellipse(xx, gy - 1, 5 + ((xx * 5) % 3), 4);
    paint(cv, m, { base: G[1], light: G[2], hi: G[3] }, { light: 2, shadow: 0 });
    if ((xx * 7) % 2 === 0) cv.set(xx, gy - 4, P[3]);
  }
  cv.rect(0, gy + 2, w, h - gy - 2, G[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function cobbles(top: number, depth: number) {
  return (cv: Canvas): void => {
    for (let row = 0; row * 5 < depth - 3; row++) {
      const y = top + 2 + row * 5;
      const off = row % 2 === 0 ? 0 : 4;
      for (let x = -off; x < cv.w; x += 8) {
        const wv = 6 + ((x * 7 + row) % 2);
        const m = new Mask(cv.w, cv.h, true).roundRect(x, y, wv, 4, 1.5);
        paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 1, shadow: 1 });
      }
    }
  };
}

function appleDecor(): Decor {
  return { rows: ['.g.', 'RrR', 'RRR', '.R.'], legend: { g: G[2], R: R[2], r: R[3] }, weight: 1 };
}

function villageGround(): Canvas {
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 27,
    surface: { outline: ST[0], light: ST[3], base: ST[1], shadow: ST[1] },
    depth: 14,
    drips: false,
    blades: false,
    fringe: [G[2], G[3]],
    soil: [
      { y: 0, col: E[2], speck: E[3] },
      { y: 66, col: W[2], speck: E[2], amp: 5 },
      { y: 118, col: E[1], speck: W[2], amp: 4 },
    ],
    rocks: { y: 70, tones: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, every: 30 },
    pebble: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] },
    pebbles: 8,
    roots: { col: W[1], light: W[3], count: 8 },
    top_decor: [
      ...grassDecor(G),
      flowerDecor(G, P[2], P[3], GO[3]),
      flowerBunch(G, WHITE, GO[2]),
      appleDecor(),
    ],
    decorCount: 40,
    buried: [],
    surfaceDetail: cobbles(14, 14),
    soilDetail: (cv) => {
      pot(cv, 70, 50);
      keys(cv, 250, 44);
      worm(cv, 160, 96);
      chest(cv, 400, 116);
      bone(cv, 330, 90);
      pot(cv, 470, 98);
    },
  });
}

/** A lost clay pot lying on its side. (x, y) top-left. */
function pot(cv: Canvas, x: number, y: number): void {
  const t = new Canvas(18, 12);
  const m = new Mask(18, 12).ellipse(8, 6, 7, 5);
  m.rect(14, 4, 3, 4);
  paint(t, m, { base: F[2], light: F[3], shadow: F[1] }, { light: 1, shadow: 1 });
  t.rect(4, 2, 1, 8, R[2]);
  t.rect(15, 5, 2, 2, W[0]);
  t.outline((col) => Math.floor(col / 4) * 4);
  cv.blit(t, x, y);
}

/** A ring of keys. */
function keys(cv: Canvas, x: number, y: number): void {
  const t = new Canvas(16, 9);
  t.patch(1, 1, ['.ggg.........', 'g...g........', 'g...ggggggg.g', '.ggg......ggg', '.....gggg....', '........g.g..'], {
    g: GO[2],
  });
  t.outline(() => GO[0]);
  cv.blit(t, x, y);
}

/* ---------------------------------------------------------------- props */

function church(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(84, 120);
    const base = 117;
    shadowUnder(cv, 42, base + 1, 38, G[1]);
    const stone = { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] };
    // Nave.
    const nave = new Mask(cv.w, cv.h).rect(30, 68, 50, base - 67);
    paint(cv, nave, { base: CREAM, light: WHITE, shadow: SK[2], outline: E[1] }, { light: 2, shadow: 3, right: true });
    const naveRoof = new Mask(cv.w, cv.h).poly([
      [28, 70],
      [42, 50],
      [68, 50],
      [82, 70],
    ]);
    paint(cv, naveRoof, { base: B[2], light: B[3], shadow: B[1], outline: B[0] }, { light: 2, shadow: 2 });
    naveRoof.each((x, y) => {
      if (y % 4 === 1 && naveRoof.has(x - 1, y) && naveRoof.has(x + 1, y) && naveRoof.has(x, y + 1)) cv.set(x, y, B[1]);
    });
    // Tall arched windows on the nave.
    for (const wx of [50, 64]) {
      const win = new Mask(cv.w, cv.h).roundRect(wx, 78, 7, 14, 3);
      paint(cv, win, { base: B[2], light: B[3], outline: ST[0] }, { light: 1 });
      cv.rect(wx + 3, 79, 1, 12, ST[1]);
      cv.patch(wx + 1, 86, ['r.p.r'], { r: R[2], p: P[3] });
    }
    // Bell tower.
    const tower = new Mask(cv.w, cv.h).rect(8, 34, 26, base - 33);
    paint(cv, tower, stone, { light: 2, shadow: 4, right: true });
    // Stone courses on the tower.
    for (let y = 44; y < base; y += 9) for (let x = 10; x < 32; x += 6) cv.rect(x + ((y / 9) % 2) * 3, y, 3, 1, ST[1]);
    // Belfry opening.
    const open = new Mask(cv.w, cv.h).roundRect(10, 36, 22, 22, 8);
    cv.mask(open, W[0]);
    // Spire.
    const spire = new Mask(cv.w, cv.h).poly([
      [21, 2],
      [36, 36],
      [6, 36],
    ]);
    paint(cv, spire, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 2, shadow: 2, right: true });
    cv.rect(5, 34, 32, 2, R[1]);
    // Gold cross with a pigeon friend.
    cv.patch(19, 0, ['.G.', 'GGG', '.G.'], { G: GO[2] });
    // The bell swings: -1, 0, +1, 0 px and rings on the edges.
    const sw = [-2, 0, 2, 0][f] ?? 0;
    const bell = new Mask(cv.w, cv.h).poly([
      [12 + sw, 55],
      [30 + sw, 55],
      [27 + sw, 49],
      [27 + sw, 44],
      [24 + sw, 40],
      [18 + sw, 40],
      [15 + sw, 44],
      [15 + sw, 49],
    ]);
    paint(cv, bell, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 2, shadow: 2 });
    cv.rect(21, 38, 1, 3, W[1]);
    // Bell face: eyes shut tight while it swings, singing mouth.
    if (f % 2 === 0) cv.patch(17 + sw, 45, ['K...K..', '.K.K...'].map((r) => r.slice(0, 5)), { K: GO[0] });
    else cv.patch(17 + sw, 44, ['KW.KW', 'KK.KK'], { K: GO[0], W: WHITE });
    cv.patch(16 + sw, 48, ['p.....p'], { p: R[3] });
    cv.patch(19 + sw, 49, f % 2 === 0 ? ['.KK.', 'KrrK', '.KK.'] : ['....', 'KKK.', '....'], { K: GO[0], r: R[2] });
    cv.rect(20 + sw, 55, 2, 2, GO[1]);
    // Ring marks.
    if (f === 0) cv.patch(3, 40, ['W.', '.W', 'W.'], { W: WHITE });
    if (f === 2) cv.patch(36, 40, ['.W', 'W.', '.W'], { W: WHITE });
    // Door.
    const door = new Mask(cv.w, cv.h).roundRect(13, base - 20, 15, 20, 7);
    paint(cv, door, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    cv.rect(20, base - 19, 1, 19, W[1]);
    cv.set(18, base - 9, GO[3]);
    cv.set(23, base - 9, GO[3]);
    // Round rose window on the tower.
    const rose = new Mask(cv.w, cv.h).circle(21, 66, 5);
    paint(cv, rose, { base: P[2], light: P[3], outline: ST[0] }, { light: 1 });
    cv.patch(19, 64, ['.R.', 'RgR', '.R.'], { R: R[2], g: GO[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function well(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(44, 52);
    const base = 49;
    shadowUnder(cv, 22, base + 1, 18, G[1]);
    // Posts and roof.
    for (const px of [7, 34]) {
      const p = new Mask(cv.w, cv.h).rect(px, 12, 3, base - 22);
      paint(cv, p, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    }
    const roof = new Mask(cv.w, cv.h).poly([
      [2, 15],
      [22, 2],
      [42, 15],
    ]);
    paint(cv, roof, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 2, shadow: 2 });
    cv.rect(10, 17, 25, 2, W[1]);
    // Rope and bucket.
    cv.rect(22, 19, 1, 8, CREAM);
    const bucket = new Mask(cv.w, cv.h).rect(19, 26, 7, 6);
    paint(cv, bucket, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    cv.rect(19, 28, 7, 1, ST[2]);
    // Stone ring.
    const ring = new Mask(cv.w, cv.h).roundRect(4, base - 16, 36, 16, 3);
    paint(cv, ring, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 2, shadow: 2 });
    for (let y = base - 12; y < base; y += 4) for (let x = 6 + ((y / 4) % 2) * 3; x < 38; x += 7) cv.rect(x, y, 1, 3, ST[1]);
    cv.rect(5, base - 16, 34, 2, ST[3]);
    // A frog sitting on the rim: blink on frame 1, croak (throat out) on 2.
    const fx = 26;
    const fy = base - 23;
    cv.patch(fx, fy, [
      '.ww.ww..',
      'wKwwKw..',
      'gggggggg',
      'gGGGGGGg',
      'gGllllGg',
      '.gg..gg.',
    ], { w: WHITE, K: c('ink', 1), g: G[1], G: G[2], l: G[3] });
    if (f === 1) cv.patch(fx, fy, ['.gg.gg..', 'gggggg..'], { g: G[2] });
    if (f === 2) cv.patch(fx + 2, fy + 4, ['RRRR', '.RR.'], { R: SK[2] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function cottage(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(56, 66);
    const base = 63;
    shadowUnder(cv, 28, base + 1, 24, G[1]);
    const wall = new Mask(cv.w, cv.h).rect(8, 32, 40, base - 31);
    paint(cv, wall, { base: CREAM, light: WHITE, shadow: SK[2], outline: E[1] }, { light: 2, shadow: 3, right: true });
    // Timber beams.
    for (const bx of [9, 27, 46]) cv.rect(bx, 33, 1, base - 33, W[1]);
    cv.rect(9, 46, 38, 1, W[1]);
    // Thatched roof: a round bulging cap.
    const roof = new Mask(cv.w, cv.h).ellipse(28, 34, 26, 20);
    roof.rect(0, 35, cv.w, 40, false);
    paint(cv, roof, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 2, shadow: 2 });
    for (const [sx, sy] of [
      [12, 26],
      [22, 20],
      [34, 22],
      [42, 29],
      [28, 29],
    ] as const)
      cv.patch(sx, sy, ['l.', '.d'], { l: GO[3], d: GO[1] });
    // Chimney and smoke puff rising over 3 frames.
    const ch = new Mask(cv.w, cv.h).rect(38, 8, 6, 12);
    paint(cv, ch, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 1, shadow: 1 });
    const py = [4, 0, -4][f] ?? 0;
    const pr = [2.5, 3.5, 3][f] ?? 3;
    const puff = new Mask(cv.w, cv.h).circle(43 + f, 5 + py, pr);
    paint(cv, puff, { base: ST[3], light: WHITE, outline: ST[2] }, { light: 1 });
    // Face: window eyes with shutters, flower-box moustache, door mouth.
    for (const ex of [13, 33]) {
      const win = new Mask(cv.w, cv.h).roundRect(ex, 36, 10, 8, 2);
      paint(cv, win, { base: B[2], outline: W[0] }, {});
      const look = f === 1 ? 1 : 0;
      cv.patch(ex + 3 + look, 37, ['WK', 'KK', 'KK', 'KK'], { W: WHITE, K: c('ink', 1) });
      cv.rect(ex - 2, 36, 2, 8, G[2]);
      cv.rect(ex + 10, 36, 2, 8, G[2]);
    }
    cv.patch(12, 45, ['rprprprprprp........rprprprprprp'], { r: R[2], p: P[3] });
    cv.rect(11, 47, 13, 1, W[2]);
    cv.rect(32, 47, 13, 1, W[2]);
    cv.patch(10, 49, ['pp..................................'].map((s) => s.slice(0, 36)), { p: R[3] });
    cv.patch(43, 49, ['pp'], { p: R[3] });
    const door = new Mask(cv.w, cv.h).roundRect(22, base - 13, 12, 13, 5);
    paint(cv, door, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    cv.set(31, base - 6, GO[3]);
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function stall(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(60, 54);
    const base = 51;
    shadowUnder(cv, 30, base + 1, 27, G[1]);
    for (const px of [5, 52]) {
      const p = new Mask(cv.w, cv.h).rect(px, 14, 3, base - 13);
      paint(cv, p, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    }
    // Striped awning with a scalloped edge.
    const aw = new Mask(cv.w, cv.h).poly([
      [1, 18],
      [8, 6],
      [52, 6],
      [59, 18],
    ]);
    aw.each((x, y) => {
      const red = Math.floor((x - (y - 6) * 0.2) / 6) % 2 === 0;
      cv.set(x, y, red ? (x < 20 ? R[3] : R[2]) : x < 20 ? WHITE : CREAM);
    });
    for (let x = 1; x < 59; x++) {
      const k = (x - 1) % 6;
      if (k >= 1 && k <= 4) cv.set(x, 19, Math.floor((x - 1) / 6) % 2 === 0 ? R[2] : CREAM);
      if (k >= 2 && k <= 3) cv.set(x, 20, Math.floor((x - 1) / 6) % 2 === 0 ? R[2] : CREAM);
    }
    // Counter with crates.
    const counter = new Mask(cv.w, cv.h).rect(3, base - 16, 54, 16);
    paint(cv, counter, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 2 });
    for (let y = base - 12; y < base; y += 4) cv.rect(4, y, 52, 1, W[1]);
    // Apples, a pumpkin and bread on top.
    for (let i = 0; i < 5; i++) {
      const a = new Mask(cv.w, cv.h).circle(9 + i * 3.4, base - 19 + (i % 2), 2.4);
      paint(cv, a, { base: R[2], light: R[3], outline: R[0] }, { light: 1 });
    }
    const pk = new Mask(cv.w, cv.h).ellipse(29, base - 20, 5, 4);
    paint(cv, pk, { base: F[2], light: F[3], shadow: F[1], outline: F[0] }, { light: 1, shadow: 1 });
    cv.rect(29, base - 25, 1, 2, G[1]);
    // A white cat with ginger patches, asleep on the counter end.
    // Its tail hangs down the front and flicks on frame 1.
    cv.patch(38, base - 27, [
      '.w...w.........',
      'wWw.wWw........',
      'WWWWWWWoooWWw..',
      'WKKWKKWooooWWw.',
      'WWWpWWWWWWWWWWw',
      '.wwwwwwwwwwwwww',
    ], { w: ST[3], W: WHITE, o: F[2], K: c('ink', 1), p: SK[1] });
    cv.set(37, base - 23, R[3]);
    cv.patch(51, base - 21, f === 1 ? ['.o', 'o.', 'o.', '.o', '..'] : ['o.', 'o.', 'o.', 'o.', '.o'], { o: F[2] });
    // A small price flag.
    cv.patch(14, base - 27, ['WWW', 'W1W', 'WWW'], { W: WHITE, '1': R[2] });
    cv.rect(15, base - 24, 1, 3, W[1]);
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function hens(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(40, 26);
    const base = 23;
    shadowUnder(cv, 18, base + 1, 16, G[1]);
    const peck = f === 1 ? 2 : 0;
    // Hen: white round body, red comb, gold beak.
    const body = new Mask(cv.w, cv.h).ellipse(12, 15, 9, 7);
    paint(cv, body, { base: CREAM, light: WHITE, shadow: ST[3] }, { light: 2, shadow: 2 });
    cv.patch(2, 9, ['ww.', 'wWw', '.ww'], { w: CREAM, W: WHITE });
    const head = new Mask(cv.w, cv.h).circle(20, 9 + peck, 4);
    paint(cv, head, { base: CREAM, light: WHITE, shadow: ST[3] }, { light: 1, shadow: 1 });
    cv.patch(18, 4 + peck, ['RRR', '.R.'], { R: R[2] });
    cv.patch(23, 9 + peck, ['oo', 'o.'], { o: GO[2] });
    cv.patch(20, 8 + peck, f === 2 ? ['KK'] : ['K'], { K: c('ink', 1) });
    cv.set(21, 11 + peck, R[2]);
    cv.patch(9, 21, ['o..o', 'o..o'], { o: GO[1] });
    // Two chicks.
    for (const [cx, hop] of [
      [29, f === 0 ? 1 : 0],
      [35, f === 2 ? 1 : 0],
    ] as const) {
      const ch = new Mask(cv.w, cv.h).circle(cx, base - 4 - hop, 3.2);
      paint(cv, ch, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 1, shadow: 1 });
      cv.set(cx + 1, base - 5 - hop, c('ink', 1));
      cv.set(cx + 3, base - 4 - hop, F[1]);
    }
    frames.push(cv);
  }
  for (const fr of frames)
    fr.outline((col) => (col === WHITE || col === CREAM || col === ST[3] ? ST[1] : Math.floor(col / 4) * 4));
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function village(): ZoneArt {
  return {
    id: 'village',
    drama: 0.25,
    shadow: G[1],
    ...skyFields(villageSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: villageGround(), topEdge: 14 },
    props: [
      { name: 'church', frames: church(), at: [380], parallax: 1, baseline: 3 },
      { name: 'well', frames: well(), at: [346], parallax: 1, baseline: 2 },
      { name: 'cottage', frames: cottage(), at: [330, 420], parallax: 1, baseline: 2 },
      { name: 'stall', frames: stall(), at: [404, 452], parallax: 1, baseline: 2 },
      { name: 'hens', frames: hens(), at: [362, 436], parallax: 1, baseline: 2 },
      { name: 'sign-wood', frames: signpost('OLD WOOD', G[1]), at: [474], parallax: 1, baseline: 2 },
    ],
  };
}
