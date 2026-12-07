/**
 * Zone 1, The Siege Camp, 0 to 205 m. Bright noon.
 * Landmark: the besieged castle on its hill far away, with red cone roofs.
 * Mid: rolling green hills, a log palisade with a gate tower, rows of
 * striped tents, round trees, camp smoke.
 * Near: a big striped tent that snores, a small tent with eyes in the door,
 * the camp banner, a straw training dummy with an arrow in it, a campfire
 * with a bubbling pot, a signpost to the fields with a bird on it.
 * Ground: bright grass with tufts, flowers and stray arrows; warm soil with a
 * lost helmet, a bone, a worm, and a fossil snail.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { roundTree, mountains, ground, grassDecor, flowerDecor, flowerBunch, tulipDecor, stoneDecor, type Decor } from './common';
import { c, ramp, WHITE, CREAM } from './pal';
import { shadowUnder, outlineFrames, signpost } from './kit';
import { mole, chest, helm, fossil, bone, worm, sword } from './buried';
import type { ZoneArt } from './types';
import { campSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const R = ramp('red');
const B = ramp('blue');
const GO = ramp('gold');
const E = ramp('earth');
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

/** A distant castle, no outline, low contrast. x is the centre, y the foot. */
export function farCastle(cv: Canvas, x: number, y: number, roof: [number, number]): void {
  const wallT = { base: ST[2], light: ST[3], shadow: ST[1] };
  const towerT = wallT;
  // Curtain wall with crenellations.
  const wall = new Mask(cv.w, cv.h, cv.wrapX).rect(x - 30, y - 22, 60, 22);
  for (let i = 0; i < 60; i += 4) wall.rect(x - 30 + i, y - 25, 2, 3);
  paint(cv, wall, wallT, { light: 1, shadow: 2, right: true, top: true });
  // Towers: [dx, width, height].
  const towers: [number, number, number][] = [
    [-26, 12, 40],
    [0, 20, 54],
    [24, 11, 34],
    [-12, 8, 30],
  ];
  for (const [dx, tw, th] of towers) {
    const tx = x + dx - Math.floor(tw / 2);
    const m = new Mask(cv.w, cv.h, cv.wrapX).rect(tx, y - th, tw, th);
    paint(cv, m, towerT, { light: 2, shadow: Math.max(2, tw >> 2), right: true });
    // Cone roof, a little wider than the tower.
    const rh = Math.round(tw * 1.1);
    const roofM = new Mask(cv.w, cv.h, cv.wrapX).poly([
      [tx + tw / 2, y - th - rh],
      [tx + tw + 2, y - th + 1],
      [tx - 2, y - th + 1],
    ]);
    roofM.each((px, py) => {
      cv.set(px, py, px < tx + tw / 2 ? roof[1] : roof[0]);
    });
    // Flag on the tip.
    const fx = Math.round(tx + tw / 2);
    const fy = y - th - rh;
    cv.rect(fx, fy - 5, 1, 5, ST[1]);
    cv.patch(fx + 1, fy - 5, ['GGG', 'GG.'], { G: GO[2] });
    // Window slits.
    cv.rect(fx - 1, y - th + 6, 2, 3, ST[1]);
    if (th > 40) cv.rect(fx - 1, y - th + 16, 2, 3, ST[1]);
  }
  // Gate.
  const gate = new Mask(cv.w, cv.h, cv.wrapX).roundRect(x - 5, y - 12, 10, 12, 4);
  cv.mask(gate, W[1]);
  cv.rect(x - 5, y - 1, 10, 1, W[1]);
}

