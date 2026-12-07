/**
 * Zone 7, The Storm Coast, 1150 to 1500 m. Storm over the sea, a bright
 * break of light on the horizon. Blues and slates, never mud.
 * Landmark: a striped lighthouse whose beam sweeps (4 frames).
 * Far: the open sea with big whitecaps, tossing ships, a far headland.
 * Mid: dune cliffs with grass, crashing surf, rocks with spray, a pier.
 * Near: lighthouse, a ship rocking in the surf, a friendly sea monster in a
 * sailor hat, a crab, a seagull on a post, a signpost to the edge.
 * Ground: sand with shells and starfish; wet sand below with a message in a
 * bottle and a buried chest.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, type Decor } from './common';
import { bone } from './buried';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { coastSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const R = ramp('red');
const B = ramp('blue');
const GO = ramp('gold');
const E = ramp('earth');
const P = ramp('purple');
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

/** Sea from row y0 down: bands with whitecap crests. */
function sea(cv: Canvas, y0: number, seed: number, bands: number[]): void {
  const r = rng(seed);
  for (let y = y0; y < cv.h; y++) {
    const bi = Math.min(bands.length - 1, Math.floor((y - y0) / 10));
    for (let x = 0; x < cv.w; x++) cv.set(x, y, bands[bi] ?? B[2]);
  }
  // Whitecaps: little saw crests, bigger lower down.
  for (let k = 0; k < 180; k++) {
    const x = Math.floor(r() * cv.w);
    const y = y0 + 2 + Math.floor(r() * (cv.h - y0 - 4));
    const big = (y - y0) / (cv.h - y0);
    const len = 3 + Math.floor(big * 8 + r() * 4);
    for (let i = 0; i < len; i++) {
      cv.set(x + i, y, i < len / 2 ? WHITE : S[3]);
      if (i > 0 && i < len - 2 && big > 0.3) cv.set(x + i + 1, y - 1, WHITE);
    }
  }
}

function farShip(cv: Canvas, x: number, y: number, tilt: number): void {
  const hull = new Mask(cv.w, cv.h, true).poly([
    [x - 12, y - 4 + tilt],
    [x + 12, y - 4 - tilt],
    [x + 8, y + 1],
    [x - 8, y + 1],
  ]);
  cv.mask(hull, ST[1]);
  cv.rect(x - 1, y - 22, 1, 18, ST[1]);
  const sail = new Mask(cv.w, cv.h, true).poly([
    [x - 9, y - 20],
    [x + 8, y - 21],
    [x + 6, y - 7],
    [x - 8, y - 6],
  ]);
  cv.mask(sail, ST[3]);
  cv.patch(x - 1, y - 26, ['RRR', 'RR.'], { R: R[3] });
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  // A far headland with the lighthouse twin, left; stormy islands.
  const head = new Mask(w, h, true).poly([
    [-60, hz - 66],
    [-20, hz - 92],
    [60, hz - 110],
    [120, hz - 114],
    [190, hz - 90],
    [260, hz - 66],
  ]);
  paint(cv, head, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 3, right: true });
  const grass = new Mask(w, h, true).poly([
    [60, hz - 112],
    [120, hz - 116],
    [150, hz - 102],
    [40, hz - 100],
  ]);
  cv.mask(grass, G[3]);
  cv.rect(96, hz - 144, 8, 30, WHITE);
  for (let y = hz - 140; y < hz - 114; y += 8) cv.rect(96, y, 8, 4, R[3]);
  cv.rect(95, hz - 150, 10, 6, GO[3]);
  cv.rect(97, hz - 154, 6, 4, R[3]);
  // Beam: a solid pale wedge.
  for (let i = 0; i < 70; i++) for (let j = -Math.floor(i / 10); j <= Math.floor(i / 10); j++) cv.set(106 + i, hz - 147 + j, Math.abs(j) < i / 10 - 1 ? GO[3] : F[3]);
  for (const [ix, iw, ih] of [
    [520, 60, 20],
    [800, 90, 28],
  ] as const) {
    const m = new Mask(w, h, true).ellipse(ix, hz - 66, iw / 2, ih);
    m.rect(0, hz - 66, w, h, false);
    paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 2 });
  }
  sea(cv, hz - 66, 161, [S[3], S[2], S[1], S[1], B[3], B[2], B[2], B[2], B[2], B[2], B[2], B[2], B[2], B[2], B[2]]);
  // Ships tossing.
  farShip(cv, 340, hz - 56, 2);
  farShip(cv, 660, hz - 40, -2);
  farShip(cv, 960, hz - 50, 1);
  farShip(cv, 470, hz - 24, -1);
  // Big wave crests nearer.
  const crest = new Mask(w, h, true).profile((x) => hz + 6 + wave(x, w, [[16, 4, 0.1], [7, 3, 0.5]]));
  crest.belowInside = true;
  paint(cv, crest, { base: B[2], light: B[3] }, { light: 2, shadow: 0 });
  for (let x = 0; x < w; x += 4) {
    const y = Math.round(hz + 6 + wave(x, w, [[16, 4, 0.1], [7, 3, 0.5]]));
    if (wave(x, w, [[16, 1, 0.35]]) > 0.3) cv.patch(x, y - 1, ['ww', 'w.'], { w: WHITE });
  }
  return cv;
}

