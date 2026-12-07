/**
 * More creature rides: the sand worm, the puffball, the yeti, and the crystal
 * golem of creatures.ts, now carrying the knight, seen from the side and
 * facing right. Same conventions as creatureRides.ts: the knight is not drawn
 * here; the game draws him on top in his riding pose, his centre at the sheet
 * point `seat` (ride frame 0) and `seats` (per animation and frame). The
 * ground is the row `feet`. The game enlarges the sheets 4x.
 *
 * Design (pixel-drawing skill, section 1), for all four:
 * - What: the same creature as its creature sheet (same palette, face, and
 *   proportions), each with one clearly different way to move:
 *   the worm burrows (a mound of sand racing along, its head and back just
 *   out), the puffball floats like a balloon, the yeti belly-slides like a
 *   sled, the golem strides with huge slow steps.
 * - Mood: startled at the mount, gleeful while it carries him, a big effort
 *   at the toss.
 * - Box: worm 56 x 52, puffball 52 x 60, yeti 60 x 46, golem 52 x 60, with
 *   headroom for the pop-ups, leaps, and the rider's seat.
 * - Colours: those of the creature sheet, plus smoke for dust and snow and
 *   earth for sand.
 * - Read test at 1x: "a worm tunnelling", "a floating mushroom balloon", "a
 *   yeti sliding on its belly", "a rock giant walking".
 * Method: unlike creatureRides.ts, the frames are drawn facing right
 * directly (no mirror), so the light pass stays upper left. Eyes keep their
 * glint upper left; brows and mouths are typed for the right facing.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';
import type { Ramp } from './style';

/** The game puts the rider's centre this many px above the top of the creature's back (as creatureRides.ts). */
const SEAT_ABOVE = 8;

type Box = { W: number; H: number; G: number };
type Frame = { img: Img; seat: [number, number] };
type Sets = { name: string; frames: Frame[]; holds: number[] }[];
type Pt = readonly [number, number];

function lay(b: Box): (name: string, ramp: Ramp, z: number, band?: number, noOutline?: boolean) => Layer {
  return (name, ramp, z, band = 1, noOutline = false) => new Layer(name, b.W, b.H, ramp, z, band, noOutline);
}

/** The top row of a mask at column x, or -1. */
function topAt(l: Layer, x: number): number {
  for (let y = 0; y < l.h; y++) if (l.has(x, y)) return y;
  return -1;
}

function seatOn(l: Layer, x: number, lift = 0): [number, number] {
  const sx = Math.round(x);
  return [sx, topAt(l, sx) - SEAT_ABOVE - lift];
}

/** A bent tube through the points, its radius going from r0 to r1. */
function tube(l: Layer, pts: readonly Pt[], r0: number, r1: number): Layer {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i] ?? [0, 0];
    const b = pts[i + 1] ?? [0, 0];
    const r = r0 + ((r1 - r0) * (i + 0.5)) / Math.max(1, pts.length - 1);
    l.capsule(a[0], a[1], b[0], b[1], r);
  }
  return l;
}

function clip(l: Layer, inside: Layer): Layer {
  for (let i = 0; i < l.mask.length; i++) if (inside.mask[i] !== 1) l.mask[i] = 0;
  return l;
}

/** Soft puffs (dust, snow, spore jets): no dark outline, only the light and shade bands. */
function puffs(l: Layer, list: readonly (readonly [number, number, number, number])[]): Layer {
  for (const [x, y, rx, ry] of list) l.ellipse(x, y, rx, ry);
  return l;
}

/** Eyes as they look facing right: K pupil, W glint (upper left), o the lid line in the creature's outline tone. */
type Eye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze' | 'fierce';
const EYES: Record<Eye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['...o', '.oo.', 'oo..', '.oo.', '...o'],
  fierce: ['..oo', 'ooo.', 'KWKK', 'KKKK', '.KK.'],
};

function eyePatch(eye: Eye, x: number, y: number, key: Readonly<Record<string, Tone>>): Patch {
  const rows = EYES[eye];
  const big = (rows[0]?.length ?? 4) === 5;
  return { x: x - (big ? 1 : 0), y: y - (big ? 1 : 0), rows, key };
}

const SPARKLE = ['.W.', 'WWW', '.W.'];

// ------------------------------------------------------------ sand worm ----

/**
 * The worm burrows: a long mound of sand races along, the pink back breaking
 * the surface where the knight sits and the head poking out in front, sand
 * spraying behind. Act: it ducks and bursts straight up out of the ground.
 * Toss: its body whips back and then forward and flings him.
 */
const WORM: Box = { W: 56, H: 52, G: 47 };
const WK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['pig', 0], r: ['red', 1], e: ['earth', 0] };
type WormMouth = 'none' | 'smile' | 'grin' | 'o';
const WORM_MOUTHS: Record<WormMouth, readonly string[]> = {
  none: [],
  smile: ['o....o', '.oooo.'],
  grin: ['oooooo', 'orrrro', '.oooo.'],
  o: ['.oo.', 'oKKo', '.oo.'],
};

function wormFace(ps: Patch[], hx: number, hy: number, eye: Eye, mouth: WormMouth): void {
  ps.push(eyePatch(eye, hx - 4, hy - 4, WK), eyePatch(eye, hx + 2, hy - 4, WK));
  const m = WORM_MOUTHS[mouth];
  if (m.length > 0) ps.push({ x: hx - 2 + (m[0]?.length === 4 ? 1 : 0), y: hy + 1, rows: m, key: WK });
}

