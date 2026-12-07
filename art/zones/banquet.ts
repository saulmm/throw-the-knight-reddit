/**
 * The Giant's Banquet (band B, a giant's dinner table at night; added 2026-11-25, concept art/zones5/new.py on branch
 * zones5). The knight slides along a giant's table: a red and cream checked cloth over walnut, food and tableware as big
 * as houses, the great hall behind with arched night windows and red banners.
 * Far (scenery5.ts banquetFar): the hall's sandstone wall, windows, banners, sconces, the gallery beam.
 * Mid (scenery5.ts banquetMid): goblets, candles, cheese, a roast, bread, grapes, a jug on the cloth.
 * Ground: the checked cloth with a scalloped hem over the walnut table edge; crumbs and peas on it. Slick patches are
 * melted butter (src/client/scene/flags.ts SLICK_LOOK).
 * Acting landmark and specials: the giant spoon and the plum pudding (sim SPECIALS; src/client/scene/zoneSpecials.ts).
 * Creature: the giant's cat (sim CREATURES, rides CRIDES).
 * Critter (the feed card): a round little mouse hugging a cheese crumb.
 * Hue family: tomato red and cream, candle cream, walnut. Read test: "a tiny knight on a giant's dinner table".
 *
 * far.png and mid.png here are small stand-ins (the feed card and the game draw the baked strips).
 */
import { Canvas, Mask, paint, rng } from './canvas';
import { ground, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, CREAM, WHITE } from './pal';
import type { ZoneArt } from './types';
import { skyFields } from './skies';
import { banquetSky } from './skies5';

const HA = ramp('hall');
const WA = ramp('walnut');
const R = ramp('red');
const GO = ramp('gold');
const G = ramp('grass');
const E = ramp('earth');
const ST = ramp('stone');
const B = ramp('blue');

/* ------------------------------------------------------- feed card stand-ins */

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  cv.rect(0, 0, w, hz, HA[2]);
  for (let y = 0; y < hz; y += 14) cv.rect(0, y, w, 1, HA[1]);
  for (let x = 60; x < w; x += 170) {
    const win = new Mask(w, h, true).rect(x - 14, hz - 200, 28, 150).ellipse(x, hz - 200, 14, 14);
    paint(cv, win, { base: B[1], light: B[2], shadow: B[0] }, { light: 1, shadow: 1 });
    cv.rect(x + 70, hz - 230, 20, 110, R[2]);
  }
  cv.rect(0, hz - 30, w, 30, WA[2]);
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  for (let x = 40; x < w; x += 200) {
    const gob = new Mask(w, h, true).ellipse(x, gy - 60, 22, 26).rect(x - 3, gy - 40, 6, 40);
    paint(cv, gob, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 2 });
    const ch = new Mask(w, h, true).poly([
      [x + 50, gy],
      [x + 120, gy],
      [x + 120, gy - 40],
      [x + 50, gy - 14],
    ]);
    paint(cv, ch, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 2, shadow: 2 });
  }
  cv.rect(0, gy, w, h - gy, R[2]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

/** A bread crumb. */
function crumb(): Decor {
  return { rows: ['.ll.', 'lbbs', 'bbss'], legend: { l: E[3], b: E[2], s: E[1] }, weight: 3 };
}

/** A green pea, lit on its upper left. */
function pea(): Decor {
  return { rows: ['.lg.', 'lggg', 'gggd', '.gd.'], legend: { l: G[3], g: G[2], d: G[1] }, weight: 2 };
}

/** A sugar cube with a lit top. */
function sugar(): Decor {
  return { rows: ['wwww', 'cccs', 'cccs'], legend: { w: WHITE, c: CREAM, s: HA[3] }, weight: 1 };
}

/** A dropped grape. */
function grape(): Decor {
  const P = ramp('purple');
  return { rows: ['..k.', '.lp.', 'lppd', 'ppdd', '.dd.'], legend: { k: WA[1], l: P[3], p: P[2], d: P[1] }, weight: 1 };
}

/** A cheese crumb. */
function cheeseCrumb(): Decor {
  return { rows: ['...l', '.lly', 'lyyd'], legend: { l: GO[3], y: GO[2], d: GO[1] }, weight: 1 };
}

function banquetGround(): Canvas {
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 5601,
    surface: { outline: R[0], light: R[3], base: R[2], shadow: R[1] },
    depth: 16,
    blades: false,
    drips: false,
    soil: [
      { y: 0, col: WA[2], speck: WA[3] },
      { y: 70, col: WA[1], speck: WA[2], amp: 3 },
      { y: 118, col: WA[0], speck: WA[1], amp: 3 },
    ],
    top_decor: [crumb(), pea(), sugar(), grape(), cheeseCrumb(), crumb()],
    decorCount: 30,
    buried: [],
    ownSoil: true,
    soilDetail: (cv) => woodGrain(cv, top),
    surfaceDetail: (cv) => cloth(cv, top),
  });
}