/** A small far watchtower with a blue roof and a long pennant. */
function farTower(cv: Canvas, x: number, y: number): void {
  const t = { base: ST[2], light: ST[3], shadow: ST[1] };
  const m = new Mask(cv.w, cv.h, cv.wrapX).rect(x - 7, y - 34, 14, 34);
  for (let i = 0; i < 14; i += 4) m.rect(x - 7 + i, y - 37, 2, 3);
  paint(cv, m, t, { light: 2, shadow: 3, right: true });
  const wall = new Mask(cv.w, cv.h, cv.wrapX).rect(x - 22, y - 14, 44, 14);
  for (let i = 0; i < 44; i += 4) wall.rect(x - 22 + i, y - 17, 2, 3);
  paint(cv, wall, t, { light: 1, shadow: 2, right: true });
  const roof = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x, y - 52],
    [x + 9, y - 36],
    [x - 9, y - 36],
  ]);
  roof.each((px, py) => cv.set(px, py, px < x ? B[3] : B[2]));
  cv.rect(x, y - 58, 1, 6, ST[1]);
  cv.patch(x + 1, y - 58, ['WWWWW', 'WWW..'], { W: WHITE });
  cv.rect(x - 1, y - 28, 2, 3, ST[1]);
  cv.rect(x - 3, y - 8, 6, 8, W[1]);
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256; // horizon row; baseline 64
  const cv = new Canvas(w, h, true);
  // Blue mountains behind everything.
  mountains(
    cv,
    hz - 10,
    [
      [40, 120, 84],
      [150, 170, 120],
      [262, 108, 80],
      [370, 150, 110],
      [480, 96, 74],
      [590, 132, 100],
      [730, 178, 128],
      [850, 116, 84],
      [950, 146, 104]
    ],
    { lit: S[1], dark: B[2], snow: WHITE, snowDark: S[2] }
  );
  // Back hills: pale yellow-green rolling line.
  const back = new Mask(w, h, true).profile(
    (x) => hz - 46 + wave(x, w, [[3, 10, 0.1], [7, 6, 0.4], [13, 3, 0.8]])
  );
  back.belowInside = true;
  paint(cv, back, { base: G[3], light: CREAM, shadow: G[2] }, { light: 1, shadow: 0 });
  // Small far tree clumps along the back hills.
  const r = rng(11);
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(r() * w);
    const top = hz - 46 + wave(x, w, [[3, 10, 0.1], [7, 6, 0.4], [13, 3, 0.8]]);
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const m = new Mask(w, h, true).circle(x + i * 5, top - 2 + (i % 2), 3.5 + (i % 2));
      paint(cv, m, { base: G[2], light: G[3] }, { light: 1, shadow: 0 });
    }
  }
  // The castle hill and the castle.
  const cx = 150;
  const hill = new Mask(w, h, true).ellipse(cx, hz - 6, 100, 66);
  hill.rect(0, hz + 30, w, h, true);
  paint(cv, hill, { base: G[2], light: G[3], shadow: G[1] }, { light: 2, shadow: 0 });
  // Lit stripes of the hill: two deliberate slope marks.
  for (const [sx, sy, len] of [
    [cx - 70, hz - 26, 14],
    [cx + 50, hz - 30, 10],
  ] as const)
    for (let i = 0; i < len; i++) cv.set(sx + i, sy + Math.floor(i / 3), G[3]);
  farCastle(cv, cx, hz - 66, [R[2], R[3]]);
  // A second, smaller fort with blue roofs on its own hill.
  const hill2 = new Mask(w, h, true).ellipse(700, hz - 4, 70, 40);
  hill2.rect(0, hz + 30, w, h, true);
  paint(cv, hill2, { base: G[2], light: G[3], shadow: G[1] }, { light: 2, shadow: 0 });
  farTower(cv, 700, hz - 40);
  // A tiny windmill far to the right: the next zone, seen from here.
  const mx = 430;
  const my = hz - 40 + Math.round(wave(mx, w, [[3, 10, 0.1], [7, 6, 0.4], [13, 3, 0.8]]));
  const mill = new Mask(w, h, true).poly([
    [mx - 4, my],
    [mx + 4, my],
    [mx + 2, my - 14],
    [mx - 2, my - 14],
  ]);
  paint(cv, mill, { base: CREAM, shadow: ST[2] }, { light: 0, shadow: 2, right: true });
  cv.rect(mx - 2, my - 16, 5, 2, R[3]);
  for (let i = -7; i <= 7; i++) {
    cv.set(mx + i, my - 15 + i, W[3]);
    cv.set(mx + i, my - 15 - i, W[3]);
  }
  // Front hills of the far layer, fill to the bottom.
  const front = new Mask(w, h, true).profile(
    (x) => hz - 14 + wave(x, w, [[4, 6, 0.3], [9, 4, 0.6], [17, 2, 0.1]])
  );
  front.belowInside = true;
  paint(cv, front, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  return cv;
}

