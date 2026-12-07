/**
 * The salamander ride (the Ember Foothills; sim CRIDES.kinds.salamander:
 * mode run, BOOST "BURP!" hops him up). The lava salamander of
 * creatures.ts, now carrying the knight, seen from the side and facing
 * right. Same conventions as creatureRides.ts: the knight is not drawn here;
 * the game draws him on top in his riding pose, his centre at the sheet point
 * `seat` (ride frame 0) and `seats` (per animation and frame). The ground is
 * the row `feet`. The game enlarges the sheet 4x.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: the same salamander as its creature sheet (same palette, big round
 *   head, gold belly, dark spots, back flames, curled tail). It scuttles: a
 *   fast lizard trot, legs in diagonal pairs, the body rocking and the tail
 *   swinging. The exaggerated feature stays the head and the wide mouth: the
 *   BURP blasts a fireball down under its belly and hops them both up.
 * - Mood: startled at the mount, greedy glee while it runs, a smug flick at
 *   the toss.
 * - Box: 58 x 42: the creature sheet's 48 x 30 shifted 4 px right and 10 px
 *   down (headroom for the hop and the rider), room behind for dust. Ground
 *   row 39.
 * - Colours: those of the creature sheet, plus smoke for dust.
 * - Read test at 1x: "a fire lizard running with the knight on its back".
 * Method: as the goat (creatureRides.ts): each frame is built facing left in
 * the creature sheet's coordinates, shifted by the margin, then the masks are
 * mirrored before the light pass so the light stays upper left. Eyes keep
 * their rows (glint upper left).
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';
import type { Ramp } from './style';

/** The game puts the rider's centre this many px above the top of the creature's back (as creatureRides.ts). */
const SEAT_ABOVE = 8;
const W = 58;
const H = 42;
const OX = 4;
const OY = 10;
/** The ground row: the creature sheet's row 29 shifted down by OY. */
const FEET = 29 + OY;

const K: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['red', 0],
  p: ['pig', 2],
  f: ['fire', 1],
  y: ['fire', 2],
  Y: ['fire', 3],
};

type Eye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze';
const EYES: Record<Eye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['o...', '.oo.', '..oo', '.oo.', 'o...'],
};

type P = Patch & { keep?: boolean };

/** A layer whose shape calls take the creature sheet's coordinates (facing left), shifted by the margin. */
class OL extends Layer {
  override ellipse(cx: number, cy: number, rx: number, ry: number): this {
    return super.ellipse(cx + OX, cy + OY, rx, ry);
  }
  override roundRect(x0: number, y0: number, w: number, h: number, r: number): this {
    return super.roundRect(x0 + OX, y0 + OY, w, h, r);
  }
  override capsule(x0: number, y0: number, x1: number, y1: number, r: number): this {
    return super.capsule(x0 + OX, y0 + OY, x1 + OX, y1 + OY, r);
  }
  override poly(points: readonly (readonly [number, number])[]): this {
    return super.poly(points.map(([x, y]) => [x + OX, y + OY] as const));
  }
}
const L = (name: string, ramp: Ramp, z: number, band = 1, noOutline = false): OL => new OL(name, W, H, ramp, z, band, noOutline);

function mirror(l: Layer): Layer {
  const out = new Layer(l.name, l.w, l.h, l.ramp, l.z, l.band, l.noOutline);
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (l.has(x, y)) out.set(l.w - 1 - x, y);
  return out;
}

function clip(l: Layer, inside: Layer): Layer {
  for (let i = 0; i < l.mask.length; i++) if (inside.mask[i] !== 1) l.mask[i] = 0;
  return l;
}

function topAt(l: Layer, x: number): number {
  for (let y = 0; y < l.h; y++) if (l.has(x, y)) return y;
  return -1;
}

type Pose = {
  bob?: number;
  /** Head up (px). */
  hy?: number;
  /** Cheeks: 0 rest, up to 1.5 puffed round (the inhale). */
  puff?: number;
  eye: Eye;
  mouth: 'smile' | 'grin' | 'open' | 'o';
  /** Trot phase 0-3 (diagonal pairs swap at 0 and 2; 1 and 3 pass with the feet lifted), or -1 standing. */
  step?: number;
  /** In the air (the hop): legs tucked under. */
  air?: boolean;
  /** Tail tip lift (px). */
  tail?: number;
  /** Back flames height (px). */
  flame?: number;
  /** Dust behind: 0 none, 1-3 growing. */
  dust?: number;
  /** The burp's fireball blasting down under the belly: 0 none, 1 a burst, 2 the big one. */
  burp?: number;
  /** Seat lift (px): he bounces off its back. */
  lift?: number;
};

type Frame = { img: Img; seat: [number, number] };