/** Sand grains thrown up behind the mound, by phase 0-4. */
const SAND: Record<number, readonly (readonly [number, number, number, number])[]> = {
  0: [],
  1: [
    [7, -5, 1.8, 1.7],
    [12, -8, 1.7, 1.6],
  ],
  2: [
    [5, -8, 2, 1.8],
    [10, -12, 1.7, 1.6],
    [13, -5, 1.7, 1.6],
  ],
  3: [
    [3, -11, 1.8, 1.7],
    [8, -15, 1.7, 1.6],
    [11, -8, 2, 1.8],
  ],
  4: [
    [2, -15, 1.7, 1.6],
    [7, -11, 2, 1.8],
    [12, -6, 1.8, 1.7],
    [9, -18, 1.6, 1.6],
  ],
};

type Burrow = { hb?: number; hx?: number; hy?: number; eye: Eye; mouth: WormMouth; spray?: number; ripple?: number };

/** The soil may go this many rows under the ground row `feet`: the game sinks the sheet's bottom into the terrain there. */
const SOIL_BELOW = 3;

/** Clears a soil layer below the hidden margin, so no flat bottom edge ever shows above the ground. */
function soilClip(l: Layer, G: number): Layer {
  for (let i = 0; i < l.mask.length; i++) if (Math.floor(i / l.w) > G + SOIL_BELOW) l.mask[i] = 0;
  return l;
}

/** Soil specks on a mound: a few dark and light grains. */
function soilSpecks(ps: Patch[], xs: readonly number[], y: number): void {
  for (const [i, x] of xs.entries()) ps.push({ x, y: y - (i % 2), rows: [i % 3 === 0 ? 'E.' : 'e'], key: { ...WK, E: ['earth', 1] } });
}

/**
 * The worm in the ground: a soft travelling hump of soil whose base is the
 * ground row, the pink back breaking out of its top where he sits, the head
 * and neck arcing out of its front, clods of soil spraying behind.
 */
function wormBurrow(o: Burrow): Frame {
  const b = WORM;
  const L = lay(b);
  const G = b.G;
  const hb = o.hb ?? 0;
  const hx = 45 + (o.hx ?? 0);
  const hy = G - 11 + (o.hy ?? 0);
  const rp = o.ripple ?? 0;
  // The back: a fat pink hump breaking out of the mound's top.
  const back = L('back', 'pig', 3, 2).ellipse(24, G - 5 + hb, 10, 6.5);
  const rings = clip(L('rings', 'purple', 3.2, 0, true), back);
  for (const x of [18, 23 + rp, 29]) rings.capsule(x, G - 16, x + 1, G, 0.6);
  clip(rings, back);
  // The neck arcs up out of the mound's front into the head.
  const neck = tube(L('neck', 'pig', 3.4, 2), [
    [35, G + 1],
    [39, G - 4],
    [hx - 2, hy + 2],
  ], 4.6, 4.2);
  soilClip(neck, G);
  const head = L('head', 'pig', 3.6, 2).ellipse(hx, hy, 7.5, 6.8);
  // The mound: a soft hump of soil, its base under the ground row; a bow wave at the neck, a low furrow behind.
  const mound = L('mound', 'earth', 4, 2);
  mound.ellipse(26, G + 4, 21, 8);
  mound.ellipse(24, G + 3, 12, 9);
  mound.ellipse(38, G + 3, 6, 6.5);
  mound.ellipse(9, G + 3, 8, 4.5);
  soilClip(mound, G);
  // Clods of soil thrown up behind.
  const clods = L('clods', 'earth', 5, 1);
  for (const [x, y, rx, ry] of SAND[o.spray ?? 0] ?? []) clods.ellipse(x, G + y, rx, ry);
  const ph = o.spray ?? 0;
  // A soft cloud of dust off the furrow.
  const dust = L('dust', 'smoke', 0.5, 1, true);
  if (ph > 0) {
    dust.ellipse(6 - ph, G - 2 - ph * 0.5, 3 + ph * 0.5, 2.2 + ph * 0.3);
    dust.ellipse(12 - ph * 0.5, G - 1, 2.6, 1.8);
  }
  const ps: Patch[] = [];
  wormFace(ps, hx, hy, o.eye, o.mouth);
  soilSpecks(ps, [12, 17, 30, 34, 41, 7], G - 2);
  const img = compose({ w: b.W, h: b.H, layers: [dust, back, rings, neck, head, mound, clods], patches: ps });
  return { img, seat: seatOn(back, 24) };
}

type Pop = { pts: readonly Pt[]; eye: Eye; mouth: WormMouth; spray?: number; lift?: number };

/** The worm out of the ground: a pink column (bent along `pts`, the last point the head) bursting from a hole in a heap of soil. */
function wormPop(o: Pop): Frame {
  const b = WORM;
  const L = lay(b);
  const G = b.G;
  const head = o.pts[o.pts.length - 1] ?? [30, 20];
  const [hx, hy] = head;
  // The heap: its back half behind the worm, the dark hole, then its front rim over the worm's root.
  const heapBack = soilClip(L('heapBack', 'earth', 1, 2).ellipse(30, G + 3, 14, 8.5), G);
  const hole = L('hole', 'bomb', 1.5, 0, true).ellipse(30, G - 4, 7.5, 2.2);
  const body = L('worm', 'pig', 2, 2);
  tube(body, o.pts, 5.5, 4.8);
  body.ellipse(hx, hy, 7.5, 7);
  soilClip(body, G);
  const rings = L('rings', 'purple', 2.5, 0, true);
  for (let y = hy + 10; y < G - 5; y += 5) rings.capsule(0, y, b.W, y, 0.6);
  clip(rings, body);
  const rim = soilClip(L('rim', 'earth', 4, 2).ellipse(30, G + 4, 16, 7), G);
  const layers = [heapBack, hole, body, rings, rim];
  const k = o.spray ?? 0;
  if (k > 0) {
    // Soil bursting out of the hole: clods flying up and out on both sides.
    const sp = L('clods', 'earth', 1.2, 1);
    sp.ellipse(17 - k * 0.6, G - 5 - k, 2.3, 2.1);
    sp.ellipse(43 + k * 0.6, G - 6 - k, 2.3, 2.1);
    sp.ellipse(21 - k * 0.3, G - 10 - k * 1.4, 1.9, 1.8);
    sp.ellipse(39 + k * 0.3, G - 11 - k * 1.3, 1.9, 1.8);
    if (k >= 6) sp.ellipse(12 - k * 0.4, G - 3 - k * 0.6, 1.8, 1.7).ellipse(48 + k * 0.4, G - 4 - k * 0.6, 1.8, 1.7);
    layers.push(sp);
  }
  const ps: Patch[] = [];
  wormFace(ps, hx, hy, o.eye, o.mouth);
  soilSpecks(ps, [18, 23, 37, 42], G - 1);
  const img = compose({ w: b.W, h: b.H, layers, patches: ps });
  return { img, seat: seatOn(body, hx, o.lift ?? 0) };
}