/* ---------------------------------------------------------------- mid */

function midTent(cv: Canvas, x: number, y: number, stripe: number, stripeLight: number): void {
  // Cone tent 18 wide, 16 tall, stripes converge to the apex.
  const m = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x, y - 17],
    [x + 10, y],
    [x - 10, y],
  ]);
  m.each((px, py) => {
    const u = (px + 0.5 - x) / Math.max(1, py - (y - 17));
    const band = Math.floor((u + 1) * 3.2) % 2;
    const lit = px < x;
    const col = band === 0 ? (lit ? stripeLight : stripe) : lit ? CREAM : ST[3];
    cv.set(px, py, col);
  });
  // Door.
  cv.rect(x - 1, y - 6, 3, 6, stripe === R[2] ? R[1] : B[1]);
  // Pennant.
  cv.rect(x, y - 21, 1, 4, W[1]);
  cv.patch(x + 1, y - 21, ['GG', 'G.'], { G: GO[2] });
}

function palisade(cv: Canvas, x0: number, x1: number, top: (x: number) => number): void {
  for (let x = x0; x < x1; x += 4) {
    const base = Math.round(top(x + 2)) + 4;
    const hh = 24 + ((x * 7) % 5);
    const m = new Mask(cv.w, cv.h, cv.wrapX).poly([
      [x, base],
      [x, base - hh + 3],
      [x + 2, base - hh],
      [x + 4, base - hh + 3],
      [x + 4, base],
    ]);
    m.each((px, py) => cv.set(px, py, px === x ? W[3] : px === x + 3 ? W[1] : W[2]));
  }
  // Two cross beams.
  for (let x = x0; x < x1; x++) {
    const base = Math.round(top(x)) + 4;
    cv.set(x, base - 8, W[1]);
    cv.set(x, base - 18, W[1]);
  }
}

