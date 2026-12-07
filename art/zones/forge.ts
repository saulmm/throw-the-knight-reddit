/**
 * The Clockwork Forge (band B, inside a giant machine; added 2026-11-26,
 * zones5a; concept art/zones5/new.py on branch zones5). A furnace glow at
 * the horizon cooling up into smoky slate-teal air with soot shelves and
 * distant chimney stacks; bronze gears as big as
 * hills turn half sunk behind the play line. Hue family: brass gold and bronze
 * with verdigris green-teal and slate plate iron.
 * Far (scenery5a.ts forgeFar): giant gears in two depths, chimneys with steam,
 * warm light shafts.
 * Mid (scenery5a.ts forgeMid): a verdigris pipe run, boilers with brass bands
 * and gauges, brass gears on posts, piston columns with steam.
 * Ground: a brass rail on top of riveted iron floor plates; bolts, springs, and
 * cogs on the walking line; slick patches are oil puddles (src/client/scene/
 * flags.ts SLICK_LOOK).
 * Creature: the wind-up beetle; special bomb: the cog bomb; element: the steam
 * piston (art/gba/specials.ts).
 * Critter (the feed card): a little clockwork mouse with a wind-up key.
 *
 * far.png and mid.png here are the feed card's backdrop (art/splash/build.ts);
 * the game draws the baked strips instead.
 */
import { Canvas, Mask, bayer, paint, rng } from './canvas';
import { cloud, ground, type CloudTones, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { ramp, CREAM, WHITE } from './pal';
import type { ZoneArt } from './types';
import { capTop, lowered, skyFields, skyPicture, spores, streaks, type SkySet } from './skies';

const BR = ramp('brass');
const VE = ramp('verdigris');
const PL = ramp('plate');
const GO = ramp('gold');
const EA = ramp('earth');
const ST = ramp('stone');
const R = ramp('red');

/* -------------------------------------------------------------------- sky */

/** A distant gear turning slowly in the haze: the fixed sky object. */
function hazeGear(): Canvas {
  const cv = new Canvas(64, 64);
  const m = new Mask(64, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const dx = x + 0.5 - 32;
      const dy = y + 0.5 - 32;
      const rad = Math.hypot(dx, dy);
      const on = (((Math.atan2(dy, dx) / (2 * Math.PI)) * 12) % 1 + 1) % 1 < 0.5;
      if (rad <= (on ? 28 : 24) && rad > 7) m.set(x, y);
    }
  paint(cv, m, { base: GO[3], light: CREAM, shadow: BR[3] }, { light: 2, shadow: 2 });
  return cv;
}

/** A soft steam cloud sprite. */
function steamCloud(t: CloudTones, big: boolean): Canvas {
  return big ? cloud([[14, 18, 11], [32, 12, 14], [52, 16, 12], [70, 20, 9]], 84, 30, t, 3) : cloud([[10, 11, 7], [22, 8, 9], [34, 11, 7]], 44, 18, t, 2);
}

/** Drifting sparks: a few hot pixels and one cross. */
function sparks(): Canvas {
  const cv = new Canvas(40, 30);
  for (const [x, y, col] of [
    [3, 22, GO[3]],
    [14, 7, BR[3]],
    [22, 18, GO[2]],
    [33, 4, CREAM],
    [37, 25, BR[3]],
  ] as const)
    cv.set(x, y, col);
  cv.patch(18, 0, ['.a.', 'aWa', '.a.'], { a: GO[3], W: WHITE });
  return cv;
}

/**
 * A distant chimney stack (heights from the bottom): a slim smoky silhouette, one step darker than the air, with a lip,
 * and a soot plume of solid round puffs that climbs, leans right, and spreads. Calm: nothing in it moves.
 */
function chimney(cv: Canvas, x0: number, w: number, top: number): void {
  const H = cv.h;
  const at = (x: number): number => ((Math.round(x) % cv.w) + cv.w) % cv.w;
  for (let hgt = 0; hgt < top; hgt++) for (let dx = 0; dx < w; dx++) cv.set(at(x0 + dx), H - 1 - hgt, PL[1]);
  for (let dx = -1; dx <= w; dx++) for (let k = 0; k < 2; k++) cv.set(at(x0 + dx), H - top - k, PL[1]);
  const puffs: [number, number, number][] = [
    [0, 4, 3],
    [2, 12, 5],
    [6, 22, 7],
    [12, 34, 9],
    [22, 46, 11],
    [36, 56, 12],
    [54, 63, 12],
    [74, 67, 11],
  ];
  for (const [ox, oy, r] of puffs) {
    const cx = x0 + w / 2 + ox;
    const cy = top + oy;
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r * 1.3); x <= cx + r * 1.3; x++) {
        const d = Math.hypot((x - cx) / 1.3, y - cy);
        if (d > r) continue;
        const yy = H - 1 - y;
        if (yy < 4) continue;
        // Lit on its upper left rim, as every cloud is.
        const rim = d > r - 1.2 && x < cx && y > cy;
        cv.set(at(x), yy, rim ? PL[2] : PL[1]);
      }
  }
}

