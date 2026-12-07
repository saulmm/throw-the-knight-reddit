/**
 * The gem mole ride (the Crystal Canyon; sim CRIDES.kinds.mole: mode run,
 * BOOST "ACHOO!" blows them both up and on, once). The gem mole of
 * creatures.ts, now carrying the knight, seen from the side and facing right.
 * Same conventions as creatureRides.ts: the knight is not drawn here; the game
 * draws him on top in his riding pose, his centre at the sheet point `seat`
 * (ride frame 0) and `seats` (per animation and frame). The ground is the row
 * `feet`. The game enlarges the sheet 4x.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: the same mole as its creature sheet (warm brown fur, big pink star
 *   nose, pale digging paws, teal crystals on its back). It scrabbles along
 *   at a frantic dig-run, paws paddling, spraying crystal grit behind. The
 *   knight sits on its shoulders, in front of the crystals. The exaggerated
 *   feature stays the nose: it swells, then the ACHOO blasts a cloud of
 *   crystal dust down under its chin and hops them both up.
 * - Mood: startled at the mount, eager while it digs, sheepish at the toss.
 * - Box: 50 x 42: the creature sheet's 40 x 30 shifted 4 px right and 10 px
 *   down (headroom for the hop and the rider), room behind for grit. Ground
 *   row 39.
 * - Colours: those of the creature sheet, plus slate for grit.
 * - Read test at 1x: "a mole running with the knight on its back".
 * Method: as the salamander ride: each frame is built facing left in the
 * creature sheet's coordinates, shifted by the margin, then the masks are
 * mirrored before the light pass so the light stays upper left.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';
import type { Ramp } from './style';

/** The game puts the rider's centre this many px above the top of the creature's back (as creatureRides.ts). */
const SEAT_ABOVE = 8;
const W = 50;
const H = 42;
const OX = 4;
const OY = 10;
/** The ground row: the creature sheet's row 29 shifted down by OY. */
const FEET = 29 + OY;

const K: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['earth', 0],
  p: ['pig', 2],
  P: ['pig', 1],
  t: ['teal', 3],
  T: ['teal', 2],
};

type Eye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze';
const EYES: Record<Eye, readonly string[]> = {
  open: ['K..K', 'K..K'],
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
  hy?: number;
  /** Nose: -1 scrunched, 0 rest, 1.4 swollen. */
  nose?: number;
  eye: Eye;
  mouth: 'smile' | 'o' | 'open' | 'grin';
  /** Dig-run phase 0-3 (front and back paws paddle in turn), or -1 standing. */
  step?: number;
  air?: boolean;
  /** Crystal grit thrown back: 0 none, 1-3 growing. */
  grit?: number;
  /** The sneeze cloud under its chin: 0 none, 1 a burst, 2 the big one. */
  achoo?: number;
  /** Seat lift (px): he bounces off its back. */
  lift?: number;
};

type Frame = { img: Img; seat: [number, number] };