function wormSets(): Sets {
  const B = wormBurrow;
  const G = WORM.G;
  const hbs = [0, -1, 0, 1];
  const hys = [1, 0, -1, 0];
  return [
    {
      name: 'mount',
      frames: [
        // He lands on its back: the back squashed down, the head pops up, eyes wide.
        B({ hb: 2, hy: -3, eye: 'wide', mouth: 'o' }),
        // It ducks its head and sets off: a fierce look, the first sand.
        B({ hb: 0, hy: 1, hx: 1, eye: 'fierce', mouth: 'smile', spray: 1 }),
      ],
      holds: [8, 10],
    },
    {
      // The burrow: the back and the head bob out of step, the rings roll, the sand sprays behind.
      name: 'ride',
      frames: [0, 1, 2, 3].map((i) =>
        B({ hb: hbs[i] ?? 0, hy: hys[i] ?? 0, ripple: i % 2, eye: i === 3 ? 'happy' : 'open', mouth: i === 3 ? 'grin' : 'smile', spray: i + 1 })
      ),
      holds: [5, 5, 5, 5],
    },
    {
      name: 'act',
      frames: [
        // It ducks under: the back sinks, only the squeezed eyes show.
        B({ hb: 3, hy: 4, eye: 'squeeze', mouth: 'none' }),
        // The pop-up: straight out of the ground, three times as tall, sand flying.
        wormPop({
          pts: [
            [30, G - 2],
            [31, G - 14],
            [32, G - 30],
          ],
          eye: 'happy',
          mouth: 'grin',
          spray: 7,
        }),
      ],
      holds: [6, 14],
    },
    {
      name: 'toss',
      frames: [
        // The wind-up: out and bent far back.
        wormPop({
          pts: [
            [30, G - 2],
            [28, G - 12],
            [23, G - 21],
            [18, G - 25],
          ],
          eye: 'squeeze',
          mouth: 'grin',
          spray: 3,
        }),
        // The whip: straight up, stretched tall.
        wormPop({
          pts: [
            [30, G - 2],
            [31, G - 16],
            [33, G - 33],
          ],
          eye: 'shut',
          mouth: 'o',
          spray: 6,
          lift: 2,
        }),
        // Flung: the body cracks forward like a whip.
        wormPop({
          pts: [
            [30, G - 2],
            [35, G - 12],
            [41, G - 18],
            [47, G - 20],
          ],
          eye: 'shut',
          mouth: 'grin',
          spray: 9,
        }),
      ],
      holds: [7, 3, 14],
    },
  ];
}

// ------------------------------------------------------------- puffball ----

/**
 * The puffball floats like a balloon: up off the ground, slowly bobbing,
 * the little feet dangling a beat late, spores drifting from it. Act: it
 * squeezes and a big spore jet puffs out behind and pushes it forward.
 * Toss: it squashes flat and bursts tall in a ring of puffs.
 */
const PUFF: Box = { W: 52, H: 60, G: 57 };
const PBK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['stone', 0], p: ['pig', 2], v: ['purple', 2] };
type PuffMouth = 'smile' | 'o' | 'grin';
const PUFF_MOUTHS: Record<PuffMouth, readonly string[]> = { smile: ['o..o', '.oo.'], o: ['.oo.', 'oKKo', '.oo.'], grin: ['oooo', 'oKKo', '.oo.'] };

type Float = {
  /** Body bottom above the ground (px). */
  lift: number;
  bob?: number;
  squash?: number;
  dx?: number;
  /** The feet swing (px, back negative). */
  sway?: number;
  eye: Eye;
  mouth: PuffMouth;
  spores?: readonly (readonly [number, number, 'p' | 'v'])[];
  /** Puffs relative to the body centre, drawn behind it. */
  cloud?: readonly (readonly [number, number, number, number])[];
};

function puffRide(o: Float): Frame {
  const b = PUFF;
  const L = lay(b);
  const G = b.G;
  const sq = o.squash ?? 0;
  const rx = 12 - sq * 2;
  const ry = 12 + sq * 2.5;
  const cx = 26 + (o.dx ?? 0);
  const cy = Math.round(G - 2 - o.lift - ry + (o.bob ?? 0));
  const sw = o.sway ?? 0;
  const feet = L('feet', 'smoke', 1, 1);
  if (o.lift <= 3) {
    feet.ellipse(cx - 5, G - 1.5, 3, 1.6);
    feet.ellipse(cx + 5, G - 1.5, 3, 1.6);
  } else {
    feet.ellipse(cx - 5 + sw, cy + ry + 1.5, 2.6, 2);
    feet.ellipse(cx + 5 + sw, cy + ry + 2, 2.6, 2);
  }
  const body = L('body', 'smoke', 2, 2).ellipse(cx, cy + 1, rx, ry);
  const spots = L('spots', 'purple', 2.5, 0, true);
  spots.ellipse(cx - 6, cy - 5, 2.4, 2);
  spots.ellipse(cx - 10, cy + 3, 1.8, 2);
  spots.ellipse(cx + 7, cy - 7, 1.6, 1.4);
  clip(spots, body);
  const cap = L('cap', 'purple', 3, 1).ellipse(cx, cy - ry + 2, 5, 2.6);
  const cloud = puffs(L('cloud', 'smoke', 1.5, 1, true), (o.cloud ?? []).map(([x, y, a, c]) => [cx + x, cy + y, a, c] as const));
  const ps: Patch[] = [];
  ps.push(eyePatch(o.eye, cx - 3, cy - 1, PBK), eyePatch(o.eye, cx + 4, cy - 1, PBK));
  if (o.eye !== 'wide') ps.push({ x: cx - 5, y: cy + 4, rows: ['pp.........pp'], key: PBK });
  ps.push({ x: cx + 1, y: cy + 5, rows: PUFF_MOUTHS[o.mouth], key: PBK });
  for (const [x, y, c] of o.spores ?? []) ps.push({ x, y, rows: [c + c, c + c], key: PBK });
  // Its shadow shrinks as it rises.
  const img = compose({ w: b.W, h: b.H, layers: [cloud, feet, body, spots, cap], patches: ps, shadow: { cx, y: G, rx: Math.max(5, 11 - o.lift * 0.4) } });
  return { img, seat: seatOn(cap, cx) };
}

