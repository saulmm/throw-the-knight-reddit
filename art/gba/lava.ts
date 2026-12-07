/**
 * The lava lake (sim LAVA): a small pool sunk into the ground that burns the
 * knight and throws him high.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: a cross-section of a small bowl in the ground, full of glowing
 *   lava, with a dark rock lining and a few round rocks on each lip. The
 *   exaggerated feature is the hot, bright surface and one fat bubble that
 *   swells and pops.
 * - Mood: no face (it is ground, not a creature); calm, slow, simmering.
 * - Box: lava L px wide (20 to 64, one set per width), sprite L + 10 by 18.
 *   Rows 0-7 over the ground (bubble, droplets, rim rocks from row 4);
 *   row GROUND (8) is the ground surface and the lava's top; rows 8-15 the
 *   bowl, lining 2 px.
 * - Colours: fire ramp (4) for the lava, storm and stone ramps and ink for the rock;
 *   ink white for the frost caps on the Frost Ridge. 11 at most.
 * - Read test at 1x: "a pool of lava".
 */
import { Img, hex } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import { GBA } from './style';
import type { FrameSet } from './sheet';

/** Row of the ground surface in each pool frame: the game puts this row on the terrain. */
export const LAVA_GROUND = 8;
/** Lava widths drawn (px at 8 px per metre): the game picks the nearest for a pool's width. */
export const LAVA_WIDTHS = [20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64] as const;
/** Rim px on each side of the lava. */
export const LAVA_RIM = 5;
const H = 18;
const G = LAVA_GROUND;

const C = {
  ink: hex(GBA.ink[1]),
  rock0: hex(GBA.stone[0]),
  rock1: hex(GBA.stone[1]),
  rock2: hex(GBA.stone[2]),
  snow: hex(GBA.ink[2]),
  snowShade: hex(GBA.sky[3]),
  l0: hex(GBA.fire[0]),
  l1: hex(GBA.fire[1]),
  l2: hex(GBA.fire[2]),
  l3: hex(GBA.fire[3]),
};

const KEY: Readonly<Record<string, Tone>> = {
  R: ['fire', 0],
  f: ['fire', 1],
  o: ['fire', 2],
  y: ['fire', 3],
  W: ['ink', 2],
};

type Look = 'stone' | 'frost';

/** Bubble stages, typed by hand: bottom row sits on the surface row - 1. */
const BUBBLE: readonly (readonly string[])[] = [
  [],
  ['.RR.', 'RyoR'],
  ['.RRR.', 'RyooR', 'RoooR'],
  ['..RRR..', '.RWyoR.', 'RyyoooR', 'RoooooR'],
];
/** The pop: droplets thrown up, two frames. */
const POP: readonly (readonly string[])[] = [
  ['o.....o', '.......', '..y.y..', '.R...R.'],
  ['y.......y', '.........', '.........', '....o....', '.........'],
];

/**
 * One pool frame. `flow` shifts the surface crest (slow flow); `bubble`
 * places a bubble stage at `bx` (share of L) or a pop stage when negative.
 */
