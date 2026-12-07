/**
 * Zone 4, The Old Wood, 480 to 650 m. Golden afternoon light through trees.
 * Landmark: a huge old oak with a face; an owl blinks in its hollow mouth.
 * Far: rows of blue and pale-green round crowns with golden light shafts.
 * Mid: dense big round trees with trunks, ferns, a fallen log, bushes.
 * Near: the old oak, giant spotted mushrooms with faces, a hollow log with a
 * sleeping hedgehog, a fairy ring with fireflies, a stump with a snail,
 * a signpost to the fen.
 * Ground: mossy grass with fallen leaves, ferns and toadstools; soil full of
 * roots, an acorn stash, a worm.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { grassDecor, ground, roundTree, type Decor } from './common';
import { worm } from './buried';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { woodSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const W = ramp('wood');
const R = ramp('red');
const GO = ramp('gold');
const E = ramp('earth');
const SK = ramp('skin');
const P = ramp('purple');
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

/** A row of tall round crowns on short trunks, one colour set, no outline. */
function crownRow(
  cv: Canvas,
  base: number,
  hMin: number,
  hMax: number,
  t: { base: number; light: number; shadow?: number },
  trunk: number,
  seed: number,
  step: number
): void {
  const r = rng(seed);
  for (let x = 0; x < cv.w; x += step + Math.floor(r() * step * 0.6)) {
    const th = hMin + Math.floor(r() * (hMax - hMin));
    const rad = 10 + Math.floor(r() * 9);
    cv.rect(x - 1, base - th + rad, 3, th - rad + 4, trunk);
    const m = new Mask(cv.w, cv.h, true);
    m.ellipse(x, base - th, rad, rad * 1.25);
    m.circle(x - rad * 0.6, base - th + rad * 0.6, rad * 0.7);
    m.circle(x + rad * 0.6, base - th + rad * 0.5, rad * 0.75);
    const tones: { base: number; light: number; shadow?: number } = t;
    paint(cv, m, tones, { light: 2, shadow: t.shadow !== undefined ? 2 : 0, top: false });
  }
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 352;
  const hz = 288;
  const cv = new Canvas(w, h, true);
  crownRow(cv, hz, 120, 190, { base: S[1], light: S[2] }, S[1], 91, 22);
  // Golden late light: a lit rim on the right side of each far crown is too
  // busy; instead a few crowns glow gold, as if the sun touches them.
  const r = rng(93);
  for (let k = 0; k < 9; k++) {
    const x = Math.floor(r() * w);
    const y = hz - 120 - Math.floor(r() * 50);
    const m = new Mask(w, h, true).circle(x, y, 8 + Math.floor(r() * 5));
    m.each((px, py) => {
      if (cv.get(px, py) === S[1] || cv.get(px, py) === S[2]) cv.set(px, py, py < y - 3 ? GO[3] : S[2]);
    });
  }
  crownRow(cv, hz, 70, 120, { base: G[3], light: CREAM, shadow: G[2] }, W[3], 92, 26);
  // A low misty band with bushes, filling to the bottom.
  const front = new Mask(w, h, true).profile((x) => hz - 26 + wave(x, w, [[6, 5, 0.3], [15, 3, 0.7], [31, 2, 0.1]]));
  front.belowInside = true;
  paint(cv, front, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  return cv;
}

/* ---------------------------------------------------------------- mid */

function fern(cv: Canvas, x: number, y: number): void {
  cv.patch(x - 6, y - 7, [
    '......g......',
    '..g..gGg..g..',
    '.gGg.gGg.gGg.',
    'g.gGggGggGg.g',
    '...gGgGgGg...',
    '....ggGgg....',
    '......g......',
  ], { g: G[1], G: G[2] });
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 288;
  const gy = 224;
  const cv = new Canvas(w, h, true);
  // Background wall of foliage: big overlapping crowns in the darker greens.
  const wall = new Mask(w, h, true).profile((x) => gy - 98 + wave(x, w, [[5, 10, 0.2], [11, 6, 0.6], [23, 3, 0.4]]));
  wall.belowInside = true;
  paint(cv, wall, { base: G[1], light: G[2] }, { light: 3, shadow: 0 });
  // Bumpy top: round crowns along the wall top.
  const r = rng(101);
  for (let x = 0; x < w; x += 14 + Math.floor(r() * 10)) {
    const top = gy - 98 + wave(x, w, [[5, 10, 0.2], [11, 6, 0.6], [23, 3, 0.4]]);
    const m = new Mask(w, h, true).circle(x, top + 4, 10 + Math.floor(r() * 6));
    paint(cv, m, { base: G[1], light: G[2], hi: G[3] }, { light: 2, shadow: 0, top: false });
  }
  // Big trees: thick trunks and round crowns, in front of the wall.
  const treeT = {
    canopy: { base: G[2], light: G[3], shadow: G[1], hi: CREAM },
    trunk: { base: W[2], light: W[3], shadow: W[1] },
  };
  for (let x = 10; x < w; x += 60 + Math.floor(r() * 40)) {
    const size = 20 + Math.floor(r() * 10);
    roundTree(cv, x, gy - 4, size, treeT, 1100 + x, false);
  }
  // A fallen log.
  const log = new Mask(w, h, true).roundRect(420, gy - 14, 46, 10, 5);
  paint(cv, log, { base: W[2], light: W[3], shadow: W[1] }, { light: 2, shadow: 2 });
  const end = new Mask(w, h, true).ellipse(466, gy - 9, 4, 5);
  paint(cv, end, { base: E[3], light: CREAM, shadow: E[2] }, { light: 1, shadow: 1 });
  cv.rect(465, gy - 10, 2, 2, W[2]);
  // Ferns and bushes at the bottom.
  for (let x = 0; x < w; x += 9 + Math.floor(r() * 9)) {
    if (r() < 0.45) fern(cv, x, gy);
    else {
      const m = new Mask(w, h, true).ellipse(x, gy - 2, 6 + Math.floor(r() * 4), 5);
      paint(cv, m, { base: G[1], light: G[2], hi: G[3] }, { light: 2, shadow: 0 });
    }
    if (r() < 0.15) cv.patch(x, gy - 5, ['.rr.', 'rwrr', '.cc.', '.cc.'], { r: R[2], w: WHITE, c: CREAM });
  }
  cv.rect(0, gy, w, h - gy, G[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function fernDecor(): Decor {
  return {
    rows: ['...g...', '.g.Gg.g', 'gGgGgGg', '.gGGGg.', '..gGg..', '...g...'],
    legend: { g: G[1], G: G[2] },
    weight: 3,
  };
}

/** A pile of acorns, the stash of a forgetful squirrel. */
function acorns(cv: Canvas, x: number, y: number): void {
  const t = new Canvas(22, 12);
  const pos: [number, number][] = [
    [2, 6],
    [7, 6],
    [12, 6],
    [17, 6],
    [5, 2],
    [10, 2],
    [15, 2],
  ];
  for (const [ax, ay] of pos)
    t.patch(ax, ay, ['ccc', 'bBb', 'bBb', '.b.'], { c: W[1], b: GO[1], B: GO[2] });
  t.outline((col) => Math.floor(col / 4) * 4);
  cv.blit(t, x, y);
}

/** Mushrooms on the wood floor: a red cap with white spots, and a small gold one. */
function woodMushrooms(): Decor[] {
  return [
    { rows: ['.RRr.', 'RwRrr', 'rrrrr', '.ss..', '.ss..'], legend: { R: R[3], r: R[2], w: WHITE, s: CREAM }, outline: true, weight: 2 },
    { rows: ['.YY.', 'YYyy', '.s..', '.s..'], legend: { Y: GO[3], y: GO[2], s: CREAM }, outline: true, weight: 2 },
  ];
}

/** A low stump: bark sides with a pale cut top showing rings, and moss on one shoulder. Its base is on row y. */
function stump(cv: Canvas, x: number, y: number): void {
  const w = 10;
  const h = 7;
  for (let i = 0; i < w; i++)
    for (let k = 0; k < h; k++) {
      const yy = y - k;
      const edge = i === 0 || i === w - 1;
      cv.set(x + i, yy, edge ? W[0] : i < 3 ? W[2] : W[1]);
    }
  // The cut top: an oval of pale wood with one ring, outlined.
  for (let i = -1; i <= w; i++) {
    cv.set(x + i, y - h, i < 0 || i >= w ? W[0] : W[3]);
    cv.set(x + i, y - h - 1, i <= 0 || i >= w - 1 ? W[0] : i === 4 || i === 5 ? W[2] : W[3]);
  }
  for (let i = 1; i < w - 1; i++) cv.set(x + i, y - h - 2, W[0]);
  for (let k = 0; k < 3; k++) cv.set(x + w - 2 + (k % 2), y - h + 1 + k, G[2]);
  cv.set(x + w - 1, y - h + 2, G[1]);
}

/** A mossy fallen trunk lying on the floor: bark in three tones, moss along the top, a cut end with rings. Its base is on row y. */
function fallenTrunk(cv: Canvas, x: number, y: number, len: number): void {
  const h = 8;
  for (let i = 0; i < len; i++)
    for (let k = 0; k < h; k++) {
      const yy = y - k;
      const top = k === h - 1;
      const bottom = k === 0;
      const col = top || bottom || i === 0 ? W[0] : k >= h - 3 ? W[2] : k <= 2 ? W[0] : (i * 7 + k * 3) % 13 === 0 ? W[0] : W[1];
      cv.set(x + i, yy, col);
    }
  // Moss on the top: tufts in two greens.
  for (let i = 2; i < len - 3; i++) {
    const m = (i * 5) % 11;
    if (m < 6) cv.set(x + i, y - h, m < 2 ? G[2] : G[1]);
    if (m < 2) cv.set(x + i, y - h - 1, G[2]);
    if (m === 3) cv.set(x + i, y - h + 1, G[1]);
  }
  // The cut end: rings, outlined.
  for (let k = 0; k < h + 1; k++)
    for (let d = 0; d < 4; d++) {
      const yy = y - k;
      const edge = k === 0 || k === h || d === 3;
      cv.set(x + len - 1 + d, yy, edge ? W[0] : (k + d) % 3 === 0 ? W[2] : W[3]);
    }
}

function woodGround(): Canvas {
  // Roots and moss: a dark moss crust over loam, thick roots arching through it.
  const cv = ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 37,
    surface: { outline: G[0], light: G[2], base: G[1], shadow: G[0] },
    depth: 11,
    fringe: [G[1], G[2]],
    soil: [
      { y: 0, col: W[1], speck: W[2] },
      { y: 60, col: E[1], speck: W[1], amp: 5 },
      { y: 112, col: W[0], speck: E[1], amp: 5 },
    ],
    roots: { col: W[0], light: W[2], count: 60 },
    top_decor: [...grassDecor(G), fernDecor(), fernDecor(), ...woodMushrooms()],
    decorCount: 70,
    buried: [],
    soilDetail: (cv) => {
      // Big roots: thick arches from the surface down and back up.
      const r = rng(371);
      for (let x = 30; x < cv.w; x += 120 + Math.floor(r() * 160)) {
        const span = 50 + Math.floor(r() * 60);
        const deep = 18 + Math.floor(r() * 26);
        for (let i = 0; i <= span; i++) {
          const t = i / span;
          const y = 24 + Math.round(Math.sin(t * Math.PI) * deep);
          const th = 3 + Math.round(Math.sin(t * Math.PI) * 2);
          for (let k = 0; k < th; k++) cv.set(x + i, y + k, k === 0 ? W[2] : k === th - 1 ? W[0] : W[1]);
        }
      }
      acorns(cv, 60, 70);
      worm(cv, 1200, 44);
    },
  });
  // The forest floor near the play line: low stumps and mossy fallen trunks (all under 12 px), never tall.
  const top = 14;
  for (const x of [180, 900, 1530, 2210]) stump(cv, x, top);
  for (const [x, len] of [[520, 30], [1240, 24], [1880, 34]] as const) fallenTrunk(cv, x, top, len);
  return cv;
}

/* ---------------------------------------------------------------- props */

function oak(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(112, 132);
    const base = 129;
    shadowUnder(cv, 56, base + 1, 44, G[1]);
    // Trunk with root flares.
    const trunk = new Mask(cv.w, cv.h).poly([
      [34, base],
      [42, base - 10],
      [44, 60],
      [68, 60],
      [70, base - 10],
      [80, base],
    ]);
    trunk.ellipse(36, base - 2, 10, 4).ellipse(76, base - 2, 10, 4);
    paint(cv, trunk, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 3, shadow: 4, right: true });
    // Bark strokes.
    for (const [bx, by, len] of [
      [48, 70, 9],
      [62, 74, 7],
      [46, 112, 8],
      [65, 108, 10],
    ] as const)
      for (let i = 0; i < len; i++) cv.set(bx + (i % 3 === 2 ? 1 : 0), by + i, W[1]);
    // Face: big eyes under heavy brows, knot nose, hollow mouth with an owl.
    const ey = 80;
    for (const ex of [45, 61]) {
      const eye = new Mask(cv.w, cv.h).ellipse(ex + 3, ey + 3, 4, 4.5);
      paint(cv, eye, { base: CREAM, outline: W[0] }, {});
      if (f === 3) cv.rect(ex, ey + 3, 7, 1, W[0]);
      else cv.patch(ex + 3, ey + 1, ['KK', 'WK', 'KK', 'KK'].map((r) => r), { K: c('ink', 1), W: WHITE });
      cv.rect(ex - 1, ey - 3, 9, 2, W[1]);
    }
    cv.patch(53, 89, ['.oo.', 'oOOo', '.oo.'], { o: W[1], O: W[3] });
    const mouth = new Mask(cv.w, cv.h).ellipse(56, 104, 8, 7);
    cv.mask(mouth, W[0]);
    // The owl in the mouth: blinks on frame 2, looks right on frame 1.
    const look = f === 1 ? 1 : 0;
    cv.patch(50, 99, [
      '.b.....b.',
      'bbbbbbbbb',
      'bWWbbbWWb',
      'bWKbbbWKb',
      'bbbbobbbb',
      '.bBBBBBb.',
      '..BBBBB..',
    ], { b: E[2], B: E[3], W: f === 2 ? E[2] : WHITE, K: f === 2 ? E[1] : c('ink', 1), o: GO[2] });
    if (look && f !== 2) cv.patch(52, 102, ['WK...WK'], { W: WHITE, K: c('ink', 1) });
    // Crown: big overlapping circles, back to front, outlined.
    const sway = f === 1 || f === 2 ? 1 : 0;
    const crown: [number, number, number][] = [
      [24, 52, 20],
      [88, 50, 22],
      [56, 28, 28],
      [34, 32, 20],
      [80, 30, 18],
      [56, 56, 20],
    ];
    for (const [x, y, rr] of crown) {
      const m = new Mask(cv.w, cv.h).circle(x + sway, y, rr);
      m.rect(0, 64, cv.w, cv.h, false);
      paint(cv, m, { base: G[2], light: G[3], shadow: G[1], outline: G[0], hi: CREAM }, { light: 4, shadow: 5, top: false });
    }
    // Apples and a bird nest in the crown.
    for (const [ax, ay] of [
      [30, 38],
      [74, 22],
      [86, 46],
      [46, 50],
    ] as const)
      cv.patch(ax + sway, ay, ['.R.', 'RrR', '.R.'], { R: R[2], r: R[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function mushrooms(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(56, 54);
    const base = 51;
    shadowUnder(cv, 28, base + 1, 24, G[1]);
    const caps: [number, number, number, number, number, number, number][] = [
      // x, stem height, cap rx, cap ry, cap ramp step base, light, dark
      [16, 22, 13, 10, R[2], R[3], R[1]],
      [38, 34, 16, 12, R[2], R[3], R[1]],
      [50, 12, 6, 5, P[2], P[3], P[1]],
    ];
    caps.forEach(([x, sh, rx, ry, cb, cl, cd], i) => {
      const bob = f === 1 && i !== 1 ? 1 : 0;
      const top = base - sh + bob;
      const stem = new Mask(cv.w, cv.h).roundRect(x - Math.round(rx * 0.45), top, Math.round(rx * 0.9), base - top, 3);
      paint(cv, stem, { base: CREAM, light: WHITE, shadow: SK[2], outline: E[1] }, { light: 2, shadow: 2 });
      // Face on the stem.
      const fy = top + Math.round((base - top) * 0.35);
      if (i === 2) cv.patch(x - 1, fy, f === 1 ? ['K.K'] : ['K.K'], { K: c('ink', 1) });
      else {
        const blink = f === 1 && i === 0;
        cv.patch(x - 3, fy, blink ? ['......', 'KK..KK'] : ['KW..KW', 'KK..KK'], { K: c('ink', 1), W: WHITE });
        cv.patch(x - 4, fy + 3, ['p......p'], { p: R[3] });
        cv.patch(x - 1, fy + 3, i === 1 ? ['K..K', '.KK.'] : ['.K.', '...'], { K: c('ink', 1) });
      }
      const cap = new Mask(cv.w, cv.h).ellipse(x, top + 1, rx, ry);
      cap.rect(0, top + 3, cv.w, 40, false);
      paint(cv, cap, { base: cb, light: cl, shadow: cd, outline: cd - 1 }, { light: 2, shadow: 2 });
      // White spots.
      for (const [sx, sy, sr] of [
        [-0.5, -0.5, 0.22],
        [0.35, -0.35, 0.16],
        [-0.1, 0.05, 0.12],
        [0.6, 0.0, 0.1],
      ] as const) {
        const m = new Mask(cv.w, cv.h).circle(x + sx * rx, top + 1 + sy * ry, Math.max(1.2, sr * rx));
        m.subtract(new Mask(cv.w, cv.h).rect(0, top + 2, cv.w, 40));
        cv.mask(m, WHITE);
      }
    });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function hollowLog(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(64, 34);
    const base = 31;
    shadowUnder(cv, 32, base + 1, 30, G[1]);
    const log = new Mask(cv.w, cv.h).roundRect(4, 8, 54, 23, 10);
    paint(cv, log, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 2, shadow: 3 });
    for (const [x, y] of [
      [14, 14],
      [26, 22],
      [36, 13],
    ] as const)
      cv.rect(x, y, 8, 1, W[1]);
    // Moss on top.
    for (let x = 10; x < 50; x += 5) cv.patch(x, 7, ['.gg.', 'gGGg'], { g: G[1], G: G[2] });
    // The open end: rings and a sleeping hedgehog inside.
    const end = new Mask(cv.w, cv.h).ellipse(52, 19.5, 9, 11.5);
    paint(cv, end, { base: E[3], light: CREAM, shadow: E[2], outline: W[0] }, { light: 1, shadow: 1 });
    const hole = new Mask(cv.w, cv.h).ellipse(52, 20, 6, 8);
    cv.mask(hole, W[0]);
    const br = f === 1 ? 1 : 0;
    cv.patch(47, 18 - br, [
      '.s.s.s....',
      'sSsSsSs...',
      'SSSSSSsppp',
      'SSSSSSpKpP',
      '.SSSSppppp',
    ].map((r) => r.slice(0, 10)), { s: W[1], S: W[2], p: SK[2], P: SK[1], K: c('ink', 1) });
    // Zz from the hole.
    if (f > 0) cv.patch(58, f === 1 ? 4 : 1, ['ZZZ', '.Z.', 'ZZZ'], { Z: WHITE });
    // A tiny mushroom on the log.
    cv.patch(20, 2, ['.rr.', 'rwrr', '.cc.', '.cc.'], { r: R[2], w: WHITE, c: CREAM });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function fairyRing(): Canvas[] {
  const frames: Canvas[] = [];
  const glows: [number, number][][] = [
    [
      [6, 6],
      [24, 2],
      [40, 10],
    ],
    [
      [10, 3],
      [28, 8],
      [36, 1],
    ],
    [
      [4, 10],
      [20, 5],
      [44, 4],
    ],
  ];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(50, 26);
    const base = 23;
    // Ring of small toadstools.
    for (const [x, dy, col] of [
      [4, 0, 0],
      [12, -2, 1],
      [21, -3, 0],
      [30, -3, 1],
      [39, -2, 0],
      [46, 0, 1],
    ] as const) {
      const [cb, cl] = col === 0 ? [R[2], R[3]] : [P[2], P[3]];
      cv.patch(x - 2, base - 6 + dy, ['.CCc.', 'CwCcc', '.ss..', '.ss..', '.ss..'], { C: cl, c: cb, w: WHITE, s: CREAM });
    }
    // Fireflies.
    for (const [gx, gy] of glows[f] ?? []) cv.patch(gx, gy, ['.y.', 'yYy', '.y.'], { y: GO[3], Y: WHITE });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function stumpSnail(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(36, 36);
    const base = 33;
    shadowUnder(cv, 18, base + 1, 16, G[1]);
    const stump = new Mask(cv.w, cv.h).rect(5, 16, 26, base - 15);
    stump.ellipse(5, base - 1, 4, 2).ellipse(31, base - 1, 4, 2);
    paint(cv, stump, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 2, shadow: 3, right: true });
    const top = new Mask(cv.w, cv.h).ellipse(18, 16, 13, 4);
    paint(cv, top, { base: E[3], light: CREAM, shadow: E[2], outline: W[0] }, { light: 1, shadow: 1 });
    cv.patch(12, 15, ['.eeeeeeee.', 'e........e', '.eeeeeeee.'].map((r) => r), { e: E[2] });
    // A small snail with a striped shell, eyestalks wiggle.
    const sx = 12;
    const sy = 2;
    const shell = new Mask(cv.w, cv.h).circle(sx + 6, sy + 7, 5.5);
    paint(cv, shell, { base: F[2], light: F[3], shadow: F[1], outline: F[0] }, { light: 1, shadow: 1 });
    cv.patch(sx + 4, sy + 5, ['.oo.', 'o..o', 'o.o.', '.o..'], { o: F[1] });
    cv.patch(sx + 9, sy + 10, ['bbbbbbb', 'bBBBBBb'], { b: G[1], B: G[3] });
    const stalk = f === 1 ? ['.k.k', '.b.b', '..bb'] : f === 2 ? ['k..k', '.b.b', '..bb'] : ['..kk', '..bb', '..bb'];
    cv.patch(sx + 12, sy + 7, stalk, { k: c('ink', 1), b: G[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function wood(): ZoneArt {
  return {
    id: 'wood',
    drama: 0.4,
    shadow: G[1],
    ...skyFields(woodSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 64 },
    ],
    ground: { cv: woodGround(), topEdge: 14 },
    props: [
      { name: 'oak', frames: oak(), at: [536], parallax: 1, baseline: 3 },
      { name: 'mushrooms', frames: mushrooms(), at: [500, 586, 632], parallax: 1, baseline: 2 },
      { name: 'log', frames: hollowLog(), at: [560], parallax: 1, baseline: 2 },
      { name: 'fairy-ring', frames: fairyRing(), at: [516, 606], parallax: 1, baseline: 2 },
      { name: 'stump', frames: stumpSnail(), at: [490, 620], parallax: 1, baseline: 2 },
      { name: 'sign-fen', frames: signpost('FEN', G[1]), at: [645], parallax: 1, baseline: 2 },
    ],
  };
}