/* ---------------------------------------------------------------- mid */

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const r = rng(171);
  // Surf: rolling waves along the whole layer.
  const surfTop = (x: number): number => gy - 34 + wave(x, w, [[9, 6, 0.2], [17, 3, 0.5], [4, 4, 0.8]]);
  const surf = new Mask(w, h, true).profile(surfTop);
  surf.belowInside = true;
  paint(cv, surf, { base: B[2], light: B[3], shadow: B[1] }, { light: 3, shadow: 0 });
  // Foam crests with curls.
  for (let x = 0; x < w; x++) {
    const y = Math.round(surfTop(x));
    const crestK = wave(x, w, [[9, 1, 0.45]]);
    if (crestK > 0.2) {
      cv.set(x, y, WHITE);
      cv.set(x, y + 1, crestK > 0.6 ? WHITE : S[3]);
      if (crestK > 0.85) cv.set(x + 1, y - 1, WHITE);
    }
  }
  // Dune cliffs over part of the layer, with dune grass.
  for (const [cx, cw] of [
    [20, 230],
    [600, 150],
  ] as const) {
    const m = new Mask(w, h, true);
    for (let x = cx; x < cx + cw; x++) {
      const k = (x - cx) / cw;
      const t = gy - 6 - Math.sin(k * Math.PI) * 42 - wave(x, w, [[23, 3, 0.3]]) * Math.sin(k * Math.PI);
      for (let y = Math.round(t); y < h; y++) m.set(x, y);
    }
    paint(cv, m, { base: E[3], light: CREAM, shadow: E[2] }, { light: 2, shadow: 3, right: true });
    for (let x = cx + 6; x < cx + cw - 6; x += 4 + ((x * 7) % 4)) {
      const k = (x - cx) / cw;
      const t = Math.round(gy - 6 - Math.sin(k * Math.PI) * 42 - wave(x, w, [[23, 3, 0.3]]) * Math.sin(k * Math.PI));
      cv.patch(x, t - 4, ['g..', 'g.g', '.gg', '.g.'], { g: G[2] });
    }
  }
  // A beach hut on the first dune.
  const bx = 130;
  const by = Math.round(gy - 6 - 42 * Math.sin(((bx - 20) / 230) * Math.PI)) + 2;
  const hut = new Mask(w, h, true).rect(bx - 9, by - 14, 18, 14);
  hut.each((x, y) => cv.set(x, y, Math.floor((x - bx) / 3) % 2 === 0 ? S[3] : B[3]));
  const roof = new Mask(w, h, true).poly([
    [bx - 12, by - 13],
    [bx, by - 22],
    [bx + 12, by - 13],
  ]);
  cv.mask(roof, R[3]);
  cv.rect(bx - 2, by - 8, 4, 8, W[2]);
  // Rocks with spray.
  for (let x = 300; x < w; x += 120 + Math.floor(r() * 80)) {
    if (x > 540 && x < 800) continue;
    const y = Math.round(surfTop(x)) + 6;
    const m = new Mask(w, h, true).ellipse(x, y, 10 + Math.floor(r() * 6), 12);
    m.rect(0, y + 4, w, h, false);
    paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 3 });
    cv.patch(x - 8, y - 18, ['..w..w..', '.w.ww.w.', 'w..ww..w', '.ww..ww.'], { w: WHITE });
  }
  // A pier on posts going out to sea.
  for (let x = 860; x < 990; x++) {
    const y = gy - 30;
    cv.set(x, y, W[3]);
    cv.set(x, y + 1, W[2]);
    cv.set(x, y + 2, W[1]);
    if (x % 14 === 0) cv.rect(x, y + 3, 2, 30, W[1]);
  }
  // Wet sand strip.
  const sand = new Mask(w, h, true).profile((x) => gy - 6 + wave(x, w, [[11, 2, 0.4]]));
  sand.belowInside = true;
  paint(cv, sand, { base: E[3], light: CREAM }, { light: 1, shadow: 0 });
  cv.rect(0, gy, w, h - gy, E[2]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function duneGrassDecor(): Decor {
  return {
    rows: ['g....g', 'g..g.g', '.g.g.g', '.ggGg.', 'gGgGgg'],
    legend: { g: G[1], G: G[2] },
    weight: 3,
  };
}

function weedDecor(): Decor {
  return { rows: ['.g..', 'gGg.', '.gGg', 'gGgg'], legend: { g: G[1], G: G[2] }, weight: 1 };
}

/** A bottle with a message. */
function bottle(cv: Canvas, x: number, y: number): void {
  const t = new Canvas(18, 8);
  t.patch(1, 1, ['...ggggggg.....', '.ggGGGGGGGgww..', 'wggcccccccgwwkk', '.ggGGGGGGGgww..', '...ggggggg.....'], {
    g: G[2],
    G: G[3],
    c: CREAM,
    w: S[3],
    k: W[2],
  });
  t.outline((col) => Math.floor(col / 4) * 4);
  cv.blit(t, x, y);
}

function coastGround(): Canvas {
  // Wet sand and black rock: dark wet sand that mirrors the gap's light, black slabs below.
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 67,
    surface: { outline: W[1], light: E[3], base: E[2], shadow: W[2] },
    depth: 12,
    drips: false,
    soil: [
      { y: 0, col: W[2], speck: E[2] },
      { y: 46, col: ST[1], speck: ST[2], amp: 4 },
      { y: 96, col: ST[0], speck: ST[1], amp: 5 },
    ],
    rocks: { y: 80, tones: { base: ST[0], light: ST[1], shadow: c('ink', 1), outline: c('ink', 0) }, every: 18 },
    top_decor: [duneGrassDecor(), weedDecor(), weedDecor()],
    decorCount: 30,
    buried: [],
    surfaceDetail: (cv) => {
      // The wet shine: flat pale streaks reflecting the bright gap.
      for (let x = 0; x < cv.w; x += 11) cv.rect(x + ((x * 13) % 5), 14 + 4 + ((x * 3) % 5), 5 + ((x * 7) % 6), 1, CREAM);
    },
    soilDetail: (cv) => {
      bottle(cv, 70, 40);
      bone(cv, 1200, 80);
    },
  });
}

