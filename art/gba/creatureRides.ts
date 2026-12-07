/**
 * The creature rides: the goat, the cow, and the rooster of creatures.ts,
 * now carrying the knight, seen from the side and facing right. The knight
 * is not drawn here: the game draws him on top in his riding pose, his
 * centre at the sheet point `seat` (and `seats`, per animation and frame,
 * which follows the creature's back as it bobs, rears, and bucks).
 *
 * Design (pixel-drawing skill, section 1), for all three:
 * - What: the same creature as its creature sheet (same palette, head,
 *   face, and proportions), its body a little longer so a 24 px knight
 *   sits on a flat back.
 * - Mood: startled at the mount ("he jumped on me!"), gleeful while it
 *   runs, a big effort at the toss.
 * - Box: the creature sheet's box plus a margin: 8 rows of headroom for the
 *   jumps and the rider's seat, and room behind for dust and tail feathers.
 *   Goat 46 x 40, cow 50 x 40, rooster 42 x 46. The ground is the shadow row
 *   (point `feet`).
 * - Colours: those of the creature sheet, plus the smoke ramp for dust.
 * - Read test at 1x: "a goat charging", "a cow galloping", "a rooster
 *   flapping".
 * Method: each frame is built facing left with the creature sheet's own
 * coordinates (shifted by a margin), then the masks are mirrored before the
 * light pass, so the light stays upper left. Eyes are typed for the right
 * facing (glint upper left) and not mirrored.
 */
import { applyPatch, compose, Layer, type Patch, type Tone } from './draw';
import { hex, type Img } from '../image';
import type { FrameSet } from './sheet';
import { GBA, type Ramp } from './style';

/** The game puts the rider's centre this many px above the top of the creature's back (as DRAGON_SEAT). */
const SEAT_ABOVE = 8;

type P = Patch & { keep?: boolean };

/** A layer whose shape calls take the creature sheet's coordinates, shifted by the frame margin. */
class OL extends Layer {
  constructor(name: string, w: number, h: number, ramp: Ramp, z: number, band: number, noOutline: boolean, readonly ox: number, readonly oy: number) {
    super(name, w, h, ramp, z, band, noOutline);
  }
  override ellipse(cx: number, cy: number, rx: number, ry: number): this {
    return super.ellipse(cx + this.ox, cy + this.oy, rx, ry);
  }
  override roundRect(x0: number, y0: number, w: number, h: number, r: number): this {
    return super.roundRect(x0 + this.ox, y0 + this.oy, w, h, r);
  }
  override capsule(x0: number, y0: number, x1: number, y1: number, r: number): this {
    return super.capsule(x0 + this.ox, y0 + this.oy, x1 + this.ox, y1 + this.oy, r);
  }
  override poly(points: readonly (readonly [number, number])[]): this {
    return super.poly(points.map(([x, y]) => [x + this.ox, y + this.oy] as const));
  }
}

type Box = { W: number; H: number; ox: number; oy: number };

function mk(b: Box): (name: string, ramp: Ramp, z: number, band?: number, noOutline?: boolean) => OL {
  return (name, ramp, z, band = 1, noOutline = false) => new OL(name, b.W, b.H, ramp, z, band, noOutline, b.ox, b.oy);
}

function mirror(l: Layer): Layer {
  const out = new Layer(l.name, l.w, l.h, l.ramp, l.z, l.band, l.noOutline);
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (l.has(x, y)) out.set(l.w - 1 - x, y);
  return out;
}

/** The top row of a mask at column x, or -1. */
function topAt(l: Layer, x: number): number {
  for (let y = 0; y < l.h; y++) if (l.has(x, y)) return y;
  return -1;
}

type Frame = { img: Img; seat: [number, number] };

/**
 * Composes a frame drawn facing left as facing right: masks mirrored before the light pass,
 * patches moved by the margin and mirrored (eyes keep their rows), the seat measured on `back`
 * at column `seatX` (the creature sheet's coordinates).
 */
function composeRight(b: Box, layers: Layer[], patches: P[], shadow: { cx: number; y: number; rx: number }, back: Layer, seatX: number): Frame {
  const ps: Patch[] = patches.map((p) => {
    const w = p.rows[0]?.length ?? 0;
    const x = p.x + b.ox;
    return { x: b.W - x - w, y: p.y + b.oy, rows: p.keep === true ? p.rows : p.rows.map((r) => [...r].reverse().join('')), key: p.key };
  });
  const img = compose({ w: b.W, h: b.H, layers: layers.map(mirror), patches: ps, shadow: { cx: b.W - (shadow.cx + b.ox), y: shadow.y + b.oy, rx: shadow.rx } });
  const sx = Math.round(seatX + b.ox);
  return { img, seat: [b.W - 1 - sx, topAt(back, sx) - SEAT_ABOVE] };
}

/** Dust kicked up behind (facing left: at larger x), by phase: 0 none, 1-4 a puff growing and drifting back. */
const DUST: Record<number, readonly (readonly [number, number, number])[]> = {
  0: [],
  1: [[33, 29, 1.6]],
  2: [
    [36, 28.5, 2.4],
    [32.5, 29.5, 1.3],
  ],
  3: [
    [39.5, 27.5, 2.8],
    [35.5, 29, 1.9],
  ],
  4: [
    [42.5, 26.5, 2],
    [38.5, 28, 2.6],
    [32.5, 29.5, 1.5],
  ],
};

function dust(L: ReturnType<typeof mk>, phase: number, dx = 0, dy = 0): Layer {
  // Soft puffs: no dark outline (they read as pebbles with one), only the light and shade bands.
  const d = L('dust', 'smoke', 0.5, 1, true);
  for (const [x, y, r] of DUST[phase] ?? []) d.ellipse(x + dx, y + dy - 0.5, r + 1.2, r + 0.6);
  return d;
}

/** Foot offsets (px from the resting foot) for the four legs: near front, far front, near rear, far rear. Forward is -x (facing left). */
type Legs = readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];
const STAND: Legs = [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];
/** A gallop: reach, gather in the air, front plant, rear push. Scaled per creature. */
function gallop(k: number): Legs[] {
  const s = (v: number): number => v * k;
  return [
    [
      [s(-3), -1],
      [s(-2), 0],
      [s(3), -1],
      [s(2), 0],
    ],
    [
      [s(1.5), -4],
      [s(2.5), -3.5],
      [s(-2), -4],
      [s(-1), -3.5],
    ],
    [
      [0, 0],
      [s(1), 0],
      [s(-1.5), -2.5],
      [s(-0.5), -2],
    ],
    [
      [s(2), -2.5],
      [s(1), -1.5],
      [s(1), 0],
      [s(2), 0],
    ],
  ];
}

/**
 * Per leg (near front, far front, near rear, far rear): [upper, lower] angles in degrees from straight down, forward
 * positive; optionally the leg length and the upper segment's share.
 */
type LegAngles = readonly (readonly [number, number] | readonly [number, number, number] | readonly [number, number, number, number])[];

/**
 * A leg in two segments from the hip, facing left (forward is -x): the knee and the hoof.
 * The hoof never goes below the ground row.
 */
function bentLeg(h: readonly [number, number], a1: number, a2: number, len: number, ground: number, dir = -1, upper = 0.5): [[number, number], [number, number]] {
  const r = Math.PI / 180;
  const k: [number, number] = [h[0] + dir * Math.sin(a1 * r) * len * upper, h[1] + Math.cos(a1 * r) * len * upper];
  const f: [number, number] = [k[0] + dir * Math.sin(a2 * r) * len * (1 - upper), Math.min(k[1] + Math.cos(a2 * r) * len * (1 - upper), ground)];
  return [k, f];
}

// ---------------------------------------------------------------- goat ----

const GOAT: Box = { W: 46, H: 40, ox: 4, oy: 8 };
const GOAT_SEAT_X = 24;

const GK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], e: ['earth', 0], b: ['earth', 1], n: ['skin', 1], p: ['skin', 2], s: ['stone', 0] };

type GEye = 'smug' | 'open' | 'wide' | 'shut' | 'happy' | 'fierce';
type GMouth = 'shut' | 'open' | 'grin';
/** Eyes as they look facing right (glint upper left, brow over the inner corner). */
const GOAT_EYES: Record<GEye, readonly string[]> = {
  smug: ['....', 'eeee', 'KWKK', 'KKKK', '.KK.'],
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'eeee', '....'],
  happy: ['....', '.ee.', 'e..e', '....', '....'],
  fierce: ['..ee', 'eee.', 'KWKK', 'KKKK', '.KK.'],
};
/** Mouths as drawn facing left (mirrored with the frame). */
const GOAT_MOUTHS: Record<GMouth, readonly string[]> = {
  shut: ['eee.', '....'],
  open: ['eeee', 'nnne', '.ee.'],
  grin: ['eeeee', '.nnne', '..ee.'],
};

type GoatRide = {
  /** Body offset (px, down positive). */
  bob?: number;
  /** The front of the body raised (negative) or lowered (positive), px. */
  tf?: number;
  hx?: number;
  hy?: number;
  head?: 'level' | 'down' | 'up';
  legs?: Legs;
  eye: GEye;
  mouth: GMouth;
  tail?: number;
  /** The ear: streaming back on the charge. */
  ear?: 'down' | 'back' | 'up';
  dust?: number;
  /** A one-pixel arch of the back (the jump). */
  arch?: boolean;
  /** Bent legs by angle (overrides `legs`): per leg [upper, lower] in degrees from straight down, forward positive. */
  la?: LegAngles;
};

