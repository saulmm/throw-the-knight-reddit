/**
 * The Dune Sea (band A, daylight). A hot, clear afternoon over golden dunes.
 * Landmark: a crumbling round sandstone tower (mid plane, no face).
 * Far (scenery.ts dunesFar): pale flat mesas and long dune ridges.
 * Mid (scenery.ts dunesMid): big dune swells with sharp lit crests, a palm oasis.
 * Ground: rippled sand over red sandstone; slick patches are salt crust.
 * Critter (the feed card): a smiling round cactus with a pink flower.
 *
 * far.png and mid.png here are the feed card's backdrop (art/splash/build.ts);
 * the game draws the baked strips instead.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { dunesSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const E = ramp('earth');
const GO = ramp('gold');
const SK = ramp('skin');
const R = ramp('red');

/* ------------------------------------------------------- feed card layers */

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  // Flat-topped mesas, pale and far.
  for (const [mx, mw, mh] of [
    [120, 110, 44],
    [470, 80, 34],
    [760, 140, 52],
  ] as const) {
    const m = new Mask(w, h, true).poly([
      [mx - mw / 2 - 14, hz + 2],
      [mx - mw / 2, hz - mh],
      [mx + mw / 2, hz - mh],
      [mx + mw / 2 + 18, hz + 2],
    ]);
    paint(cv, m, { base: SK[2], light: SK[3], shadow: E[2] }, { light: 2, shadow: 4, right: true });
  }
  // Long dune ridges filling to the bottom.
  const top = (x: number): number => hz - 22 + wave(x, w, [[3, 9, 0.2], [7, 4, 0.6]]);
  const dune = new Mask(w, h, true).profile(top);
  dune.belowInside = true;
  paint(cv, dune, { base: E[3], light: CREAM, shadow: GO[3] }, { light: 2, shadow: 0 });
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const top = (x: number): number => gy - 46 + wave(x, w, [[2, 16, 0.3], [5, 8, 0.7], [11, 3, 0.1]]);
  const back = new Mask(w, h, true).profile(top);
  back.belowInside = true;
  paint(cv, back, { base: E[3], light: CREAM, shadow: E[2] }, { light: 2, shadow: 3, right: true });
  // The ruined tower on a crest.
  const tx = 300;
  const ty = Math.round(top(tx)) + 4;
  const tower = new Mask(w, h, true).poly([
    [tx - 12, ty],
    [tx - 11, ty - 40],
    [tx - 6, ty - 46],
    [tx - 1, ty - 40],
    [tx + 4, ty - 50],
    [tx + 11, ty - 36],
    [tx + 12, ty],
  ]);
  paint(cv, tower, { base: SK[2], light: SK[3], shadow: E[2] }, { light: 2, shadow: 3, right: true });
  cv.rect(tx - 2, ty - 26, 3, 6, E[1]);
  // A palm oasis.
  const ox = 700;
  const oy = Math.round(top(ox)) + 10;
  const pool = new Mask(w, h, true).ellipse(ox, oy, 26, 4);
  paint(cv, pool, { base: S[2], light: S[3] }, { light: 1, shadow: 0 });
  for (const [px, ph] of [
    [ox - 16, 30],
    [ox + 10, 38],
  ] as const) {
    for (let i = 0; i < ph; i++) cv.set(px + Math.round(i * 0.15), oy - i, i % 5 === 0 ? W[1] : W[2]);
    const cx = px + Math.round(ph * 0.15);
    const cy = oy - ph;
    for (const [dx, dy] of [
      [-10, 4],
      [10, 4],
      [-7, -3],
      [8, -3],
    ] as const) {
      const m = new Mask(w, h, true).ellipse(cx + dx / 2, cy + dy / 2, 7, 2.5);
      paint(cv, m, { base: G[2], light: G[3], shadow: G[1] }, { light: 1, shadow: 1 });
    }
  }
  cv.rect(0, gy, w, h - gy, E[2]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

/** A tiny round cactus on the sand. */
function cactusDecor(): Decor {
  return {
    rows: ['.p..', 'gGg.', 'gGgg', 'gGg.', 'ggd.'],
    legend: { p: SK[2], g: G[1], G: G[2], d: G[0] },
    weight: 2,
  };
}

function dryTuftDecor(): Decor {
  return {
    rows: ['y...y.', '.y.y..', 'Yy.yY.', '.YyY..'],
    legend: { y: GO[3], Y: W[2] },
    weight: 3,
  };
}

function shellDecor(): Decor {
  return {
    rows: ['.ss.', 'sSss', 'sss.'],
    legend: { s: SK[3], S: WHITE },
    weight: 1,
  };
}

function sandStone(): Decor {
  return {
    rows: ['.lls.', 'lssss', 'ss222'],
    legend: { l: SK[3], s: SK[2], '2': E[2] },
    weight: 1,
  };
}

function dunesGround(): Canvas {
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 97,
    // Sun-pale sand over warm red sandstone.
    surface: { outline: E[1], light: E[3], base: E[2], shadow: SK[1] },
    depth: 10,
    blades: false,
    drips: true,
    soil: [
      { y: 0, col: SK[1], speck: SK[2] },
      { y: 56, col: E[1], speck: SK[1], amp: 4 },
      { y: 108, col: W[0], speck: E[1], amp: 5 },
    ],
    rocks: { y: 60, tones: { base: SK[2], light: SK[3], shadow: SK[1], outline: E[1] }, every: 18 },
    pebble: { base: SK[3], light: CREAM, shadow: SK[2], outline: E[1] },
    pebbles: 12,
    top_decor: [cactusDecor(), dryTuftDecor(), dryTuftDecor(), shellDecor(), sandStone()],
    decorCount: 40,
    buried: [],
    surfaceDetail: (cv) => {
      // Wind ripples: short curved dashes along the sand band.
      const r = rng(971);
      for (let x = 0; x < cv.w; x += 9 + Math.floor(r() * 9)) {
        const y = 14 + 3 + Math.floor(r() * 4);
        cv.patch(x, y, ['.ss', 's..'], { s: E[3] });
      }
    },
  });
}

