/**
 * The Crystal Canyon (band B, a glowing night chasm; added 2026-11-19, concept
 * art/zones3/new.py). Dark canyon walls and rock arches with stalactites,
 * giant faceted crystal spires, teal with magenta accents, and a glowing
 * crystal lake on the horizon behind the play line, so the light is behind
 * the actors. Hue family: night cave blue with teal and magenta glow.
 * Far (scenery.ts crystalFar): mesas with strata, arches with crystal-tipped
 * stalactites, giant spire clusters, the crystal lake.
 * Mid (scenery.ts crystalMid): crystal clusters on slate ledges and
 * stalagmites standing in the lake.
 * Ground: cold slate with a glowing teal rim and buried gems; slick patches are
 * polished crystal (src/client/scene/flags.ts SLICK_LOOK).
 * Acting landmark: the mirror crystal (sim MIRROR; drawn by src/client/scene/mirrors.ts).
 * Critter (the feed card): the gemling, a round little geode with a crystal
 * crown and a sleepy smile.
 *
 * far.png and mid.png here are the feed card's backdrop (art/splash/build.ts);
 * the game draws the baked strips instead.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { ramp, CREAM } from './pal';
import type { ZoneArt } from './types';
import { crystalSky, skyFields } from './skies';

const CV = ramp('cave');
const TE = ramp('teal');
const GM = ramp('gem');
const SL = ramp('slate');
const SKY = ramp('sky');

/* ------------------------------------------------------- feed card layers */