function goatRide(o: GoatRide): Frame {
  const L = mk(GOAT);
  const by = o.bob ?? 0;
  const tf = o.tf ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by;
  const head = o.head ?? 'level';
  const lg = o.legs ?? STAND;
  const tail = o.tail ?? 0;
  // Hips and resting feet (creature sheet coordinates): near front, far front, near rear, far rear.
  const hips = [
    [21.5, 25 + by + tf],
    [18, 25 + by + tf],
    [26, 25 + by],
    [29.5, 25 + by],
  ] as const;
  const feet = [
    [21, 29],
    [17, 29],
    [26, 29],
    [29.5, 29],
  ] as const;
  // The far legs a tone darker (wood) than the near ones, so the four legs stay apart in the gallop.
  const legsB = L('legsB', o.la ? 'wood' : 'earth', 1, 1);
  const legsF = L('legsF', 'earth', 3, 1);
  const hooves = L('hooves', 'wood', 3.5, 0);
  for (let i = 0; i < 4; i++) {
    const h = hips[i] ?? [0, 0];
    const f = feet[i] ?? [0, 0];
    const near = i % 2 === 0;
    const r = near ? 1.9 : 1.7;
    if (o.la) {
      const spec = o.la[i] ?? [0, 0];
      const [a1, a2] = spec;
      // Bent legs hang from hips a little forward under the chest and back under the rump.
      const hp: [number, number] = [h[0] + [-1.5, -1, 0.5, 0.5][i]!, h[1]];
      const [k, ft] = bentLeg(hp, a1, a2, spec[2] ?? (i < 2 ? 7.5 : 8), 29, -1, spec[3] ?? 0.5);
      (near ? legsF : legsB).capsule(hp[0], hp[1], k[0], k[1], r).capsule(k[0], k[1], ft[0], ft[1], r * 0.85);
      hooves.roundRect(ft[0] - 1.6, ft[1] - 0.6, 3.2, 2, 0.8);
      continue;
    }
    const off = lg[i] ?? [0, 0];
    const fx = f[0] + off[0];
    const fy = Math.min(f[1] + off[1], 29);
    (near ? legsF : legsB).capsule(h[0], h[1], fx, fy, near ? 1.7 : 1.6);
    hooves.roundRect(fx - 1.8, fy - 0.3, 3.6, 2, 0.8);
  }
  // The body: the creature sheet's barrel, a little longer, its front end tilted by tf.
  const body = L('body', 'earth', 2, 2);
  body.ellipse(23.5, 21 + by + tf * 0.5, 9.5, 6);
  body.ellipse(28, 21.5 + by, 5.5, 5.5);
  body.ellipse(19.5, 21.5 + by + tf, 5, 5);
  if (o.arch === true) body.ellipse(24, 20 + by + tf * 0.5, 7, 5);
  const tailL = L('tail', 'earth', 1.5, 1).capsule(32, 18 + by, 34.5, 14 + by - tail, 1.4);
  const belly = L('belly', 'skin', 2.5, 0, true).ellipse(23.5, 25.5 + by + tf * 0.5, 6, 1.7);
  for (let i = 0; i < belly.mask.length; i++) if (body.mask[i] !== 1) belly.mask[i] = 0;
  const cx = 10 + hx;
  const cy = 13 + hy;
  const neck = L('neck', 'earth', 1.8, 1).capsule(cx + 4, cy + 3, 19.5, 18 + by + tf, 4);
  const headL = L('head', 'earth', 5, 2).ellipse(cx + 0.5, cy, 8.2, 7.6);
  const muzzle = L('muzzle', 'skin', 6, 1).ellipse(cx - 5, cy + 3.5, 3.8, 3.4);
  const ear = L('ear', 'earth', 4.5, 1);
  const earPose = o.ear ?? (head === 'up' ? 'up' : 'down');
  if (earPose === 'up') ear.capsule(cx + 6, cy - 1, cx + 10, cy + 2, 1.5);
  else if (earPose === 'back') ear.capsule(cx + 6, cy + 0, cx + 11, cy - 1, 1.5);
  else ear.capsule(cx + 6, cy + 1, cx + 10, cy + 4, 1.5);
  const beard = L('beard', 'plume', 6.5, 1).poly([
    [cx - 6.5, cy + 5],
    [cx - 0.5, cy + 5],
    [cx - 2.5, cy + 9],
    [cx - 4, cy + 11.5],
    [cx - 5.5, cy + 9],
  ]);
  const horn = L('horn', 'stone', 7, 1);
  if (head === 'down') {
    horn.capsule(cx + 3, cy - 5, cx - 2, cy - 9, 2.3);
    horn.capsule(cx - 2, cy - 9, cx - 7, cy - 7, 2);
    horn.capsule(cx - 7, cy - 7, cx - 8, cy - 3, 1.6);
  } else if (head === 'up') {
    horn.capsule(cx + 2, cy - 5, cx + 8, cy - 8, 2.3);
    horn.capsule(cx + 8, cy - 8, cx + 12, cy - 5, 2);
    horn.capsule(cx + 12, cy - 5, cx + 11, cy - 1, 1.6);
  } else {
    horn.capsule(cx + 1, cy - 5, cx + 4, cy - 10, 2.3);
    horn.capsule(cx + 4, cy - 10, cx + 9, cy - 10.5, 2);
    horn.capsule(cx + 9, cy - 10.5, cx + 11, cy - 6, 1.6);
  }
  const layers = [dust(L, o.dust ?? 0), neck, legsB, tailL, body, belly, legsF, hooves, ear, headL, beard, muzzle, horn];
  const eye = GOAT_EYES[o.eye];
  const ew = eye[0]?.length ?? 4;
  const patches: P[] = [{ x: cx - 3 - (ew === 5 ? 1 : 0), y: cy - 3 - (eye.length === 5 ? 1 : 0), rows: eye, key: GK, keep: true }];
  if (o.eye !== 'wide') patches.push({ x: cx + 1, y: cy + 2, rows: ['pp'], key: GK });
  patches.push({ x: cx - 8, y: cy + 1, rows: ['e'], key: GK });
  patches.push({ x: cx - 8, y: cy + 4, rows: GOAT_MOUTHS[o.mouth], key: GK });
  return composeRight(GOAT, layers, patches, { cx: 24, y: 31, rx: 10 }, body, GOAT_SEAT_X);
}

/** The goat's gallop, by leg angles: reach, gather, front plant, rear push. */
const GOAT_GALLOP: LegAngles[] = [
  [[58, 40], [44, 28], [-58, -45], [-42, -30]],
  [[85, -20, 7.5, 0.55], [60, -40, 7.5, 0.55], [40, -15], [25, -25]],
  [[15, 5], [40, 20], [30, -50], [10, -40]],
  [[-30, -20], [-10, -5], [8, 2], [-30, -22]],
];

function goatSets(): Sets {
  const G = goatRide;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on it: squashed, legs splayed, head up, eyes wide, mouth open.
        G({ bob: 2, hy: -3, head: 'level', legs: [[-2, 0], [-1, 0], [2, 0], [1, 0]], eye: 'wide', mouth: 'open', tail: 3, ear: 'up' }),
        // It springs back up and braces: a fierce look, ready to go.
        G({ bob: -1, hy: -2, hx: 1, head: 'level', legs: [[-1, 0], [0, 0], [1, 0], [0, 0]], eye: 'fierce', mouth: 'shut', tail: 2 }),
      ],
      holds: [8, 10],
    },
    {
      // The charge: head down, horns forward, a four-beat gallop with bent legs (far legs darker), dust behind.
      // Reach (all four stretched out), gather (folded under), front plant, rear push.
      name: 'ride',
      frames: GOAT_GALLOP.map((la, i) =>
        G({ bob: [-5, -6, -4, -3][i] ?? 0, tf: [0, -1, 1, 0][i] ?? 0, hx: -3, hy: [5, 4, 6, 6][i] ?? 5, head: 'down', la, eye: 'fierce', mouth: 'shut', tail: [3, 4, 2, 3][i] ?? 3, ear: 'back', dust: i + 1 })
      ),
      holds: [4, 5, 4, 4],
    },
    {
      // The jump: off the rear legs (front legs folded up, rear legs pushing), then high in the air with the
      // front legs tucked tight and the rear legs trailing straight back, the back arched, the head up.
      name: 'act',
      frames: [
        G({ bob: -5, tf: -3, hx: 1, hy: -3, la: [[100, -5, 8, 0.6], [85, -25, 8, 0.6], [-30, -25], [-18, -12]], eye: 'wide', mouth: 'open', tail: 3, ear: 'back', dust: 2 }),
        G({ bob: -9, tf: -2, hx: 2, hy: -3, la: [[110, 0, 8, 0.6], [95, -15, 8, 0.6], [-80, -95, 9], [-70, -85, 9]], eye: 'happy', mouth: 'grin', tail: 4, ear: 'back', arch: true }),
      ],
      holds: [5, 12],
    },
    {
      // The toss: head down (wind-up), the head swinging up (front legs off), flung up and back.
      name: 'toss',
      frames: [
        G({ bob: 1, tf: 1, hx: -1, hy: 6, head: 'down', legs: [[-1, 0], [0, 0], [1, 0], [1, 0]], eye: 'fierce', mouth: 'shut', tail: 3 }),
        G({ bob: 0, tf: -2, hx: 1, hy: -2, head: 'level', legs: [[-1, -2], [0, -1.5], [0, 0], [0, 0]], eye: 'shut', mouth: 'open', tail: 3, ear: 'up' }),
        G({ bob: -1, tf: -3, hx: 2, hy: -4, head: 'up', legs: [[-1, -4], [0, -3.5], [0, 0], [1, 0]], eye: 'shut', mouth: 'grin', tail: 2 }),
      ],
      holds: [7, 3, 14],
    },
  ];
}

// ----------------------------------------------------------------- cow ----

const COW: Box = { W: 50, H: 40, ox: 3, oy: 8 };
const COW_SEAT_X = 24;

const CK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['plume', 0], n: ['pig', 0], m: ['pig', 1], g: ['gold', 3] };

type CEye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze';
type CMouth = 'chewA' | 'moo' | 'smile';
const COW_EYES: Record<CEye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', 'oooo', '....', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['...o', '.oo.', 'oo..', '.oo.', '...o'],
};
const COW_MOUTHS: Record<CMouth, readonly string[]> = {
  chewA: ['.nn..', '..n..'],
  moo: ['.nnn.', 'nKKKn', 'nKmKn', '.nnn.'],
  smile: ['n...n', '.nnn.'],
};

type CowRide = {
  bob?: number;
  tf?: number;
  hx?: number;
  hy?: number;
  /** The rump raised (px). */
  buck?: number;
  /** The back legs kicked out behind (px). */
  kick?: number;
  legs?: Legs;
  eye: CEye;
  mouth: CMouth;
  /** Tail: -1 down, 0 out, 1 up, 2 streaming back. */
  tail?: number;
  /** Ears: -1 flopped down, 0 out, 1 up. */
  ears?: number;
  /** The bell swinging (px). */
  bell?: number;
  dust?: number;
};

