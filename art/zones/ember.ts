/**
 * The Ember Foothills (band B, a hot dusk; added 2026-11-18). Smoking volcano
 * cones over fields of basalt columns, a glowing lava sea on the horizon.
 * Rework (advisor, 2026-11-19): the light is behind the actors. Dark crimson
 * cones, a glowing lava sea on the horizon right behind the play line, and a
 * warm dark basalt ground with a lava-lit rim; nothing pale.
 * Far (scenery.ts emberFar): crimson cones with glowing craters, lava rivers
 * and dark plumes; the lava sea.
 * Mid (scenery.ts emberMid): basalt column clusters with red-hot caps and
 * lobes of cooled lava standing in the sea.
 * Ground: dark maroon-brown basalt, a glowing rim, glowing cracks; slick patches
 * are cooled glass-smooth obsidian (src/client/scene/flags.ts SLICK_LOOK).
 * Acting landmark: the lava vent (sim VENT; drawn by src/client/scene/vents.ts).
 * Critter (the feed card): a round little lava rock with a glowing smile.
 *
 * far.png and mid.png here are the feed card's backdrop (art/splash/build.ts);
 * the game draws the baked strips instead.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, CREAM } from './pal';
import type { ZoneArt } from './types';
import { emberSky, skyFields } from './skies';

const F = ramp('fire');
const R = ramp('red');
const EM = ramp('ember');
const ASH = ramp('ash');
const BA = ramp('basalt');
const E = ramp('earth');

/* ------------------------------------------------------- feed card layers */

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  // Three cones with glowing craters.
  for (const [mx, mh] of [
    [170, 150],
    [560, 110],
    [860, 170],
  ] as const) {
    const half = mh * 1.3;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push([mx - 8 - (half - 8) * t ** 1.7, hz - mh + mh * t]);
    }
    for (let i = 16; i >= 0; i--) {
      const t = i / 16;
      pts.push([mx + 8 + (half - 8) * t ** 1.7, hz - mh + mh * t]);
    }
    const m = new Mask(w, h, true).poly(pts);
    paint(cv, m, { base: EM[1], light: EM[2], shadow: BA[2] }, { light: 6, shadow: 8, right: true });
    cv.rect(mx - 7, hz - mh, 15, 2, F[2]);
    for (let k = -1; k <= 1; k += 2) for (let i = 2; i < mh * 0.5; i++) cv.set(mx + k * 3 + Math.round(Math.sin(i * 0.3) * 1.5 + k * i * 0.08), hz - mh + i, i < mh * 0.25 ? F[2] : F[1]);
  }
  // Foothills, rim-lit.
  const top = (x: number): number => hz - 30 + wave(x, w, [[3, 8, 0.2], [8, 3, 0.6]]);
  const hills = new Mask(w, h, true).profile(top);
  hills.belowInside = true;
  paint(cv, hills, { base: EM[0], light: F[1], shadow: BA[1] }, { light: 1, shadow: 0 });
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const shelfTop = (x: number): number => gy - 14 + wave(x, w, [[3, 4, 0.3], [9, 2, 0.7]]);
  // Column clusters standing on the shelf.
  const r = rng(1751);
  for (let x = 40; x < w; x += 130 + Math.floor(r() * 120)) {
    const n = 4 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const cx = x + i * 10;
      const mid = 1 - Math.abs(i - (n - 1) / 2) / ((n + 1) / 2);
      const ch = Math.round(30 + mid * 50 + r() * 16);
      const y0 = Math.round(shelfTop(cx)) - ch;
      cv.rect(cx, y0 + 2, 10, ch, BA[2]);
      cv.rect(cx, y0 + 2, 1, ch, BA[0]);
      cv.rect(cx + 1, y0 + 2, 2, ch, BA[3]);
      cv.rect(cx + 7, y0 + 2, 3, ch, BA[1]);
      cv.patch(cx, y0 - 2, ['..AAAAAA..', '.AAAaaaAA.', 'AAaaaaaass', '.sssssss..'], { A: F[2], a: F[1], s: EM[2] });
    }
  }
  const shelf = new Mask(w, h, true).profile(shelfTop);
  shelf.belowInside = true;
  // The lava sea the columns stand in (the game's mid plane has the same).
  paint(cv, shelf, { base: F[1], light: F[3], shadow: F[2] }, { light: 1, shadow: 2 });
  cv.rect(0, gy, w, h - gy, F[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

/** A small obsidian shard on the ash, with a glint. */
function shardDecor(): Decor {
  return {
    rows: ['..k..', '.kAk.', 'kbbk.', 'kbbbk'],
    legend: { k: BA[0], b: BA[1], A: ASH[3] },
    weight: 2,
  };
}

/** A fire bloom: a tiny flower whose petals glow like embers. */
function bloomDecor(): Decor {
  return {
    rows: ['.f.f.', 'fyYyf', '.fyf.', '..g..', '..g..'],
    legend: { f: F[1], y: F[2], Y: F[3], g: EM[1] },
    weight: 2,
  };
}

/** A warm pebble with a glowing crack. */
function hotPebble(): Decor {
  return {
    rows: ['.bbb.', 'bBfbb', 'bbbbk'],
    legend: { b: BA[2], B: BA[3], f: F[1], k: BA[0] },
    weight: 1,
  };
}

function emberGround(): Canvas {
  const top = 14;
  return ground({
    w: 2560,
    h: 160,
    top,
    seed: 137,
    // Warm dark basalt (rework 2026-11-19): a lava-lit rim on the walking line, maroon-brown rock, glowing cracks below.
    surface: { outline: F[2], light: F[1], base: BA[3], shadow: BA[2] },
    depth: 10,
    blades: false,
    drips: true,
    soil: [
      { y: 0, col: E[0], speck: BA[3] },
    ],
    rocks: { y: 56, tones: { base: BA[3], light: EM[2], shadow: BA[1], outline: BA[0] }, every: 18 },
    pebble: { base: BA[1], light: BA[3], shadow: BA[0], outline: BA[0] },
    pebbles: 10,
    top_decor: [shardDecor(), bloomDecor(), hotPebble(), hotPebble(), shardDecor()],
    decorCount: 34,
    buried: [],
    ownSoil: true,
    soilDetail: (cv) => {
      // Glowing cracks, two or three per phone screen (about 155 strip px at the aim zoom): a jagged seam that
      // wanders mostly sideways, with a yellow-hot core inside orange at its middle, a red glow around it, and
      // two or three thinner branches that fork off at an angle. Ground texture, not an effect: no animation,
      // and each pixel paints only on bare soil or a weaker crack tone, so the rocks and pebbles stay in front.
      const r = rng(1371);
      const rank = new Map<number, number>([[E[0], 0], [EM[2], 1], [F[1], 2], [F[2], 3], [F[3], 4]]);
      const put = (x: number, y: number, col: number): void => {
        const had = rank.get(cv.get(x, y));
        if (had !== undefined && had < (rank.get(col) ?? 0)) cv.set(x, y, col);
      };
      /** heat 3: white-hot centre, 2: yellow core in orange, 1: orange core, 0: dim end. */
      const dab = (x: number, y: number, heat: number): void => {
        const glow = heat >= 2 ? 2 : 1;
        for (let dy = -glow; dy <= glow; dy++)
          for (let dx = -glow; dx <= glow; dx++) if (Math.abs(dx) + Math.abs(dy) <= glow) put(x + dx, y + dy, EM[2]);
        if (heat >= 2) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(x + dx, y + dy, F[1]);
        put(x, y, heat >= 3 ? F[3] : heat === 2 ? F[2] : F[1]);
      };
      // A jagged walk: straight runs of 3 to 5 px, the angle jittering at each kink; returns its pixels.
      const walk = (x0: number, y0: number, ang0: number, len: number, heatAt: (t: number) => number): { x: number; y: number; a: number }[] => {
        const pts: { x: number; y: number; a: number }[] = [];
        let x = x0;
        let y = y0;
        let ang = ang0;
        let a = ang;
        let run = 0;
        for (let i = 0; i < len; i++) {
          if (run <= 0) {
            a = ang + (r() - 0.5) * 1.3;
            run = 3 + Math.floor(r() * 3);
          }
          run--;
          x += Math.cos(a);
          // Stay in the band of soil that both the aim zoom and the widest zoom (0.74) show, under the lip rows
          // that surfaceDetail darkens: at a limit the walk turns back, so no crack runs flat along it.
          y += Math.sin(a);
          if (y < top + 18 || y > top + 34) {
            y = Math.min(top + 34, Math.max(top + 18, y));
            ang = -ang;
            a = -a;
          }
          const p = { x: Math.round(x), y: Math.round(y), a };
          pts.push(p);
          dab(p.x, p.y, heatAt(i / Math.max(1, len - 1)));
        }
        return pts;
      };
      for (let x = 20 + Math.floor(r() * 30); x < cv.w - 40; x += 55 + Math.floor(r() * 31)) {
        const y0 = top + 19 + Math.floor(r() * 9);
        const side = r() < 0.5 ? 1 : -1;
        // Mostly sideways, tipped 7 to 27 degrees up or down.
        const ang = (side > 0 ? 0 : Math.PI) + (r() < 0.5 ? 1 : -1) * (0.12 + r() * 0.35) * side;
        const len = 26 + Math.floor(r() * 20);
        const trunk = walk(x, y0, ang, len, (t) => (t > 0.38 && t < 0.62 ? 3 : t > 0.15 && t < 0.85 ? 2 : t > 0.06 && t < 0.94 ? 1 : 0));
        const nb = 2 + (r() < 0.5 ? 1 : 0);
        let turn = r() < 0.5 ? 1 : -1;
        for (let b = 0; b < nb; b++) {
          const at = trunk[Math.floor((0.2 + (b / nb) * 0.6 + r() * 0.12) * trunk.length)];
          if (at === undefined) continue;
          const bl = 8 + Math.floor(r() * 9);
          const br = walk(at.x, at.y, at.a + turn * (0.6 + r() * 0.5), bl, (t) => (t < 0.3 ? 1 : 0));
          // The longest branch may fork once more.
          const mid = br[Math.floor(br.length * 0.6)];
          if (b === 0 && mid !== undefined && r() < 0.6) walk(mid.x, mid.y, mid.a - turn * 0.7, 4 + Math.floor(r() * 4), () => 0);
          turn = -turn;
        }
      }
    },
    surfaceDetail: (cv) => {
      // The rim: the walking line glows (F2), a hot row (F1) and an ember row under it, then dark rock.
      for (let x = 0; x < cv.w; x++) {
        if (cv.get(x, top + 2) === BA[3]) cv.set(x, top + 2, EM[2]);
        // Only the lip rows (the drips end by top + 16), so the soil cracks below keep their yellow core.
        for (let y = top + 2; y < top + 17; y++) if (cv.get(x, y) === F[2]) cv.set(x, y, BA[0]);
      }
      // Bright glints along the rim, and cracks in the crust with a glow under some.
      const r = rng(1372);
      for (let x = 0; x < cv.w; x += 6 + Math.floor(r() * 10)) cv.set(x, top, F[3]);
      for (let x = 0; x < cv.w; x += 12 + Math.floor(r() * 14)) {
        const y = top + 4 + Math.floor(r() * 4);
        if (r() < 0.35) cv.patch(x, y, ['k.k', '.f.'], { k: BA[1], f: F[1] });
        else cv.patch(x, y, ['.kk', 'k..'], { k: BA[1] });
      }
    },
  });
}

/* ---------------------------------------------------------------- props */

/**
 * The emberling (the feed card's critter).
 * - A round little lava rock with glowing cracks and a happy glowing smile: the cracks are the feature.
 * - Mood: cheerful and warm; frame 2 blinks, frame 1 it puffs a tiny spark.
 * - Box 26 x 24; rows 0-6 spark, 6-22 body, 22-24 shadow.
 * - Colours: basalt body, fire cracks and eyes, ember cheeks.
 * - Read test: "a happy little lava rock".
 */
function emberling(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 24);
    const base = 22;
    shadowUnder(cv, 13, base + 1, 10, ASH[1]);
    const bob = f === 1 ? 1 : 0;
    const body = new Mask(cv.w, cv.h).ellipse(13, 15 + bob, 10, 7 - bob);
    paint(cv, body, { base: BA[2], light: BA[3], shadow: BA[1] }, { light: 2, shadow: 2 });
    // Glowing cracks over the top.
    cv.patch(6, 9 + bob, ['f.....f..', '.f...f.f.', '..f.f...f'], { f: F[1] });
    cv.patch(15, 9 + bob, ['.y', 'y.'], { y: F[2] });
    // Glowing eyes and a wide smile.
    const ey = 14 + bob;
    if (f === 2) cv.patch(8, ey + 1, ['yy....yy'], { y: F[2] });
    else cv.patch(8, ey, ['YY....YY', 'yy....yy'], { y: F[2], Y: F[3] });
    cv.patch(7, ey + 3, ['e........e'], { e: EM[3] });
    cv.patch(10, ey + 3, ['y....y', '.yyyy.'], { y: F[2] });
    if (f === 1) cv.patch(17, 1, ['.y.', 'yWy', '.y.'], { y: F[2], W: CREAM });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function ember(): ZoneArt {
  return {
    id: 'ember',
    drama: 0.6,
    shadow: BA[1],
    ...skyFields(emberSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: emberGround(), topEdge: 14 },
    props: [
      { name: 'emberling', frames: emberling(), at: [960, 1180], parallax: 1, baseline: 2 },
      { name: 'sign-ember', frames: signpost('ON', ASH[1]), at: [1294], parallax: 1, baseline: 2 },
    ],
  };
}

void R;
void c;