function gateTower(cv: Canvas, x: number, base: number): void {
  const m = new Mask(cv.w, cv.h, cv.wrapX).rect(x - 10, base - 44, 20, 44);
  m.each((px, py) => {
    const plank = (px - x + 10) % 5 === 0;
    cv.set(px, py, px < x - 6 ? W[3] : px > x + 6 ? W[1] : plank ? W[1] : W[2]);
  });
  // Roof.
  const roof = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x, base - 60],
    [x + 14, base - 43],
    [x - 14, base - 43],
  ]);
  roof.each((px, py) => cv.set(px, py, px < x ? R[3] : R[2]));
  // Window and flag.
  cv.rect(x - 3, base - 36, 6, 5, W[0]);
  cv.rect(x - 2, base - 35, 1, 1, GO[3]);
  cv.rect(x, base - 68, 1, 8, W[1]);
  cv.patch(x + 1, base - 68, ['RRRRR', 'RGRR.', 'RRR..'], { R: R[2], G: GO[3] });
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200; // ground contact; baseline 56
  const cv = new Canvas(w, h, true);
  const backTop = (x: number): number =>
    gy - 64 + wave(x, w, [[2, 14, 0.2], [5, 8, 0.7], [11, 4, 0.3]]);
  const frontTop = (x: number): number =>
    gy - 22 + wave(x, w, [[3, 8, 0.5], [7, 5, 0.1], [15, 2, 0.9]]);
  // Back hill.
  const back = new Mask(w, h, true).profile(backTop);
  back.belowInside = true;
  paint(cv, back, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  // Trees on the back hill, in clusters.
  const r = rng(21);
  const treeT = { canopy: { base: G[1], light: G[2], shadow: G[0], hi: G[3] }, trunk: { base: W[1], light: W[2], shadow: W[0] } };
  const clusters = [40, 170, 300, 560, 700, 820, 930];
  for (const cx of clusters) {
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const x = cx + i * 13 + Math.floor(r() * 5);
      const size = 11 + Math.floor(r() * 9);
      roundTree(cv, x, Math.round(backTop(x)) + 3, size, treeT, 100 + cx + i, false);
    }
  }
  // Smoke puffs over the tent rows.
  for (const [sx, sy] of [
    [430, 112],
    [520, 106],
    [610, 116],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      const m = new Mask(w, h, true).circle(sx + i * 3, sy - i * 9, 3 + i);
      paint(cv, m, { base: ST[3], light: WHITE, shadow: ST[2] }, { light: 1, shadow: 1 });
    }
  }
  // Front hill.
  const front = new Mask(w, h, true).profile(frontTop);
  front.belowInside = true;
  paint(cv, front, { base: G[2], light: G[3], shadow: G[1] }, { light: 2, shadow: 0 });
  // Front hill shadow edge: a 1 px darker rim where it overlaps the back hill.
  for (let x = 0; x < w; x++) cv.set(x, Math.round(frontTop(x)) - 1, G[1]);
  // Palisade with the gate tower.
  palisade(cv, 70, 200, frontTop);
  palisade(cv, 222, 340, frontTop);
  gateTower(cv, 211, Math.round(frontTop(211)) + 4);
  // Rows of tents.
  const tentCols: [number, number][] = [
    [R[2], R[3]],
    [B[2], B[3]],
    [GO[1], GO[2]],
  ];
  let k = 0;
  for (let x = 380; x < 660; x += 26 + ((x * 3) % 9)) {
    const [a, b] = tentCols[k % 3] as [number, number];
    midTent(cv, x, Math.round(frontTop(x)) + 3, a, b);
    k++;
  }
  // Front trees and bushes.
  for (const cx of [10, 690, 760, 880, 990]) {
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const x = cx + i * 15;
      const size = 11 + Math.floor(r() * 6);
      roundTree(cv, x, Math.round(frontTop(x)) + 4, size, treeT, 300 + cx + i, false);
    }
  }
  // Hay bales on the front hill.
  for (const x of [355, 668, 948]) {
    const y = Math.round(frontTop(x)) + 2;
    const m = new Mask(w, h, true).roundRect(x, y - 8, 12, 9, 4);
    paint(cv, m, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 1, shadow: 1 });
    cv.rect(x + 3, y - 7, 1, 7, GO[1]);
    cv.rect(x + 8, y - 7, 1, 7, GO[1]);
  }
  // Bushes along the very bottom so the mid layer meets the ground densely.
  for (let x = 0; x < w; x += 9 + ((x * 13) % 7)) {
    const y = gy - 2;
    const m = new Mask(w, h, true).ellipse(x, y, 7 + ((x * 5) % 4), 5 + ((x * 3) % 3));
    paint(cv, m, { base: G[1], light: G[2], hi: G[3] }, { light: 2, shadow: 0 });
  }
  cv.rect(0, gy, w, h - gy, G[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function arrowDecor(): Decor {
  return {
    rows: ['RR...', 'RRR..', '.Rw..', '...w.', '...w.', '....w'],
    legend: { R: R[2], w: W[2] },
    weight: 1,
  };
}

function campGround(): Canvas {
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 7,
    surface: { outline: G[0], light: G[3], base: G[2], shadow: G[1] },
    depth: 13,
    fringe: [G[2], G[3]],
    soil: [
      { y: 0, col: E[2], speck: E[3] },
      { y: 70, col: W[2], speck: E[2], amp: 4 },
      { y: 118, col: E[1], speck: W[2], amp: 5 },
    ],
    rocks: { y: 66, tones: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, every: 26 },
    pebble: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] },
    pebbles: 10,
    roots: { col: W[1], light: W[3], count: 22 },
    top_decor: [
      ...grassDecor(G),
      flowerDecor(G, R[2], R[3], GO[3]),
      flowerDecor(G, CREAM, WHITE, GO[2]),
      flowerBunch(G, GO[2], F[1]),
      flowerBunch(G, WHITE, GO[2]),
      tulipDecor(G, c('purple', 2), c('purple', 3)),
      stoneDecor(),
      arrowDecor(),
    ],
    decorCount: 64,
    buried: [],
    soilDetail: (cv) => {
      mole(cv, 120, 98, W[1]);
      chest(cv, 330, 128);
      helm(cv, 30, 44);
      fossil(cv, 240, 112);
      bone(cv, 420, 50);
      worm(cv, 200, 40);
      sword(cv, 460, 96);
      bone(cv, 60, 136);
    },
  });
}