function puffSets(): Sets {
  const P = puffRide;
  const bobs = [0, -1, -2, -1];
  const sways = [0, -1, 0, 1];
  /** Spores drifting down and back from it. */
  const drift = (i: number): (readonly [number, number, 'p' | 'v'])[] => [
    [10 - i, 24 + 2 * i, 'p'],
    [6 - i, 34 + 2 * i, 'v'],
    [13 - i, 41 + i, 'p'],
    [3, 18 + 3 * i, 'v'],
  ];
  return [
    {
      name: 'mount',
      frames: [
        // He lands on it: squashed flat on the ground, eyes wide.
        P({ lift: 0, bob: 0, squash: -1, eye: 'wide', mouth: 'o' }),
        // It bounces up off the ground, delighted, the feet dangling.
        P({ lift: 9, squash: 0.4, sway: -1, eye: 'happy', mouth: 'smile', spores: [[14, 48, 'p'], [36, 50, 'v']] }),
      ],
      holds: [8, 10],
    },
    {
      // The float: a slow bob, the feet swinging a beat late, spores drifting behind.
      name: 'ride',
      frames: [0, 1, 2, 3].map((i) => P({ lift: 15, bob: bobs[i] ?? 0, sway: sways[i] ?? 0, eye: i === 2 ? 'shut' : 'happy', mouth: 'smile', spores: drift(i) })),
      holds: [10, 8, 10, 8],
    },
    {
      name: 'act',
      frames: [
        // The squeeze: it squashes and holds its breath.
        P({ lift: 15, bob: 1, squash: -0.8, eye: 'squeeze', mouth: 'smile', spores: drift(0) }),
        // PFOOF: a big spore jet out behind pushes it forward and up.
        P({
          lift: 16,
          dx: 3,
          squash: 0.3,
          sway: -2,
          eye: 'shut',
          mouth: 'grin',
          cloud: [
            [-14, 5, 6, 5],
            [-21, 7, 5, 4.2],
            [-26, 9, 3.6, 3.2],
          ],
          spores: [
            [4, 30, 'v'],
            [8, 40, 'p'],
            [12, 26, 'p'],
          ],
        }),
      ],
      holds: [6, 12],
    },
    {
      name: 'toss',
      frames: [
        P({ lift: 15, bob: 2, squash: -1, eye: 'squeeze', mouth: 'smile' }),
        // The burst: tall, puffs bursting out all round.
        P({
          lift: 15,
          squash: 1,
          eye: 'shut',
          mouth: 'grin',
          cloud: [
            [-14, 9, 6.5, 5],
            [14, 9, 6.5, 5],
            [0, 15, 8, 4.5],
            [-17, -3, 4.5, 4],
            [17, -3, 4.5, 4],
          ],
        }),
        // The puffs drift out bigger; it settles, pleased.
        P({
          lift: 14,
          squash: 0.3,
          sway: 1,
          eye: 'happy',
          mouth: 'grin',
          cloud: [
            [-19, 7, 5.5, 4.5],
            [19, 7, 5.5, 4.5],
            [-8, 18, 5, 3.6],
            [8, 18, 5, 3.6],
            [-21, -7, 3.6, 3.2],
            [21, -7, 3.6, 3.2],
          ],
          spores: [
            [3, 20, 'p'],
            [46, 22, 'v'],
            [8, 46, 'v'],
            [42, 48, 'p'],
          ],
        }),
      ],
      holds: [7, 3, 14],
    },
  ];
}

// ----------------------------------------------------------------- yeti ----

/**
 * The yeti belly-slides like a sled: flat on its tummy, head up, arms out
 * in front, feet up behind, snow spraying from its tail. Act: it plants its
 * arms ahead and shoves itself on. Toss: it pops up on its feet, swings him
 * over its head, and bowls him forward.
 */
const YETI: Box = { W: 60, H: 46, G: 41 };
const YK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['plume', 0], r: ['red', 2], b: ['sky', 0] };
type YetiMouth = 'grin' | 'tongue' | 'o' | 'smile';
/** Mouths typed facing right: the buck tooth at the front. */
const YETI_MOUTHS: Record<YetiMouth, readonly string[]> = {
  grin: ['KKKKKKKK', 'KrrK.WWK', '.KrrKWK.', '..KKKK..'],
  tongue: ['.KKKKKKK', '..KrrWK.', '...rrK..', '...rr...'],
  o: ['.KKKK.', 'KKrrKK', 'KKrrKK', '.KKKK.'],
  smile: ['K......K', '.KKKKWK.'],
};