function cowRide(o: CowRide): Frame {
  const L = mk(COW);
  const by = o.bob ?? 0;
  const tf = o.tf ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by;
  const buck = o.buck ?? 0;
  const kick = o.kick ?? 0;
  const tail = o.tail ?? 0;
  const lg = o.legs ?? STAND;
  const rb = by - buck;
  const hips = [
    [14, 24 + by + tf],
    [18, 24 + by + tf],
    [29, 23 + rb],
    [32, 23 + rb],
  ] as const;
  const feet = [
    [14, 29],
    [17, 29],
    [30 + kick * 0.8, 29 - buck - kick * 0.4],
    [33 + kick, 29 - buck - kick * 0.6],
  ] as const;
  const legsB = L('legsB', 'plume', 1, 1);
  const legsF = L('legsF', 'plume', 3, 1);
  const hooves = L('hooves', 'wood', 3.5, 0);
  for (let i = 0; i < 4; i++) {
    const h = hips[i] ?? [0, 0];
    const f = feet[i] ?? [0, 0];
    const off = lg[i] ?? [0, 0];
    const fx = f[0] + off[0];
    const fy = Math.min(f[1] + off[1], 29);
    (i % 2 === 0 ? legsF : legsB).capsule(h[0], h[1], fx, fy, i % 2 === 0 ? 1.9 : 1.8);
    hooves.roundRect(fx - 2, fy - 0.3, 4, 2, 0.8);
  }
  const body = L('body', 'plume', 2, 2);
  body.ellipse(20, 18 + by + tf, 8.5, 7);
  body.ellipse(28, 17.5 + by - buck * 0.7, 9, 7);
  body.capsule(20, 18 + by + tf, 28, 17.5 + by - buck * 0.7, 6.5);
  const spots = L('spots', 'storm', 2.2, 0, true);
  spots.ellipse(23, 15 + by - buck * 0.3 + tf * 0.5, 3.6, 2.8);
  spots.ellipse(31, 19 + by - buck * 0.7, 3, 3.4);
  spots.ellipse(17, 21 + by + tf, 2, 1.8);
  for (let i = 0; i < spots.mask.length; i++) if (body.mask[i] !== 1) spots.mask[i] = 0;
  const udder = L('udder', 'pig', 1.5, 1).ellipse(25, 24.5 + by - buck * 0.5, 2.8, 2);
  const tailL = L('tail', 'plume', 1.4, 1);
  const tx = 36.5;
  const ty = 14 + by - buck;
  const tip: readonly [number, number] = tail >= 2 ? [tx + 5, ty - 1] : tail > 0 ? [39, ty - 5] : tail < 0 ? [37.5, ty + 8] : [39.5, ty + 4];
  tailL.capsule(tx, ty, tip[0], tip[1], 0.9);
  const tuft = L('tuft', 'storm', 1.45, 1).ellipse(tip[0] + (tail >= 2 ? 1 : 0), tip[1] + (tail >= 2 ? 0 : tail > 0 ? -1 : 1), 1.6, 1.8);
  const cx = 9 + hx;
  const cy = 13 + hy;
  const headL = L('head', 'plume', 5, 2).ellipse(cx + 0.5, cy - 1, 7.5, 7);
  const headSpot = L('hspot', 'storm', 5.2, 0, true).ellipse(cx + 5, cy - 5, 3.2, 2.6);
  for (let i = 0; i < headSpot.mask.length; i++) if (headL.mask[i] !== 1) headSpot.mask[i] = 0;
  const muzzle = L('muzzle', 'pig', 6, 1).ellipse(cx - 2, cy + 4.5, 6.2, 4);
  const ears = L('ears', 'plume', 4.5, 1);
  const ea = o.ears ?? 0;
  if (ea > 0) ears.capsule(cx + 5, cy - 4, cx + 9, cy - 8, 1.4);
  else if (ea < 0) ears.capsule(cx + 5, cy - 2, cx + 9, cy + 2, 1.5);
  else ears.capsule(cx + 5, cy - 3, cx + 10, cy - 1, 1.5);
  const horns = L('horns', 'smoke', 4.8, 1);
  horns.capsule(cx - 1, cy - 7, cx - 3, cy - 10, 1.2);
  horns.capsule(cx + 3, cy - 7, cx + 4, cy - 10.5, 1.2);
  const bs = o.bell ?? 0;
  const collar = L('collar', 'red', 5.5, 0).capsule(cx + 3, cy + 5, cx + 7, cy + 7, 1);
  const bell = L('bell', 'gold', 6.5, 1).ellipse(cx + 5 + bs, cy + 9.5, 2, 2.1);
  const layers = [dust(L, o.dust ?? 0, 2, 0), legsB, udder, tailL, tuft, body, spots, legsF, hooves, ears, horns, headL, headSpot, collar, muzzle, bell];
  const eye = COW_EYES[o.eye];
  const ew = eye[0]?.length ?? 4;
  const patches: P[] = [{ x: cx - 3 - (ew === 5 ? 1 : 0), y: cy - 5 - (eye.length === 6 ? 1 : 0), rows: eye, key: CK, keep: true }];
  patches.push({ x: cx - 6, y: cy + 3, rows: ['n..n'], key: CK });
  patches.push({ x: cx - 4, y: cy + 6, rows: COW_MOUTHS[o.mouth], key: CK });
  patches.push({ x: cx + 4 + bs, y: cy + 8, rows: ['g'], key: CK });
  return composeRight(COW, layers, patches, { cx: 23, y: 31, rx: 12 }, body, COW_SEAT_X);
}

function cowSets(): Sets {
  const C = cowRide;
  const gal = gallop(1.2);
  const bobs = [1, -2, 0, 2];
  return [
    {
      name: 'mount',
      frames: [
        // Oof: she sags under him, legs splayed, eyes wide, a startled moo.
        C({ bob: 2, hy: -1, legs: [[-2, 0], [-1, 0], [2, 0], [1, 0]], eye: 'wide', mouth: 'moo', tail: 1, ears: 1 }),
        // Then she perks up, delighted to have a passenger.
        C({ bob: -1, hy: -2, eye: 'happy', mouth: 'smile', tail: 0, ears: 0, bell: 1 }),
      ],
      holds: [8, 10],
    },
    {
      // A heavy happy gallop: ears flopping, tail swinging, the bell swinging, dust behind.
      name: 'ride',
      frames: gal.map((legs, i) =>
        C({ bob: bobs[i] ?? 0, tf: i === 1 ? -1 : 0, hx: -1, hy: [1, 0, 2, 3][i] ?? 0, legs, eye: 'happy', mouth: 'smile', tail: [2, 1, -1, 0][i] ?? 0, ears: [-1, 1, 0, -1][i] ?? 0, bell: [1, 0, -1, 0][i] ?? 0, dust: i + 1 })
      ),
      holds: [5, 6, 5, 5],
    },
    {
      // A bounding leap: off the back legs, then flying with all four legs stretched out.
      name: 'act',
      frames: [
        C({ bob: -3, tf: -2, hy: -2, legs: [[2, -6], [2, -5], [3, 0], [4, 0]], eye: 'wide', mouth: 'moo', tail: 2, ears: 1, bell: 1, dust: 2 }),
        C({ bob: -7, hy: -2, legs: [[-4, -6], [-3, -6], [4, -7], [5, -7]], eye: 'happy', mouth: 'moo', tail: 2, ears: 1, bell: -1 }),
      ],
      holds: [5, 12],
    },
    {
      // The buck: the crouch, the rump up with the back legs kicking, then higher with a mighty MOO.
      name: 'toss',
      frames: [
        C({ bob: 2, hx: -1, hy: 2, eye: 'squeeze', mouth: 'smile', tail: 1, ears: 1 }),
        C({ bob: 0, hx: -1, hy: 3, buck: 5, kick: 3, eye: 'shut', mouth: 'moo', tail: 1, ears: 1, bell: -1 }),
        C({ bob: 0, hx: -1, hy: 4, buck: 8, kick: 5, eye: 'shut', mouth: 'moo', tail: 2, ears: -1, bell: -2 }),
      ],
      holds: [8, 3, 14],
    },
  ];
}

// ------------------------------------------------------------- rooster ----

const ROO: Box = { W: 42, H: 46, ox: 3, oy: 10 };
const ROO_SEAT_X = 19;

const RK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['gold', 0], r: ['red', 1], f: ['fire', 1], w: ['plume', 2] };

type REye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze' | 'fierce';
const ROO_EYES: Record<REye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['...o', '.oo.', 'oo..', '.oo.', '...o'],
  fierce: ['..oo', 'ooo.', 'KWKK', 'KKKK', '.KK.'],
};

/** A wing direction (facing left: back is +x, up is -y). */
type Wing = 'fold' | 'up' | 'out' | 'glide' | 'down' | 'high' | 'low' | 'back' | 'forward' | 'flare';
const WING_DIR: Record<Exclude<Wing, 'fold'>, readonly [number, number, number]> = {
  // dx, dy, length
  up: [0.35, -0.94, 15],
  out: [1, -0.35, 15],
  glide: [1, -0.08, 16],
  down: [0.45, 0.9, 14],
  high: [0.1, -1, 17],
  low: [0.2, 1, 15],
  back: [1, 0.15, 16],
  forward: [-0.75, -0.65, 15],
  flare: [0.7, -0.7, 11],
};

/** A feathered wing from the shoulder: a leaf with three scallops on the trailing edge. */
function wingShape(l: Layer, sx: number, sy: number, w: Exclude<Wing, 'fold'>): void {
  const [dx0, dy0, len] = WING_DIR[w];
  const m = Math.hypot(dx0, dy0);
  const dx = dx0 / m;
  const dy = dy0 / m;
  // Normal: the trailing side, turned so it points down or back.
  const nx = -dy;
  const ny = dx;
  const sgn = nx + ny >= 0 ? 1 : -1;
  const Pt = (a: number, o: number): [number, number] => [sx + a * dx + o * nx * sgn, sy + a * dy + o * ny * sgn];
  l.poly([Pt(0, -2.6), Pt(len * 0.5, -3), Pt(len, -1.6), Pt(len + 1.2, 0.6), Pt(len * 0.82, 2.6), Pt(len * 0.72, 1.6), Pt(len * 0.58, 3.8), Pt(len * 0.46, 2.6), Pt(len * 0.3, 4.4), Pt(0, 3.4)]);
}

type RooRide = {
  bob?: number;
  hx?: number;
  hy?: number;
  /** The comb lagging the head (px). */
  comb?: number;
  belly?: number;
  eye: REye;
  open?: boolean;
  tail?: number;
  wing: Wing;
  /** Legs tucked back (in the air) or standing. */
  tuck?: boolean;
  /** Feathers knocked loose: 0 none, 1-2 positions. */
  feathers?: number;
};

function roosterRide(o: RooRide): Frame {
  const L = mk(ROO);
  const by = o.bob ?? 0;
  const bl = o.belly ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by + (bl < 0 ? -1 : bl > 0 ? 1 : 0);
  const tail = o.tail ?? 0;
  const legs = L('legs', 'fire', 1, 1);
  if (o.tuck === true) {
    // Tucked back under the tail, toes curled.
    legs.capsule(13, 28 + by, 18, 32 + by, 1);
    legs.capsule(19, 28 + by, 23, 31 + by, 1);
    legs.capsule(17, 32.5 + by, 19.5, 33 + by, 0.8);
    legs.capsule(22, 31.5 + by, 24.5, 32 + by, 0.8);
  } else {
    legs.capsule(13, 29 + by, 12, 33.5, 1);
    legs.capsule(19, 29 + by, 19, 33.5, 1);
    legs.capsule(10, 34, 13, 34, 0.8);
    legs.capsule(17, 34, 20, 34, 0.8);
  }
  const tailL = L('tail', 'leaf', 1.5, 1);
  tailL.capsule(24, 20 + by, 29, 9 + by - tail, 2.2);
  tailL.capsule(25, 21 + by, 31, 14 + by - tail, 1.8);
  tailL.capsule(23, 19 + by, 25, 7 + by - tail, 1.6);
  const rx = 11.5 + bl * 1.5;
  const ry = 10 - bl * 1.2;
  const body = L('body', 'gold', 2, 2).ellipse(16.5, 30 - ry + by, rx, ry);
  // A flatter back where he sits.
  body.roundRect(13, 31 - 2 * ry + by, 12, 6, 3);
  const belly = L('belly', 'plume', 3, 2).ellipse(12.5 - bl * 0.5, 31 - ry * 0.85 + by, rx * 0.72, ry * 0.8);
  for (let i = 0; i < belly.mask.length; i++) if (body.mask[i] !== 1) belly.mask[i] = 0;
  // The wings: the far one behind the body (a beat ahead, a little higher), the near one in front.
  // The shoulder sits high on the back, so most of the wing clears the ball of the body.
  const sx = 20;
  const sy = 16 + by;
  const farW = L('farwing', 'fire', 1.2, 1);
  const nearW = L('wing', 'gold', 3.5, 1);
  if (o.wing === 'fold') {
    nearW.ellipse(20.5, 23 + by, 5, 3.6);
  } else {
    wingShape(farW, sx + 2.5, sy - 1.5, o.wing);
    wingShape(nearW, sx, sy, o.wing);
  }
  const cx = 10 + hx;
  const cy = 12 + hy;
  const cb = o.comb ?? 0;
  const head = L('head', 'gold', 5, 2).ellipse(cx, cy, 6.5, 6);
  const comb = L('comb', 'red', 4.5, 1);
  comb.ellipse(cx - 3, cy - 5.5 + cb * 0.5, 2, 2.2);
  comb.ellipse(cx, cy - 6.5 + cb, 2.2, 2.4);
  comb.ellipse(cx + 3, cy - 5.5 + cb, 2, 2.2);
  const wattle = L('wattle', 'red', 6, 1).ellipse(cx - 4, cy + 6 + cb * 0.5, 1.8, 2.4);
  const beak = L('beak', 'fire', 6.5, 1);
  if (o.open === true) {
    beak.poly([
      [cx - 4, cy - 1.5],
      [cx - 11, cy - 3.5],
      [cx - 4, cy + 1.5],
    ]);
    beak.poly([
      [cx - 4, cy + 2.5],
      [cx - 10, cy + 5.5],
      [cx - 4, cy + 5],
    ]);
  } else
    beak.poly([
      [cx - 4, cy - 1],
      [cx - 10.5, cy + 1.5],
      [cx - 4, cy + 4],
    ]);
  const layers = [farW, legs, tailL, body, belly, nearW, comb, head, wattle, beak];
  const eye = ROO_EYES[o.eye];
  const big = (eye[0]?.length ?? 4) === 5;
  const patches: P[] = [{ x: cx - 3 - (big ? 1 : 0), y: cy - 3 - (big ? 1 : 0), rows: eye, key: RK, keep: true }];
  if (o.wing === 'fold') patches.push({ x: 20, y: 22 + by, rows: ['o..', '.o.', '..o'], key: RK });
  // Loose feathers: small white curls drifting behind.
  if ((o.feathers ?? 0) === 1)
    patches.push({ x: 31, y: 25 + by, rows: ['.ww.', 'wwww', '.w..'], key: RK });
  if ((o.feathers ?? 0) === 2)
    patches.push({ x: 33, y: 22 + by, rows: ['.ww.', 'wwww', '.w..'], key: RK });
  return composeRight(ROO, layers, patches, { cx: 16, y: 35, rx: 9 + bl }, body, ROO_SEAT_X);
}