/** A faceted crystal on a canvas: lit left facet, base, dark right facet, outline, a glint. */
function spireOn(
  cv: Canvas,
  x: number,
  base: number,
  hgt: number,
  hw: number,
  R: readonly number[],
  tilt = 0
): void {
  const tip = hw * 1.7;
  const top = base - hgt;
  const bodyTop = top + tip;
  const ax = (y: number): number => x + tilt * (base - y);
  for (let y = Math.floor(top); y <= base; y++) {
    const w = y >= bodyTop ? hw : hw * Math.max(0, (y - top) / tip);
    for (let px = Math.floor(ax(y) - w); px <= Math.ceil(ax(y) + w); px++) {
      const d = px + 0.5 - ax(y);
      if (Math.abs(d) > w) continue;
      const col =
        Math.abs(d) > w - 1 || y >= base
          ? R[0]
          : d < -w * 0.32
            ? R[3]
            : d > w * 0.36
              ? R[1]
              : R[2];
      cv.set(px, y, col ?? 0);
    }
  }
  if (hgt > 24)
    for (let k = 0; k < Math.min(16, hgt * 0.3); k++)
      cv.set(
        Math.round(ax(bodyTop + 3 + k) - hw * 0.62),
        Math.round(bodyTop + 3 + k),
        CREAM
      );
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  // Mesas of night rock with strata and a teal rim.
  for (const [mx, mw, mh] of [
    [120, 110, 200],
    [470, 90, 170],
    [820, 130, 220],
  ] as const) {
    const top = hz - mh;
    const m = new Mask(w, h, true).poly([
      [mx - mw / 2 - 12, hz],
      [mx - mw / 2, top + 6],
      [mx - mw / 2 + 4, top],
      [mx + mw / 2 - 4, top],
      [mx + mw / 2, top + 6],
      [mx + mw / 2 + 12, hz],
    ]);
    paint(
      cv,
      m,
      { base: CV[1], light: CV[2], shadow: CV[0] },
      { light: 6, shadow: 6, right: true }
    );
    for (let y = top + 14; y < hz; y += 19)
      for (let x = mx - mw / 2; x < mx + mw / 2; x++)
        if (cv.get(x, y) !== 0)
          cv.set(x, y + Math.round(Math.sin(x * 0.13)), CV[0]);
    cv.rect(mx - mw / 2 + 4, top, mw / 2, 1, TE[1]);
  }
  // Giant spires in front, teal with a magenta one.
  for (const [sx, sh, sw, mag] of [
    [250, 190, 12, false],
    [300, 100, 7, true],
    [640, 230, 13, false],
    [700, 120, 8, false],
    [960, 160, 10, true],
  ] as const) {
    const R = mag ? GM : TE;
    spireOn(cv, sx - sw * 1.5, hz - 8, sh * 0.55, sw * 0.65, R, -0.22);
    spireOn(cv, sx + sw * 1.6, hz - 8, sh * 0.6, sw * 0.7, R, 0.24);
    spireOn(cv, sx, hz - 8, sh, sw, R, 0.02);
  }
  // The crystal lake.
  const top = (x: number): number => hz - 14 + wave(x, w, [[3, 1.5, 0.2]]);
  const lake = new Mask(w, h, true).profile(top);
  lake.belowInside = true;
  paint(
    cv,
    lake,
    { base: TE[1], light: TE[3], shadow: TE[2] },
    { light: 1, shadow: 2 }
  );
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const r = rng(1851);
  const shelfTop = (x: number): number =>
    gy -
    12 +
    wave(x, w, [
      [3, 3, 0.3],
      [9, 2, 0.7],
    ]);
  for (let x = 50; x < w; x += 130 + Math.floor(r() * 110)) {
    const R = r() < 0.4 ? GM : TE;
    const hgt = 40 + r() * 40;
    const b = Math.round(shelfTop(x)) + 2;
    spireOn(cv, x - 9, b, hgt * 0.55, 4, R, -0.28);
    spireOn(cv, x + 9, b, hgt * 0.6, 4, R, 0.3);
    spireOn(cv, x, b, hgt, 6, R, 0.02);
    spireOn(cv, x + 4, b + 1, hgt * 0.35, 3, R === TE ? GM : TE, 0.15);
  }
  const shelf = new Mask(w, h, true).profile(shelfTop);
  shelf.belowInside = true;
  paint(
    cv,
    shelf,
    { base: SL[1], light: TE[2], shadow: SL[0] },
    { light: 1, shadow: 2 }
  );
  cv.rect(0, gy, w, h - gy, TE[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

/** A small crystal shard standing on the rock, with a glint. */
function shardDecor(R: readonly number[]): Decor {
  return {
    rows: ['..W..', '.kAk.', '.kAbk', 'kAAbk', 'kAbbk'],
    legend: { k: R[0] ?? 0, b: R[1] ?? 0, A: R[2] ?? 0, W: R[3] ?? 0 },
    weight: 2,
  };
}

/** A small cluster of cut crystals on the rim: three points, a white glint. */
function clusterDecor(R: readonly number[]): Decor {
  return {
    rows: [
      '...W.....',
      '..kAk....',
      '.kAAbk.k.',
      '.kAAbkkAk',
      'kAkAbbkAk',
      'kAAkAbkbk',
      'kAAbAbbbk',
    ],
    legend: { k: R[0] ?? 0, b: R[1] ?? 0, A: R[2] ?? 0, W: CREAM },
    weight: 2,
  };
}

/** A pair of crystal needles leaning apart. */
function needlesDecor(): Decor {
  return {
    rows: ['W...w', 'A..a.', 'A..a.', '.Aa..', '.kk..'],
    legend: { W: TE[3], A: TE[2], w: GM[3], a: GM[2], k: SL[0] },
    weight: 2,
  };
}

/** A cold pebble with a glinting gem chip. */
function gemPebble(): Decor {
  return {
    rows: ['.bbb.', 'bBgbb', 'bbbbk'],
    legend: { b: SL[2], B: SL[3], g: TE[3], k: SL[0] },
    weight: 1,
  };
}

function crystalGround(): Canvas {
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 147,
    // Lighter slate-blue under a bright teal rim on the walking line (art pass, advisor 2026-11-19: no dark block).
    surface: { outline: TE[3], light: SKY[1], base: SL[3], shadow: SL[2] },
    depth: 10,
    blades: false,
    drips: true,
    soil: [
      { y: 0, col: SL[2], speck: SL[3] },
      { y: 64, col: SL[1], speck: SL[2], amp: 4 },
      { y: 112, col: CV[1], speck: SL[1], amp: 4 },
    ],
    rocks: {
      y: 52,
      tones: { base: SL[3], light: SKY[1], shadow: SL[2], outline: SL[0] },
      every: 20,
    },
    pebble: { base: SL[1], light: SL[3], shadow: SL[0], outline: SL[0] },
    pebbles: 10,
    top_decor: [
      clusterDecor(TE),
      shardDecor(TE),
      needlesDecor(),
      gemPebble(),
      shardDecor(GM),
      clusterDecor(GM),
      shardDecor(TE),
    ],
    decorCount: 44,
    buried: [],
    // common.ts ground() never calls soilDetail (the Ember's cracks are not drawn either): the gems and veins go in
    // surfaceDetail, before the rim.
    surfaceDetail: (cv) => {
      soilGems(cv);
      rimDetail(cv, top);
    },
  });
}

/** Buried gems and glowing veins in the rock. */
function soilGems(cv: Canvas): void {
  // Buried gems: small faceted diamonds in the rock, teal mostly, magenta now and then, a few in clusters.
  const r = rng(1471);
  for (let x = 0; x < cv.w; x += 6 + Math.floor(r() * 12)) {
    const y = 30 + Math.floor(r() * 90);
    const R = r() < 0.65 ? TE : GM;
    const n = r() < 0.25 ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const gx = x + k * 4;
      const gy = y + (k % 2) * 3;
      cv.set(gx, gy - 1, R[3]);
      cv.set(gx - 1, gy, R[2]);
      cv.set(gx, gy, R[2]);
      cv.set(gx + 1, gy, R[1]);
      cv.set(gx, gy + 1, R[1]);
    }
  }
  // Glowing veins of crystal through the rock: branching zigzags, pale teal at their middle, a darker halo beside them.
  for (let x = 0; x < cv.w; x += 18 + Math.floor(r() * 26)) {
    let vx = x;
    const y0 = 24 + Math.floor(r() * 70);
    const n = 16 + Math.floor(r() * 22);
    for (let i = 0; i < n; i++) {
      vx += r() < 0.5 ? 1 : -1;
      const hot = i > n * 0.3 && i < n * 0.7;
      cv.set(vx - 1, y0 + i, TE[0]);
      cv.set(vx + 1, y0 + i, TE[0]);
      cv.set(vx, y0 + i, hot ? TE[3] : TE[2]);
      if (i === Math.floor(n / 2) && r() < 0.6)
        for (let j = 1; j < 5; j++)
          cv.set(vx + j, y0 + i + j, j < 3 ? TE[2] : TE[1]);
    }
  }
}