/* ---------------------------------------------------------------- props */

function lighthouse(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(96, 140);
    const base = 137;
    const cx = 48;
    shadowUnder(cv, cx, base + 1, 26, E[2]);
    // Rocks at the foot.
    for (const [rx, rr] of [
      [30, 10],
      [66, 9],
      [48, 8],
    ] as const) {
      const m = new Mask(cv.w, cv.h).ellipse(rx, base - 4, rr, 6);
      m.rect(0, base + 1, cv.w, 10, false);
      paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 2 });
    }
    // Tapered tower with red and white bands.
    const tower = new Mask(cv.w, cv.h).poly([
      [cx - 16, base - 6],
      [cx + 16, base - 6],
      [cx + 10, 40],
      [cx - 10, 40],
    ]);
    tower.each((x, y) => {
      const band = Math.floor((y - 40) / 14) % 2 === 0;
      const rel = (x - cx) / 14;
      const zone = rel < -0.45 ? 0 : rel > 0.4 ? 2 : 1;
      const col = band ? [WHITE, CREAM, ST[3]][zone] : [R[3], R[2], R[1]][zone];
      cv.set(x, y, col ?? WHITE);
    });
    tower.each((x, y) => {
      if (!tower.has(x - 1, y) || !tower.has(x + 1, y) || !tower.has(x, y - 1)) cv.set(x, y, R[0]);
    });
    // Door and little windows.
    const door = new Mask(cv.w, cv.h).roundRect(cx - 5, base - 20, 10, 14, 4);
    paint(cv, door, { base: B[2], light: B[3], outline: B[0] }, { light: 1 });
    cv.rect(cx - 2, 86, 4, 6, B[1]);
    cv.rect(cx - 2, 62, 4, 6, B[1]);
    // Gallery and lamp room: the lamp room windows are its eyes.
    const gal = new Mask(cv.w, cv.h).rect(cx - 15, 36, 30, 5);
    paint(cv, gal, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 1 });
    for (let x = cx - 14; x < cx + 15; x += 3) cv.rect(x, 32, 1, 4, ST[0]);
    cv.rect(cx - 15, 31, 30, 1, ST[0]);
    const room = new Mask(cv.w, cv.h).rect(cx - 10, 18, 20, 18);
    paint(cv, room, { base: GO[3], light: WHITE, shadow: GO[2], outline: R[0] }, { light: 2, shadow: 2 });
    const look = [0, 1, 0, -1][f] ?? 0;
    cv.patch(cx - 6 + look, 23, ['KK....KK', 'KW....KW', 'KK....KK'], { K: c('ink', 1), W: WHITE });
    cv.patch(cx - 8, 28, ['pp..........pp'].map((r) => r.slice(0, 16)), { p: R[3] });
    cv.patch(cx - 2, 30, ['K..K', '.KK.'], { K: R[0] });
    // Dome roof with a weather vane.
    const dome = new Mask(cv.w, cv.h).ellipse(cx, 18, 13, 10);
    dome.rect(0, 19, cv.w, 30, false);
    paint(cv, dome, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 2, shadow: 2 });
    cv.rect(cx, 2, 1, 7, ST[0]);
    cv.patch(cx - 3, 2, ['.GGG...', 'GGGGGGG'], { G: GO[2] });
    // Beam: a wide pale wedge, sweeping left, front, right, front.
    const dir = [-1, 0, 1, 0][f] ?? 0;
    if (dir !== 0) {
      for (let i = 0; i < 34; i++) {
        const half = 2 + Math.floor(i / 5);
        for (let j = -half; j <= half; j++) {
          const x = dir < 0 ? cx - 12 - i : cx + 12 + i;
          const y = 26 + j;
          if (cv.get(x, y) < 0) cv.set(x, y, Math.abs(j) < half - 1 ? GO[3] : F[3]);
        }
      }
    } else {
      const glow = new Mask(cv.w, cv.h).circle(cx, 27, 16);
      glow.each((x, y) => {
        if (cv.get(x, y) < 0) cv.set(x, y, F[3]);
      });
    }
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/** A wave chunk under a floating prop, outlined, 2 frames of crest. */
function waveBase(cv: Canvas, x0: number, x1: number, y: number, f: number): void {
  const m = new Mask(cv.w, cv.h);
  for (let x = x0; x < x1; x++) {
    const t = y - 4 + Math.round(Math.sin((x + f * 4) * 0.25) * 2);
    for (let yy = t; yy < cv.h; yy++) m.set(x, yy);
  }
  paint(cv, m, { base: B[2], light: B[3], shadow: B[1], outline: B[0] }, { light: 2, shadow: 1 });
  for (let x = x0 + 2; x < x1 - 2; x += 6) {
    const t = y - 4 + Math.round(Math.sin((x + f * 4) * 0.25) * 2);
    cv.patch(x, t, ['ww.'], { w: WHITE });
  }
}