function roosterSets(): Sets {
  const R = roosterRide;
  return [
    {
      name: 'mount',
      frames: [
        // Squashed flat, wings flared, beak open: an affronted squawk.
        R({ bob: 2, belly: 1, eye: 'wide', open: true, tail: 0, wing: 'flare', feathers: 1 }),
        // He puffs up proud and stiff, tail high, ready to fly.
        R({ bob: -1, belly: -1, hy: -1, eye: 'fierce', tail: 3, wing: 'fold' }),
      ],
      holds: [8, 10],
    },
    {
      // Flap and glide just above the ground: wings up, out, down, a long glide; the comb a beat late.
      name: 'ride',
      frames: [
        R({ bob: -2, hy: 0, comb: 1, eye: 'open', tail: 2, wing: 'up', tuck: true }),
        R({ bob: -3, hy: 0, comb: 0, eye: 'open', tail: 1, wing: 'out', tuck: true }),
        R({ bob: -4, hy: 0, comb: -1, eye: 'open', open: true, tail: 1, wing: 'down', tuck: true }),
        R({ bob: -3, hy: 1, comb: 0, eye: 'happy', tail: 2, wing: 'glide', tuck: true }),
      ],
      holds: [4, 4, 5, 7],
    },
    {
      // A strong flap: wings fully up, the body stretched; then fully down, the body thrust up and squashed.
      name: 'act',
      frames: [R({ bob: -2, belly: -1, comb: 1, eye: 'squeeze', tail: 3, wing: 'high', tuck: true }), R({ bob: -6, belly: 1, comb: -1, eye: 'shut', open: true, tail: 0, wing: 'low', tuck: true, feathers: 2 })],
      holds: [6, 10],
    },
    {
      // The throw: wings swept back with the head back, swung up, then flung forward in a crow.
      name: 'toss',
      frames: [
        R({ bob: 0, hx: 2, hy: 1, eye: 'fierce', tail: 0, wing: 'back' }),
        R({ bob: -1, hx: 0, hy: -1, comb: 1, eye: 'squeeze', tail: 2, wing: 'high' }),
        R({ bob: -1, belly: 1, hx: -2, hy: -2, comb: -1, eye: 'shut', open: true, tail: 3, wing: 'forward', feathers: 1 }),
      ],
      holds: [7, 3, 14],
    },
  ];
}

// ------------------------------------------------- the right-facing rides ----
// The bear, frog, pony, and whale rides are drawn facing right directly (no mirror): the light pass
// runs after, so it stays upper left, and the eyes are typed for the right facing.

/** Eyes as they look facing right (glint upper left); `o` is the lid line in the creature's outline tone. */
type REyeR = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze' | 'fierce';
const EYES_R: Record<REyeR, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['...o', '.oo.', 'oo..', '.oo.', '...o'],
  fierce: ['..oo', 'ooo.', 'KWKK', 'KKKK', '.KK.'],
};

/** An eye patch with its top-left at (x, y) for a 4-wide eye; the wide eye grows up and left. */
function eyeR(eye: REyeR, x: number, y: number, key: Readonly<Record<string, Tone>>): Patch {
  const rows = EYES_R[eye];
  const big = (rows[0]?.length ?? 4) === 5;
  return { x: Math.round(x) - (big ? 1 : 0), y: Math.round(y) - (big ? 1 : 0), rows, key };
}

function keepIn(l: Layer, inside: Layer): Layer {
  for (let i = 0; i < l.mask.length; i++) if (inside.mask[i] !== 1) l.mask[i] = 0;
  return l;
}

function mkR(W: number, H: number): (name: string, ramp: Ramp, z: number, band?: number, noOutline?: boolean) => Layer {
  return (name, ramp, z, band = 1, noOutline = false) => new Layer(name, W, H, ramp, z, band, noOutline);
}

/** Composes a right-facing frame; the seat is `SEAT_ABOVE` over the top of `back` at column `seatX`, or given. */
function composeR(W: number, H: number, layers: Layer[], patches: Patch[], shadow: { cx: number; y: number; rx: number } | undefined, back: Layer, seatX: number, seatAt?: [number, number], above = SEAT_ABOVE): Frame {
  const img = compose({ w: W, h: H, layers, patches, ...(shadow !== undefined ? { shadow } : {}) });
  const sx = Math.round(seatX);
  return { img, seat: seatAt ?? [sx, topAt(back, sx) - above] };
}

/** Soft dust puffs (no outline) at the given centres and radii. */
function puffs(L: ReturnType<typeof mkR>, list: readonly (readonly [number, number, number])[], ramp: Ramp = 'smoke', z = 0.5): Layer {
  const d = L('puff', ramp, z, 1, true);
  for (const [x, y, r] of list) d.ellipse(x, y, r + 1.2, r + 0.6);
  return d;
}

/** Rotates a patch grid by quarter turns clockwise. */
function rot90(rows: readonly string[], q: number): string[] {
  let g = rows.map((r) => [...r]);
  for (let n = 0; n < ((q % 4) + 4) % 4; n++) {
    const h = g.length;
    const w = g[0]?.length ?? 0;
    const out: string[][] = [];
    for (let x = 0; x < w; x++) {
      const row: string[] = [];
      for (let y = h - 1; y >= 0; y--) row.push(g[y]?.[x] ?? '.');
      out.push(row);
    }
    g = out;
  }
  return g.map((r) => r.join(''));
}

// ---------------------------------------------------------------- bear ----

/**
 * The bear ride (the Old Wood).
 * - What: the bear of creatures.ts curled into a ball, rolling along the ground with the knight
 *   riding on top like a log-roller. The exaggerated feature: the round ball with the ears, paws,
 *   and feet sticking out of its rim, which turn around it as it rolls, the face going round too.
 * - Mood: startled at the mount, giddy while it rolls, a big happy grin as it uncurls and flings him.
 * - Box: 46 x 58; the ball r 13 at cols 10-36, rows 28-54; headroom for the bounce and the standing
 *   toss; ground row 55.
 * - Colours: wood (fur), earth (belly), skin (muzzle), pig (pads), smoke (dust), ink (eyes, nose).
 * - Read test at 1x: "a bear rolling like a ball".
 */
const BEAR_RW = 46;
const BEAR_RH = 58;
const BEAR_G = 55;
const BRK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['wood', 0], m: ['pig', 1], p: ['pig', 2] };

type BallPose = {
  /** The roll angle (degrees, clockwise: rolling right). */
  a: number;
  bob?: number;
  /** Squash: half widths of the ball. */
  rx?: number;
  ry?: number;
  eye: REyeR;
  grin?: boolean;
  dust?: readonly (readonly [number, number, number])[];
  /** Speed lines behind (the roll). */
  lines?: boolean;
};

function bearBall(o: BallPose): Frame {
  const L = mkR(BEAR_RW, BEAR_RH);
  const rx = o.rx ?? 13;
  const ry = o.ry ?? 13;
  const cx = 23;
  const cy = BEAR_G - 0.5 - ry + (o.bob ?? 0);
  const r = Math.PI / 180;
  /** A point on the ball at angle (from straight up, clockwise) and radius fraction. */
  const at = (deg: number, k: number): [number, number] => [cx + Math.sin((o.a + deg) * r) * rx * k, cy - Math.cos((o.a + deg) * r) * ry * k];
  const ball = L('ball', 'wood', 2, 2).ellipse(cx, cy, rx, ry);
  // The face looks out of the ball at angle 90 (forward) when a = 0: ears beside it on the rim, the paws
  // wrapped over the front-bottom, the feet at the back, a stub of tail.
  const ears = L('ears', 'wood', 1.5, 1);
  for (const d of [62, 118]) {
    const [x, y] = at(d, 1.02);
    ears.ellipse(x, y, 3.2, 3.2);
  }
  const limbs = L('limbs', 'wood', 1.4, 1);
  for (const d of [200, 240]) {
    const [x, y] = at(d, 1.0);
    limbs.ellipse(x, y, 3.6, 3.4);
  }
  const tail = L('tail', 'wood', 1.3, 1);
  {
    const [x, y] = at(300, 1.02);
    tail.ellipse(x, y, 2.2, 2.2);
  }
  const belly = keepIn(L('belly', 'earth', 2.5, 1), ball);
  {
    const [x, y] = at(200, 0.45);
    belly.ellipse(x, y, rx * 0.55, ry * 0.55);
  }
  const paws = L('paws', 'wood', 3, 1);
  for (const d of [150, 172]) {
    const [x, y] = at(d, 0.74);
    paws.ellipse(x, y, 3.3, 3.1);
  }
  const [fx, fy] = at(90, 0.5);
  const muzzle = L('muzzle', 'skin', 4, 1).ellipse(...at(90, 0.78), 4.2, 3.4);
  const layers: Layer[] = [ears, limbs, tail, ball, belly, paws, muzzle];
  if (o.dust) layers.push(puffs(L, o.dust));
  const patches: Patch[] = [];
  // Eyes on both sides of the face's axis, upright when the face is up, turning by quarter turns.
  const q = Math.round((((o.a % 360) + 360) % 360) / 90);
  const eyeRows = EYES_R[o.eye];
  for (const side of [-1, 1]) {
    const d = 90 + side * 28;
    const [ex, ey] = at(d, 0.5);
    const rows = rot90(eyeRows, q);
    patches.push({ x: Math.round(ex - (rows[0]?.length ?? 4) / 2), y: Math.round(ey - rows.length / 2), rows, key: BRK });
  }
  // The nose at the muzzle's outer end, a pad on each foot.
  const [nx, ny] = at(90, 0.98);
  patches.push({ x: Math.round(nx - 1), y: Math.round(ny - 1), rows: ['KK', 'KK'], key: BRK });
  if (o.grin === true) {
    const [mx, my] = at(90, 0.62);
    patches.push({ x: Math.round(mx - 1), y: Math.round(my - 1), rows: ['mm', 'mm'], key: BRK });
  }
  for (const d of [200, 240]) {
    const [x, y] = at(d, 1.05);
    patches.push({ x: Math.round(x - 1), y: Math.round(y - 1), rows: ['pp', 'pp'], key: BRK });
  }
  if (o.lines === true) patches.push({ x: 1, y: Math.round(cy - 6), rows: ['ooo....', '.......', '..oooo.', '.......', 'oo.....'], key: { o: ['sky', 3] } });
  void fx;
  void fy;
  // He sits down into the round top a little (the rim falls away under his legs).
  return composeR(BEAR_RW, BEAR_RH, layers, patches, { cx, y: BEAR_G, rx: rx - 2 }, ball, cx, undefined, SEAT_ABOVE - 2);
}