/* ---------------------------------------------------------------- props */

/** A striped bell tent. Returns the body mask for later face work. */
function stripedTent(
  cv: Canvas,
  cx: number,
  apexY: number,
  baseY: number,
  hw: number,
  stripe: [number, number, number, number],
  stripes: number,
  wall?: number
): Mask {
  const hgt = baseY - apexY;
  const body = new Mask(cv.w, cv.h).poly([
    [cx, apexY],
    [cx + hw * 0.35, apexY + hgt * 0.25],
    [cx + hw * 0.75, apexY + hgt * 0.6],
    [cx + hw, baseY],
    [cx - hw, baseY],
    [cx - hw * 0.75, apexY + hgt * 0.6],
    [cx - hw * 0.35, apexY + hgt * 0.25],
  ]);
  body.each((x, y) => {
    const u = (x + 0.5 - cx) / Math.max(1, y - apexY + 2);
    let band = Math.floor((u + 2) * stripes) % 2;
    // Below the waist the wall is plain cream with a coloured hem.
    if (wall !== undefined && y > wall) band = y >= baseY - 2 ? 0 : 1;
    const rel = (x + 0.5 - cx) / hw;
    const zone = rel < -0.45 ? 'l' : rel > 0.4 ? 's' : 'b';
    let col: number;
    if (band === 0) col = zone === 'l' ? stripe[3] : zone === 's' ? stripe[1] : stripe[2];
    else col = zone === 'l' ? WHITE : zone === 's' ? c('skin', 2) : CREAM;
    cv.set(x, y, col);
  });
  // Outline the body in the stripe's dark tone.
  body.each((x, y) => {
    if (!body.has(x - 1, y) || !body.has(x + 1, y) || !body.has(x, y - 1) || !body.has(x, y + 1))
      cv.set(x, y, stripe[0]);
  });
  return body;
}