/**
 * The forge's air (advisor, 2026-11-26: the amber high sky read as the Dune Sea): a warm furnace glow at the horizon
 * (amber, then copper) that cools into smoky slate-teal; long soot shelves, a few tall distant chimney stacks with soot
 * plumes, sparse sparks low down, and a pale gear far off in the haze.
 */
export function forgeSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 251,
      bands: [
        { col: BR[3], from: 0 },
        { col: GO[3], from: 26 },
        { col: BR[2], from: 70 },
        { col: PL[3], from: 130 },
        { col: PL[2], from: 205 },
        { col: VE[1], from: 340 },
        { col: VE[0], from: 520 },
      ],
      amp: 5,
    })
  );
  for (const [x, w, top] of [
    [40, 6, 290],
    [205, 5, 240],
    [330, 7, 330],
  ] as const)
    chimney(sky, x, w, top);
  // Soot shelves: long flat streaks, warm-lit from below near the glow, cool higher up.
  streaks(sky, 2511, [
    [150, 220, 3, PL[2], BR[2]],
    [250, 240, 4, PL[1], PL[3]],
    [390, 220, 4, VE[0], VE[1]],
    [470, 260, 3, VE[0], PL[2]],
    [600, 220, 4, PL[1], VE[1]],
  ]);
  spores(sky, 2512, 30, 200, 40, [GO[3], BR[3], CREAM]);
  // The furnace glow from below: a dithered lift of the lowest bands, strongest at the horizon.
  for (let y = sky.h - 200; y < sky.h; y++)
    for (let x = 0; x < sky.w; x++) {
      const k = ((y - (sky.h - 200)) / 200) ** 2 * 0.5;
      if (bayer(x, y) / 16 > k) continue;
      const v = sky.get(x, y);
      if (v % 4 < 3) sky.set(x, y, v + 1);
    }
  const t: CloudTones = { base: PL[2], light: PL[3], shadow: PL[1], under: BR[2] };
  return {
    sky,
    high: VE[0],
    object: lowered(hazeGear(), 24),
    clouds: [
      { name: 'cloud-steam', cv: steamCloud(t, true), count: 2, parallax: 0.06, speed: 1.2 },
      { name: 'cloud-steam-s', cv: steamCloud(t, false), count: 3, parallax: 0.1, speed: 1.8 },
      { name: 'cloud-sparks', cv: sparks(), count: 5, parallax: 0.2, speed: 1 },
    ],
  };
}

/* ------------------------------------------------------- feed card layers */

function gearMask(w: number, h: number, cx: number, cy: number, r: number, teeth: number, hole: number): Mask {
  const m = new Mask(w, h, true);
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const rad = Math.hypot(dx, dy);
      const on = (((Math.atan2(dy, dx) / (2 * Math.PI)) * teeth) % 1 + 1) % 1 < 0.5;
      if (rad <= (on ? r : r - 5) && rad > hole) m.set(x, y);
    }
  return m;
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  for (const [x, r] of [
    [100, 110],
    [380, 80],
    [640, 130],
    [920, 90],
  ] as const) {
    const m = gearMask(w, h, x, hz + r * 0.1, r, Math.round(r / 6), r * 0.14);
    m.subtract(new Mask(w, h, true).rect(0, hz, w, h - hz));
    paint(cv, m, { base: BR[1], light: BR[2], shadow: BR[0] }, { light: 3, shadow: 3 });
  }
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const r = rng(2552);
  paint(cv, new Mask(w, h, true).rect(0, gy - 34, w, 7), { base: VE[2], light: VE[3], shadow: VE[1] }, { light: 2, shadow: 2 });
  for (let x = 30; x < w; x += 110 + Math.floor(r() * 60)) {
    const hh = 50 + Math.floor(r() * 26);
    const tank = new Mask(w, h, true).rect(x, gy - hh + 12, 26, hh - 12).ellipse(x + 13, gy - hh + 12, 13, 12);
    paint(cv, tank, { base: VE[2], light: VE[3], shadow: VE[1] }, { light: 2, shadow: 3 });
    for (const by of [gy - hh * 0.7, gy - hh * 0.3]) cv.rect(x, Math.round(by), 26, 3, BR[2]);
    paint(cv, new Mask(w, h, true).circle(x + 13, gy - hh * 0.5, 5), { base: CREAM, shadow: BR[1] }, { light: 0, shadow: 1 });
  }
  cv.rect(0, gy, w, h - gy, PL[2]);
  return cv;
}

/* ----------------------------------------------------------------- ground */

/** A brass bolt standing on the rail. */
function bolt(): Decor {
  return { rows: ['.aa.', 'aWba', 'abba'], legend: { a: BR[1], b: BR[2], W: BR[3] }, weight: 2 };
}

/** A coil spring lying on its side. */
function spring(): Decor {
  return { rows: ['a.a.a.a', 'bWbWbWb', 'a.a.a.a'], legend: { a: PL[2], b: PL[3], W: ST[3] }, weight: 2 };
}

/** A small lost cog. */
function cogDecor(): Decor {
  return { rows: ['.a.a.', 'abWba', '.b.b.', 'abbba', '.a.a.'], legend: { a: BR[1], b: BR[2], W: BR[3] }, weight: 2 };
}