function frame(o: Pose): Frame {
  const by = o.bob ?? 0;
  const hy = o.hy ?? 0;
  const nz = o.nose ?? 0;
  const step = o.step ?? -1;
  const swing = step < 0 ? 0 : ([2, 0, -2, 0][step % 4] ?? 0);
  const air = o.air === true;
  const crys = L('crys', 'teal', 0.5, 1);
  for (const [x, h, tilt] of [
    [24, 9, -2],
    [29, 12, 0],
    [34, 8, 2],
  ] as const)
    crys.poly([
      [x - 2.5, 12 + by],
      [x - 2.5 + tilt * 0.5, 12 + by - h + 3],
      [x + tilt, 12 + by - h],
      [x + 2.5 + tilt * 0.5, 12 + by - h + 3],
      [x + 2.5, 12 + by],
    ]);
  const gem = L('gem', 'gem', 0.6, 1).poly([
    [36, 14 + by],
    [36, 9 + by],
    [37.5, 6 + by],
    [39, 9 + by],
    [39, 14 + by],
  ]);
  const pawB = L('pawB', 'skin', 0.8, 1);
  pawB.roundRect(28 - swing, 23 + by, 7, air ? 3 : 5 - by, 2);
  const body = L('body', 'earth', 1, 2).ellipse(23, 19 + by, 14, 9.5);
  const belly = clip(L('belly', 'earth', 1.2, 1).ellipse(21, 25 + by, 10, 4), body);
  const hcx = 11;
  const hcy = 17 + by - hy;
  const head = L('head', 'earth', 2, 2).ellipse(hcx, hcy, 9, 7.5);
  const muzzle = L('muzzle', 'skin', 2.2, 1).ellipse(hcx - 5, hcy + 2.5, 4.5, 3);
  const nose = L('nose', 'pig', 3, 1).ellipse(hcx - 9, hcy + 1.5, 3.8 + nz * 1.2, 3.2 + nz);
  const pawF = L('pawF', 'skin', 3.5, 1);
  pawF.roundRect(9 + swing, 23 + by - (air ? 2 : 0), 8, air ? 3 : 5 - by, 2.5);
  pawF.roundRect(19 - swing, 24 + by, 7, air ? 3 : 4 - by, 2);
  const layers: Layer[] = [crys, gem, pawB, body, belly, head, muzzle, nose, pawF];
  if ((o.grit ?? 0) > 0) {
    const d = o.grit ?? 0;
    const gl = L('grit', 'slate', 0.3, 1);
    gl.ellipse(38 + d * 2, 26 - d * 0.6, 1.4 + d * 0.5, 1.2 + d * 0.4);
    if (d > 1) gl.ellipse(34 + d, 28, 1.3, 1);
    layers.push(gl);
  }
  if ((o.achoo ?? 0) > 0) {
    const b = o.achoo ?? 0;
    const cl = L('achoo', 'teal', 0.2, 1);
    cl.ellipse(8, 28, 6 + b * 2, 2.5 + b);
    cl.ellipse(2, 25 - b, 2.5 + b, 2 + b * 0.6);
    cl.ellipse(14, 25 - b, 2.5 + b, 2 + b * 0.6);
    layers.push(cl);
  }
  const ps: P[] = [];
  const ey = hcy - 4;
  if (o.eye === 'open') ps.push({ x: hcx - 4, y: ey + 1, rows: EYES.open, key: K, keep: true });
  else
    for (const ex of [hcx - 6, hcx]) {
      const rows = EYES[o.eye];
      const big = (rows[0]?.length ?? 4) === 5;
      ps.push({ x: ex - (big ? 1 : 0), y: ey - 1 - (big ? 1 : 0), rows, key: K, keep: true });
    }
  const mouths: Record<Pose['mouth'], readonly string[]> = {
    smile: ['o...o', '.ooo.'],
    o: ['.oo.', 'oKKo', '.oo.'],
    open: ['.oooo.', 'oKKKKo', 'oKPPKo', '.oooo.'],
    grin: ['oooooo', 'oKKKKo', '.oooo.'],
  };
  ps.push({ x: hcx - 7, y: hcy + 4, rows: mouths[o.mouth], key: K });
  ps.push({ x: hcx - 10 - Math.round(nz), y: hcy, rows: ['.W.', 'p..'], key: K });
  ps.push({ x: 9 + swing, y: 27 + by - (air ? 2 : 0), rows: ['W.W.W'], key: K });
  ps.push({ x: 28, y: 2 + by, rows: ['t'], key: K });
  if ((o.achoo ?? 0) > 0) ps.push({ x: 3, y: 25, rows: o.achoo === 2 ? ['.t.W.t.', 'tTWtWTt', '.t.T.t.'] : ['.tWt.', 'tTWTt'], key: K });
  const patches: Patch[] = ps.map((p) => {
    const w = p.rows[0]?.length ?? 0;
    const x = p.x + OX;
    return { x: W - x - w, y: p.y + OY, rows: p.keep === true ? p.rows : p.rows.map((r) => [...r].reverse().join('')), key: p.key };
  });
  const img = compose({ w: W, h: H, layers: layers.map(mirror), patches, shadow: { cx: W - (22 + OX), y: FEET, rx: air ? 11 : 15 } });
  // The seat: on its shoulders, in front of the crystals.
  const sx = 17 + OX;
  return { img, seat: [W - 1 - sx, topAt(body, sx) - SEAT_ABOVE - (o.lift ?? 0)] };
}

type Sets = { name: string; frames: Frame[]; holds: number[] }[];

function moleSets(): Sets {
  const F = frame;
  return [
    {
      name: 'mount',
      frames: [F({ bob: 2, hy: -1, eye: 'wide', mouth: 'o', nose: 0.6 }), F({ bob: 0, hy: 1, eye: 'happy', mouth: 'grin', step: 0 })],
      holds: [8, 10],
    },
    {
      // The dig-run: paws paddling, the body rocking, crystal grit spraying back.
      name: 'ride',
      frames: [0, 1, 2, 3].map((i) => F({ bob: i % 2 === 1 ? -1 : 0, hy: i === 1 ? 1 : 0, eye: 'open', mouth: i === 2 ? 'grin' : 'smile', step: i, nose: i % 2 === 0 ? 0 : -0.4, grit: i + 1 > 3 ? 1 : i + 1 })),
      holds: [4, 4, 4, 4],
    },
    {
      name: 'act',
      frames: [
        // The inhale: nose swollen, head back.
        F({ bob: 2, hy: 3, nose: 1.4, eye: 'squeeze', mouth: 'o' }),
        // ACHOO: a cloud of crystal dust blasts under its chin and they both hop up.
        F({ bob: -6, hy: -1, nose: -0.6, eye: 'shut', mouth: 'open', air: true, achoo: 2 }),
      ],
      holds: [6, 12],
    },
    {
      name: 'toss',
      frames: [
        F({ bob: 2, hy: -2, eye: 'squeeze', mouth: 'smile', nose: 1 }),
        F({ bob: -2, hy: 2, eye: 'shut', mouth: 'open', achoo: 1, lift: 4 }),
        F({ bob: 0, hy: 1, eye: 'happy', mouth: 'grin', lift: 10 }),
      ],
      holds: [7, 4, 14],
    },
  ];
}

export type CreatureRideSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

/** The ride sheet ride-mole. Points as creatureRides.ts: `seat`, `seats`, `feet`, `size`. */
export function creatureRideSheetsCrystal(): CreatureRideSheet[] {
  const sets = moleSets();
  const seat = sets.find((s) => s.name === 'ride')?.frames[0]?.seat ?? [0, 0];
  const seats: Record<string, [number, number][]> = {};
  for (const s of sets) seats[s.name] = s.frames.map((f) => f.seat);
  return [
    {
      name: 'ride-mole',
      sets: sets.map((s) => ({ name: s.name, frames: s.frames.map((f) => f.img), holds: s.holds })),
      points: { seat, seats, feet: FEET, size: [W, H] },
    },
  ];
}