type BearStand = {
  /** 0 a half-open crouch (head and paws out), 1 standing tall with the paws high. */
  open: number;
  eye: REyeR;
};

/** The bear uncurling: a crouch with the head out, then standing up tall with the paws flung high. */
function bearStand(o: BearStand): Frame {
  const L = mkR(BEAR_RW, BEAR_RH);
  const G = BEAR_G;
  const tall = o.open >= 1;
  const bcx = 22;
  const bcy = tall ? G - 13 : G - 10;
  const feet = L('feet', 'wood', 1, 1);
  feet.ellipse(tall ? 17 : 15, G - 1.5, 4, 2.2);
  feet.ellipse(tall ? 28 : 30, G - 1.5, 4, 2.2);
  const body = L('body', 'wood', 2, 2).ellipse(bcx, bcy, tall ? 10.5 : 12.5, tall ? 12 : 9.5);
  const belly = keepIn(L('belly', 'earth', 3, 1).ellipse(bcx + 3, bcy + 2, 7, 7.5), body);
  const hx = tall ? 26 : 32;
  const hy = tall ? bcy - 15 : bcy - 5;
  const ears = L('ears', 'wood', 4, 1);
  ears.ellipse(hx - 6, hy - 7, 3, 3);
  ears.ellipse(hx + 5, hy - 7, 3, 3);
  const head = L('head', 'wood', 5, 2).ellipse(hx - 0.5, hy, 9.5, 8.5);
  const muzzle = L('muzzle', 'skin', 6, 1).ellipse(hx + 4, hy + 3.5, 4.5, 3.5);
  const armB = L('armB', 'wood', 1.5, 1);
  const arms = L('arms', 'wood', tall ? 4.2 : 6.5, 1);
  const pawB = L('pawB', 'wood', 1.6, 1);
  const paws = L('paws', 'wood', tall ? 4.3 : 7, 1);
  // Shoulders, then the paws: forward and low in the crouch, high over the head (the fling) standing.
  const s1: [number, number] = [bcx + 5, bcy - 7];
  const s2: [number, number] = [bcx - 6, bcy - 7];
  const p1: [number, number] = tall ? [hx + 11, hy - 8] : [hx + 9, hy + 9];
  const p2: [number, number] = tall ? [hx + 6, hy - 11] : [hx + 4, hy + 12];
  arms.capsule(s1[0], s1[1], p1[0], p1[1], 3);
  armB.capsule(s2[0], s2[1], p2[0], p2[1], 3);
  paws.ellipse(p1[0], p1[1], 3.4, 3.2);
  pawB.ellipse(p2[0], p2[1], 3.4, 3.2);
  const layers = [armB, pawB, feet, body, belly, ears, head, muzzle, arms, paws];
  const patches: Patch[] = [];
  patches.push(eyeR(o.eye, hx - 3, hy - 4, BRK));
  patches.push(eyeR(o.eye, hx + 4, hy - 4, BRK));
  patches.push({ x: hx - 7, y: hy - 8, rows: ['pp'], key: BRK });
  patches.push({ x: hx + 4, y: hy - 8, rows: ['pp'], key: BRK });
  patches.push({ x: hx + 5, y: hy + 1, rows: ['.KK.', 'KKKK', '.KK.'], key: BRK });
  patches.push({ x: hx + 1, y: hy + 4, rows: ['oooooo', 'oKmmKo', '.oooo.'], key: BRK });
  // The seat: on the paws (flinging him up), or on the curled back in the crouch.
  const seat: [number, number] = tall ? [Math.round((p1[0] + p2[0]) / 2), Math.round(Math.min(p1[1], p2[1]) - SEAT_ABOVE + 1)] : [bcx - 2, topAt(body, bcx - 2) - SEAT_ABOVE];
  return composeR(BEAR_RW, BEAR_RH, layers, patches, { cx: 22, y: G, rx: 11 }, body, bcx, seat);
}

function bearSets(): Sets {
  const B = bearBall;
  const kick = (n: number): readonly (readonly [number, number, number])[] =>
    (
      [
        [[9, BEAR_G - 2, 1.4]],
        [[6, BEAR_G - 2.5, 2.1], [10, BEAR_G - 1.5, 1.2]],
        [[3, BEAR_G - 3.5, 2.5], [8, BEAR_G - 2, 1.7]],
        [[1, BEAR_G - 4.5, 1.8], [5, BEAR_G - 3, 2.3], [10, BEAR_G - 1.5, 1.2]],
      ] as const
    )[n % 4] ?? [];
  return [
    {
      name: 'mount',
      frames: [
        // He lands on it: the ball squashed flat, the face up front, eyes wide.
        B({ a: -15, rx: 15, ry: 11, eye: 'wide' }),
        // It springs round again with a fierce grin: off we go.
        B({ a: 5, rx: 12.5, ry: 13.5, bob: -1, eye: 'fierce', grin: true }),
      ],
      holds: [8, 8],
    },
    {
      // The roll: six frames a sixth of a turn apart, the face, ears, paws, and feet going round; dust behind.
      name: 'ride',
      frames: [0, 60, 120, 180, 240, 300].map((a, i) => B({ a, bob: i % 3 === 1 ? -1 : 0, ry: i % 3 === 0 ? 12.5 : 13, rx: i % 3 === 0 ? 13.5 : 13, eye: 'happy', grin: true, dust: kick(i), lines: i % 2 === 0 })),
      holds: [3, 3, 3, 3, 3, 3],
    },
    {
      // A big squashed bounce: flat on the ground, then stretched tall in the air.
      name: 'act',
      frames: [B({ a: 20, rx: 16.5, ry: 9.5, eye: 'squeeze', dust: [[4, BEAR_G - 3, 2.5], [42, BEAR_G - 3, 2.5]] }), B({ a: 50, rx: 11, ry: 15.5, bob: -5, eye: 'happy', grin: true, dust: [[8, BEAR_G - 2, 1.5], [38, BEAR_G - 2, 1.5]] })],
      holds: [5, 12],
    },
    {
      // The toss: curled tight (wind-up), half open with the head out, then up tall flinging him high.
      name: 'toss',
      frames: [B({ a: 10, rx: 14, ry: 12, eye: 'squeeze' }), bearStand({ open: 0, eye: 'open' }), bearStand({ open: 1, eye: 'shut' })],
      holds: [7, 4, 14],
    },
  ];
}

// ---------------------------------------------------------------- frog ----

/**
 * The frog ride (the Fen).
 * - What: the fat green frog of creatures.ts seen from the side, hopping in big arcs with the knight
 *   on its back. The exaggerated feature: the huge bulging eye on top and the long folding hind leg.
 * - Mood: gleeful in the hops, eyes squeezed in the crouch, a cheeky tongue flick at the toss.
 * - Box: 60 x 54; sitting body cols 9-40 rows 34-50, room above for the stretch and the tongue,
 *   ground row 51.
 * - Colours: grass (skin), gold (belly), red (mouth, tongue), pig (cheek), ink (eye).
 * - Read test at 1x: "a frog hopping".
 */
const FROG_RW = 60;
const FROG_RH = 54;
const FROG_G = 51;
const FRK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['grass', 0], r: ['red', 1], R: ['red', 0], p: ['pig', 2] };

type FrogRide = {
  /** The body's lift off the ground (px, up positive). */
  up?: number;
  /** The head raised over the rump (px): the body's tilt. */
  tilt?: number;
  /** Squash: negative is flat and wide, positive tall and thin. */
  sq?: number;
  leg: 'fold' | 'push' | 'trail' | 'splay' | 'deep';
  arm: 'down' | 'forward' | 'tuck' | 'plant';
  eye: REyeR;
  mouth: 'smile' | 'open' | 'shut';
  /** The tongue: none, curled up and over the head to the back (grabbing him), or flicked out long forward. */
  tongue?: 'over' | 'out';
  splash?: boolean;
};

function frogRide(o: FrogRide): Frame {
  const L = mkR(FROG_RW, FROG_RH);
  const G = FROG_G;
  const up = o.up ?? 0;
  const tilt = o.tilt ?? 0;
  const sq = o.sq ?? 0;
  // The body: a rear and a head mass, flat and wide when squashed, the head higher when tilted.
  const rcx = 21;
  const rcy = G - 8 - up + sq * 0.5;
  const hcx = 31 + Math.max(0, sq) * 0.3;
  const hcy = G - 10 - up - tilt + sq * 0.2;
  const body = L('body', 'grass', 2, 2);
  body.ellipse(rcx, rcy, 10.5 - sq * 0.5, 7.5 + sq * 0.6);
  body.ellipse(hcx, hcy, 9.5 - sq * 0.4, 6.8 + sq * 0.4);
  body.capsule(rcx, rcy, hcx, hcy, 6.5);
  const belly = keepIn(L('belly', 'gold', 3, 1).ellipse(hcx - 1, hcy + 6, 10, 4.5), body);
  // The eyes: the near one a big bump on top of the head, the far one peeking behind it.
  const ex = hcx - 1;
  const ey = hcy - 6.5;
  const eyeB = L('eyeB', 'grass', 1.8, 1).ellipse(ex - 4.5, ey + 0.5, 3.5, 3.5);
  const eyeN = L('eyeN', 'grass', 4, 1).ellipse(ex, ey, 4.6, 4.6);
  // The hind leg: a big thigh on the rump, then the shin and the long foot, by pose.
  const hip: [number, number] = [rcx - 3, rcy + 2];
  const thigh = L('thigh', 'grass', 3.5, 1);
  const shin = L('shin', 'grass', 3.4, 1);
  const legB = L('legB', 'grass', 1.2, 1);
  let knee: [number, number];
  let ankle: [number, number];
  let toe: [number, number];
  switch (o.leg) {
    case 'push':
      knee = [hip[0] - 5, hip[1] + 4];
      ankle = [hip[0] - 9, hip[1] + 9];
      toe = [hip[0] - 14, Math.min(hip[1] + 12, G - 1)];
      break;
    case 'trail':
      knee = [hip[0] - 7, hip[1] + 1];
      ankle = [hip[0] - 13, hip[1] + 2];
      toe = [hip[0] - 18, hip[1] + 4];
      break;
    case 'splay':
      knee = [hip[0] + 7, hip[1] + 3];
      ankle = [hip[0] - 4, G - 2];
      toe = [hip[0] + 3, G - 1.5];
      break;
    case 'deep':
      knee = [hip[0] + 8, hip[1] + 1];
      ankle = [hip[0] - 3, G - 2];
      toe = [hip[0] + 4, G - 1.5];
      break;
    default:
      knee = [hip[0] + 7, hip[1] + 2];
      ankle = [hip[0] - 3, Math.min(hip[1] + 5, G - 2)];
      toe = [hip[0] + 4, Math.min(hip[1] + 6, G - 1.5)];
  }
  const folded = o.leg === 'fold' || o.leg === 'splay' || o.leg === 'deep';
  thigh.ellipse(folded ? hip[0] + 3 : (hip[0] + knee[0]) / 2, folded ? hip[1] : (hip[1] + knee[1]) / 2, folded ? 6 : 4.2, folded ? 4.6 : 3.4);
  if (!folded) thigh.capsule(hip[0], hip[1], knee[0], knee[1], 3);
  shin.capsule(knee[0], knee[1], ankle[0], ankle[1], 1.7);
  shin.capsule(ankle[0], ankle[1], toe[0], toe[1], 1.4);
  // The far leg: the same, a step behind and darker in its outline, just its foot showing.
  legB.capsule(ankle[0] - 1, ankle[1] - 1, toe[0] - 1, toe[1] - 1, 1.3);
  // The front arm.
  const sh: [number, number] = [hcx + 3, hcy + 4];
  const arm = L('arm', 'grass', 4.5, 1);
  const hand: [number, number] = o.arm === 'forward' ? [sh[0] + 7, sh[1] + 3] : o.arm === 'tuck' ? [sh[0] - 2, sh[1] + 4] : o.arm === 'plant' ? [sh[0] + 3, G - 1.5] : [sh[0] + 1, Math.min(sh[1] + 6, G - 1.5)];
  arm.capsule(sh[0], sh[1], hand[0], hand[1], 1.6);
  arm.ellipse(hand[0] + 1, hand[1], 2, 1.3);
  const layers: Layer[] = [legB, eyeB, body, belly, thigh, shin, arm, eyeN];
  const patches: Patch[] = [];
  // The tongue, from the mouth's front corner.
  const mouthX = Math.round(hcx + 8);
  const mouthY = Math.round(hcy + 2);
  let seatAt: [number, number] | undefined;
  if (o.tongue !== undefined) {
    const t = L('tongue', 'red', 6, 1);
    if (o.tongue === 'over') {
      const pts: [number, number][] = [[mouthX, mouthY], [mouthX + 6, mouthY - 7], [mouthX + 3, mouthY - 16], [mouthX - 6, mouthY - 20], [rcx + 2, mouthY - 19]];
      for (let i = 0; i + 1 < pts.length; i++) t.capsule(pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], 1.3);
      const tip = pts[pts.length - 1]!;
      t.ellipse(tip[0], tip[1], 2.6, 2.3);
      seatAt = [Math.round(tip[0]), Math.round(tip[1] - 6)];
    } else {
      const tip: [number, number] = [FROG_RW - 4, mouthY - 13];
      t.capsule(mouthX, mouthY, mouthX + 9, mouthY - 3, 1.3).capsule(mouthX + 9, mouthY - 3, tip[0], tip[1], 1.3);
      t.ellipse(tip[0], tip[1], 2.6, 2.3);
      seatAt = [Math.round(tip[0] - 2), Math.round(tip[1] - 7)];
    }
    layers.push(t);
  }
  if (o.splash === true) layers.push(puffs(L, [[8, G - 2, 2], [44, G - 2, 2], [4, G - 4, 1.2], [48, G - 4, 1.2]], 'sky'));
  // The eye in the bump, the mouth along the head, a cheek.
  patches.push(eyeR(o.eye, ex - 1, ey - 2, FRK));
  const mouths: Record<FrogRide['mouth'], readonly string[]> = {
    smile: ['.........o', 'o.......o.', '.oooooooo.'],
    shut: ['..........', '.........o', 'oooooooooo'],
    open: ['oooooooooo', '.oRrrrrrRo', '..oRRRRRo.', '...ooooo..'],
  };
  patches.push({ x: Math.round(hcx - 1), y: Math.round(hcy) - 1, rows: mouths[o.mouth], key: FRK });
  if (o.mouth === 'smile') patches.push({ x: Math.round(hcx - 1), y: Math.round(hcy) - 2, rows: ['pp'], key: FRK });
  // A nostril.
  patches.push({ x: Math.round(hcx + 6), y: Math.round(hcy - 3), rows: ['o'], key: FRK });
  return composeR(FROG_RW, FROG_RH, layers, patches, { cx: 24, y: G, rx: 12 }, body, rcx, seatAt);
}

