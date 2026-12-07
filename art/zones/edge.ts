/**
 * Zone 8, The Edge of the World, 1500 to 2000 m. A strange starry sky:
 * violet to pink glow, many stars, a ringed planet, an aurora.
 * Landmark: the rim of the world at 2000 m, a waterfall pouring off it into
 * the stars (4 frames), and a nervous sign that says THE END.
 * Far: floating islands with waterfalls, crystal spires, an aurora ribbon.
 * Mid: teal and violet hills studded with crystals, curly trees, lanterns.
 * Near: the rim, the END sign (sweats), a crystal cluster with a face, a curly
 * lantern tree, a fallen star in a crater.
 * Ground: blue-green grass with crystal shards and glowing caps; soil that
 * turns into violet crystal and then into starry sky.
 */
import { Canvas, Mask, paint, rng, wave, text, textWidth } from './canvas';
import { ground, grassDecor } from './common';
import { outlineFrames, shadowUnder } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { edgeSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const W = ramp('wood');
const R = ramp('red');
const B = ramp('blue');
const GO = ramp('gold');
const E = ramp('earth');
const P = ramp('purple');
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

function floatingIsland(cv: Canvas, x: number, y: number, size: number, seed: number): void {
  const r = rng(seed);
  // Rock underside: an upside-down cone.
  const rock = new Mask(cv.w, cv.h, cv.wrapX).poly([
    [x - size, y],
    [x + size, y],
    [x + size * 0.3, y + size * 0.9],
    [x - size * 0.1, y + size * 1.2],
    [x - size * 0.5, y + size * 0.7],
  ]);
  paint(cv, rock, { base: P[2], light: P[3], shadow: P[1] }, { light: 2, shadow: 3, right: true });
  const top = new Mask(cv.w, cv.h, cv.wrapX).ellipse(x, y, size + 1, 3);
  paint(cv, top, { base: G[2], light: G[3] }, { light: 1, shadow: 0 });
  // A little tree and a waterfall off the side.
  const tx = x - size * 0.3;
  cv.rect(Math.round(tx), y - 8, 2, 7, W[2]);
  const crown = new Mask(cv.w, cv.h, cv.wrapX).circle(tx + 1, y - 10, 4 + Math.floor(r() * 2));
  paint(cv, crown, { base: G[2], light: G[3] }, { light: 1, shadow: 0 });
  const wx = Math.round(x + size * 0.6);
  for (let i = 0; i < size * 2.2; i++) {
    cv.set(wx, y + i, i % 5 < 2 ? WHITE : S[3]);
    cv.set(wx + 1, y + i, S[2]);
  }
}

export function farLayer(): Canvas {
  const w = 1024;
  const h = 352;
  const hz = 288;
  const cv = new Canvas(w, h, true);
  // Aurora ribbon: three solid wavy bands, green, pale blue, pink.
  for (let x = 0; x < w; x++) {
    const y0 = 60 + wave(x, w, [[2, 22, 0.1], [5, 10, 0.4]]);
    const th = 2 + Math.round(1.5 + wave(x, w, [[7, 1.5, 0.2]]));
    for (let i = 0; i < th * 3; i++) {
      const y = Math.round(y0 + i);
      cv.set(x, y, i < th ? G[3] : i < th * 2 ? S[3] : P[3]);
    }
  }
  // Floating islands.
  for (const [ix, iy, sz] of [
    [90, 120, 22],
    [300, 80, 14],
    [460, 150, 28],
    [700, 100, 18],
    [880, 140, 24],
  ] as const)
    floatingIsland(cv, ix, iy, sz, ix);
  // Crystal spires rising from the horizon.
  const r = rng(181);
  for (let k = 0; k < 24; k++) {
    const x = Math.floor(r() * w);
    const hh = 30 + Math.floor(r() * 50);
    const hw = 4 + Math.floor(r() * 6);
    const m = new Mask(w, h, true).poly([
      [x, hz - hh],
      [x + hw, hz - hh + hw],
      [x + hw, hz],
      [x - hw, hz],
      [x - hw, hz - hh + hw],
    ]);
    m.each((px, py) => cv.set(px, py, px < x ? S[3] : px === x ? WHITE : S[2]));
  }
  // Rolling violet land, filling to the bottom.
  const land = new Mask(w, h, true).profile((x) => hz - 40 + wave(x, w, [[3, 12, 0.6], [7, 6, 0.2], [17, 3, 0.9]]));
  land.belowInside = true;
  paint(cv, land, { base: P[3], light: CREAM }, { light: 2, shadow: 0 });
  for (let k = 0; k < 40; k++) {
    const x = Math.floor(r() * w);
    const y = hz - 30 + Math.floor(r() * 50) + Math.round(wave(x, w, [[3, 12, 0.6], [7, 6, 0.2], [17, 3, 0.9]]));
    cv.patch(x, y, ['.w.', 'wSw', '.w.'], { w: S[3], S: WHITE });
  }
  return cv;
}

/* ---------------------------------------------------------------- mid */

function curlyTree(cv: Canvas, x: number, base: number, size: number, crown: [number, number, number]): void {
  // A thin trunk ending in a spiral crown.
  for (let i = 0; i < size; i++) cv.set(x + Math.round(Math.sin(i * 0.15) * 2), base - i, W[2]);
  const cy = base - size - 6;
  const m = new Mask(cv.w, cv.h, cv.wrapX).circle(x, cy, 9);
  paint(cv, m, { base: crown[1], light: crown[2], shadow: crown[0] }, { light: 2, shadow: 2 });
  for (let a = 0; a < Math.PI * 3.2; a += 0.12) {
    const rr = 1 + a * 0.75;
    cv.set(Math.round(x + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), crown[2]);
  }
  // A hanging lantern.
  cv.rect(x + 7, cy + 6, 1, 4, W[1]);
  cv.patch(x + 6, cy + 10, ['.k.', 'kyk', 'kyk'], { k: W[1], y: GO[3] });
}

export function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const r = rng(191);
  const backTop = (x: number): number => gy - 50 + wave(x, w, [[2, 12, 0.3], [6, 7, 0.7], [13, 3, 0.2]]);
  const back = new Mask(w, h, true).profile(backTop);
  back.belowInside = true;
  paint(cv, back, { base: S[1], light: S[2] }, { light: 2, shadow: 0 });
  for (let x = 20; x < w; x += 60 + Math.floor(r() * 50)) {
    const crowns: [number, number, number][] = [
      [P[1], P[2], P[3]],
      [G[1], G[2], G[3]],
      [R[1], R[2], R[3]],
    ];
    curlyTree(cv, x, Math.round(backTop(x)) + 6, 18 + Math.floor(r() * 12), crowns[Math.floor(r() * 3)] as [number, number, number]);
  }
  const frontTop = (x: number): number => gy - 24 + wave(x, w, [[3, 6, 0.1], [8, 4, 0.5], [19, 2, 0.8]]);
  const front = new Mask(w, h, true).profile(frontTop);
  front.belowInside = true;
  paint(cv, front, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  // Crystals poking out of the front hill.
  for (let x = 10; x < w; x += 30 + Math.floor(r() * 40)) {
    const y = Math.round(frontTop(x)) + 4;
    const cols: [number, number][] = [
      [P[2], P[3]],
      [S[2], S[3]],
      [R[3], CREAM],
    ];
    const [a, b] = cols[Math.floor(r() * 3)] as [number, number];
    for (const [dx, hh] of [
      [0, 14],
      [5, 9],
      [-4, 7],
    ] as const) {
      const m = new Mask(w, h, true).poly([
        [x + dx, y - hh],
        [x + dx + 3, y - hh + 3],
        [x + dx + 3, y],
        [x + dx - 3, y],
        [x + dx - 3, y - hh + 3],
      ]);
      m.each((px, py) => cv.set(px, py, px < x + dx ? b : a));
    }
  }
  // Glowing caps along the bottom.
  for (let x = 0; x < w; x += 10 + Math.floor(r() * 10)) {
    const m = new Mask(w, h, true).ellipse(x, gy - 2, 6, 4);
    paint(cv, m, { base: G[1], light: G[2] }, { light: 2, shadow: 0 });
    if (r() < 0.4) cv.patch(x, gy - 6, ['.cc.', 'cCCc', '.ss.'], { c: S[2], C: S[3], s: CREAM });
  }
  cv.rect(0, gy, w, h - gy, G[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function edgeGround(): Canvas {
  // Crystal and star-dust: a pale crystal crust, violet rock, and under it the dark of the stars.
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 77,
    surface: { outline: P[1], light: CREAM, base: P[3], shadow: P[2] },
    depth: 11,
    fringe: [P[3], S[3]],
    soil: [
      { y: 0, col: P[1], speck: P[2] },
      { y: 56, col: B[1], speck: P[1], amp: 5 },
      { y: 100, col: B[0], amp: 6 },
    ],
    top_decor: [...grassDecor(P)],
    decorCount: 40,
    buried: [],
    soilDetail: (cv) => {
      const r = rng(78);
      // Star-dust: single bright pixels, denser with depth.
      for (let k = 0; k < 700; k++) {
        const y = 40 + Math.floor(Math.sqrt(r()) * 100);
        cv.set(Math.floor(r() * cv.w), y, r() < 0.7 ? WHITE : r() < 0.5 ? S[3] : GO[3]);
      }
      // Crystal veins: angular seams of pale crystal in the rock.
      for (let x = 40; x < cv.w; x += 150 + Math.floor(r() * 200)) {
        const y = 34 + Math.floor(r() * 30);
        const len = 14 + Math.floor(r() * 20);
        for (let i = 0; i < len; i++) {
          const yy = y + Math.round(i * 0.5);
          cv.set(x + i, yy, S[3]);
          cv.set(x + i, yy + 1, i % 3 === 0 ? WHITE : S[2]);
        }
      }
    },
  });
}

/* ---------------------------------------------------------------- props */

/** The rim of the world: the ground ends and water pours off into stars. */
function rim(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(96, 150);
    const top = 20;
    // Cliff chunk on the left, ending in a ragged edge.
    const cliff = new Mask(cv.w, cv.h).poly([
      [0, top],
      [44, top],
      [48, top + 20],
      [42, top + 46],
      [46, top + 70],
      [34, top + 104],
      [20, top + 122],
      [0, top + 128],
    ]);
    paint(cv, cliff, { base: P[2], light: P[3], shadow: P[1], outline: P[0] }, { light: 3, shadow: 5, right: true });
    // Strata lines.
    for (const [y, x1] of [
      [top + 30, 40],
      [top + 58, 38],
      [top + 86, 30],
    ] as const)
      for (let x = 0; x < x1; x++) cv.set(x, y + (x % 7 === 0 ? 1 : 0), P[1]);
    // Grass lip.
    const lip = new Mask(cv.w, cv.h).rect(0, top - 2, 46, 6);
    paint(cv, lip, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 1, shadow: 1 });
    // The water: a stream along the top that curls over the edge and falls.
    for (let x = 0; x < 46; x++) cv.set(x, top - 3, (x + f * 2) % 6 < 2 ? WHITE : S[3]);
    for (let y = top - 3; y < cv.h; y++) {
      const k = (y - top) / (cv.h - top);
      const x0 = 46 + Math.round(k * k * 22);
      const ww = 6 + Math.round(k * 4);
      for (let i = 0; i < ww; i++) {
        const s = (y - f * 4 + i * 3) % 10;
        const fade = y > cv.h - 30 && (y + i) % 2 === 0;
        if (fade) continue;
        cv.set(x0 + i, y, i === 0 || i === ww - 1 ? S[2] : s < 3 ? WHITE : S[3]);
      }
    }
    // Sparkles where the water turns into stars.
    const sp: [number, number][] = [
      [70, 130 + (f % 2) * 3],
      [84, 140 - (f % 2) * 4],
      [62, 144],
      [90, 120 + f * 2],
    ];
    for (const [sx, sy] of sp) cv.patch(sx - 1, sy - 1, ['.w.', 'wyw', '.w.'], { w: WHITE, y: GO[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function endSign(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(52, 60);
    const base = 57;
    shadowUnder(cv, 26, base + 1, 16, G[1]);
    for (const px of [10, 39]) {
      const p = new Mask(cv.w, cv.h).rect(px, 24, 4, base - 23);
      paint(cv, p, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    }
    const shake = f === 1 ? -1 : f === 3 ? 1 : 0;
    const board = new Mask(cv.w, cv.h).roundRect(2 + shake, 6, 48, 24, 4);
    paint(cv, board, { base: W[3], light: CREAM, shadow: W[2], outline: W[0] }, { light: 2, shadow: 2 });
    const label = 'THE END';
    text(cv, label, 26 + shake - Math.round(textWidth(label) / 2), 10, R[1]);
    // Worried face under the words.
    cv.patch(16 + shake, 18, ['.K......K.', 'K.K....K.K'].map((r) => r), { K: W[0] });
    cv.patch(15 + shake, 19, ['..........'], {});
    cv.patch(18 + shake, 21, ['KW....KW', 'KK....KK'], { K: c('ink', 1), W: WHITE });
    cv.patch(22 + shake, 25, ['.KK.', 'K..K'], { K: W[0] });
    // A sweat drop slides down on frames 1 to 3.
    if (f > 0) cv.patch(42 + shake, 12 + f * 3, ['.s', 'sS', 'ss'], { s: S[2], S: WHITE });
    // An arrow pointing back the way you came.
    cv.patch(4, 36, ['..R...', '.RRRRR', 'RRRRRR', '.RRRRR', '..R...'], { R: R[2] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

export function crystals(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(44, 48);
    const base = 45;
    shadowUnder(cv, 22, base + 1, 18, G[1]);
    const shards: [number, number, number, number, number, number][] = [
      [9, 26, 5, P[1], P[2], P[3]],
      [34, 22, 5, S[1], S[2], S[3]],
      [22, 40, 8, P[1], P[2], P[3]],
    ];
    for (const [x, hh, hw, d, m, l] of shards) {
      const mm = new Mask(cv.w, cv.h).poly([
        [x, base - hh],
        [x + hw, base - hh + hw],
        [x + hw, base],
        [x - hw, base],
        [x - hw, base - hh + hw],
      ]);
      paint(cv, mm, { base: m, light: l, shadow: d, outline: d - 1 }, { light: 2, shadow: 2, right: true });
      for (let y = base - hh + 2; y < base - 2; y++) cv.set(x, y, l);
    }
    // Face on the big shard.
    if (f === 2) cv.patch(17, 24, ['KK..KK'], { K: P[0] });
    else cv.patch(17, 22, ['KW..KW', 'KK..KK', 'KK..KK'], { K: P[0], W: WHITE });
    cv.patch(15, 27, ['p........p'], { p: R[3] });
    cv.patch(19, 28, ['K..K', '.KK.'], { K: P[0] });
    // Twinkle.
    const tw: [number, number][] = [
      [8, 12],
      [36, 16],
      [24, 2],
    ];
    const [tx, ty] = tw[f] as [number, number];
    cv.patch(tx - 2, ty - 2, ['..w..', '..w..', 'wwWww', '..w..', '..w..'], { w: WHITE, W: GO[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

export function lanternTree(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(64, 92);
    const base = 89;
    shadowUnder(cv, 30, base + 1, 20, G[1]);
    // Twisted trunk.
    for (let y = 30; y < base; y++) {
      const x = 30 + Math.round(Math.sin(y * 0.12) * 3);
      const m = new Mask(cv.w, cv.h).rect(x - 3, y, 7, 1);
      paint(cv, m, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1, top: false, bottom: false });
    }
    cv.rect(24, base - 2, 14, 2, W[1]);
    // Spiral crown, violet.
    const crown = new Mask(cv.w, cv.h).ellipse(32, 22, 26, 19);
    paint(cv, crown, { base: P[2], light: P[3], shadow: P[1], outline: P[0] }, { light: 3, shadow: 4 });
    for (let a = 0; a < Math.PI * 4; a += 0.08) {
      const rr = 1.5 + a * 1.25;
      const x = Math.round(32 + Math.cos(a) * rr * 1.3);
      const y = Math.round(22 + Math.sin(a) * rr * 0.9);
      if (crown.has(x, y) && crown.has(x + 1, y) && crown.has(x, y + 1)) cv.set(x, y, P[3]);
    }
    // Lanterns hanging from the crown: glow brighter on frame 1.
    for (const [lx, ly] of [
      [10, 38],
      [24, 42],
      [44, 41],
      [56, 34],
    ] as const) {
      cv.rect(lx + 1, ly - 4, 1, 4, W[1]);
      cv.patch(lx, ly, ['.r.', 'rYr', 'rYr', '.r.'], { r: R[2], Y: f === 1 ? F[3] : GO[3] });
      if (f === 1) {
        cv.set(lx - 1, ly + 1, GO[3]);
        cv.set(lx + 3, ly + 2, GO[3]);
      }
    }
    // A sleepy face in the bark.
    cv.patch(26, 60, ['KK..KK'], { K: W[0] });
    cv.patch(28, 63, ['KK'], { K: W[0] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function fallenStar(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(44, 34);
    const base = 31;
    // Crater.
    const crater = new Mask(cv.w, cv.h).ellipse(22, base - 2, 21, 5);
    paint(cv, crater, { base: E[2], light: E[3], shadow: E[1], outline: E[0] }, { light: 1, shadow: 2 });
    const pit = new Mask(cv.w, cv.h).ellipse(22, base - 2, 14, 2.5);
    cv.mask(pit, E[1]);
    // The star, tilted, dazed.
    const pts: [number, number][] = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2 + 0.3;
      const rr = k % 2 === 0 ? 15 : 7;
      pts.push([22 + Math.cos(a) * rr, 15 + Math.sin(a) * rr]);
    }
    const star = new Mask(cv.w, cv.h).poly(pts);
    paint(cv, star, { base: GO[2], light: GO[3], shadow: GO[1], outline: GO[0] }, { light: 2, shadow: 2 });
    // Dizzy spiral eyes, then blink-open on frame 2.
    if (f === 2) cv.patch(16, 13, ['KW..KW', 'KK..KK'], { K: GO[0], W: WHITE });
    else cv.patch(15, 12, ['KKK.KKK', 'K.K.K.K', 'KK..KK.'], { K: GO[0] });
    cv.patch(18, 17, ['.KK.', 'K..K'], { K: GO[0] });
    cv.patch(14, 16, ['p......p'], { p: R[3] });
    // Little stars circling its head.
    const ring: [number, number][][] = [
      [
        [6, 2],
        [36, 4],
      ],
      [
        [12, 0],
        [32, 1],
      ],
      [
        [20, 0],
        [38, 6],
      ],
    ];
    for (const [sx, sy] of ring[f] ?? []) cv.patch(sx, sy, ['.y.', 'yYy', '.y.'], { y: GO[3], Y: WHITE });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function edge(): ZoneArt {
  return {
    id: 'edge',
    drama: 1,
    shadow: G[1],
    ...skyFields(edgeSky(), 'planet'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: edgeGround(), topEdge: 14 },
    props: [
      { name: 'rim', frames: rim(), at: [2824], parallax: 1, baseline: 132 },
      { name: 'end-sign', frames: endSign(), at: [2746], parallax: 1, baseline: 2 },
      { name: 'crystals', frames: crystals(), at: [1859, 2093, 2191, 2386, 2640], parallax: 1, baseline: 2 },
      { name: 'lantern-tree', frames: lanternTree(), at: [1956, 2269, 2543], parallax: 1, baseline: 2 },
      { name: 'fallen-star', frames: fallenStar(), at: [2015, 2484], parallax: 1, baseline: 3 },
    ],
  };
}