/** The walking line's rim: the bright teal edge, a lit row under it, glints and cracks. */
function rimDetail(cv: Canvas, top: number): void {
  // The rim: the walking line glows (TE2) with a lit slate row under it; no glow below the lip.
  for (let x = 0; x < cv.w; x++) {
    if (cv.get(x, top + 1) === SL[3]) cv.set(x, top + 1, TE[2]);
    for (let y = top + 2; y < top + 30; y++)
      if (cv.get(x, y) === TE[3]) cv.set(x, y, SL[0]);
  }
  const r = rng(1472);
  for (let x = 0; x < cv.w; x += 5 + Math.floor(r() * 9)) cv.set(x, top, TE[3]);
  for (let x = 0; x < cv.w; x += 11 + Math.floor(r() * 13)) {
    const y = top + 4 + Math.floor(r() * 4);
    if (r() < 0.3) cv.patch(x, y, ['k.k', '.g.'], { k: SL[1], g: TE[2] });
    else cv.patch(x, y, ['.kk', 'k..'], { k: SL[1] });
  }
}

/* ---------------------------------------------------------------- props */

/**
 * The gemling (the feed card's critter).
 * - A round little geode with a crown of teal crystals and a sleepy smile: the crown is the feature.
 * - Mood: content and drowsy; frame 2 blinks, frame 1 a crystal twinkles.
 * - Box 26 x 26; rows 0-10 crown, 9-24 body, 24-26 shadow.
 * - Colours: slate body, teal crown, gem cheeks, cream glint.
 * - Read test: "a happy little crystal rock".
 */
function gemling(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 26);
    const base = 24;
    shadowUnder(cv, 13, base + 1, 10, CV[0]);
    const bob = f === 1 ? 1 : 0;
    // The crown: three crystals, tallest in the middle.
    for (const [x, hh, tilt] of [
      [9, 6, -1],
      [13, 9, 0],
      [17, 6, 1],
    ] as const) {
      const m = new Mask(cv.w, cv.h).poly([
        [x - 2, 13 + bob],
        [x - 2 + tilt, 13 + bob - hh + 2],
        [x + tilt * 1.4, 13 + bob - hh - 1],
        [x + 2 + tilt, 13 + bob - hh + 2],
        [x + 2, 13 + bob],
      ]);
      paint(
        cv,
        m,
        { base: TE[2], light: TE[3], shadow: TE[1] },
        { light: 1, shadow: 1 }
      );
    }
    const body = new Mask(cv.w, cv.h).ellipse(13, 17 + bob, 10, 7 - bob);
    paint(
      cv,
      body,
      { base: SL[2], light: SL[3], shadow: SL[1] },
      { light: 2, shadow: 2 }
    );
    const ey = 16 + bob;
    if (f === 2) cv.patch(8, ey + 1, ['kk....kk'], { k: CV[0] });
    else cv.patch(8, ey, ['kW....kW', 'kk....kk'], { k: CV[0], W: CREAM });
    cv.patch(7, ey + 3, ['g........g'], { g: GM[2] });
    cv.patch(11, ey + 3, ['k..k', '.kk.'], { k: CV[0] });
    if (f === 1) cv.patch(16, 0, ['.w.', 'wWw', '.w.'], { w: TE[3], W: CREAM });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function crystal(): ZoneArt {
  return {
    id: 'crystal',
    drama: 0.62,
    shadow: CV[0],
    ...skyFields(crystalSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: crystalGround(), topEdge: 14 },
    props: [
      {
        name: 'gemling',
        frames: gemling(),
        at: [960, 1180],
        parallax: 1,
        baseline: 2,
      },
      {
        name: 'sign-crystal',
        frames: signpost('ON', SL[1]),
        at: [1294],
        parallax: 1,
        baseline: 2,
      },
    ],
  };
}
