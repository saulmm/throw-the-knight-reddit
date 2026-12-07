/**
 * The Sunken Reef (band B, the sea floor; added 2026-11-26, zones5a; concept
 * art/zones5/new.py on branch zones5). The whole view is under water:
 * saturated cobalt, lighter toward the surface far above, god rays slanting
 * down from the upper left. Coral is the only warm colour.
 * Far (scenery5a.ts reefFar): a kelp forest in two depths, a drowned tower,
 * rock arches, a low far reef ridge, light shafts.
 * Mid (scenery5a.ts reefMid): a navy rock shelf with brain coral, sea fans,
 * staghorn coral, tube sponges, kelp, rising bubbles.
 * Ground: warm rose-tan sand with a pale walking line (REVIEW-14 #5: the pale
 * grey sand hid the knight's grey and cream), lilac-blue deep sand, seagrass,
 * shells and starfish; slick patches are kelp mats (src/client/scene/flags.ts
 * SLICK_LOOK).
 * Creature: the sea turtle (rides level, then flicks him up); special bomb: the
 * pufferfish (art/gba/specials.ts).
 * Critter (the feed card): a hermit crab peeking out of a coral-pink shell.
 *
 * far.png and mid.png here are the feed card's backdrop (art/splash/build.ts);
 * the game draws the baked strips instead.
 */
import { Canvas, Mask, bayer, paint, rng, wave } from './canvas';
import { cloud, ground, type CloudTones, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { ramp, WHITE } from './pal';
import type { ZoneArt } from './types';
import { capTop, lowered, skyFields, skyPicture, spores, streaks, type SkySet } from './skies';

const COB = ramp('cobalt');
const CO = ramp('coral');
const KE = ramp('kelp');
const PU = ramp('purple');
const GO = ramp('gold');
const SL = ramp('slate');
const ST = ramp('stone');
const SK = ramp('skin');
const AS = ramp('ash');
const S = ramp('sky');

/* -------------------------------------------------------------------- sky */

/** The sun seen from under the water: a pale wavering disc with soft broken rays. */
function surfaceSun(): Canvas {
  const cv = new Canvas(48, 48);
  const m = new Mask(48, 48).circle(24, 24, 9);
  paint(cv, m, { base: S[3], light: WHITE, shadow: COB[3] }, { light: 2, shadow: 2 });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.3;
    for (let d = 12; d < (k % 2 === 0 ? 22 : 17); d += 1) if (d % 3 !== 0) cv.set(Math.round(24 + Math.cos(a) * d), Math.round(24 + Math.sin(a) * d), S[3]);
  }
  return cv;
}

/** A small school of fish: dark slivers swimming right, an almost still cloud sprite. */
function fishSchool(): Canvas {
  const cv = new Canvas(40, 22);
  for (const [x, y] of [
    [2, 4],
    [10, 1],
    [14, 9],
    [22, 5],
    [6, 13],
    [26, 14],
    [32, 8],
  ] as const)
    cv.patch(x, y, ['.kk.k', 'kkkkk', '.kk.k'], { k: COB[1] });
  return cv;
}

/** A jellyfish: a pale pink bell and trailing threads. */
function jelly(): Canvas {
  const cv = new Canvas(13, 20);
  cv.patch(0, 0, ['...aaaaaaa...', '..aBBBBBBba..', '.aBWBBBBBbba.', '.aBBBBBBBbba.', 'aBBBBBBBBbbba', 'abababababab.', '.a..b..a..b..', '.a..b..a..b..', '..a..b..a..b.', '..a..b..a..b.', '.a..b..a..b..', '.a.....a.....', '..a.....a....', '..a..........'], {
    a: PU[1],
    B: PU[3],
    b: PU[2],
    W: WHITE,
  });
  return cv;
}

/** Rising bubbles: a short column of hollow rings. */
function bubbleColumn(): Canvas {
  const cv = new Canvas(12, 34);
  for (const [x, y, big] of [
    [4, 28, true],
    [6, 19, false],
    [3, 11, true],
    [7, 3, false],
  ] as const)
    cv.patch(x, y, big ? ['.bb.', 'bW.b', 'b..b', '.bb.'] : ['.b.', 'bWb', '.b.'], { b: S[3], W: WHITE });
  return cv;
}

/**
 * The water: cobalt from the sea floor up to a bright cyan toward the surface,
 * slanting god rays, slow drifting silt veils, motes; the "sky" objects are a
 * wavering surface sun, fish schools, jellyfish, and bubble columns.
 */
