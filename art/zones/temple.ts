/**
 * The Vine Temple (band A, a lost jungle temple under a dark canopy; added 2026-11-25, concept art/zones5/new.py on
 * branch zones5). Darker than the Old Wood: a deep emerald canopy overhead, a chartreuse glow below, golden temple
 * stone.
 * Far (scenery5.ts templeFar): stepped pyramids in the lime haze, giant pale trunks, the canopy with hanging vines.
 * Mid (scenery5.ts templeMid): ruined columns with gold sun discs, a carved stone head, banana plants, red flowers.
 * Ground: golden temple paving under a lime moss lip, dark soil below; ferns and flowers on it. Slick patches are
 * banana peels (src/client/scene/flags.ts SLICK_LOOK and its peel sprites).
 * Acting landmark and specials: the golden idol and the coconut (sim SPECIALS; src/client/scene/zoneSpecials.ts).
 * Creature: the vine monkey (sim CREATURES, rides CRIDES).
 * Critter (the feed card): a round little parrot.
 * Read test: "a lost jungle temple".
 *
 * far.png and mid.png here are small stand-ins (the feed card and the game draw the baked strips).
 */
import { Canvas, Mask, paint, rng } from './canvas';
import { ground, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE } from './pal';
import type { ZoneArt } from './types';
import { skyFields } from './skies';
import { templeSky } from './skies5';

const JG = ramp('jungle');
const LI = ramp('lime');
const TS = ramp('tstone');
const GO = ramp('gold');
const R = ramp('red');
const B = ramp('blue');
const E = ramp('earth');

/* ------------------------------------------------------- feed card stand-ins */

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  for (let x = 120; x < w; x += 300)
    for (let s = 0; s < 6; s++) cv.rect(x - 90 + s * 12, hz - 20 - s * 22, 180 - s * 24, 22, s % 2 === 0 ? LI[2] : LI[1]);
  cv.rect(0, 0, w, 50, JG[1]);
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  for (let x = 60; x < w; x += 160) {
    const col = new Mask(w, h, true).rect(x - 10, gy - 110, 20, 110);
    paint(cv, col, { base: TS[2], light: TS[3], shadow: TS[1] }, { light: 2, shadow: 2 });
  }
  cv.rect(0, gy, w, h - gy, JG[2]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

/** A fern sprig. */
function fern(): Decor {
  return { rows: ['..l..l.', '.lg.gl.', 'lg.g.gl', '.g.g.g.', '..ggg..', '...d...'], legend: { l: LI[3], g: LI[2], d: JG[2] }, weight: 3 };
}

/** A red jungle flower. */
function flower(): Decor {
  return { rows: ['.r.r.', 'rRyRr', '.rRr.', '..g..', '.gg..'], legend: { r: R[2], R: R[3], y: GO[3], g: LI[1] }, weight: 2 };
}

/** A small mossy stone. */
function mossStone(): Decor {
  return { rows: ['.mmm.', 'mlsss', 'sssdd'], legend: { m: LI[2], l: TS[3], s: TS[2], d: TS[1] }, weight: 1 };
}

/** A lost gold coin. */
function coin(): Decor {
  return { rows: ['.ll.', 'lyyd', '.dd.'], legend: { l: GO[3], y: GO[2], d: GO[1] }, weight: 1 };
}

function templeGround(): Canvas {
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 5701,
    // A lime moss lip on the walking line; the paving is drawn under it.
    surface: { outline: JG[1], light: LI[3], base: LI[2], shadow: LI[1] },
    depth: 4,
    blades: false,
    drips: true,
    soil: [
      { y: 0, col: TS[2], speck: TS[3] },
      { y: 46, col: E[1], speck: E[2], amp: 4 },
      { y: 100, col: JG[1], speck: E[1], amp: 4 },
    ],
    rocks: { y: 64, tones: { base: TS[2], light: TS[3], shadow: TS[1], outline: TS[0] }, every: 18 },
    top_decor: [fern(), flower(), mossStone(), fern(), coin(), fern()],
    decorCount: 46,
    buried: [],
    ownSoil: true,
    soilDetail: (cv) => paving(cv, top),
  });
}