function frame(o: Pose): Frame {
  const by = o.bob ?? 0;
  const hy = o.hy ?? 0;
  const puff = o.puff ?? 0;
  const tl = o.tail ?? 0;
  const fl = o.flame ?? 2;
  const step = o.step ?? -1;
  // Legs in diagonal pairs (facing left, forward is -x): the front-left with the back-right.
  const swing = step < 0 ? 0 : [2, 0, -2, 0][step % 4] ?? 0;
  const lift = step === 1 || step === 3 ? 1 : 0;
  const legH = (base: number): number => (o.air === true ? 3 : base - by);
  const legB = L('legB', 'red', 0.5, 1);
  legB.roundRect(17 - swing, 22 + by, 4, legH(6) - lift, 1.5);
  legB.roundRect(33 + swing, 22 + by, 4, legH(6) - lift, 1.5);
  const legF = L('legF', 'red', 2.5, 1);
  legF.roundRect(13 + swing, 23 + by, 5, legH(5) - lift, 2);
  legF.roundRect(29 - swing, 23 + by, 5, legH(5) - lift, 2);
  const tail = L('tail', 'red', 0.8, 1);
  tail.capsule(36, 21 + by, 43, 18 + by - tl * 0.5, 3.2);
  tail.capsule(43, 18 + by - tl * 0.5, 45, 11 + by - tl, 2.2);
  tail.capsule(45, 11 + by - tl, 42, 7 + by - tl, 1.6);
  const body = L('body', 'red', 1, 2).ellipse(26, 19 + by, 13, 6.5);
  const belly = clip(L('belly', 'gold', 1.2, 1).ellipse(25, 24 + by, 11, 3.5), body);
  const spots = L('spots', 'basalt', 1.4, 0, true);
  spots.ellipse(31, 16 + by, 1.5, 1.2);
  spots.ellipse(36, 19 + by, 1.2, 1);
  spots.ellipse(20, 19 + by, 1.3, 1);
  clip(spots, body);
  const hcx = 11;
  const hcy = 16 + by - hy;
  const head = L('head', 'red', 3, 2).ellipse(hcx, hcy, 9.5 + puff, 7.5 + puff * 0.8);
  const chin = clip(L('chin', 'gold', 3.2, 1).ellipse(hcx - 1, hcy + 6 + puff * 0.6, 7 + puff, 2.6), head);
  const layers: Layer[] = [legB, tail, body, belly, spots, legF, head, chin];
  // Back flames: only behind the rider (the saddle spot stays clear), licking higher as it runs.
  if (fl > 0) {
    const flames = L('flames', 'fire', 0.9, 1);
    for (const [x, k] of [
      [35, 1],
      [39, 0.8],
    ] as const)
      flames.poly([
        [x - 2.5, 16 + by],
        [x + 1, 15 + by - (fl + 2) * k],
        [x + 2.5, 17 + by],
      ]);
    layers.push(flames);
  }
  if ((o.dust ?? 0) > 0) {
    const d = o.dust ?? 0;
    const dl = L('dust', 'smoke', 0.3, 1, true);
    dl.ellipse(44 + d * 2, 27 - d * 0.5, 1.5 + d * 0.6, 1.2 + d * 0.4);
    if (d > 1) dl.ellipse(40 + d, 28.5, 1.3, 1);
    layers.push(dl);
  }
  if ((o.burp ?? 0) > 0) {
    // The fireball bursts on the ground under its chest: a flat round blast, red outside, gold in.
    const b = o.burp ?? 0;
    const fb = L('burp', 'fire', 0.2, 1);
    fb.ellipse(14, 28, 6 + b * 2, 2.5 + b);
    fb.ellipse(9, 26 - b, 2.5 + b, 2 + b * 0.6);
    fb.ellipse(20, 26 - b, 2.5 + b, 2 + b * 0.6);
    layers.push(fb);
  }
  const ps: P[] = [];
  const ey = hcy - 5 - Math.round(puff * 0.5);
  for (const ex of [hcx - 7, hcx]) {
    const rows = EYES[o.eye];
    const big = (rows[0]?.length ?? 4) === 5;
    ps.push({ x: ex - (big ? 1 : 0), y: ey - (big ? 1 : 0), rows, key: K, keep: true });
  }
  if (o.eye !== 'wide' && puff <= 0) ps.push({ x: hcx - 8, y: ey + 5, rows: ['pp.......pp'], key: K });
  if (puff > 0) ps.push({ x: hcx - 9, y: ey + 5, rows: ['ppp.......ppp'], key: K });
  const my = hcy + 2;
  const mouths: Record<Pose['mouth'], readonly string[]> = {
    smile: ['o.........', '.oooooooo.'],
    grin: ['oooooooooo', 'oKKKKKKKKo', '.oKKKKKKo.'],
    open: ['.oooooooo.', 'oKKKKKKKKo', 'oKfffffKKo', 'oKKffffKKo', '.oKKKKKKo.'],
    o: ['..ooo..', '.oKKKo.', '..ooo..'],
  };
  ps.push({ x: hcx - (o.mouth === 'o' ? 5 : 9), y: my, rows: mouths[o.mouth], key: K });
  if (fl > 1) ps.push({ x: 35, y: 14 + by - fl, rows: ['y...y'], key: K });
  if ((o.burp ?? 0) > 0) ps.push({ x: 8, y: 26, rows: o.burp === 2 ? ['.yyYYYyy.', 'yYYWWWYYy', '.yyYYYyy.'] : ['.yYYy.', 'yYWWYy'], key: K });
  // Compose facing right: masks mirrored, patches moved by the margin and mirrored (eyes keep their rows).
  const patches: Patch[] = ps.map((p) => {
    const w = p.rows[0]?.length ?? 0;
    const x = p.x + OX;
    return { x: W - x - w, y: p.y + OY, rows: p.keep === true ? p.rows : p.rows.map((r) => [...r].reverse().join('')), key: p.key };
  });
  const air = o.air === true;
  const img = compose({ w: W, h: H, layers: layers.map(mirror), patches, shadow: { cx: W - (24 + OX), y: FEET, rx: air ? 12 : 17 } });
  // The seat: the middle of its back (the creature sheet's point seat [27, 12]), measured on the body.
  const sx = 27 + OX;
  return { img, seat: [W - 1 - sx, topAt(body, sx) - SEAT_ABOVE - (o.lift ?? 0)] };
}