/* ---------------------------------------------------------------- props */

/**
 * The ruined tower (a mid-plane landmark: no face, no motion).
 * - A round sandstone tower whose top has broken away in a jagged line.
 * - Box 44 x 74; rows 0-14 broken crown, 14-66 shaft, 66-74 rubble.
 * - Colours: skin ramp (sandstone), earth outline, wood for the doorway.
 * - Read test: "a ruined tower in the desert".
 */
function ruin(): Canvas[] {
  const cv = new Canvas(44, 74);
  const base = 71;
  const shaft = new Mask(cv.w, cv.h).poly([
    [8, base],
    [9, 20],
    [13, 12],
    [18, 16],
    [23, 4],
    [28, 10],
    [31, 8],
    [35, 22],
    [36, base],
  ]);
  paint(cv, shaft, { base: SK[2], light: SK[3], shadow: SK[1], outline: E[1] }, { light: 2, shadow: 4, right: true });
  // Courses of stone: a few long joints, not a grid.
  for (const y of [30, 44, 58]) for (let x = 11; x < 34; x++) if ((x + y) % 9 !== 0 && cv.get(x, y) >= 0) cv.set(x, y, SK[1]);
  // A dark arched window and a doorway.
  cv.patch(20, 24, ['.KK.', 'KKKK', 'KKKK', 'KKKK'], { K: E[0] });
  cv.patch(17, base - 14, ['..KKKK..', '.KKKKKK.', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK', 'KKKKKKKK'], { K: W[0] });
  // Fallen blocks at its foot.
  for (const [x, y, rx] of [
    [5, base - 2, 5],
    [39, base - 2, 4],
    [33, base - 1, 3],
  ] as const) {
    const m = new Mask(cv.w, cv.h).roundRect(x - rx, y - rx, rx * 2, rx + 1, 2);
    paint(cv, m, { base: SK[2], light: SK[3], shadow: SK[1], outline: E[1] }, { light: 1, shadow: 1 });
  }
  return [cv];
}

/**
 * The cactus (the feed card's critter).
 * - A round barrel cactus with a big pink flower on top, smiling: the flower is the exaggerated feature.
 * - Mood: sunny and pleased; frame 2 blinks, frame 1 the flower bobs.
 * - Box 26 x 32; rows 0-8 flower, 8-28 body, 28-32 pot of sand.
 * - Colours: grass ramp body, skin and red flower, ink eyes.
 * - Read test: "a happy cactus with a flower".
 */
function cactus(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 33);
    const base = 31;
    shadowUnder(cv, 13, base + 1, 11, E[2]);
    const bob = f === 1 ? 1 : 0;
    // Little arms first, behind the body.
    const arms = new Mask(cv.w, cv.h).roundRect(1, 13, 6, 9, 3).roundRect(19, 10 + bob, 6, 9, 3);
    paint(cv, arms, { base: G[2], light: G[3], shadow: G[1] }, { light: 1, shadow: 1 });
    const body = new Mask(cv.w, cv.h).roundRect(5, 8 + bob, 16, base - 8 - bob, 7);
    paint(cv, body, { base: G[2], light: G[3], shadow: G[1] }, { light: 2, shadow: 2 });
    // Ribs: two soft dark lines down the body.
    for (let y = 12 + bob; y < base - 3; y++) {
      cv.set(9, y, G[1]);
      cv.set(17, y, G[1]);
    }
    // Spines: tiny pale dots.
    for (const [x, y] of [
      [7, 14],
      [19, 16],
      [7, 22],
      [19, 24],
      [3, 15],
      [22, 12],
    ] as const)
      cv.set(x, y + bob, CREAM);
    // Face: tall eyes with glints, rosy cheeks, a small smile.
    const ey = 15 + bob;
    if (f === 2) cv.patch(10, ey + 1, ['KK..KK'], { K: c('ink', 1) });
    else cv.patch(10, ey, ['WK..WK', 'KK..KK', 'KK..KK'], { K: c('ink', 1), W: WHITE });
    cv.patch(9, ey + 3, ['p......p'], { p: R[3] });
    cv.patch(12, ey + 4, ['K..K', '.KK.'], { K: c('ink', 1) });
    // The flower on top: five petals around a gold centre.
    const fy = 2 + bob * (f === 1 ? 1 : 0);
    cv.patch(8, fy - 1, ['..pp.pp..', '.pPPpPPp.', 'pPPPpPPPp', '.ppyYypp.', 'pPPyyyPPp', '.pPPpPPp.', '..pp.pp..'], { p: R[2], P: R[3], y: GO[2], Y: GO[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function dunes(): ZoneArt {
  return {
    id: 'dunes',
    drama: 0.3,
    shadow: E[2],
    ...skyFields(dunesSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: dunesGround(), topEdge: 14 },
    props: [
      { name: 'ruin', frames: ruin(), at: [372], parallax: 1, baseline: 3 },
      { name: 'cactus', frames: cactus(), at: [345, 410], parallax: 1, baseline: 2 },
      { name: 'sign-dunes', frames: signpost('ON', E[2]), at: [436], parallax: 1, baseline: 2 },
    ],
  };
}

void ST;