function poolFrame(L: number, look: Look, flow: number, bubble: { at: number; stage: number } | null, pop: { at: number; stage: number } | null): Img {
  const W = L + 2 * LAVA_RIM;
  const img = new Img(W, H);
  const cx = W / 2;
  // The bowl: an outer half ellipse (ink outline), the rock lining, and the lava inside.
  const inBowl = (x: number, y: number, rx: number, ry: number): boolean => {
    if (y < G) return false;
    const dx = (x + 0.5 - cx) / rx;
    const dy = (y + 0.5 - G) / ry;
    return dx * dx + dy * dy <= 1;
  };
  const RX = L / 2 + 2.5;
  const RY = 8.6;
  for (let y = G; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inBowl(x, y, RX, RY)) continue;
      const outer = !inBowl(x, y + 1, RX, RY) || !inBowl(x - 1, y, RX, RY) || !inBowl(x + 1, y, RX, RY);
      img.set(x, y, outer ? C.ink : C.rock0);
    }
  // A few lighter stones in the lining, fixed, so it reads as rock and not a stroke.
  for (let y = G; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inBowl(x, y, RX - 0.9, RY - 0.9) || inBowl(x, y, RX - 1.9, RY - 1.9)) continue;
      if ((x * 7 + y * 3) % 9 === 0) img.set(x, y, C.rock1);
    }
  const LX = L / 2 + 0.2;
  const LY = 6.4;
  for (let y = G; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inBowl(x, y, LX, LY)) continue;
      const edge = !inBowl(x, y + 1, LX, LY) || !inBowl(x - 1, y, LX, LY) || !inBowl(x + 1, y, LX, LY);
      const depth = y - G;
      // Hot and bright near the top, deeper red below; light from the upper left warms the left side.
      const left = x < cx - L * 0.15;
      let c = depth <= 2 ? C.l2 : depth <= 3 ? (left ? C.l2 : C.l1) : C.l1;
      if (edge) c = C.l0;
      img.set(x, y, c);
    }
  // The surface: a pale crest that flows slowly to the right, broken into short runs; darker crust marks just under it.
  const x0 = Math.ceil(cx - LX);
  const x1 = Math.floor(cx + LX);
  for (let x = x0 + 1; x < x1 - 1; x++) {
    const k = (((x - x0 - flow) % 9) + 9) % 9;
    img.set(x, G, k < 5 ? C.l3 : C.l2);
    const m = (((x - x0 + flow) % 11) + 11) % 11;
    if (m === 0 || m === 1) img.set(x, G + 2, C.l1);
  }
  img.set(x0, G, C.l2);
  img.set(x1, G, C.l2);
  const patches: Patch[] = [];
  if (bubble !== null && bubble.stage > 0) {
    const rows = BUBBLE[bubble.stage] ?? [];
    const bw = rows[0]?.length ?? 0;
    patches.push({ x: Math.round(x0 + bubble.at * L - bw / 2), y: G - rows.length, rows, key: KEY });
  }
  if (pop !== null) {
    const rows = POP[pop.stage] ?? [];
    const bw = rows[0]?.length ?? 0;
    patches.push({ x: Math.round(x0 + pop.at * L - bw / 2), y: G - rows.length - (pop.stage === 0 ? 0 : 2), rows, key: KEY });
  }
  for (const p of patches) applyRows(img, p);
  // The lip rocks, over everything: two round stones on the left lip, one big and one small on the right.
  img.blit(rocks(look, false), 0, 0);
  img.blit(rocks(look, true), W - 9, 0);
  return img;
}

function applyRows(img: Img, p: Patch): void {
  p.rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx] ?? '.';
      if (ch === '.') continue;
      const t = p.key[ch];
      if (t === undefined) continue;
      img.set(p.x + rx, p.y + ry, hex(GBA[t[0]][t[1]] ?? '#ff00ff'));
    }
  });
}

/** The lip stones, typed by hand (one boulder and a pebble each side); row 0 is the top row given in LIPS. */
const LIPS = {
  left: {
    top: G - 4,
    rows: ['..KKKK...', '.KllmmK..', 'KllmmmmK.', 'KlmmmmdKK', 'KmmmmddfK', '.KmddddfK', '..KKKKKK.'],
    frost: ['..KKKK...', '.KWWWWK..', 'KWWssWWK.', 'KlmmmmdKK', 'KmmmmddfK', '.KmddddfK', '..KKKKKK.'],
  },
  right: {
    top: G - 5,
    rows: ['...KKKK..', '..KllmmK.', '.KllmmmmK', 'KKlmmmmdK', 'KflmmmmdK', 'KfmmmmddK', '.KKmdddK.', '...KKKK..'],
    frost: ['...KKKK..', '..KWWWWK.', '.KWWsWWWK', 'KKlsmmsdK', 'KflmmmmdK', 'KfmmmmddK', '.KKmdddK.', '...KKKK..'],
  },
} as const;

const LIP_KEY: Readonly<Record<string, Tone>> = {
  K: ['storm', 0],
  d: ['storm', 1],
  m: ['storm', 2],
  l: ['storm', 3],
  f: ['fire', 1],
  W: ['ink', 2],
  s: ['sky', 3],
};

/** The stones on one lip, 9 x 18 (the pool frame's height); the face towards the lava catches its glow. */
function rocks(look: Look, right: boolean): Img {
  const lip = right ? LIPS.right : LIPS.left;
  const img = new Img(9, H);
  applyRows(img, { x: 0, y: lip.top, rows: look === 'frost' ? lip.frost : lip.rows, key: LIP_KEY });
  return img;
}