/** The yeti's head and face, its centre at (hx, hy). Returns the layers (head, face) and pushes the face patches. */
function yetiHead(L: ReturnType<typeof lay>, ps: Patch[], hx: number, hy: number, eye: Eye, mouth: YetiMouth): Layer[] {
  const head = L('head', 'plume', 5, 2).ellipse(hx, hy, 9.5, 8.5);
  head.ellipse(hx + 2, hy - 8, 3, 2.5);
  head.ellipse(hx - 4, hy - 8.5, 3, 2.5);
  const face = L('face', 'sky', 6, 1).ellipse(hx + 3, hy + 1, 6, 5.5);
  // Goofy: the front eye bigger than the back one, bushy brows, a huge mouth with one buck tooth.
  const big: Eye = eye === 'open' ? 'wide' : eye;
  ps.push(eyePatch(big, hx + 4, hy - 3, YK));
  ps.push(eyePatch(eye, hx - 2, hy - 2, YK));
  if (eye !== 'shut' && eye !== 'happy') ps.push({ x: hx - 3, y: hy - 6, rows: ['.....bbbb', 'bbb.b....'], key: YK });
  const m = YETI_MOUTHS[mouth];
  ps.push({ x: hx - 1 + (m[0]?.length === 6 ? 1 : 0), y: hy + 3, rows: m, key: YK });
  return [head, face];
}

/** Snow thrown up behind, by phase 0-4 (x, y above the ground). */
const SNOW: Record<number, readonly (readonly [number, number, number, number])[]> = {
  0: [],
  1: [
    [7, -3, 3.6, 2.8],
    [3, -6, 2.4, 2.2],
  ],
  2: [
    [5, -5, 4.4, 3.4],
    [10, -2, 3, 2.2],
    [2, -10, 2.4, 2.2],
  ],
  3: [
    [4, -8, 4, 3.4],
    [8, -3, 3.8, 2.8],
    [2, -13, 2.6, 2.4],
  ],
  4: [
    [3, -11, 3.4, 3],
    [6, -5, 4.4, 3.6],
    [11, -2, 3, 2.2],
  ],
};

type Slide = { bob?: number; dx?: number; hy?: number; arms: 'forward' | 'plant' | 'back'; kick?: number; eye: Eye; mouth: YetiMouth; spray?: number };

function yetiSlide(o: Slide): Frame {
  const b = YETI;
  const L = lay(b);
  const G = b.G;
  const by = o.bob ?? 0;
  const dx = o.dx ?? 0;
  const bx = 28 + dx;
  const body = L('body', 'plume', 2, 2).ellipse(bx, G - 7 + by, 15, 7);
  // Shaggy fur: bumps on the rump and the shoulders.
  body.ellipse(bx - 13, G - 6 + by, 3, 3);
  body.ellipse(bx + 9, G - 11 + by, 3, 2.5);
  const hx = 46 + dx;
  const hy = G - 13 + by + (o.hy ?? 0);
  const ps: Patch[] = [];
  const [head, face] = yetiHead(L, ps, hx, hy, o.eye, o.mouth);
  // Feet up behind, soles to the sky, kicking in turn.
  const k = o.kick ?? 0;
  const feet = L('feet', 'sky', 2.5, 1);
  feet.ellipse(bx - 15, G - 9 + by - k, 2.3, 3.3);
  feet.ellipse(bx - 11, G - 12 + by - (1 - k), 2.3, 3.3);
  const armF = L('armF', 'plume', 7, 1);
  const armB = L('armB', 'plume', 1.5, 1);
  const handF = L('handF', 'sky', 7.1, 1);
  const handB = L('handB', 'sky', 1.6, 1);
  let pf: Pt;
  let pb: Pt;
  switch (o.arms) {
    case 'plant':
      pf = [hx + 11, G - 2];
      pb = [hx + 9, G - 3];
      break;
    case 'back':
      pf = [bx - 9, G - 3 + by];
      pb = [bx - 6, G - 6 + by];
      break;
    default:
      pf = [hx + 11, G - 3 + by];
      pb = [hx + 10, G - 6 + by];
  }
  armF.capsule(hx - 8, G - 4 + by, pf[0], pf[1], 2.6);
  armB.capsule(hx - 6, G - 7 + by, pb[0], pb[1], 2.6);
  handF.ellipse(pf[0], pf[1], 2.6, 2.2);
  handB.ellipse(pb[0], pb[1], 2.6, 2.2);
  const snow = puffs(
    L('snow', 'smoke', 0.5, 1, true),
    (SNOW[o.spray ?? 0] ?? []).map(([x, y, rx, ry]) => [x + dx, G + y, rx, ry] as const)
  );
  const layers = [snow, armB, handB, body, feet, head, face, armF, handF].filter((l): l is NonNullable<typeof l> => l !== undefined);
  const img = compose({ w: b.W, h: b.H, layers, patches: ps, shadow: { cx: bx + 2, y: G, rx: 17 } });
  return { img, seat: seatOn(body, bx - 1) };
}

type Stand = { bx: number; arms: 'wind' | 'throw'; eye: Eye; mouth: YetiMouth; seat: Pt };