export function reefSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 241,
      bands: [
        { col: COB[1], from: 0 },
        { col: COB[2], from: 60 },
        { col: COB[3], from: 190 },
        { col: S[2], from: 360 },
        { col: S[3], from: 540 },
      ],
      amp: 7,
    })
  );
  streaks(sky, 2411, [
    [40, 160, 2, COB[1], COB[2]],
    [110, 130, 2, COB[2], COB[3]],
    [170, 190, 2, COB[2], COB[3]],
    [260, 150, 2, COB[3], S[2]],
    [420, 170, 2, S[2], S[3]],
  ]);
  spores(sky, 2412, 30, 700, 80, [COB[3], S[3], S[2]]);
  // God rays: slanting dithered bands one step lighter in their own ramp.
  for (const [x0, w] of [
    [30, 40],
    [190, 26],
    [330, 56],
    [460, 22],
  ] as const)
    for (let y = 0; y < sky.h - 10; y++)
      for (let dx = 0; dx < w; dx++) {
        const x = (((x0 + dx + Math.round((y - sky.h) * -0.35)) % sky.w) + sky.w) % sky.w;
        const k = Math.sin((dx / w) * Math.PI) * Math.min(1, y / 260) * 0.55;
        if (bayer(x, y) / 16 > k) continue;
        const v = sky.get(x, y);
        if (v % 4 < 3) sky.set(x, y, v + 1);
      }
  // Caustic light lines near the top: short wavy pale dashes.
  const r = rng(2413);
  for (let k = 0; k < 120; k++) {
    const x = Math.floor(r() * sky.w);
    const y = 6 + Math.floor(r() * 180);
    for (let i = 0; i < 6; i++) sky.set((x + i) % sky.w, y + (i % 3 === 1 ? 1 : 0), WHITE);
  }
  const t: CloudTones = { base: COB[3], light: S[3], shadow: COB[2], under: S[2] };
  return {
    sky,
    high: S[2],
    object: lowered(surfaceSun(), 6),
    clouds: [
      { name: 'cloud-silt', cv: cloud([[16, 20, 12], [38, 14, 15], [60, 18, 12], [80, 22, 10]], 94, 32, t, 3), count: 1, parallax: 0.05, speed: 0.6 },
      { name: 'cloud-fish', cv: fishSchool(), count: 3, parallax: 0.12, speed: 2.4 },
      { name: 'cloud-jelly', cv: jelly(), count: 2, parallax: 0.18, speed: 0.4 },
      { name: 'cloud-bubbles', cv: bubbleColumn(), count: 5, parallax: 0.22, speed: 1 },
    ],
  };
}

/* ------------------------------------------------------- feed card layers */

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  const r = rng(2451);
  // Kelp strands: wavy stems with leaves, flat and pale.
  for (let x = 6; x < w; x += 14 + Math.floor(r() * 16)) {
    const hgt = 70 + r() * 110;
    for (let y = 0; y < hgt; y++) {
      const sx = x + Math.round(2.4 * Math.sin((y + x) / 11));
      cv.set(sx, hz - y, COB[2]);
      cv.set(sx + 1, hz - y, COB[2]);
      if (y > 10 && y % 13 === x % 13) {
        const side = Math.floor(y / 13) % 2 === 0 ? 1 : -1;
        cv.mask(new Mask(w, h, true).ellipse(sx + side * 4, hz - y - 2, 3, 1.5), COB[2]);
      }
    }
  }
  // The drowned tower.
  for (const tx of [300, 780]) {
    const m = new Mask(w, h, true).rect(tx, hz - 150, 34, 150);
    for (let k = 0; k < 3; k++) m.rect(tx + k * 12, hz - 158, 7, 8);
    m.subtract(new Mask(w, h, true).ellipse(tx + 17, hz - 92, 5, 5).rect(tx + 12, hz - 92, 10, 22));
    paint(cv, m, { base: COB[1], light: COB[2] }, { light: 2, shadow: 0 });
  }
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const r = rng(2452);
  const shelfTop = (x: number): number => gy - 12 + wave(x, w, [[4, 3, 0.2], [11, 1.5, 0.6]]);
  const shelf = new Mask(w, h, true).profile(shelfTop);
  shelf.belowInside = true;
  for (let x = 40; x < w; x += 90 + Math.floor(r() * 70)) {
    const top = Math.round(shelfTop(x));
    const pick = r();
    if (pick < 0.4) paint(cv, new Mask(w, h, true).ellipse(x, top - 6, 13, 11), { base: CO[2], light: CO[3], shadow: CO[1] }, { light: 2, shadow: 2 });
    else if (pick < 0.7) paint(cv, new Mask(w, h, true).ellipse(x, top - 18, 10, 12).rect(x - 1, top - 8, 2, 8), { base: PU[2], light: PU[3], shadow: PU[1] }, { light: 1, shadow: 2 });
    else for (const [dx, hh] of [[0, 16], [7, 24], [14, 12]] as const) paint(cv, new Mask(w, h, true).rect(x + dx, top - hh, 6, hh), { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 1, shadow: 1 });
  }
  paint(cv, shelf, { base: SL[2], light: COB[2], shadow: SL[1] }, { light: 1, shadow: 2 });
  cv.rect(0, gy, w, h - gy, ST[2]);
  return cv;
}

/* ----------------------------------------------------------------- ground */

/** Seagrass: three blades, the tips lighter. */
function seagrass(): Decor {
  return { rows: ['..L..', 'L.A..', 'A.A.L', 'A.AAA', 'AAAA.', '.AA..'], legend: { A: KE[2], L: KE[3] }, weight: 3 };
}