/** Golden temple paving under the moss: two courses of blocks in running bond, lit tops, dark joints, moss in the cracks. */
function paving(cv: Canvas, top: number): void {
  const r = rng(5711);
  for (let row = 0; row < 3; row++) {
    const y0 = top + 4 + row * 9;
    const off = row % 2 === 0 ? 0 : 11;
    for (let x = 0; x < cv.w; x++) {
      const block = (x + off) % 22;
      for (let y = y0; y < y0 + 9; y++) {
        let col = TS[2];
        if (block === 0 || y === y0 + 8) col = TS[0];
        else if (y === y0 || block === 1) col = TS[3];
        else if (block === 21 || y === y0 + 7) col = TS[1];
        cv.set(x, y, col);
      }
    }
    // Moss tufts in the joints and a carved glyph now and then.
    for (let x = 0; x < cv.w; x += 22) {
      if (r() < 0.35) cv.patch(x - off - 1, y0 + 3, ['m', 'M', 'm'], { m: LI[1], M: LI[2] });
      if (r() < 0.12) cv.patch(x + 7 - off, y0 + 2, ['.k.', 'k.k', '.k.', 'kkk'], { k: TS[1] });
    }
  }
}

/* ---------------------------------------------------------------- props */

/**
 * The parrot (the feed card's critter).
 * - A round red parrot with a big yellow beak and a blue wing: the beak is the feature.
 * - Mood: cheeky; frame 1 bobs its head, frame 2 blinks.
 * - Box 22 x 24; rows 0-11 head, 9-21 body, 21-23 shadow.
 * - Colours: red body, blue wing, gold beak and feet, ink eye.
 * - Read test: "a red parrot".
 */
function parrot(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(22, 24);
    const base = 22;
    shadowUnder(cv, 11, base + 1, 7, JG[1]);
    const bob = f === 1 ? 1 : 0;
    const tail = new Mask(cv.w, cv.h).poly([
      [12, 16],
      [20, 22],
      [16, 22],
      [10, 18],
    ]);
    paint(cv, tail, { base: B[2], light: B[3], shadow: B[1] }, { light: 1, shadow: 1 });
    const body = new Mask(cv.w, cv.h).ellipse(11, 15, 6, 6.5);
    paint(cv, body, { base: R[2], light: R[3], shadow: R[1] }, { light: 2, shadow: 2 });
    const head = new Mask(cv.w, cv.h).circle(9, 8 + bob, 5.5);
    paint(cv, head, { base: R[2], light: R[3], shadow: R[1] }, { light: 2, shadow: 1 });
    const wing = new Mask(cv.w, cv.h).ellipse(13, 15, 3.5, 5);
    paint(cv, wing, { base: B[2], light: B[3], shadow: B[1] }, { light: 1, shadow: 1 });
    // The big curved beak, the eye with a white ring, the feet.
    cv.patch(1, 7 + bob, ['.yyy', 'yYYy', 'yYy.', '.yy.', '..y.'], { y: GO[1], Y: GO[3] });
    if (f === 2) cv.patch(7, 7 + bob, ['WkkW'], { k: c('ink', 0), W: WHITE });
    else cv.patch(7, 6 + bob, ['WWW', 'Wkk', 'WkW'], { k: c('ink', 0), W: WHITE });
    cv.patch(8, base - 1, ['y.y', 'yyy'], { y: GO[1] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function temple(): ZoneArt {
  return {
    id: 'temple',
    drama: 0.42,
    shadow: JG[1],
    ...skyFields(templeSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: templeGround(), topEdge: 14 },
    props: [
      { name: 'parrot', frames: parrot(), at: [480, 600], parallax: 1, baseline: 2 },
      { name: 'sign-temple', frames: signpost('ON', JG[1]), at: [644], parallax: 1, baseline: 2 },
    ],
  };
}