/** The yeti up on its feet (the toss), drawn as its creature sheet but facing right. */
function yetiStand(o: Stand): Frame {
  const b = YETI;
  const L = lay(b);
  const G = b.G;
  const bx = o.bx;
  const feet = L('feet', 'sky', 1, 1);
  feet.ellipse(bx - 6, G - 2, 4.5, 2.2);
  feet.ellipse(bx + 6, G - 2, 4.5, 2.2);
  const body = L('body', 'plume', 2, 2).ellipse(bx, G - 14, 12, 11);
  body.ellipse(bx - 11, G - 11, 2.5, 2.5);
  body.ellipse(bx + 11, G - 11, 2.5, 2.5);
  const ps: Patch[] = [];
  const throwing = o.arms === 'throw';
  const hx = bx + (throwing ? 7 : 4);
  const hy = G - 29 + (throwing ? 3 : 0);
  const [head, face] = yetiHead(L, ps, hx, hy, o.eye, o.mouth);
  // Front arm and back arm: up behind the head (the wind-up) or swung through low and forward (the bowl).
  const p1: Pt = throwing ? [bx + 19, G - 16] : [bx - 12, G - 34];
  const p2: Pt = throwing ? [bx + 15, G - 12] : [bx - 16, G - 28];
  const arm1 = L('arm1', 'plume', throwing ? 7 : 4, 1).capsule(bx + 6, G - 20, p1[0], p1[1], 3);
  const arm2 = L('arm2', 'plume', 1.5, 1).capsule(bx - 7, G - 20, p2[0], p2[1], 3);
  const hand1 = L('hand1', 'sky', throwing ? 7.1 : 4.1, 1).ellipse(p1[0], p1[1], 2.6, 2.4);
  const hand2 = L('hand2', 'sky', 1.6, 1).ellipse(p2[0], p2[1], 2.6, 2.4);
  const layers = [arm2, hand2, feet, body, head, face, arm1, hand1].filter((l): l is NonNullable<typeof l> => l !== undefined);
  const img = compose({ w: b.W, h: b.H, layers, patches: ps, shadow: { cx: bx, y: G, rx: 12 } });
  return { img, seat: [Math.round(o.seat[0]), Math.round(o.seat[1])] };
}

function yetiSets(): Sets {
  const S = yetiSlide;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on its back: flattened, arms and feet splayed, mouth open.
        S({ bob: 1, hy: -2, arms: 'plant', kick: 1, eye: 'open', mouth: 'o' }),
        // It throws itself flat and grins: here we go.
        S({ bob: 0, arms: 'forward', eye: 'happy', mouth: 'grin', spray: 1 }),
      ],
      holds: [8, 10],
    },
    {
      // The belly-slide: smooth, the head and arms bobbing a little, the feet paddling, snow spraying.
      name: 'ride',
      frames: [0, 1, 2, 3].map((i) =>
        S({ bob: i === 2 ? 1 : 0, hy: i === 1 ? -1 : 0, arms: 'forward', kick: i % 2, eye: 'open', mouth: i === 3 ? 'tongue' : 'grin', spray: i + 1 })
      ),
      holds: [5, 5, 5, 5],
    },
    {
      name: 'act',
      frames: [
        // It plants both hands far ahead on the snow.
        S({ bob: -1, dx: -2, hy: -1, arms: 'plant', kick: 1, eye: 'squeeze', mouth: 'tongue', spray: 1 }),
        // The shove: arms swept back past its sides, the body surges on, a big spray.
        S({ bob: 0, dx: 2, arms: 'back', kick: 0, eye: 'happy', mouth: 'grin', spray: 4 }),
      ],
      holds: [6, 12],
    },
    {
      name: 'toss',
      frames: [
        // It rears up on its arms, head high.
        S({ bob: -2, hy: -3, arms: 'plant', kick: 1, eye: 'squeeze', mouth: 'tongue', spray: 2 }),
        // It pops up on its feet with him swung over its head.
        yetiStand({ bx: 28, arms: 'wind', eye: 'open', mouth: 'o', seat: [16, 2] }),
        // And bowls him forward, low and fast.
        yetiStand({ bx: 26, arms: 'throw', eye: 'happy', mouth: 'grin', seat: [53, YETI.G - 23] }),
      ],
      holds: [7, 4, 14],
    },
  ];
}

// ---------------------------------------------------------------- golem ----

/**
 * The crystal golem strides: huge slow steps on its tiny legs, the whole
 * body dipping at each footfall, its stubby arm swinging, its crystals
 * glinting in turn. The knight rides on its mossy crown. Act: a crouch and
 * a stomp leap that cracks the ground. Toss: a wound-up uppercut that
 * punches him off its head.
 */
const GOLEM: Box = { W: 52, H: 60, G: 55 };
const GOK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  c: ['sky', 3],
  C: ['sky', 1],
  o: ['iron', 1],
  O: ['iron', 0],
  m: ['stone', 1],
  p: ['purple', 1],
  v: ['purple', 3],
  g: ['leaf', 2],
  G: ['leaf', 3],
};
type GolemEye = 'glow' | 'wide' | 'shut' | 'happy';
type GolemMouth = 'flat' | 'grin' | 'o';
const GOLEM_EYES: Record<GolemEye, readonly string[]> = {
  glow: ['.KKK....KKK.', 'KWccK..KWccK', 'KcCcK..KcCcK', '.KKK....KKK.'],
  wide: ['.KKKK....KKKK.', 'KWWccK..KWWccK', 'KWcccK..KWcccK', 'KccCcK..KccCcK', '.KKKK....KKKK.'],
  shut: ['............', '............', 'KKKKK..KKKKK', '............'],
  happy: ['.ooo....ooo.', 'o...o..o...o', '............', '............'],
};
/** Mouths typed facing right: the crooked smile turns up at the front. */
const GOLEM_MOUTHS: Record<GolemMouth, readonly string[]> = {
  flat: ['......K', 'KKKKKK.'],
  grin: ['KKKKKKK', 'KKWWKWK', '.KKKKK.'],
  o: ['.KKK.', 'K...K', '.KKK.'],
};

type Stride = {
  bob?: number;
  lean?: number;
  /** Foot offsets from rest: [dx, lift] for the back leg and the front leg. */
  feet: readonly [Pt, Pt];
  /** The front fist (absolute), and the back fist. */
  fist: Pt;
  fistB?: Pt;
  eye: GolemEye;
  mouth: GolemMouth;
  /** A sparkle on crystal 1 or 2. */
  glint?: number;
  /** The leap: a crack in the ground, chunks, and dust. */
  crack?: boolean;
  /** A dust puff at the front foot's footfall. */
  thud?: boolean;
  /** The punch: a smear from this point to the fist. */
  smear?: Pt;
  /** The seat: on the crown (default), lifted, or on the fist. */
  seat?: 'crown' | 'fist';
  lift?: number;
};