function frogSets(): Sets {
  const F = frogRide;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on its back: squashed flat, the eye wide, mouth open.
        F({ sq: -2.5, leg: 'splay', arm: 'plant', eye: 'wide', mouth: 'open' }),
        // It perks up, a pleased smile, ready to hop.
        F({ up: 1, tilt: 1, leg: 'fold', arm: 'down', eye: 'happy', mouth: 'smile' }),
      ],
      holds: [8, 8],
    },
    {
      // The hop: crouch, launch (legs long), in the air (legs trailing), land (squash).
      name: 'ride',
      frames: [
        F({ sq: -1.5, leg: 'fold', arm: 'plant', eye: 'squeeze', mouth: 'shut' }),
        F({ up: 5, tilt: 4, sq: 1.5, leg: 'push', arm: 'forward', eye: 'open', mouth: 'smile' }),
        F({ up: 12, tilt: 1, sq: 1, leg: 'trail', arm: 'tuck', eye: 'happy', mouth: 'smile' }),
        F({ sq: -2.5, tilt: -1, leg: 'splay', arm: 'plant', eye: 'happy', mouth: 'smile', splash: true }),
      ],
      holds: [5, 4, 8, 5],
    },
    {
      // The mega hop: a deep crouch, then a huge stretch up.
      name: 'act',
      frames: [F({ sq: -3.5, leg: 'deep', arm: 'plant', eye: 'squeeze', mouth: 'shut' }), F({ up: 9, tilt: 7, sq: 3, leg: 'push', arm: 'forward', eye: 'wide', mouth: 'open', splash: true })],
      holds: [6, 12],
    },
    {
      // The tongue fling: head back (wind-up), the tongue curls up over the head to grab him, then it flicks out long forward.
      name: 'toss',
      frames: [
        F({ tilt: -2, sq: -1, leg: 'fold', arm: 'plant', eye: 'squeeze', mouth: 'shut' }),
        F({ tilt: 3, leg: 'fold', arm: 'down', eye: 'fierce', mouth: 'open', tongue: 'over' }),
        F({ up: 1, tilt: 5, leg: 'fold', arm: 'forward', eye: 'happy', mouth: 'open', tongue: 'out' }),
      ],
      holds: [7, 5, 14],
    },
  ];
}

// ---------------------------------------------------------------- pony ----

/**
 * The pony ride (the Moor).
 * - What: the shaggy lilac pony of creatures.ts at a fast trot, the knight on its back, the purple
 *   mane and tail streaming back. The exaggerated feature: the mane, flying.
 * - Mood: cheeky and quick: a grin through the trot, a fierce dash, a gleeful buck.
 * - Box: 56 x 44 (the creature sheet's 40 x 34 with 8 rows of headroom and room behind for the
 *   streaming tail and the dust); ground row 41.
 * - Colours: those of the creature sheet (stone coat, purple mane, wood hooves, smoke nose), plus the
 *   smoke ramp for dust.
 * - Read test at 1x: "a pony trotting".
 * Method: as the goat (built facing left in the creature sheet's coordinates, then mirrored).
 */
const PONY: Box = { W: 56, H: 44, ox: 4, oy: 8 };
const PONY_SEAT_X = 24;
const PRK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['stone', 0], n: ['stone', 0], m: ['purple', 1], p: ['skin', 2] };

type PonyRide = {
  bob?: number;
  hy?: number;
  hx?: number;
  /** Head down (px) and rump up (px): the buck. */
  dip?: number;
  /** The body stretched long (px): the dash. */
  stretch?: number;
  la: LegAngles;
  eye: REyeR;
  grin?: boolean;
  /** The tail streaming back: its wave (px). */
  wave?: number;
  /** Mane blown back (px). */
  blow?: number;
  dust?: number;
  dustX?: number;
};

/** Eyes for the left-built frames, typed facing right (kept, not mirrored). */
function ponyRide(o: PonyRide): Frame {
  const L = mk(PONY);
  const by = o.bob ?? 0;
  const dip = o.dip ?? 0;
  const st = o.stretch ?? 0;
  const blow = o.blow ?? 0;
  const wave = o.wave ?? 0;
  const rump = by - dip;
  const hips = [
    [13 - st, 25 + by],
    [16 - st, 25 + by],
    [28 + st, 24 + rump],
    [31 + st, 24 + rump],
  ] as const;
  const legsB = L('legsB', 'stone', 1, 1);
  const legsF = L('legsF', 'stone', 3, 1);
  const hooves = L('hooves', 'wood', 3.5, 0);
  for (let i = 0; i < 4; i++) {
    const h = hips[i] ?? [0, 0];
    const spec = o.la[i] ?? [0, 0];
    const near = i % 2 === 0;
    const [k, ft] = bentLeg(h, spec[0], spec[1], spec[2] ?? 7.5, 31.5, -1, spec[3] ?? 0.5);
    const r = near ? 2 : 1.9;
    (near ? legsF : legsB).capsule(h[0], h[1], k[0], k[1], r).capsule(k[0], k[1], ft[0], ft[1], r * 0.85);
    hooves.roundRect(ft[0] - 2, ft[1] - 0.8, 4, 2, 0.8);
  }
  // The far legs a step darker: their own outline against the near ones, and the shade ramp.
  const body = L('body', 'stone', 2, 2);
  body.ellipse(20 - st, 19 + by, 9, 7 - st * 0.25);
  body.ellipse(29 + st, 18.5 + rump, 8, 7 - st * 0.25);
  body.capsule(20 - st, 19 + by, 29 + st, 18.5 + rump, 6.5 - st * 0.25);
  // The tail streams out behind, waving.
  const tailL = L('tail', 'purple', 1.5, 1);
  const tx = 35 + st;
  const ty = 15 + rump;
  tailL.capsule(tx, ty, tx + 5, ty + 1 + wave, 2.4);
  tailL.capsule(tx + 5, ty + 1 + wave, tx + 10, ty + 3 - wave, 1.9);
  tailL.capsule(tx + 4, ty + 2 + wave, tx + 8, ty + 6, 1.6);
  const cx = 8 - st + (o.hx ?? 0);
  const cy = 13 + (o.hy ?? 0) + by + dip * 0.6;
  const neck = L('neck', 'stone', 1.8, 1).capsule(cx + 3, cy + 2, 17 - st, 17 + by, 4.5);
  const head = L('head', 'stone', 5, 2).ellipse(cx + 1.5, cy - 1, 7.5, 7);
  const muzzle = L('muzzle', 'stone', 5.5, 1);
  muzzle.ellipse(cx - 3.5, cy + 3, 5, 3.6);
  muzzle.capsule(cx - 1, cy + 1, cx + 2, cy + 3, 2.8);
  const nose = keepIn(L('nose', 'smoke', 5.6, 0, true).ellipse(cx - 6.5, cy + 3.5, 2.6, 3), muzzle);
  const ear = L('ear', 'stone', 4.5, 1).capsule(cx + 3, cy - 6, cx + 4 + blow * 0.7, cy - 10 + blow * 0.3, 1.4);
  // The mane: the crest streaming back along the neck and off it, in locks.
  const mane = L('mane', 'purple', 7, 2);
  mane.ellipse(cx + 5 + blow, cy - 5, 4.5, 3.2);
  mane.ellipse(cx + 9 + blow * 1.4, cy - 2.5 - blow * 0.3, 3.8, 2.8);
  mane.ellipse(cx + 13 + blow * 1.7, cy + 0.5 - blow * 0.5, 3.2, 2.4);
  if (blow > 0) mane.capsule(cx + 13 + blow * 1.7, cy + 0.5 - blow * 0.5, cx + 15 + blow * 2.4, cy - 1 - blow * 0.4, 1.5);
  const fringe = L('fringe', 'purple', 7.5, 1).poly([
    [cx - 3 + blow * 0.5, cy - 7],
    [cx + 5, cy - 8],
    [cx + 4, cy - 2],
    [cx + 1, cy - 4],
    [cx - 2 + blow * 0.5, cy - 3],
  ]);
  const layers = [dust(L, o.dust ?? 0, o.dustX ?? 8, 2), neck, legsB, tailL, body, legsF, hooves, ear, head, muzzle, nose, mane, fringe];
  const patches: P[] = [];
  const eye = EYES_R[o.eye];
  const big = (eye[0]?.length ?? 4) === 5;
  patches.push({ x: Math.round(cx - 2) - (big ? 1 : 0), y: Math.round(cy - 3) - (big ? 1 : 0), rows: eye, key: PRK, keep: true });
  if (o.eye !== 'wide') patches.push({ x: Math.round(cx + 2), y: Math.round(cy + 1), rows: ['pp'], key: PRK });
  patches.push({ x: Math.round(cx - 7), y: Math.round(cy + 2), rows: ['nn', 'n.'], key: PRK });
  patches.push({ x: Math.round(cx - 7), y: Math.round(cy + 5), rows: o.grin === true ? ['n....n', '.nnnn.'] : ['.nnnn.'], key: PRK });
  patches.push({ x: Math.round(27 + st), y: Math.round(15 + rump), rows: ['o..', '...', '..o'], key: PRK });
  return composeRight(PONY, layers, patches, { cx: 22, y: 33, rx: 12 }, body, dip > 0 ? 28 : PONY_SEAT_X);
}