type Sets = { name: string; frames: Frame[]; holds: number[] }[];

function salamanderSets(): Sets {
  const F = frame;
  return [
    {
      name: 'mount',
      frames: [
        // He lands on its back: it squashes flat, eyes wide, the flames puff up.
        F({ bob: 2, hy: -1, eye: 'wide', mouth: 'o', flame: 4, tail: 2 }),
        // A greedy grin and its first step.
        F({ bob: 0, hy: 1, eye: 'happy', mouth: 'grin', flame: 3, step: 0, tail: 1 }),
      ],
      holds: [8, 10],
    },
    {
      // The scuttle: a fast trot in diagonal pairs, the body rocking, the tail swinging, dust kicked back.
      name: 'ride',
      frames: [0, 1, 2, 3].map((i) =>
        F({ bob: i % 2 === 1 ? -1 : 0, hy: i === 1 ? 1 : 0, eye: 'open', mouth: i === 2 ? 'grin' : 'smile', step: i, tail: i < 2 ? 2 : 0, flame: 2 + (i % 2), dust: i + 1 > 3 ? 1 : i + 1 })
      ),
      holds: [4, 4, 4, 4],
    },
    {
      name: 'act',
      frames: [
        // The inhale: cheeks puffed round, head back, crouched.
        F({ bob: 2, hy: 2, puff: 1.5, eye: 'squeeze', mouth: 'o', flame: 4, tail: 2 }),
        // BURP: the fireball blasts down under its chest and they both hop up.
        F({ bob: -6, hy: -1, eye: 'shut', mouth: 'open', air: true, burp: 2, flame: 5, tail: 3 }),
      ],
      holds: [6, 12],
    },
    {
      name: 'toss',
      frames: [
        // It digs in, head down.
        F({ bob: 2, hy: -2, eye: 'squeeze', mouth: 'smile', flame: 3, tail: 3 }),
        // A big flick of the back: the tail whips up, he pops off its back.
        F({ bob: -2, hy: 2, eye: 'shut', mouth: 'grin', flame: 5, tail: 5, lift: 4 }),
        // A smug little burp after him.
        F({ bob: 0, hy: 1, eye: 'happy', mouth: 'open', flame: 3, tail: 2, burp: 1, lift: 10 }),
      ],
      holds: [7, 4, 14],
    },
  ];
}

export type CreatureRideSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

/** The ride sheet ride-salamander. Points as creatureRides.ts: `seat`, `seats`, `feet`, `size`. */
export function creatureRideSheetsC(): CreatureRideSheet[] {
  const sets = salamanderSets();
  const seat = sets.find((s) => s.name === 'ride')?.frames[0]?.seat ?? [0, 0];
  const seats: Record<string, [number, number][]> = {};
  for (const s of sets) seats[s.name] = s.frames.map((f) => f.seat);
  return [
    {
      name: 'ride-salamander',
      sets: sets.map((s) => ({ name: s.name, frames: s.frames.map((f) => f.img), holds: s.holds })),
      points: { seat, seats, feet: FEET, size: [W, H] },
    },
  ];
}
