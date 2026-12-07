/**
 * The Beyond, from 2800 m to the field end: past the rim of the world the
 * ground is a chain of floating islands over a sea of stars, joined by thin
 * bridges of starlight on the walking line. It never ends: its far and mid
 * planes cycle their hue each 400 m (scenery.ts beyondFar, beyondMid), and
 * lantern trees stand on the islands as the mid plane's landmarks.
 */
import { Canvas, rng } from './canvas';
import { ground, grassDecor } from './common';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { beyondSky, skyFields } from './skies';
import { farLayer, lanternTree, midLayer } from './edge';

const S = ramp('sky');
const B = ramp('blue');
const P = ramp('purple');
const GO = ramp('gold');
const G = ramp('grass');

/** Island and gap lengths in ground pixels (8 px per metre); the texture is 2560 px and wraps. */
const ISLAND = [300, 520] as const;
/** Narrow gaps: at the closest zoom a wide one reads as a dark slanted hole. */
const GAP = [18, 32] as const;

function beyondGround(): Canvas {
  const top = 14;
  const cv = ground({
    w: 2560,
    h: 160,
    top,
    seed: 97,
    // A thick bright crust of pale crystal, then light violet star soil that deepens slowly.
    surface: { outline: B[2], light: WHITE, base: S[3], shadow: S[2] },
    depth: 20,
    fringe: [WHITE, S[3]],
    soil: [
      { y: 0, col: P[3], speck: P[2] },
      { y: 34, col: P[2], speck: P[3], amp: 5 },
      { y: 80, col: B[2], speck: P[2], amp: 6 },
      { y: 124, col: B[1], amp: 5 },
    ],
    top_decor: [...grassDecor(S)],
    decorCount: 30,
    buried: [],
    ownSoil: true,
    soilDetail: (cv) => {
      // Sparse twinkles: single bright pixels, a few plus-shaped.
      const r = rng(98);
      for (let k = 0; k < 220; k++) {
        const x = Math.floor(r() * cv.w);
        const y = 40 + Math.floor(r() * 110);
        const col = r() < 0.6 ? WHITE : r() < 0.5 ? CREAM : GO[3];
        cv.set(x, y, col);
        if (r() < 0.12) {
          cv.set(x - 1, y, S[3]);
          cv.set(x + 1, y, S[3]);
          cv.set(x, y - 1, S[3]);
          cv.set(x, y + 1, S[3]);
        }
      }
    },
  });
  // Gaps between the islands: the sky shows above the walking line, the starry dark below it,
  // and a dotted bridge of starlight keeps the line. Each island narrows toward its underside.
  const deep = c('blue', 1);
  const r = rng(99);
  const gaps: [number, number][] = [];
  let x = 0;
  while (x < cv.w) {
    const land = Math.round(ISLAND[0] + r() * (ISLAND[1] - ISLAND[0]));
    const gap = Math.round(GAP[0] + r() * (GAP[1] - GAP[0]));
    if (x + land + gap > cv.w - ISLAND[0]) {
      // The last gap ends the texture, so the wrap meets an island's start.
      gaps.push([cv.w - gap, cv.w]);
      break;
    }
    gaps.push([x + land, x + land + gap]);
    x += land + gap;
  }
  // Each gap is a V-shaped crevice: open at the walking line, closing CREVICE rows down, so the soil below runs on
  // and no dark column shows. Its rim is outlined in the crust's dark blue.
  const CREVICE = 36;
  for (const [g0, g1] of gaps) {
    const gc = (g0 + g1) / 2;
    const gh = (g1 - g0) / 2;
    for (let y = 0; y < top + CREVICE; y++) {
      const half = y < top ? gh : gh * (1 - (y - top) / CREVICE);
      if (half <= 0) break;
      for (let xx = Math.floor(gc - half - 1); xx <= Math.ceil(gc + half); xx++) {
        const px = ((xx % cv.w) + cv.w) % cv.w;
        const d = Math.abs(xx + 0.5 - gc);
        if (y < top) {
          if (d < half) cv.set(px, y, -1);
          continue;
        }
        if (d > half + 1) continue;
        const rim = d > half - 1;
        const h = (Math.imul(px * 131 + y * 7, 2654435761) >>> 0) / 4294967296;
        const bridge = y === top && d < half && px % 3 !== 0;
        cv.set(px, y, bridge ? S[3] : rim ? B[2] : h < 0.02 ? WHITE : deep);
      }
    }
  }
  return cv;
}

/** Lantern trees on the islands, about each 230 m, as the mid plane's landmarks. */
function lanterns(): number[] {
  const out: number[] = [];
  for (let m = 2950; m < 4800; m += 230) out.push(m);
  return out;
}

export function beyond(): ZoneArt {
  return {
    id: 'beyond',
    drama: 1,
    shadow: G[1],
    ...skyFields(beyondSky(), 'planet'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: beyondGround(), topEdge: 14 },
    props: [{ name: 'lantern-tree', frames: lanternTree(), at: lanterns(), parallax: 1, baseline: 2 }],
  };
}