/** The trot: diagonal pairs (near front with far rear, far front with near rear) lift and plant together. */
const PONY_TROT: LegAngles[] = [
  [[55, -55], [-15, -10], [12, 4], [25, -55]],
  [[25, -5], [-30, -25], [-25, -20], [5, -15]],
  [[-15, -10], [55, -55], [25, -55], [12, 4]],
  [[-30, -25], [25, -5], [5, -15], [-25, -20]],
];

function ponySets(): Sets {
  const Pn = ponyRide;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on it: squashed, legs braced wide, one eye wide through the fringe.
        Pn({ bob: 2, hy: -2, la: [[-12, 0], [-6, 0], [12, 0], [6, 0]], eye: 'wide', wave: 2 }),
        // A toss of the mane and a cheeky grin.
        Pn({ bob: -1, hy: -2, la: [[-4, 0], [0, 0], [4, 0], [0, 0]], eye: 'fierce', grin: true, blow: 1, wave: -1 }),
      ],
      holds: [8, 8],
    },
    {
      // The fast trot: two beats a cycle, a hop up at each change of pair, mane and tail streaming.
      name: 'ride',
      frames: PONY_TROT.map((la, i) => Pn({ bob: [-2, -1, -2, -1][i] ?? 0, hy: [1, 2, 1, 2][i] ?? 1, la, eye: 'open', grin: true, blow: [2, 3, 2, 3][i] ?? 2, wave: [1, -1, 1, -1][i] ?? 0, dust: i + 1 })),
      holds: [4, 4, 4, 4],
    },
    {
      // The dash: gathered under, then stretched out flat in a flying gallop with a burst of dust.
      name: 'act',
      frames: [
        Pn({ bob: -1, hy: 2, la: [[30, -70], [15, -60], [40, -10], [25, -20]], eye: 'fierce', grin: true, blow: 2, wave: 1, dust: 2 }),
        Pn({ bob: -3, hy: 3, hx: -1, stretch: 2, la: [[75, 50, 8], [62, 40, 8], [-75, -60, 8], [-62, -50, 8]], eye: 'fierce', grin: true, blow: 4, wave: -1, dust: 4, dustX: 11 }),
      ],
      holds: [5, 12],
    },
    {
      // The buck: head down (weight forward), the rump up with the hind hooves kicking out, then higher.
      name: 'toss',
      frames: [
        Pn({ bob: 1, dip: 1, la: [[-8, 0], [-4, 0], [8, 0], [4, 0]], eye: 'fierce', grin: true, wave: 1 }),
        Pn({ bob: 0, dip: 3, la: [[-12, 0], [-8, 0], [-60, -45], [-48, -35]], eye: 'shut', grin: true, blow: 1, wave: -2 }),
        Pn({ bob: 0, dip: 5, la: [[-15, 0], [-10, 0], [-80, -70, 9], [-68, -58, 9]], eye: 'shut', grin: true, blow: 2, wave: -3 }),
      ],
      holds: [7, 4, 14],
    },
  ];
}

// --------------------------------------------------------------- whale ----

/**
 * The whale ride (the Storm Coast): a round blue whale surfing a breaker of water along the ground, the knight on its back.
 * The water's bottom is the ground row `feet`, with 3 rows under it that the game sinks into the terrain; its belly sits in
 * the water, the breaker rises behind it, foam splashes at the bow, and a thin wet trail runs out behind.
 * Built facing left (forward is -x) and mirrored. Ride: the wave rolls under it (foam crest cycling, a gentle rock).
 * Act (BOOST): it spouts, a tall white column from the blowhole, eyes squeezed. Toss: a big tail flick, nose down.
 */
const WHALE: Box = { W: 60, H: 46, ox: 3, oy: 8 };
const WHALE_SEAT_X = 30;
const WK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['blue', 0], m: ['blue', 0], p: ['red', 2] };

type WhaleRide = {
  bob?: number;
  /** Nose down (px) and tail up: the flick. */
  tip?: number;
  /** The foam crest's phase along the wave front, 0-3. */
  foam: number;
  eye: REyeR;
  grin?: boolean;
  /** The spout column's height (px), 0 for none. */
  spout?: number;
  /** The tail flukes raised (px). */
  fluke?: number;
  /** Out of the water (a leap): no wave or sea at all, water drops trailing off the tail and fins, phase 0-3. */
  breach?: number;
};

/** A water drop: blue with a white glint (not shifted by deepenWater). */
const DROP_KEY: Readonly<Record<string, Tone>> = { d: ['blue', 2], W: ['ink', 2] };

function whaleRide(o: WhaleRide): Frame {
  const L = mk(WHALE);
  const by = o.bob ?? 0;
  const tip = o.tip ?? 0;
  const G = 34;
  // The water's bottom is the ground row; it runs 3 rows under it (the game sinks the sheet there).
  // The breaker: water under the whale rising behind it (larger x) to a crest that curls forward, then a low wet trail.
  const wave = L('wave', 'sky', 0.6, 2);
  wave.poly([
    [3, G + 4],
    [2.5, G - 2],
    [4, G - 5],
    [8, G - 7],
    [22, G - 8],
    [31, G - 11],
    [37, G - 16],
    [41, G - 19.5],
    [46, G - 19.5],
    [48.5, G - 16],
    [49.5, G - 10],
    [52, G - 4],
    [57, G - 2],
    [57, G + 4],
  ]);
  const curl = L('curl', 'sky', 0.7, 1).capsule(42, G - 19, 36.5, G - 17, 2);
  // The water in front: the whale's belly sits in it, a clear waterline over its body.
  const f = o.foam % 4;
  const sea = L('sea', 'sky', 4, 1);
  sea.poly([
    [3.5, G + 4],
    [2, G - 2],
    [3, G - 7],
    [5.5, G - 12],
    [8.5, G - 13.5],
    [11.5, G - 11],
    [14, G - 8 + (f % 2) * 0.5],
    [18, G - 7],
    [24, G - 7.5 + ((f + 1) % 2) * 0.5],
    [32, G - 7],
    [40, G - 6.5 + (f % 2) * 0.5],
    [48, G - 5],
    [53, G - 3],
    [56, G - 0.5],
    [57, G + 4],
  ]);
  // The crest curls over in front: a lip rolling forward and down, a hollow under it.
  sea.capsule(8.5, G - 13.5, 4.5, G - 13.5, 1.7).capsule(4.5, G - 13.5, 2, G - 11, 1.3);
  sea.cut(L('hollow', 'sky', 0).ellipse(4.6, G - 9.6, 1.5, 2.1));
  // No straight bottom edge: the water's lower edge is a row of round foamy bumps 1-3 rows over the ground line.
  scallop(wave, G + WHALE.oy);
  scallop(sea, G + WHALE.oy);
  // Foam: a splash at the bow, white along the crest and the waterline, the wet trail fading behind.
  const foam = L('foam', 'smoke', 6, 1, true);
  foam.ellipse(6.5 + f * 0.3, G - 15, 2.8, 1.4);
  foam.ellipse(2.5, G - 14.5 + (f % 2), 1.5, 1.2);
  foam.ellipse(0.5, G - 12 - (f % 2), 1.2, 1.1);
  foam.ellipse(10, G - 16 - (f % 2), 1, 1);
  foam.ellipse(41 + f * 0.6, G - 20.5, 3, 1.4);
  foam.ellipse(37, G - 18.5, 1.6, 1.2);
  foam.ellipse(10 + f * 3, G - 8, 1.8, 0.9);
  foam.ellipse(26 + ((f * 5) % 12), G - 7.5, 1.6, 0.8);
  foam.ellipse(50 + (f % 2), G - 5, 1.2, 0.8);
  foam.ellipse(54 - (f % 2), G - 2.5, 1, 0.7);
  // The whale: one big round body in the wave, the belly paler.
  const cx = 28;
  const cy = 21 + by;
  const body = L('body', 'blue', 2, 2);
  body.ellipse(cx, cy + tip * 0.2, 15, 9.5);
  body.ellipse(cx - 9, cy + 1 + tip * 0.6, 8, 8);
  // The tail stock tapers back and lifts to the flukes.
  const fl = o.fluke ?? 0;
  const tail = L('tail', 'blue', 1.5, 1);
  tail.capsule(cx + 10, cy - tip * 0.3, cx + 19, cy - 3 - fl - tip, 3.4);
  tail.ellipse(cx + 21, cy - 6 - fl - tip, 2.6, 4.4);
  tail.ellipse(cx + 23, cy - 2 - fl - tip, 4.2, 2.2);
  const belly = keepIn(L('belly', 'smoke', 2.5, 1, true).ellipse(cx - 6, cy + 6 + tip * 0.6, 12, 4.5), body);
  const fin = L('fin', 'blue', 3, 1).capsule(cx - 3, cy + 5, cx + 2, cy + 9, 2);
  const dropPatches: P[] = [];
  const layers = o.breach === undefined ? [wave, curl, tail, body, belly, fin, sea, foam] : [tail, body, belly, fin];
  if (o.breach !== undefined) {
    // Water drops shed off the flukes, the fin, and the belly, trailing behind and falling as it flies.
    const k = o.breach;
    const tx = cx + 23;
    const ty = cy - 2 - fl - tip;
    const D = (x: number, y: number): void => {
      dropPatches.push({ x: Math.round(x) - 1, y: Math.round(y) - 1, rows: ['.d.', 'dWd', '.d.'], key: DROP_KEY, keep: true });
    };
    D(tx + 3 + k * 0.5, ty + 3 + k);
    D(tx + 1 + k * 0.4, ty + 8 + k * 1.5);
    D(tx - 3, ty + 6 + k * 1.2);
    D(cx + 1, cy + 12 + k);
    D(cx + 6, cy + 11 + k * 1.5);
    D(cx - 6, cy + 11 + tip * 0.6 + k);
    if (k % 2 === 0) {
      D(tx + 5, ty - 1);
      D(cx + 12, cy + 9 + k * 1.2);
    } else {
      D(tx + 6, ty + 1);
      D(cx - 1, cy + 15 + k);
    }
  }
  if ((o.spout ?? 0) > 0) {
    // The spout: a white column from the blowhole, fanning out in drops at the top.
    const h = o.spout ?? 0;
    const sp = L('spout', 'smoke', 7, 1, true);
    // From the blowhole ahead of the rider, so the column stands clear in front of him.
    const bx = cx - 10;
    const top = cy - 7 - h;
    sp.capsule(bx, cy - 7, bx, top + 3, 1.8);
    sp.ellipse(bx - 3, top + 2, 2.6, 2);
    sp.ellipse(bx + 3, top + 2, 2.6, 2);
    sp.ellipse(bx, top, 2.8, 2.2);
    sp.ellipse(bx - 6, top + 5, 1.4, 1.2);
    sp.ellipse(bx + 6, top + 5, 1.4, 1.2);
    layers.push(sp);
  }
  const patches: P[] = [];
  const eye = EYES_R[o.eye];
  patches.push({ x: Math.round(cx - 12), y: Math.round(cy - 2 + tip * 0.6), rows: eye, key: WK, keep: true });
  patches.push({ x: Math.round(cx - 17), y: Math.round(cy + 4 + tip * 0.7), rows: o.grin === true ? ['K......', '.KKKKK.'] : ['.KKKKK.'], key: WK });
  patches.push({ x: Math.round(cx - 9), y: Math.round(cy + 2 + tip * 0.6), rows: ['pp'], key: WK });
  patches.push({ x: Math.round(cx - 11), y: Math.round(cy - 8), rows: ['mm'], key: WK });
  patches.push(...dropPatches);
  const fr = composeRight(WHALE, layers, patches, { cx: 28, y: G, rx: 0 }, body, WHALE_SEAT_X);
  if (o.breach === undefined) {
    ditherTail(fr.img);
    bottomFoam(fr.img, G + WHALE.oy, f);
  }
  deepenWater(fr.img);
  return fr;
}