function golem(o: Stride): Frame {
  const b = GOLEM;
  const L = lay(b);
  const G = b.G;
  const by = o.bob ?? 0;
  const lean = o.lean ?? 0;
  const bx = 23 + lean;
  const hipB: Pt = [bx - 5, G - 9 + by];
  const hipF: Pt = [bx + 4, G - 9 + by];
  const footB: Pt = [bx - 5 + o.feet[0][0], G - 2 - o.feet[0][1]];
  const footF: Pt = [bx + 5 + o.feet[1][0], G - 2 - o.feet[1][1]];
  const legB = L('legB', 'iron', 1, 1).capsule(hipB[0], hipB[1], footB[0], footB[1], 3);
  const shoeB = L('shoeB', 'iron', 1.2, 1).ellipse(footB[0] + 1, footB[1], 4, 2);
  const legF = L('legF', 'iron', 3, 1).capsule(hipF[0], hipF[1], footF[0], footF[1], 3);
  const boot = L('boot', 'stone', 3.5, 1).ellipse(footF[0] + 1, footF[1], 5, 2);
  const body = L('body', 'iron', 2, 2).ellipse(bx, G - 16 + by, 14, 10);
  const chest = clip(L('chest', 'stone', 2.2, 2).ellipse(bx + 1, G - 18 + by, 9, 6), body);
  const shoulders = L('shoulders', 'stone', 2.4, 2);
  shoulders.ellipse(bx - 12, G - 22 + by, 5.5, 5);
  shoulders.ellipse(bx + 12, G - 22 + by, 5, 5);
  const mossS = L('mossS', 'leaf', 2.5, 1);
  for (let y = 0; y < b.H; y++) for (let x = 0; x < bx; x++) if (shoulders.has(x, y) && y <= G - 25 + by) mossS.set(x, y);
  const fb = o.fistB ?? [bx - 15, G - 12 + by];
  const armB = L('armB', 'iron', 0.8, 1).capsule(bx - 12, G - 21 + by, fb[0], fb[1], 2.4);
  const fistB = L('fistB', 'stone', 0.9, 1).ellipse(fb[0], fb[1], 3, 3);
  const armF = L('armF', 'iron', 4.8, 1).capsule(bx + 13, G - 20 + by, o.fist[0], o.fist[1], 2.6);
  if (o.smear !== undefined) armF.capsule(o.smear[0], o.smear[1], o.fist[0], o.fist[1], 3);
  const fist = L('fist', 'stone', 4.9, 1).ellipse(o.fist[0], o.fist[1], 3.6, 3.3);
  const hx = bx + 5 + Math.round(lean * 0.5);
  const hy = G - 30 + by;
  const head = L('head', 'stone', 5, 2).roundRect(hx - 11, hy - 8, 22, 17, 5);
  const moss = L('moss', 'leaf', 5.5, 1);
  for (let y = 0; y < b.H; y++) for (let x = 0; x < b.W; x++) if (head.has(x, y) && y <= hy - 6) moss.set(x, y);
  moss.ellipse(hx - 7, hy - 8, 3, 1.6);
  moss.ellipse(hx, hy - 8.5, 3.6, 1.6);
  moss.ellipse(hx + 6, hy - 8, 3.2, 1.6);
  // Crystals: a spire at the back of the crown (the knight sits in front of it) and a cluster on the back shoulder.
  const cry = L('crystals', 'purple', 6, 1);
  cry.poly([
    [hx - 11, hy - 6],
    [hx - 8, hy - 15],
    [hx - 5, hy - 6],
  ]);
  cry.poly([
    [bx - 9, G - 25 + by],
    [bx - 13, G - 36 + by],
    [bx - 17, G - 25 + by],
  ]);
  cry.poly([
    [bx - 16, G - 24 + by],
    [bx - 19, G - 31 + by],
    [bx - 21, G - 23 + by],
  ]);
  const layers = [armB, fistB, legB, shoeB, body, chest, legF, boot, shoulders, mossS, head, moss, cry, armF, fist];
  if (o.crack === true) {
    const rocks = L('rocks', 'stone', 7, 1);
    rocks.ellipse(bx - 13, G - 7, 1.8, 1.7);
    rocks.ellipse(bx + 15, G - 9, 2, 1.8);
    rocks.ellipse(bx + 9, G - 4, 1.7, 1.6);
    layers.push(rocks);
    layers.push(puffs(L('dust', 'smoke', 0.5, 1, true), [
      [bx - 10, G - 2, 4, 2.4],
      [bx + 11, G - 2, 4, 2.4],
    ]));
  }
  if (o.thud === true) layers.push(puffs(L('dust', 'smoke', 0.5, 1, true), [[footF[0] + 7, G - 2, 2.6, 1.8], [footF[0] - 5, G - 2, 2.2, 1.6]]));
  const ps: Patch[] = [];
  // Moss drips over the brow and bright tufts; glints on the crystals.
  ps.push({ x: hx - 6, y: hy - 5, rows: ['...g.......g...g'], key: GOK });
  ps.push({ x: hx - 3, y: hy - 8, rows: ['G...G....G'], key: GOK });
  ps.push({ x: hx - 9, y: hy - 12, rows: ['v', 'v'], key: GOK });
  ps.push({ x: bx - 14, y: G - 32 + by, rows: ['v', 'v'], key: GOK });
  if (o.glint === 1) ps.push({ x: bx - 14, y: G - 38 + by, rows: SPARKLE, key: GOK });
  if (o.glint === 2) ps.push({ x: hx - 9, y: hy - 17, rows: SPARKLE, key: GOK });
  // The heavy brow, the back one raised (crooked and friendly).
  const wide = o.eye === 'wide';
  const browY = hy - 4 - (wide ? 1 : 0);
  if (o.eye !== 'happy') {
    ps.push({ x: hx + 5, y: browY, rows: ['ooooo'], key: GOK });
    ps.push({ x: hx - 4, y: browY - 1, rows: ['.ooooo', 'o.....'], key: GOK });
  }
  ps.push({ x: hx - 2 - (wide ? 1 : 0), y: hy - 3 - (wide ? 1 : 0), rows: GOLEM_EYES[o.eye], key: GOK });
  ps.push({ x: hx + 2, y: hy + 1, rows: ['m.', 'mm'], key: GOK });
  ps.push({ x: hx - 1 + (o.mouth === 'o' ? 2 : 0), y: hy + 4, rows: GOLEM_MOUTHS[o.mouth], key: GOK });
  if (!wide) ps.push({ x: hx - 9, y: hy + 3, rows: ['v................vv'], key: GOK });
  // A crystal vein across the dark rock.
  ps.push({ x: bx - 9, y: G - 15 + by, rows: ['p...', 'pv..', '..p.', '...p'], key: GOK });
  if (o.crack === true) ps.push({ x: bx - 7, y: G - 1, rows: ['OO.O..O.OO...O.O', '..O.OO.O..OOO.O.'], key: GOK });
  const img = compose({ w: b.W, h: b.H, layers, patches: ps, shadow: { cx: bx + 1, y: G, rx: o.crack === true ? 9 : 12 } });
  const seat: [number, number] = o.seat === 'fist' ? [Math.round(o.fist[0]), Math.round(o.fist[1] - 3.3 - SEAT_ABOVE)] : seatOn(moss, hx, o.lift ?? 0);
  return { img, seat };
}