/** A verdigris pipe stub with a valve wheel. */
function valve(): Decor {
  return { rows: ['.rrr.', 'r.r.r', '.rrr.', '..a..', '.aWa.', '.aba.'], legend: { r: R[2], a: VE[1], b: VE[2], W: VE[3] }, weight: 1 };
}

function forgeGround(): Canvas {
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 251,
    // A brass rail on the walking line, then riveted iron plates.
    surface: { outline: BR[3], light: BR[3], base: BR[2], shadow: BR[1] },
    depth: 4,
    blades: false,
    drips: false,
    soil: [
      { y: 0, col: PL[2], speck: PL[3] },
      { y: 60, col: PL[1], speck: PL[2], amp: 0 },
      { y: 110, col: PL[1], speck: PL[2], amp: 0 },
    ],
    pebble: { base: PL[2], light: PL[3], shadow: PL[1], outline: PL[0] },
    pebbles: 4,
    top_decor: [bolt(), spring(), cogDecor(), bolt(), valve(), cogDecor()],
    decorCount: 34,
    buried: [],
    surfaceDetail: (cv) => plates(cv, top),
  });
}

/** Riveted floor plates under the rail: plate seams every 24 px with a lit edge, brass rivets, a dark course line. */
function plates(cv: Canvas, top: number): void {
  const y0 = top + 5;
  const y1 = top + 22;
  for (let x = 0; x < cv.w; x++) {
    cv.set(x, top + 4, BR[0]);
    for (let y = y0; y < y1; y++) if (cv.get(x, y) >= 0) cv.set(x, y, y === y0 ? PL[3] : PL[2]);
    cv.set(x, y1, PL[0]);
    if (x % 24 === 0) for (let y = y0; y < y1; y++) cv.set(x, y, PL[0]);
    if (x % 24 === 1) for (let y = y0 + 1; y < y1; y++) cv.set(x, y, PL[3]);
    if (x % 24 === 4 || x % 24 === 19) {
      cv.set(x, y0 + 3, BR[3]);
      cv.set(x, y1 - 3, BR[3]);
    }
  }
  // Deeper plate courses: offset seams.
  for (let y = y1 + 14; y < cv.h - 20; y += 18)
    for (let x = 0; x < cv.w; x++) {
      if (cv.get(x, y) >= 0) cv.set(x, y, PL[0]);
      if ((x + (Math.floor(y / 18) % 2) * 16) % 32 === 0) for (let k = 1; k < 18; k++) if (cv.get(x, y + k) >= 0) cv.set(x, y + k, PL[0]);
    }
}

/* ------------------------------------------------------------------ props */

/**
 * The clockwork mouse (the feed card's critter).
 * - A round tin mouse on little wheels with a big brass wind-up key in its back: the key is the feature.
 * - Mood: perky; frame 1 the key turns, frame 2 blinks.
 * - Box 26 x 22; rows 0-9 key, 6-18 body, 18-20 wheels, 20-22 shadow.
 * - Colours: stone (tin), brass (key, ears), red (nose), ink (eyes).
 * - Read test: "a wind-up toy mouse".
 */
function clockMouse(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 22);
    shadowUnder(cv, 13, 20, 10, PL[0]);
    // The key: a vertical shaft and a bow that turns (wide, then edge-on).
    cv.rect(16, 4, 2, 5, BR[1]);
    if (f === 1) cv.patch(15, 0, ['.aa.', '.aa.', '.aa.', '.aa.'], { a: BR[2] });
    else cv.patch(12, 0, ['.aa..aa.', 'aWbaaWba', '.aa..aa.'], { a: BR[2], b: BR[1], W: BR[3] });
    const body = new Mask(cv.w, cv.h).ellipse(14, 13, 10, 6).poly([
      [4, 13],
      [1, 15],
      [5, 17],
    ]);
    paint(cv, body, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 2 });
    paint(cv, new Mask(cv.w, cv.h).circle(7, 7, 3), { base: BR[2], light: BR[3], shadow: BR[1] }, { light: 1, shadow: 1 });
    cv.set(1, 15, R[2]);
    if (f === 2) cv.patch(5, 11, ['kk'], { k: PL[0] });
    else cv.patch(5, 10, ['Wk', 'kk'], { k: PL[0], W: WHITE });
    // Wheels and a curly tail.
    cv.patch(6, 18, ['aa......aa'], { a: PL[1] });
    cv.patch(23, 10, ['.a', 'a.', '.a'], { a: EA[1] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ------------------------------------------------------------------- zone */

export function forge(): ZoneArt {
  return {
    id: 'forge',
    drama: 0.64,
    shadow: PL[0],
    ...skyFields(forgeSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: forgeGround(), topEdge: 14 },
    props: [
      { name: 'clockmouse', frames: clockMouse(), at: [960, 1180], parallax: 1, baseline: 2 },
      { name: 'sign-forge', frames: signpost('ON', PL[1]), at: [1294], parallax: 1, baseline: 2 },
    ],
  };
}