/** The lowest water row at column x (absolute): round bumps 6 px apart, 1 to 3 rows under the ground row `g`. */
function scallopBottom(x: number, g: number): number {
  return g + 1 + Math.round(2 * Math.abs(Math.sin((Math.PI * (x + 1)) / 6)));
}

function scallop(l: Layer, g: number): void {
  for (let i = 0; i < l.mask.length; i++) if (Math.floor(i / l.w) > scallopBottom(i % l.w, g)) l.mask[i] = 0;
}

const SKY_HEX = GBA.sky.map((c) => hex(c));
function isSky(img: Img, i: number): boolean {
  return SKY_HEX.some((c) => img.data[i] === c[0] && img.data[i + 1] === c[1] && img.data[i + 2] === c[2]);
}

/**
 * Toward the tail (the frame's left, facing right) the water thins out: a dither of the light tone, then a
 * checker of holes, so it fades into the ground and the trail, not a hard end.
 */
function ditherTail(img: Img): void {
  const light = hex(GBA.sky[3]);
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < 16; x++) {
      const i = (y * img.w + x) * 4;
      if ((img.data[i + 3] ?? 0) === 0 || !isSky(img, i)) continue;
      const odd = (x + y) % 2 === 0;
      if (x < 7 && odd) img.data.fill(0, i, i + 4);
      else if (x < 7 || (x < 16 && odd && x < 12) || (x >= 12 && odd && y % 2 === 0)) img.set(x, y, light);
    }
}

/** White foam dots and a little spray along the bumpy lower edge. */
function bottomFoam(img: Img, g: number, f: number): void {
  const white = hex(GBA.ink[2]);
  for (let x = 8 + (f % 3); x < img.w - 3; x += 6) {
    const y = scallopBottom(x, g) - 1;
    const i = (y * img.w + x) * 4;
    if ((img.data[i + 3] ?? 0) === 0) continue;
    img.set(x, y, white);
    if (x + 1 < img.w && (img.data[i + 7] ?? 0) > 0) img.set(x + 1, y - 1, white);
  }
  // Spray flicked off the bow at the front (the frame's right).
  const sx = img.w - 3 - (f % 2);
  img.set(sx, g - 2 - (f % 2), white);
  img.set(sx - 2, g - 4 + (f % 2), white);
}

/**
 * The water is drawn with the sky ramp (so it never merges with the blue whale), then shifted one step
 * darker, so it reads as sea against the sky and the ground: a dark blue outline, a pale crest band.
 */
const WATER_SHIFT: readonly (readonly [string, string])[] = [
  [GBA.sky[0], GBA.blue[1]],
  [GBA.sky[1], GBA.sky[0]],
  [GBA.sky[2], GBA.sky[1]],
  [GBA.sky[3], GBA.sky[2]],
];
function deepenWater(img: Img): void {
  const map = WATER_SHIFT.map(([a, b]) => [hex(a), hex(b)] as const);
  for (let i = 0; i < img.data.length; i += 4) {
    if ((img.data[i + 3] ?? 0) === 0) continue;
    for (const [a, b] of map)
      if (img.data[i] === a[0] && img.data[i + 1] === a[1] && img.data[i + 2] === a[2]) {
        img.data[i] = b[0];
        img.data[i + 1] = b[1];
        img.data[i + 2] = b[2];
        break;
      }
  }
}

function whaleSets(): Sets {
  const Wh = whaleRide;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on it: squashed into the wave, eyes wide.
        Wh({ bob: 2, foam: 0, eye: 'wide' }),
        Wh({ bob: -1, foam: 1, eye: 'happy', grin: true, fluke: 1 }),
      ],
      holds: [8, 8],
    },
    {
      // The surf: the wave rolls on under it, a gentle rock, the flukes beating.
      name: 'ride',
      frames: [0, 1, 2, 3].map((i) => Wh({ bob: [0, -1, 0, 1][i] ?? 0, foam: i, eye: 'open', grin: true, fluke: [0, 1, 2, 1][i] ?? 0 })),
      holds: [6, 6, 6, 6],
    },
    {
      // The spout: eyes squeezed, a short spurt, then the full column.
      name: 'act',
      frames: [Wh({ bob: 1, foam: 1, eye: 'squeeze', grin: true, spout: 6 }), Wh({ bob: -1, foam: 2, eye: 'squeeze', grin: true, spout: 14, fluke: 2 })],
      holds: [5, 14],
    },
    {
      // The toss: nose down into the wave, tail flicked high.
      name: 'toss',
      frames: [Wh({ foam: 2, tip: 1, eye: 'fierce', grin: true, fluke: 2 }), Wh({ foam: 3, tip: 3, eye: 'shut', grin: true, fluke: 5 }), Wh({ foam: 0, tip: 4, eye: 'shut', grin: true, fluke: 7 })],
      holds: [6, 4, 14],
    },
    {
      // Airborne (a mount in the air, a hop, the spout): no water under it at all. The leap: nose up and tail
      // down as it rises, level at the top, nose down as it falls, drops trailing off the tail and fins.
      name: 'breach',
      frames: [
        Wh({ foam: 0, tip: -5, eye: 'happy', grin: true, fluke: -2, breach: 0 }),
        Wh({ foam: 0, tip: -2, eye: 'open', grin: true, fluke: 1, breach: 1, bob: -1 }),
        Wh({ foam: 0, tip: 2, eye: 'open', grin: true, fluke: 4, breach: 2 }),
        Wh({ foam: 0, tip: 4.5, eye: 'happy', grin: true, fluke: 3, breach: 3, bob: 1 }),
      ],
      holds: [6, 6, 6, 6],
    },
  ];
}

/** The splash sheet: 32 x 20, the bottom row is the ground line (point `base`). */
export const SPLASH_W = 32;
export const SPLASH_H = 20;

/**
 * A water burst where the whale leaves the water or lands: a crown of water
 * rising out of the ground line, drops flying out, then falling back to a
 * foamy ripple. White-blue: the sky ramp shifted darker, foam white.
 */
function splashFrame(height: number, spread: number, drops: readonly (readonly [number, number])[], foamOnly = false): Img {
  const w = SPLASH_W;
  const h = SPLASH_H;
  const G = h - 1;
  const cx = w / 2;
  const L = mkR(w, h);
  const water = L('water', 'sky', 2, 1);
  if (!foamOnly) {
    // The crown: a low base pool and three jets, the side ones leaning out.
    water.ellipse(cx, G + 1, 7 + spread, 3);
    water.poly([
      [cx - 4, G],
      [cx - 2.5, G - height + 1],
      [cx + 2.5, G - height + 1],
      [cx + 4, G],
    ]);
    water.ellipse(cx, G - height + 1.5, 2.8, 2);
    water.poly([
      [cx - 8, G],
      [cx - 8 - spread, G - height * 0.6],
      [cx - 4.5 - spread, G - height * 0.7],
      [cx - 3, G],
    ]);
    water.poly([
      [cx + 3, G],
      [cx + 4.5 + spread, G - height * 0.7],
      [cx + 8 + spread, G - height * 0.6],
      [cx + 8, G],
    ]);
  } else water.ellipse(cx, G + 1, 9 + spread, 2.2);
  const foam = L('foam', 'smoke', 3, 1, true);
  if (!foamOnly) foam.ellipse(cx, G - height + 1, 2.2, 1.6).ellipse(cx - 5 - spread, G - height * 0.65 + 1, 1.6, 1.3).ellipse(cx + 5 + spread, G - height * 0.65 + 1, 1.6, 1.3);
  foam.ellipse(cx - 4 - spread * 0.5, G - 1, 2, 1).ellipse(cx + 4 + spread * 0.5, G - 1, 2, 1);
  const img = compose({ w, h, layers: [water, foam] });
  deepenWater(img);
  for (const [dx, dy] of drops) applyPatch(img, { x: Math.round(cx + dx) - 1, y: Math.round(G - dy) - 1, rows: ['.d.', 'dWd', '.d.'], key: DROP_KEY });
  return img;
}

export function splashAnims(): FrameSet[] {
  return [
    {
      name: 'splash',
      frames: [
        splashFrame(5, 0, [
          [-6, 4],
          [6, 5],
        ]),
        splashFrame(11, 1.5, [
          [-9, 9],
          [9, 10],
          [-3, 13],
        ]),
        splashFrame(15, 3, [
          [-12, 13],
          [12, 12],
          [-6, 17],
          [5, 18],
        ]),
        splashFrame(9, 4, [
          [-14, 8],
          [13, 7],
          [-8, 12],
          [8, 13],
        ]),
        splashFrame(0, 4, [
          [-14, 2],
          [14, 3],
        ], true),
      ],
      holds: [3, 3, 4, 4, 6],
    },
  ];
}

// --------------------------------------------------------------- sheets ----

type Sets = { name: string; frames: Frame[]; holds: number[] }[];

export type CreatureRideSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

function sheet(name: string, b: Box, feet: number, sets: Sets): CreatureRideSheet {
  const ride = sets.find((s) => s.name === 'ride');
  const seat = ride?.frames[0]?.seat ?? [0, 0];
  const seats: Record<string, [number, number][]> = {};
  for (const s of sets) seats[s.name] = s.frames.map((f) => f.seat);
  return {
    name,
    sets: sets.map((s) => ({ name: s.name, frames: s.frames.map((f) => f.img), holds: s.holds })),
    points: { seat, seats, feet: feet + b.oy, size: [b.W, b.H] },
  };
}

/** The three ride sheets: ride-goat, ride-cow, ride-rooster. Points: `seat` (the rider's centre on the back, ride frame 0), `seats` per animation and frame, `feet` (the ground row). */
export function creatureRideSheets(): CreatureRideSheet[] {
  const R0 = (W: number, H: number): Box => ({ W, H, ox: 0, oy: 0 });
  return [
    sheet('ride-goat', GOAT, 31, goatSets()),
    sheet('ride-cow', COW, 31, cowSets()),
    sheet('ride-rooster', ROO, 35, roosterSets()),
    sheet('ride-bear', R0(BEAR_RW, BEAR_RH), BEAR_G, bearSets()),
    sheet('ride-frog', R0(FROG_RW, FROG_RH), FROG_G, frogSets()),
    sheet('ride-pony', PONY, 33, ponySets()),
    sheet('ride-whale', WHALE, 34, whaleSets()),
  ];
}