function golemSets(): Sets {
  const G = GOLEM.G;
  const bx = 23;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on its crown: it sinks under him, eyes wide.
        golem({ bob: 2, feet: [[-3, 0], [3, 0]], fist: [bx + 16, G - 12], eye: 'wide', mouth: 'o' }),
        // It straightens up with a crooked grin and lifts its first step.
        golem({ bob: -1, feet: [[-3, 0], [2, 3]], fist: [bx + 15, G - 15], eye: 'glow', mouth: 'grin', glint: 1 }),
      ],
      holds: [8, 10],
    },
    {
      // The stride: a long low footfall, a high passing pose, the other footfall, passing; the arm swings against the legs.
      name: 'ride',
      frames: [
        golem({ bob: 1, feet: [[-7, 0], [7, 0]], fist: [bx + 10, G - 13], fistB: [bx - 10, G - 12], eye: 'glow', mouth: 'grin', glint: 1, thud: true }),
        golem({ bob: -1, feet: [[0, 4], [0, 0]], fist: [bx + 15, G - 13], eye: 'glow', mouth: 'grin' }),
        golem({ bob: 1, feet: [[7, 0], [-7, 0]], fist: [bx + 19, G - 15], fistB: [bx - 19, G - 12], eye: 'glow', mouth: 'grin', glint: 2 }),
        golem({ bob: -1, feet: [[0, 0], [0, 4]], fist: [bx + 15, G - 13], eye: 'glow', mouth: 'grin' }),
      ],
      holds: [9, 7, 9, 7],
    },
    {
      name: 'act',
      frames: [
        // The crouch: knees wide, fists low, eyes shut tight.
        golem({ bob: 4, feet: [[-7, 0], [7, 0]], fist: [bx + 17, G - 6], fistB: [bx - 18, G - 6], eye: 'shut', mouth: 'flat' }),
        // The stomp leap: up in the air, legs tucked, fists high, the ground cracked below.
        golem({ bob: -8, feet: [[-2, 9], [3, 10]], fist: [bx + 19, G - 40], fistB: [bx - 19, G - 38], eye: 'wide', mouth: 'grin', crack: true, glint: 2 }),
      ],
      holds: [7, 12],
    },
    {
      name: 'toss',
      frames: [
        // The wind-up: it leans back, the fist drawn back low behind it.
        golem({ lean: -2, bob: 1, feet: [[-5, 0], [6, 0]], fist: [bx - 6, G - 8], eye: 'glow', mouth: 'flat' }),
        // The uppercut: the fist swings up past its face (a smear), he hops.
        golem({ lean: 1, feet: [[-5, 0], [6, 0]], fist: [bx + 22, G - 28], smear: [bx + 18, G - 10], eye: 'shut', mouth: 'grin', lift: 2 }),
        // The punch lands: the fist high over the crown sends him flying.
        golem({ lean: 2, bob: -1, feet: [[-6, 0], [5, 0]], fist: [bx + 16, G - 46], eye: 'happy', mouth: 'grin', glint: 1, seat: 'fist' }),
      ],
      holds: [8, 3, 14],
    },
  ];
}

// --------------------------------------------------------------- sheets ----

export type CreatureRideSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

function sheet(name: string, b: Box, sets: Sets): CreatureRideSheet {
  const ride = sets.find((s) => s.name === 'ride');
  const seat = ride?.frames[0]?.seat ?? [0, 0];
  const seats: Record<string, [number, number][]> = {};
  for (const s of sets) seats[s.name] = s.frames.map((f) => f.seat);
  return {
    name,
    sets: sets.map((s) => ({ name: s.name, frames: s.frames.map((f) => f.img), holds: s.holds })),
    points: { seat, seats, feet: b.G, size: [b.W, b.H] },
  };
}

/** The four ride sheets: ride-worm, ride-puffball, ride-yeti, ride-golem. Points as creatureRides.ts: `seat`, `seats`, `feet`, `size`. */
export function creatureRideSheetsB(): CreatureRideSheet[] {
  return [sheet('ride-worm', WORM, wormSets()), sheet('ride-puffball', PUFF, puffSets()), sheet('ride-yeti', YETI, yetiSets()), sheet('ride-golem', GOLEM, golemSets())];
}