/** The cloth: red and cream checks in rows of 4 px, a lit top row, a scalloped cream hem with red stitches. */
function cloth(cv: Canvas, top: number): void {
  const red = [R[2], R[1]];
  const cream = [CREAM, HA[3]];
  for (let x = 0; x < cv.w; x++) {
    cv.set(x, top, R[0]);
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 4; k++) {
        const y = top + 1 + row * 4 + k;
        const isRed = (Math.floor(x / 6) + row) % 2 === 0;
        // The last row of each check band is its shade: the cloth's weave.
        const shade = k === 3 ? 1 : 0;
        cv.set(x, y, isRed ? (red[shade] ?? R[2]) : (cream[shade] ?? CREAM));
      }
    // The lit edge where the cloth bends over the table's top.
    cv.set(x, top + 1, Math.floor(x / 6) % 2 === 0 ? R[3] : WHITE);
    // The scalloped hem: cream, with a red stitch row and a dark edge.
    const d = Math.round(2 * Math.abs(Math.sin((x * Math.PI) / 8)));
    for (let y = top + 17; y < top + 19 + d; y++) cv.set(x, y, y === top + 17 ? HA[3] : CREAM);
    if (x % 3 === 0) cv.set(x, top + 18, R[1]);
    cv.set(x, top + 19 + d, HA[1]);
    // The table's own lit edge under the hem.
    cv.set(x, top + 21 + d, WA[3]);
  }
}

/** Walnut grain: wavy darker and lighter lines along the board, and a knot now and then. */
function woodGrain(cv: Canvas, top: number): void {
  const r = rng(5611);
  for (let k = 0, y0 = top + 28; y0 < cv.h - 18; k++, y0 += 7 + Math.floor(r() * 4)) {
    const ph = r() * 6;
    const per = 13 + k * 3;
    for (let x = 0; x < cv.w; x++) {
      const y = y0 + Math.round(1.5 * Math.sin((x * 2 * Math.PI) / (per * 8) + ph) + Math.sin((x * 2 * Math.PI) / 640));
      const v = cv.get(x, y);
      if (v === WA[2]) cv.set(x, y, k % 2 === 0 ? WA[1] : WA[3]);
      else if (v === WA[1]) cv.set(x, y, k % 2 === 0 ? WA[0] : WA[2]);
    }
  }
  for (let x = 40; x < cv.w; x += 120 + Math.floor(r() * 160)) {
    const y = top + 40 + Math.floor(r() * 60);
    cv.patch(x, y, ['.kkk.', 'kKddk', 'kdKdk', '.kkk.'], { k: WA[1], d: WA[0], K: WA[3] });
  }
}

/* ---------------------------------------------------------------- props */

/**
 * The mouse (the feed card's critter).
 * - A round grey mouse hugging a cheese crumb: the big round ears are the feature.
 * - Mood: delighted; frame 1 nibbles (cheeks puff), frame 2 blinks.
 * - Box 26 x 22; rows 0-9 ears, 5-19 body, 19-21 shadow.
 * - Colours: stone fur, skin ears and nose, gold cheese, ink eyes.
 * - Read test: "a happy mouse with cheese".
 */
function mouse(): Canvas[] {
  const SK = ramp('skin');
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 22);
    const base = 20;
    shadowUnder(cv, 13, base + 1, 9, WA[1]);
    const tail = f === 1 ? ['..kk', '.k..', 'k...'] : ['.kk.', 'k..k', '....'];
    cv.patch(20, 14, tail, { k: SK[1] });
    const body = new Mask(cv.w, cv.h).ellipse(13, 14, 8, 6.5);
    paint(cv, body, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 2 });
    for (const ex of [7, 17]) {
      const ear = new Mask(cv.w, cv.h).circle(ex, 6, 4);
      paint(cv, ear, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 1, shadow: 1 });
      cv.patch(ex - 1, 5, ['pp', 'pp'], { p: SK[2] });
    }
    // The face: eyes, a pink nose, whiskers, cheeks.
    if (f === 2) cv.patch(9, 12, ['kk..kk'], { k: c('ink', 0) });
    else cv.patch(9, 11, ['Wk..Wk', 'kk..kk'], { k: c('ink', 0), W: WHITE });
    cv.patch(12, 14, ['pp'], { p: SK[1] });
    cv.patch(8, 14, ['c.......c'], { c: SK[2] });
    // The cheese crumb hugged in front.
    const ch = new Mask(cv.w, cv.h).poly([
      [8, base],
      [17, base],
      [17, 15],
      [8, 18],
    ]);
    paint(cv, ch, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 1, shadow: 1 });
    cv.patch(11, 17, ['d'], { d: GO[1] });
    if (f === 1) cv.patch(11, 15, ['pp.pp'], { p: SK[2] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function banquet(): ZoneArt {
  return {
    id: 'banquet',
    drama: 0.58,
    shadow: WA[1],
    ...skyFields(banquetSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: banquetGround(), topEdge: 14 },
    props: [
      { name: 'mouse', frames: mouse(), at: [960, 1180], parallax: 1, baseline: 2 },
      { name: 'sign-banquet', frames: signpost('ON', WA[1]), at: [1294], parallax: 1, baseline: 2 },
    ],
  };
}