/**
 * The splash when he hits the lava: a burst column with droplets, 24 x 32,
 * its bottom row on the lava surface. Built with the fire ramp's outline and
 * light passes; frames rise, peak, break into droplets, and fall.
 */
function splashFrame(stage: number): Img {
  const w = 24;
  const h = 32;
  const base = h - 1;
  const cx = w / 2;
  const col = new Layer('col', w, h, 'fire', 2, 1);
  const drops = new Layer('drops', w, h, 'fire', 3, 1);
  const patches: Patch[] = [];
  if (stage === 0) {
    // Crown: a wide low splash with two horns.
    col.ellipse(cx, base, 9, 4.5).capsule(cx - 6, base - 2, cx - 8, base - 6, 1.4).capsule(cx + 6, base - 2, cx + 8, base - 7, 1.4);
    drops.ellipse(cx, base - 8, 1.8, 1.8);
  } else if (stage === 1) {
    // The fountain: a crown, a thin column, and a round head on top.
    col.ellipse(cx, base, 7, 3).capsule(cx, base - 2, cx + 0.5, base - 15, 2.1).ellipse(cx + 0.5, base - 17, 4.4, 3.8);
    drops.ellipse(cx - 7, base - 9, 1.7, 1.7).ellipse(cx + 7, base - 7, 1.7, 1.7);
  } else if (stage === 2) {
    // The head breaks off into blobs, the column sinks.
    col.ellipse(cx, base, 5, 2.5).capsule(cx, base - 1, cx, base - 7, 1.8);
    drops.ellipse(cx + 0.5, base - 22, 3.3, 3).ellipse(cx - 6, base - 17, 1.8, 1.8).ellipse(cx + 7, base - 15, 1.8, 1.8).ellipse(cx - 9, base - 8, 1.8, 1.8);
  } else if (stage === 3) {
    col.ellipse(cx, base, 4, 2);
    drops.ellipse(cx - 2, base - 24, 2.3, 2.1).ellipse(cx + 4, base - 26, 1.8, 1.8).ellipse(cx - 9, base - 11, 1.8, 1.8).ellipse(cx + 9, base - 9, 1.8, 1.8);
  } else {
    drops.ellipse(cx - 4, base - 18, 1.7, 1.7).ellipse(cx + 5, base - 20, 1.8, 1.8).ellipse(cx + 10, base - 3, 1.8, 1.8);
  }
  // A white-hot core in the column.
  if (stage === 1) patches.push({ x: Math.round(cx) - 2, y: base - 19, rows: ['yW', 'Wy'], key: KEY });
  if (stage === 2) patches.push({ x: Math.round(cx) - 1, y: base - 24, rows: ['W'], key: KEY });
  return compose({ w, h, layers: [col, drops], patches });
}

/**
 * Sheets: `lava` with one idle loop per width and look (`stone-<L>`,
 * `frost-<L>`), and the `splash`. The idle loop simmers: the crest flows a
 * pixel a frame, a bubble swells for three frames, pops in two, then a small
 * bump rises and settles on the other side. Holds are long: calm motion.
 */
export function lavaAnims(): FrameSet[] {
  const out: FrameSet[] = [];
  for (const look of ['stone', 'frost'] as const)
    for (const L of LAVA_WIDTHS) {
      const a = 0.32;
      const b = 0.72;
      out.push({
        name: `${look}-${L}`,
        frames: [
          poolFrame(L, look, 0, null, null),
          poolFrame(L, look, 1, { at: a, stage: 1 }, null),
          poolFrame(L, look, 2, { at: a, stage: 2 }, null),
          poolFrame(L, look, 3, { at: a, stage: 3 }, null),
          poolFrame(L, look, 4, null, { at: a, stage: 0 }),
          poolFrame(L, look, 5, null, { at: a, stage: 1 }),
          poolFrame(L, look, 6, null, null),
          poolFrame(L, look, 7, { at: b, stage: 1 }, null),
          poolFrame(L, look, 8, null, null),
        ],
        holds: [16, 12, 12, 14, 5, 7, 16, 14, 14],
      });
    }
  out.push({ name: 'splash', frames: [0, 1, 2, 3, 4].map(splashFrame), holds: [3, 4, 5, 6, 6] });
  return out;
}