function tentBig(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(66, 62);
    const base = 58;
    shadowUnder(cv, 33, base + 1, 30, G[1]);
    // Guy ropes.
    for (let i = 0; i < 10; i++) {
      cv.set(4 + i, 50 - Math.floor(i * 1.6), W[1]);
      cv.set(61 - i, 50 - Math.floor(i * 1.6), W[1]);
    }
    cv.rect(3, 50, 2, 3, W[0]);
    cv.rect(61, 50, 2, 3, W[0]);
    // Breathing: the tent rises 1 px on frames 1 and 2.
    const breath = f === 1 || f === 2 ? 1 : 0;
    const body = stripedTent(cv, 33, 14 - breath, base, 27 + breath, R, 4.5, 31 - breath);
    // Scalloped gold trim around the waist.
    const trimY = 30 - breath;
    for (let x = 12; x < 55; x++) {
      if (!body.has(x, trimY)) continue;
      const k = (x - 12) % 6;
      cv.set(x, trimY, GO[1]);
      cv.set(x, trimY - 1, GO[2]);
      if (k >= 1 && k <= 4) cv.set(x, trimY + 1, GO[2]);
      if (k >= 2 && k <= 3) cv.set(x, trimY + 2, GO[1]);
    }
    // Sleepy eyes and blush.
    // Content closed eyes on the cream wall, with blush.
    cv.patch(18, 36, ['KK...KK.............KK...KK', '.KKKKK...............KKKKK.'], { K: R[0] });
    cv.patch(17, 39, ['ppp.................ppp....'], { p: R[3] });
    // The door is a snoring mouth.
    const mouth = new Mask(cv.w, cv.h).ellipse(33, 50, 5, 7 + breath);
    mouth.rect(0, base, cv.w, 10, false);
    cv.mask(mouth, W[0]);
    const tongue = new Mask(cv.w, cv.h).ellipse(33, 56, 3, 2);
    tongue.rect(0, base, cv.w, 10, false);
    cv.mask(tongue, R[2]);
    // Pole and pennant.
    cv.rect(33, 2, 1, 12, W[1]);
    cv.set(33, 1, GO[2]);
    const pen = [
      ['RRRRRR..', 'RRRRrrrr', 'RRRrr...'],
      ['RRRRRR..', 'RRRRRrr.', 'RRRRrrrr'],
      ['RRRRRRrr', 'RRRRrr..', 'RRr.....'],
      ['RRRRRR..', 'RRRRRRrr', 'RRRr....'],
    ][f] as string[];
    cv.patch(34, 3, pen, { R: GO[2], r: GO[3] });
    // Floating Zz.
    const zy = [12, 9, 6, 3][f] ?? 0;
    cv.patch(50 + (f % 2), zy + 4, ['ZZZZ', '..Z.', '.Z..', 'ZZZZ'], { Z: WHITE });
    if (f >= 2) cv.patch(57, zy - 2, ['ZZZ', '.Z.', 'ZZZ'], { Z: WHITE });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function tentSmall(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(46, 44);
    const base = 41;
    shadowUnder(cv, 23, base + 1, 20, G[1]);
    stripedTent(cv, 23, 10, base, 19, B, 2.6);
    // Door: dark arch with two eyes peeking.
    const door = new Mask(cv.w, cv.h).roundRect(16, 26, 13, 16, 6);
    cv.mask(door, B[0]);
    const flapL = new Mask(cv.w, cv.h).poly([
      [16, 26],
      [21, 26],
      [16, 41],
    ]);
    cv.mask(flapL, CREAM);
    const look = f === 3 ? 1 : 0;
    if (f === 2) {
      cv.patch(21 + look, 33, ['WW.WW'], { W: WHITE });
    } else {
      cv.patch(21 + look, 32, ['W..W', 'W..W'], { W: WHITE });
    }
    // Pennant.
    cv.rect(23, 1, 1, 10, W[1]);
    const pen = [
      ['RRRR..', 'RRrrr.', 'Rr....'],
      ['RRRRR.', 'RRRrrr', 'RR....'],
      ['RRRR..', 'RRRrr.', 'RRr...'],
      ['RRRRRr', 'RRrr..', 'R.....'],
    ][f] as string[];
    cv.patch(24, 1, pen, { R: R[2], r: R[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function banner(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(34, 76);
    const base = 73;
    shadowUnder(cv, 5, base + 1, 5, G[1]);
    // Pole with a gold knob.
    const pole = new Mask(cv.w, cv.h).rect(4, 6, 3, base - 5);
    paint(cv, pole, { base: W[2], light: W[3], shadow: W[1] }, { light: 1, shadow: 1, right: true, top: false });
    const knob = new Mask(cv.w, cv.h).circle(5.5, 4.5, 3);
    paint(cv, knob, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 1, shadow: 1 });
    // The flag: a long swallow-tail with the gold snail emblem.
    const fw = 26;
    const fh = 20;
    for (let x = 0; x < fw; x++) {
      const k = x / fw;
      const off = Math.round(Math.sin(k * Math.PI * 1.6 - (f / 4) * Math.PI * 2) * 2.4 * k);
      const slope = Math.cos(k * Math.PI * 1.6 - (f / 4) * Math.PI * 2);
      for (let y = 0; y < fh; y++) {
        // Swallow-tail cut.
        if (x > fw - 7 && Math.abs(y - fh / 2) < (x - (fw - 7)) * 0.9) continue;
        let col = R[2];
        if (y < 2) col = R[3];
        else if (y >= fh - 2) col = R[1];
        if (slope < -0.55 && k > 0.2) col = R[1];
        if (slope > 0.6 && k > 0.2 && y < fh - 2) col = R[3];
        if (y === 4 || y === fh - 5) col = GO[2];
        cv.set(7 + x, 9 + y + off, col);
      }
    }
    // Emblem: a gold snail shell spiral, moving with the cloth.
    const eoff = Math.round(Math.sin(0.35 * Math.PI * 1.6 - (f / 4) * Math.PI * 2) * 2.4 * 0.35);
    cv.patch(12, 15 + eoff, ['.GGG.', 'G...G', 'G.G.G', 'G..GG', '.GG..'], { G: GO[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function dummy(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(36, 50);
    const base = 47;
    const lean = f;
    shadowUnder(cv, 18, base + 1, 9, G[1]);
    // Post.
    const post = new Mask(cv.w, cv.h).rect(17, 26, 3, base - 25);
    paint(cv, post, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    // Arms: a crossbar with straw ends.
    const arm = new Mask(cv.w, cv.h).rect(4 + lean, 25, 28, 3);
    paint(cv, arm, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    cv.patch(1 + lean, 23, ['.gG', 'gGG', 'GGg', '.gG', 'g..'], { g: GO[3], G: GO[2] });
    cv.patch(32 + lean, 23, ['Gg.', 'GGg', 'gGG', 'Gg.', '..g'], { g: GO[3], G: GO[2] });
    // Body sack.
    const body = new Mask(cv.w, cv.h).ellipse(18 + lean, 33, 8, 9);
    paint(cv, body, { base: E[3], light: CREAM, shadow: E[2], outline: E[1] }, { light: 2, shadow: 2 });
    // Rope belt.
    cv.rect(11 + lean, 35, 15, 1, GO[1]);
    // Target painted on the belly.
    const ring = new Mask(cv.w, cv.h).circle(18 + lean, 31, 4);
    cv.mask(ring, R[2]);
    const ring2 = new Mask(cv.w, cv.h).circle(18 + lean, 31, 2.5);
    cv.mask(ring2, CREAM);
    cv.rect(17 + lean, 30, 2, 2, R[2]);
    // Head sack with a painted silly face.
    const head = new Mask(cv.w, cv.h).ellipse(18 + lean * 2, 16, 8, 7);
    paint(cv, head, { base: E[3], light: CREAM, shadow: E[2], outline: E[1] }, { light: 2, shadow: 2 });
    const hx = 12 + lean * 2;
    cv.patch(hx, 14, ['X.X...X.X', '.X.....X.', 'X.X...X.X'], { X: B[1] });
    cv.patch(hx + 2, 19, ['R...R', '.RRR.'], { R: R[1] });
    // Bucket helmet, a bit crooked.
    const bucket = new Mask(cv.w, cv.h).poly([
      [hx - 1, 11],
      [hx + 12, 9],
      [hx + 10, 2],
      [hx + 1, 3],
    ]);
    paint(cv, bucket, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 1, right: true });
    cv.rect(hx + 3, 6, 6, 1, ST[1]);
    // An arrow stuck in the side.
    for (let i = 0; i < 9; i++) cv.set(26 + lean + i, 28 - Math.floor(i / 2), W[1]);
    cv.patch(33 + lean, 22, ['RR.', 'RRR', '.RR'], { R: R[2] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function campfire(): Canvas[] {
  const frames: Canvas[] = [];
  const flames = [
    ['.....Y......', '....YY......', '...oYY..o...', '..oYWYo.oo..', '..oYWWYoYo..', '.ooYWWWYYoo.', 'ooYYWWWWYYoo', 'oOYYWWWWYYOo', 'OOoYYYYYYoOO'],
    ['......Y.....', '.o....YY....', '.o...YYo....', '..o.oYWYo...', '..ooYWWYoo..', '.ooYWWWYYoo.', 'ooYYWWWWYYoo', 'oOYYWWWWYYOo', 'OOoYYYYYYoOO'],
    ['....Y.......', '...YY...Y...', '...YYo..Yo..', '..oYWYooYo..', '..oYWWYoo...', '.ooYWWWYYoo.', 'ooYYWWWWYYoo', 'oOYYWWWWYYOo', 'OOoYYYYYYoOO'],
  ];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(40, 46);
    const base = 43;
    shadowUnder(cv, 20, base + 1, 15, G[1]);
    // Tripod and the pot hanging from it.
    for (let i = 0; i < 32; i++) {
      cv.set(6 + Math.floor(i / 2.3), base - i, W[1]);
      cv.set(33 - Math.floor(i / 2.3), base - i, W[1]);
    }
    cv.rect(18, base - 33, 4, 2, W[0]);
    cv.rect(20, base - 31, 1, 6, ST[1]);
    const pot = new Mask(cv.w, cv.h).ellipse(20, base - 20, 7, 6);
    pot.rect(0, 0, 40, base - 25, false);
    paint(cv, pot, { base: ST[1], light: ST[2], shadow: ST[0], outline: c('ink', 1) }, { light: 2, shadow: 2 });
    // Soup and bubbles.
    cv.rect(14, base - 25, 13, 2, G[3]);
    cv.rect(14, base - 24, 13, 1, G[2]);
    const by = [base - 28, base - 30, base - 32][f] ?? 0;
    cv.patch(15 + f * 3, by, ['.g.', 'g.g', '.g.'], { g: G[3] });
    if (f !== 1) cv.set(24 - f, base - 27, G[3]);
    // Flames under the pot.
    cv.patch(14, base - 11, flames[f] as string[], { Y: F[2], W: F[3], o: F[1], O: F[0] });
    // Logs and stones.
    const log = new Mask(cv.w, cv.h).roundRect(9, base - 3, 22, 3, 1);
    paint(cv, log, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    for (const sx of [6, 12, 27, 33]) {
      const st = new Mask(cv.w, cv.h).ellipse(sx, base - 1, 3.2, 2.4);
      paint(cv, st, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 1 });
    }
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function camp(): ZoneArt {
  return {
    id: 'camp',
    drama: 0,
    shadow: G[1],
    ...skyFields(campSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: campGround(), topEdge: 14 },
    props: [
      { name: 'tent-big', frames: tentBig(), at: [-34, 74, 168], parallax: 1, baseline: 3 },
      { name: 'tent-small', frames: tentSmall(), at: [-14, 104, 140], parallax: 1, baseline: 2 },
      { name: 'banner', frames: banner(), at: [22, 124, 190], parallax: 1, baseline: 2 },
      { name: 'dummy', frames: dummy(), at: [44, 152], parallax: 1, baseline: 2 },
      { name: 'campfire', frames: campfire(), at: [90], parallax: 1, baseline: 2 },
      { name: 'sign-fields', frames: signpost('FIELDS', G[1]), at: [199], parallax: 1, baseline: 2 },
    ],
  };
}