function ship(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(80, 84);
    const base = 81;
    const tilt = [0, 2, 0, -2][f] ?? 0;
    const lift = [0, 1, 2, 1][f] ?? 0;
    const cx = 40;
    const deck = base - 22 - lift;
    // Hull, tilted by moving the ends.
    const hull = new Mask(cv.w, cv.h).poly([
      [6, deck - 6 + tilt],
      [74, deck - 8 - tilt],
      [66, deck + 12],
      [14, deck + 12],
    ]);
    paint(cv, hull, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 2, shadow: 3 });
    for (let x = 12; x < 68; x++) cv.set(x, deck + 2 + Math.round(((x - 40) * -tilt) / 34), GO[2]);
    for (const px of [24, 36, 48]) cv.patch(px, deck + 4, ['.oo.', 'oKKo', '.oo.'], { o: GO[2], K: W[0] });
    // Mast and sails.
    cv.rect(cx, deck - 50, 2, 50, W[1]);
    const sail = new Mask(cv.w, cv.h).poly([
      [cx - 20 + tilt, deck - 44],
      [cx + 20 + tilt, deck - 46],
      [cx + 18 + tilt, deck - 14],
      [cx - 18 + tilt, deck - 12],
    ]);
    paint(cv, sail, { base: CREAM, light: WHITE, shadow: ST[3], outline: R[0] }, { light: 2, shadow: 3 });
    sail.each((x, y) => {
      const st = Math.floor((x - cx - tilt + 20) / 8) % 2 === 1;
      if (st && sail.has(x - 1, y) && sail.has(x + 1, y) && sail.has(x, y - 1) && sail.has(x, y + 1))
        cv.set(x, y, x < cx - 8 ? R[3] : R[2]);
    });
    cv.patch(cx - 3 + tilt, deck - 32, ['.GGG.', 'G...G', 'G.G.G', 'G..GG', '.GG..'], { G: GO[2] });
    cv.patch(cx + 1, deck - 58, ['RRRRRR', 'RRRr..', 'Rr....'], { R: R[2], r: R[3] });
    // Figurehead: a smiling duck at the prow.
    cv.patch(70, deck - 14 - tilt, ['.yy..', 'yyKy.', 'yyyoo', '.yy..'], { y: GO[2], K: c('ink', 1), o: F[1] });
    waveBase(cv, 0, 80, base - 4, f);
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function seaMonster(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(96, 72);
    const base = 69;
    const bob = [0, 1, 2, 1][f] ?? 0;
    const t = { base: c('grass', 2), light: G[3], shadow: G[1], outline: G[0] };
    // Two back humps.
    for (const [hx, hr] of [
      [58, 9],
      [78, 7],
    ] as const) {
      const m = new Mask(cv.w, cv.h).circle(hx, base - 8 + bob, hr);
      m.rect(0, base - 6, cv.w, 20, false);
      paint(cv, m, t, { light: 2, shadow: 2 });
      cv.patch(hx - 2, base - 8 + bob - hr, ['.r.', 'rRr'], { r: P[2], R: P[3] });
    }
    // Tail tip.
    cv.patch(88, base - 18 + bob, ['..gg', '.gGg', 'gGg.', 'gg..'], { g: G[1], G: G[2] });
    // Long neck in an arc.
    for (let i = 0; i < 18; i++) {
      const nx = 36 - i * 0.6;
      const ny = base - 6 - i * 2.2 + bob;
      const m = new Mask(cv.w, cv.h).circle(nx, ny, 6.5 - i * 0.08);
      paint(cv, m, t, { light: 2, shadow: 2 });
    }
    // Belly stripes on the neck.
    for (let i = 2; i < 16; i += 3) cv.rect(37 - i * 0.6, base - 6 - i * 2.2 + bob, 3, 2, GO[3]);
    // Head.
    const head = new Mask(cv.w, cv.h).ellipse(26, base - 48 + bob, 13, 10);
    paint(cv, head, t, { light: 3, shadow: 3 });
    const blink = f === 3;
    if (blink) cv.patch(20, base - 50 + bob, ['KKK...KKK'], { K: G[0] });
    else cv.patch(19, base - 53 + bob, ['.KK...KK.', 'KWKK.KWKK', 'KKKK.KKKK', '.KK...KK.'], { K: c('ink', 1), W: WHITE });
    cv.patch(16, base - 47 + bob, ['pp.........pp'], { p: R[3] });
    cv.patch(21, base - 44 + bob, ['K.....K', '.KKKKK.'], { K: G[0] });
    cv.patch(24, base - 43 + bob, ['ww'], { w: WHITE });
    // A sailor hat.
    const hat = new Mask(cv.w, cv.h).roundRect(16, base - 63 + bob, 20, 6, 3);
    paint(cv, hat, { base: WHITE, shadow: ST[3], outline: ST[1] }, { shadow: 1 });
    cv.rect(17, base - 59 + bob, 18, 2, B[2]);
    // The water it swims in.
    waveBase(cv, 0, 96, base - 2, f);
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function crab(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(30, 22);
    const base = 19;
    shadowUnder(cv, 15, base + 1, 11, E[2]);
    const body = new Mask(cv.w, cv.h).ellipse(15, base - 5, 8, 5);
    paint(cv, body, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 2, shadow: 1 });
    const open = f === 1;
    cv.patch(1, base - 13, open ? ['RR..', 'R...', 'RR..', '.R..'] : ['RR..', 'RR..', '.R..', '.R..'], { R: R[2] });
    cv.patch(25, base - 13, open ? ['..RR', '...R', '..RR', '..R.'] : ['..RR', '..RR', '..R.', '..R.'], { R: R[2] });
    for (let i = 0; i < 4; i++) cv.patch(4 + i * 6, base - 1, ['r.'], { r: R[1] });
    cv.patch(11, base - 13, ['w...w', 'K...K', 'r...r'], { w: WHITE, K: c('ink', 1), r: R[1] });
    if (f === 2) cv.patch(11, base - 12, ['-...-'.replace(/-/g, 'K')], { K: c('ink', 1) });
    cv.patch(13, base - 5, ['K.K', '.K.'], { K: R[0] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function gullPost(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(30, 50);
    const base = 47;
    shadowUnder(cv, 14, base + 1, 7, E[2]);
    const post = new Mask(cv.w, cv.h).rect(11, 20, 6, base - 19);
    paint(cv, post, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 2 });
    cv.rect(11, 34, 6, 2, CREAM);
    // Seagull: white, grey wing, yellow beak; squawk on frame 1, blink on 2.
    cv.patch(4, 6, [
      '....www.....',
      '...wWWWw....',
      '...wWKWwyy..',
      '..wwWWWwyy..',
      '.wsswwwww...',
      'wsssswwww...',
      '.wssswww....',
      '...wwww.....',
      '...y..y.....',
      '...y..y.....',
    ].map((r) => r), { w: CREAM, W: WHITE, K: f === 2 ? WHITE : c('ink', 1), s: ST[2], y: GO[2] });
    if (f === 1) cv.patch(12, 7, ['yyy', '...', 'yyy'], { y: GO[2] });
    frames.push(cv);
  }
  for (const fr of frames)
    fr.outline((col) => (col === WHITE || col === CREAM ? ST[1] : Math.floor(col / 4) * 4));
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function coast(): ZoneArt {
  return {
    id: 'coast',
    drama: 0.85,
    shadow: E[2],
    ...skyFields(coastSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: coastGround(), topEdge: 14 },
    props: [
      { name: 'lighthouse', frames: lighthouse(), at: [1443], parallax: 1, baseline: 3 },
      { name: 'ship', frames: ship(), at: [1366, 1657], parallax: 1, baseline: 6 },
      { name: 'sea-monster', frames: seaMonster(), at: [1543, 1743], parallax: 1, baseline: 6 },
      { name: 'crab', frames: crab(), at: [1329, 1494, 1614, 1714], parallax: 1, baseline: 2 },
      { name: 'gull-post', frames: gullPost(), at: [1406, 1586, 1700], parallax: 1, baseline: 2 },
      { name: 'sign-edge', frames: signpost('EDGE', E[2]), at: [1791], parallax: 1, baseline: 2 },
    ],
  };
}