/** A spiral shell lying on the sand. */
function shellDecor(): Decor {
  return { rows: ['..aa..', '.aWba.', 'abbbba', 'aaaaaa'], legend: { a: SK[1], b: SK[2], W: SK[3] }, weight: 2 };
}

/** A starfish. */
function starfish(): Decor {
  return { rows: ['..a..', '..a..', 'aaWaa', '.aaa.', 'a...a'], legend: { a: CO[2], W: CO[3] }, weight: 2 };
}

/** A tiny brain coral knob. */
function coralKnob(): Decor {
  return { rows: ['.aaa.', 'aWbaa', 'abaab', '.bbb.'], legend: { a: CO[2], b: CO[1], W: CO[3] }, weight: 1 };
}

/** A purple sea fan sprout. */
function fanSprout(): Decor {
  return { rows: ['.aba.', 'abWba', '.aba.', '..a..'], legend: { a: PU[1], b: PU[2], W: PU[3] }, weight: 1 };
}

function reefGround(): Canvas {
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 241,
    surface: { outline: AS[3], light: AS[3], base: AS[2], shadow: AS[1] },
    depth: 9,
    blades: false,
    drips: true,
    soil: [
      { y: 0, col: AS[1], speck: AS[2] },
      { y: 46, col: ST[1], speck: AS[1], amp: 3 },
      { y: 100, col: COB[1], speck: ST[1], amp: 3 },
    ],
    rocks: { y: 60, tones: { base: SL[2], light: SL[3], shadow: SL[1], outline: SL[0] }, every: 26 },
    pebble: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] },
    pebbles: 8,
    top_decor: [seagrass(), shellDecor(), seagrass(), starfish(), coralKnob(), seagrass(), fanSprout()],
    decorCount: 40,
    buried: [],
    surfaceDetail: (cv) => ripples(cv, top),
  });
}

/** Soft wavy ripples in the sand (never straight dashes), the reef's own surface texture. */
function ripples(cv: Canvas, top: number): void {
  for (const [y0, col] of [
    [top + 4, AS[1]],
    [top + 16, AS[0]],
    [top + 32, AS[0]],
  ] as const)
    for (let x = 0; x < cv.w; x++) {
      const ph = (x + y0 * 5) % 14;
      if (ph >= 6) continue;
      const y = y0 + (ph > 1 && ph < 4 ? 0 : 1);
      if (cv.get(x, y) >= 0) cv.set(x, y, col);
    }
}

/* ------------------------------------------------------------------ props */

/**
 * The hermit crab (the feed card's critter).
 * - A red crab peeking out of a big coral-pink spiral shell: the shell is the feature.
 * - Mood: shy and curious; frame 1 peeks higher, frame 2 blinks.
 * - Box 26 x 24; rows 2-20 shell, 10-22 crab, 22-24 shadow.
 * - Colours: skin (shell), coral (crab), ink (eyes), cream glint.
 * - Read test: "a little crab in a shell".
 */
function hermitCrab(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 24);
    shadowUnder(cv, 13, 22, 10, COB[0]);
    const up = f === 1 ? 1 : 0;
    const shell = new Mask(cv.w, cv.h).ellipse(16, 13, 9, 8).poly([
      [12, 6],
      [20, 2],
      [22, 8],
    ]);
    paint(cv, shell, { base: SK[2], light: SK[3], shadow: SK[1] }, { light: 2, shadow: 2 });
    // The spiral line on the shell.
    cv.patch(12, 8, ['..aaaa..', '.a....a.', 'a..aa..a', 'a.a..a.a', 'a..a...a', '.a....a.', '..aaaa..'], { a: SK[1] });
    const body = new Mask(cv.w, cv.h).ellipse(8, 17 - up, 6, 4);
    paint(cv, body, { base: CO[2], light: CO[3], shadow: CO[1] }, { light: 1, shadow: 1 });
    // Eye stalks and eyes; a claw raised in front.
    cv.patch(4, 9 - up, ['a...a', 'a...a', 'a...a'], { a: CO[1] });
    if (f === 2) cv.patch(3, 8 - up, ['kk.kk'], { k: COB[0] });
    else cv.patch(3, 7 - up, ['kk.kk', 'Wk.Wk'], { k: COB[0], W: WHITE });
    cv.patch(1, 15 - up, ['.aa.', 'a..a', 'aaaa'], { a: CO[2] });
    cv.patch(4, 21, ['a.a.a.a'], { a: CO[1] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ------------------------------------------------------------------- zone */

export function reef(): ZoneArt {
  return {
    id: 'reef',
    drama: 0.6,
    shadow: COB[0],
    ...skyFields(reefSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: reefGround(), topEdge: 14 },
    props: [
      { name: 'hermit', frames: hermitCrab(), at: [960, 1180], parallax: 1, baseline: 2 },
      { name: 'sign-reef', frames: signpost('ON', SL[1]), at: [1294], parallax: 1, baseline: 2 },
    ],
  };
}
