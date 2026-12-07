/**
 * The zone specials of batch 1: three themed bombs, a siege ballista, a
 * windmill, and a bell tower. Same rules as bombs.ts and rides.ts. Second
 * pass (review: the elements must read as foreground things you use, and
 * the bombs must be told from black bombs at a glance in flight).
 *
 * Design (pixel-drawing skill, section 1):
 * - All three bombs are the size of bomb-big (26 x 28), each with its own
 *   colour and silhouette, never a plain round ball:
 *   - bomb-firework (Siege Camp): a tall red rocket tube with gold bands, a
 *     blue nose cone, blue fins, and a lit fuse star on its right side that
 *     throws coloured sparkles. Cheeky, excited face.
 *   - bomb-hay (Mill Fields): a square golden hay bale with straw ends on
 *     top, straw strokes, two red rope bands, and a face between the ropes.
 *     Sleepy and content, a straw stalk in its mouth.
 *   - bomb-bell (Village): a bright bronze bell with a flared lip, a gold
 *     rim, an iron clapper swinging under it, the fuse out of its crown.
 *     Proud face: lids lowered, a round singing mouth.
 *   The body circle has radius (w - 4) / 2 - 1 and sits 2 rows above the
 *   bottom; animations and frame counts are those of bomb-small.
 * - ride-ballista (44 x 52) and ride-ballista-act (44 x 66): a red-painted
 *   siege carriage on two big wheels, a wooden groove at 40 degrees, a bow
 *   with iron tips, a red and gold pennant on the back that waves. The face
 *   is on the front plank. Hold: the arms flex back (anticipation); fire:
 *   they snap forward with a flash and streaks (impact).
 * - special-windmill (96 x 120): a warm tan tower, a blue cap, four red
 *   cloth sails on wooden lattices, a big face with outlined eyes. The sails
 *   turn behind the tower so the face is never covered. Fling: a wind-up
 *   (sails back, eyes wide), then the whip with streaks and a delighted face.
 * - special-belltower (48 x 112): a red brick tower, a blue slate spire, an
 *   open belfry with a big bronze bell, a big face under the sill. Ring: the
 *   bell pulled back (anticipation), then a hard swing with a DONG flash and
 *   gold sound rings (impact).
 * - Elements use full-saturation ramps with dark outlines, never the pale
 *   stone and smoke tones of the backdrop.
 * - The windmill and the bell tower are enlarged 4x (points.upscale), not
 *   6x, to save texture memory.
 * Read test at 1x: "a firework bomb", "a hay bale bomb", "a bell bomb",
 * "a ballista", "a windmill", "a bell tower".
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';
import type { Ramp } from './style';

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  M: ['ink', 1],
  y: ['fire', 3],
  o: ['fire', 2],
  f: ['fire', 1],
  s: ['steel', 3],
  S: ['steel', 2],
  k: ['steel', 0],
  m: ['steel', 1],
  R: ['red', 0],
  r: ['red', 1],
  c: ['red', 3],
  t: ['red', 2],
  g: ['gold', 2],
  h: ['gold', 3],
  G: ['gold', 1],
  O: ['gold', 0],
  e: ['earth', 3],
  E: ['earth', 1],
  w: ['wood', 0],
  d: ['wood', 1],
  l: ['stone', 2],
  n: ['stone', 1],
  z: ['ink', 3],
  B: ['sky', 1],
  p: ['sky', 3],
  P: ['purple', 3],
  b: ['blue', 3],
};

const SPARKS = [
  ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'],
  ['y...y', '.yoy.', '..W..', '.yoy.', 'y...y'],
  ['.....', '..o..', '.oWo.', '..o..', '.....'],
  ['..y..', 'y.o.y', '.oWo.', 'y.o.y', '..y..'],
];

/** The firework's fuse star: bigger, five points, in turn with a smaller twinkle. */
const STARS = [
  ['...y...', '...W...', 'yyWWWyy', '.yWWWy.', '.yW.Wy.', 'y.....y'],
  ['.......', '...y...', '..yWy..', '.yWWWy.', '..y.y..', '.......'],
];

/** One pixel patch. */
const px = (x: number, y: number, ch: string, key: Readonly<Record<string, Tone>> = KEY): Patch => ({ x: Math.round(x), y: Math.round(y), rows: [ch], key });

/** Clears a layer's pixels outside another layer's mask. */
function clipTo(l: Layer, to: Layer, inset = 0): void {
  for (let i = 0; i < l.mask.length; i++) {
    if (to.mask[i] !== 1) {
      l.mask[i] = 0;
      continue;
    }
    if (inset > 0) {
      const x = i % l.w;
      const y = Math.floor(i / l.w);
      if (!to.has(x - 1, y) || !to.has(x + 1, y) || !to.has(x, y - 1) || !to.has(x, y + 1)) l.mask[i] = 0;
    }
  }
}

function zzPatch(x: number, y: number, step: number): Patch {
  return { x, y: Math.max(0, y - step), rows: step % 2 === 0 ? ['zzz', '.z.', 'zzz'] : ['zz', 'zz'], key: KEY };
}

const SWEAT = ['.B.', 'BpB', 'BpB', '.B.'];
const mirror = (rows: readonly string[]): string[] => rows.map((r) => [...r].reverse().join(''));

// ---------------------------------------------------------------------------
// The themed bombs

export type SpecialBombKind = 'firework' | 'hay' | 'bell' | 'puffer' | 'cog' | 'pudding' | 'coconut';
const BOMB_W = 26;
const BOMB_H = 28;
const BODY: Record<SpecialBombKind, Ramp> = { firework: 'red', hay: 'gold', bell: 'earth', puffer: 'gold', cog: 'steel', pudding: 'walnut', coconut: 'wood' };

type Mood = 'calm' | 'blink' | 'sleep' | 'wake' | 'look' | 'panic' | 'relief' | 'laugh';

type Pose = {
  mood?: Mood;
  /** Body squash: positive flattens, negative stretches (px). */
  bob?: number;
  spark?: number;
  flash?: boolean;
  dx?: number;
  zz?: number;
  sigh?: number;
  /** The fuse wipes the brow: 1 across, 2 wiped with a drop flicked off. */
  wipe?: number;
};

/** bomb-big's eye set (3 wide, 4 tall), so the faces read at the same size. */
const EYES: Record<Mood, readonly string[]> = {
  calm: ['WWW', 'KWW', 'KWW', 'WWW'],
  blink: ['...', '...', '...', 'LLL'],
  sleep: ['...', '...', 'LLL', '...'],
  wake: ['WWWW', 'WKKW', 'WKKW', 'WWWW'],
  look: ['KWW', 'KWW', 'WWW', 'WWW'],
  panic: ['WWWW', 'WWKW', 'WWWW', '.WW.'],
  relief: ['....', '.LL.', 'L..L', '....'],
  laugh: ['....', '.LL.', 'L..L', '....'],
};

const REST_EYES: Record<SpecialBombKind, readonly string[]> = {
  // Excited: big pupils, eyes wide open.
  firework: ['WWW', 'KKW', 'KKW', 'WWW'],
  // Sleepy and content: heavy lids.
  hay: ['...', 'LLL', 'KWW', 'WWW'],
  // Proud: lids lowered, nose in the air.
  bell: ['LLL', 'KWW', 'KWW', 'WWW'],
  // zones5a. The pufferfish: round worried fish eyes, pupils low.
  puffer: ['WWW', 'WWW', 'WKK', 'WKK'],
  // The cog: a stern squint, one bolt-like pupil.
  cog: ['LLL', 'WKW', 'WKW', 'WWW'],
  // Jolly and wobbly: round eyes looking up.
  pudding: ['KKW', 'KKW', 'WWW', 'WWW'],
  // Cocky: one lid down, a bonk waiting to happen.
  coconut: ['...', 'LLL', 'KKW', 'WWW'],
};

const MOUTHS: Record<SpecialBombKind, Record<Mood, readonly string[]>> = {
  firework: {
    calm: ['LLLLL', 'LMMtL', '.LLL.'],
    blink: ['LLLLL', 'LMMtL', '.LLL.'],
    sleep: ['.LL.'],
    wake: ['MMM', 'MMM'],
    look: ['LMML', '.LL.'],
    panic: ['L.L.L', '.L.L.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', 'LMttL', '.LLL.'],
  },
  hay: {
    calm: ['L...L', '.LLL.'],
    blink: ['L...L', '.LLL.'],
    sleep: ['.LL.'],
    wake: ['MMM', 'MMM'],
    look: ['LLL'],
    panic: ['L.L.L', '.L.L.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', '.LtL.'],
  },
  pudding: {
    calm: ['LLLLL', 'LMMML', '.LtL.'],
    blink: ['LLLLL', 'LMMML', '.LtL.'],
    sleep: ['.LL.'],
    wake: ['MMM', 'MMM'],
    look: ['LLL'],
    panic: ['L.L.L', '.L.L.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', 'LMttL', '.LLL.'],
  },
  coconut: {
    calm: ['....L', 'LLLL.'],
    blink: ['....L', 'LLLL.'],
    sleep: ['.LL.'],
    wake: ['MMM', 'MMM'],
    look: ['LLL'],
    panic: ['L.L.L', '.L.L.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', '.LtL.'],
  },
  bell: {
    calm: ['.LL.', 'LMML', 'LMtL', '.LL.'],
    blink: ['.LL.', 'LMML', 'LMtL', '.LL.'],
    sleep: ['.LL.'],
    wake: ['MMM', 'MMM'],
    look: ['.L.', 'LML', '.L.'],
    panic: ['L.L.L', '.L.L.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', 'LMtML', '.LLL.'],
  },
  // zones5a. The pufferfish: a little pursed fish mouth that becomes a round O when it puffs.
  puffer: {
    calm: ['.LL.', 'LttL', '.LL.'],
    blink: ['.LL.', 'LttL', '.LL.'],
    sleep: ['.LL.'],
    wake: ['.LL.', 'LMML', 'LMML', '.LL.'],
    look: ['.LL.', 'LMML', '.LL.'],
    panic: ['.LLL.', 'LMMML', 'LMMML', '.LLL.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', '.LtL.'],
  },
  cog: {
    calm: ['LLLLL'],
    blink: ['LLLLL'],
    sleep: ['.LL.'],
    wake: ['MMM', 'MMM'],
    look: ['LLL'],
    panic: ['L.L.L', '.L.L.'],
    relief: ['LLLL'],
    laugh: ['LLLLL', 'LMMML', '.LLL.'],
  },
};

/** One themed bomb frame. */
export function specialBombFrame(kind: SpecialBombKind, p: Pose = {}): Img {
  const w = BOMB_W;
  const h = BOMB_H;
  const mood = p.mood ?? 'calm';
  const bob = p.bob ?? 0;
  const flash = p.flash === true;
  const r = (w - 4) / 2 - 1;
  const cx = w / 2 - 1 + (p.dx ?? 0);
  const cy = h - r - 2 + bob * 0.5;
  /** The bottom row of the body. */
  const bottom = h - 2;
  const ramp: Ramp = flash ? 'ink' : BODY[kind];
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  const body = new Layer('body', w, h, ramp, 2, 1);
  layers.push(body);
  // Fuse base and the face's place, set per kind.
  let fx: number;
  let fy: number;
  let ex: number;
  let ey: number;
  /** The fuse tip at rest. */
  let tip: [number, number];
  if (kind === 'firework') {
    // A tall tube (squash: shorter and wider), a nose cone, fins at its foot.
    const tw = 13 + bob * 0.6;
    const th = 17 - bob;
    const y0 = bottom - th;
    body.roundRect(cx - tw / 2, y0, tw, th, 3);
    const cone = new Layer('cone', w, h, flash ? 'ink' : 'blue', 3, 1);
    cone.poly([
      [cx - tw / 2 - 1, y0 + 1.5],
      [cx + tw / 2 + 1, y0 + 1.5],
      [cx + 0.6, y0 - 6.5],
      [cx - 0.6, y0 - 6.5],
    ]);
    const fins = new Layer('fins', w, h, flash ? 'ink' : 'blue', 1, 0);
    fins
      .poly([
        [cx - tw / 2 + 1, bottom - 8],
        [cx - tw / 2 - 4.5, bottom - 1],
        [cx - tw / 2 - 4, bottom + 1],
        [cx - tw / 2 + 1, bottom - 1],
      ])
      .poly([
        [cx + tw / 2 - 1, bottom - 8],
        [cx + tw / 2 + 4.5, bottom - 1],
        [cx + tw / 2 + 4, bottom + 1],
        [cx + tw / 2 - 1, bottom - 1],
      ]);
    layers.push(cone, fins);
    if (!flash) {
      // Two gold bands round the foot of the tube, under the face.
      const bands = new Layer('bands', w, h, 'gold', 2.5, 0, true);
      bands.roundRect(cx - tw / 2, bottom - 7.5, tw, 2, 0).roundRect(cx - tw / 2, bottom - 4, tw, 2, 0);
      clipTo(bands, body, 1);
      layers.push(bands);
    }
    fx = cx + tw / 2 - 0.5;
    fy = cy - 1;
    tip = [fx + 4, fy - 4];
    ex = Math.round(cx - 5.5);
    ey = Math.round(y0 + 4);
  } else if (kind === 'hay') {
    // A square bale with rounded corners and straw ends along its top.
    const bw = 21 + bob * 0.6;
    const bh = 16 - bob;
    const y0 = bottom - bh;
    body.roundRect(cx - bw / 2, y0, bw, bh, 3);
    for (const [ox, len] of [
      [-7, 2],
      [-3.5, 2.5],
      [0.5, 1.5],
      [4.5, 2.5],
      [8, 1.5],
    ] as const)
      body.poly([
        [cx + ox - 1.6, y0 + 1],
        [cx + ox + 0.2, y0 - len],
        [cx + ox + 1.6, y0 + 1],
      ]);
    if (!flash) {
      // Two red rope bands round the bale, outlined so they read.
      const rope = new Layer('rope', w, h, 'red', 3, 0);
      rope.roundRect(cx - 8.5, y0 - 0.5, 3, bh + 1, 0.5).roundRect(cx + 5.5, y0 - 0.5, 3, bh + 1, 0.5);
      layers.push(rope);
      // Straw strokes, kept off the face.
      const S = (x: number, y: number, row: string): Patch => ({ x: Math.round(cx + x), y: Math.round(y0 + y), rows: [row], key: KEY });
      patches.push(S(-5, 2, 'GG.G'), S(-10, 5, 'GG'), S(-10, 10, 'G.G'), S(-4, bh - 2, 'GG.GG'), S(9, 4, 'G'), S(9, 9, 'GG'), S(-5, bh - 4, 'G'));
    }
    // The rope knot on top, where the fuse comes out.
    const knot = new Layer('knot', w, h, 'red', 4, 0);
    knot.roundRect(cx + 0.5 - 2, y0 - 2, 4, 3, 1);
    layers.push(knot);
    fx = cx + 0.5;
    fy = y0 - 2;
    tip = [fx + 4, fy - 3];
    ex = Math.round(cx - 4.5);
    ey = Math.round(y0 + 4);
  } else if (kind === 'puffer') {
    // zones5a. A round yellow pufferfish facing left, coral fins and a tail fin; it puffs up into a spiky ball when
    // the knight comes (wake, look, panic: the client plays those as he nears), ready to blow as a giant blast.
    const puffed = mood === 'wake' || mood === 'look' || mood === 'panic' || flash;
    const rx = puffed ? 11 : 9 + bob * 0.3;
    const ry = puffed ? 11 : 7.5 - bob * 0.4;
    const fcy = bottom - ry - (puffed ? 0 : 1);
    body.ellipse(cx - 1, fcy, rx, ry);
    const fins = new Layer('fins', w, h, flash ? 'ink' : 'coral', 1, 0);
    // The tail fin at the right, and a little side fin.
    fins.poly([
      [cx + rx - 3, fcy],
      [cx + rx + 3, fcy - 4.5],
      [cx + rx + 3, fcy + 4.5],
    ]);
    layers.push(fins);
    if (!flash) {
      // Brown spots on the back; spines all round, long when puffed.
      const spots = new Layer('spots', w, h, 'earth', 2.5, 0, true);
      spots.ellipse(cx + 3, fcy - ry * 0.45, 1.3, 1.1).ellipse(cx + 6, fcy - ry * 0.1, 1.1, 1).ellipse(cx - 1, fcy - ry * 0.7, 1, 0.9);
      clipTo(spots, body, 1);
      layers.push(spots);
      const n = puffed ? 14 : 9;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.05 + (1.9 * i) / n) - Math.PI / 2;
        const len = puffed ? 2.4 : 1.2;
        const x0 = cx - 1 + Math.cos(a) * rx;
        const y0 = fcy + Math.sin(a) * ry;
        const x1 = cx - 1 + Math.cos(a) * (rx + len);
        const y1 = fcy + Math.sin(a) * (ry + len);
        if (x1 > cx + rx - 2 && Math.abs(y1 - fcy) < 4) continue;
        patches.push(px(x1, y1, 'O'), ...(puffed ? [px((x0 + x1) / 2, (y0 + y1) / 2, 'G')] : []));
      }
      // A pale belly band.
      patches.push({ x: Math.round(cx - rx * 0.6), y: Math.round(fcy + ry - 3), rows: ['h'.repeat(Math.max(4, Math.round(rx * 1.1)))], key: KEY });
    }
    fx = cx + 1;
    fy = fcy - ry + 0.5;
    tip = [fx + 4, fy - 3];
    ex = Math.round(cx - rx + 2);
    ey = Math.round(fcy - 3);
  } else if (kind === 'cog') {
    // zones5a. A steel cog with eight chunky square teeth and a brass ring inside them; the face sits on the cog's plate.
    const R = 11 - Math.max(0, bob) * 0.3;
    const gcy = bottom - R + 0.5;
    const turn = ((p.spark ?? 0) % 4) * 0.03;
    const ring = new Layer('ring', w, h, 'brass', 2.5, 0, true);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - gcy;
        const rad = Math.hypot(dx, dy);
        const on = ((((Math.atan2(dy, dx) / (2 * Math.PI)) * 8 + turn) % 1) + 1) % 1 < 0.56;
        if (rad <= (on ? R : R - 3)) body.set(x, y);
        if (!flash && rad <= R - 4 && rad > R - 5.3) ring.set(x, y);
      }
    if (!flash) {
      layers.push(ring);
      // Four rivets on the ring.
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        patches.push(px(cx + Math.cos(a) * (R - 4.6), gcy + Math.sin(a) * (R - 4.6), 'h'));
      }
    }
    fx = cx + 0.5;
    fy = gcy - R;
    tip = [fx + 4, fy - 3];
    ex = Math.round(cx - 5.5);
    ey = Math.round(gcy - 4);
  } else if (kind === 'pudding') {
    // A round plum pudding dome, custard poured over its top in drips, a sprig of holly with red berries.
    const pw = 11 + bob * 0.4;
    const ph = 10 - bob * 0.6;
    body.ellipse(cx, bottom - ph + 1, pw, ph);
    body.roundRect(cx - pw, bottom - 4, pw * 2, 4, 1.5);
    if (!flash) {
      const custard = new Layer('custard', w, h, 'smoke', 3, 1);
      custard.ellipse(cx, bottom - ph * 1.55, pw * 0.82, ph * 0.5);
      for (const [dx, len] of [
        [-7, 4],
        [-2.5, 6],
        [3, 3.5],
        [7, 5],
      ] as const)
        custard.capsule(cx + dx, bottom - ph * 1.5, cx + dx, bottom - ph * 1.5 + len, 1.3);
      layers.push(custard);
      const holly = new Layer('holly', w, h, 'leaf', 4, 0);
      holly.ellipse(cx - 4, bottom - ph * 2 + 0.5, 3, 1.6).ellipse(cx + 1, bottom - ph * 2 - 0.5, 3, 1.6);
      layers.push(holly);
      patches.push({ x: Math.round(cx - 2), y: Math.round(bottom - ph * 2 - 1), rows: ['tt', 'tc'], key: KEY });
      // Plums and raisins showing through the sponge.
      patches.push(px(cx - 8, bottom - 4, 'w'), px(cx + 7, bottom - 5, 'w'), px(cx - 5, bottom - 2, 'w'), px(cx + 4, bottom - 2, 'w'));
    }
    fx = cx + 3;
    fy = bottom - ph * 2;
    tip = [fx + 4, fy - 3];
    ex = Math.round(cx - 4.5);
    ey = Math.round(bottom - ph - 2);
  } else if (kind === 'coconut') {
    // A hairy brown coconut, a little egg-shaped, fibre strokes, a green leaf tuft on top.
    const rw = 10.5 + bob * 0.4;
    const rh = 10 - bob * 0.5;
    body.ellipse(cx, bottom - rh + 0.5, rw, rh);
    if (!flash) {
      const tuft = new Layer('tuft', w, h, 'leaf', 1.5, 0);
      tuft.capsule(cx - 1, bottom - rh * 2 + 1, cx - 6, bottom - rh * 2 - 3, 1.1).capsule(cx - 1, bottom - rh * 2 + 1, cx - 1, bottom - rh * 2 - 4, 1.1).capsule(cx, bottom - rh * 2 + 1, cx - 4, bottom - rh * 2 - 5, 1);
      layers.push(tuft);
      const S = (x: number, y: number, row: string): Patch => ({ x: Math.round(cx + x), y: Math.round(bottom - rh * 2 + y), rows: [row], key: KEY });
      patches.push(S(-7, 4, 'dd.d'), S(4, 3, 'd.dd'), S(-9, 9, 'd.d'), S(7, 9, 'dd'), S(-6, rh * 2 - 3, 'd.dd.d'), S(5, rh * 2 - 5, 'dd'));
    }
    fx = cx + 3;
    fy = bottom - rh * 2 + 1;
    tip = [fx + 4, fy - 3];
    ex = Math.round(cx - 4.5);
    ey = Math.round(bottom - rh - 2);
  } else {
    // A dome, sides that flare out, and a thick lip; the clapper swings under it.
    const sx = 1 + bob * 0.05;
    const sy = 1 - bob * 0.06;
    const B = (x: number, y: number): [number, number] => [cx + x * sx, bottom + y * sy];
    const outline: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = Math.PI + (i / 12) * Math.PI;
      outline.push(B(Math.cos(t) * 6.4, -15 + Math.sin(t) * 5.2));
    }
    outline.push(B(7, -11), B(8, -7.5), B(10.2, -5.2), B(11.6, -4), B(-11.6, -4), B(-10.2, -5.2), B(-8, -7.5), B(-7, -11));
    body.poly(outline);
    const lipY = bottom - 4.5 * sy;
    body.roundRect(cx - 11.8 * sx, lipY, 23.6 * sx, 2.5, 1);
    const clapper = new Layer('clapper', w, h, 'steel', 1, 0);
    const swing = (p.spark ?? 0) % 4 === 1 ? 1.5 : (p.spark ?? 0) % 4 === 3 ? -1.5 : 0;
    clapper.ellipse(cx + swing + 0.5, lipY + 3.2, 2, 1.8);
    layers.push(clapper);
    const crown = new Layer('crown', w, h, 'steel', 3, 0);
    const bt = bottom - 20.2 * sy;
    crown.roundRect(cx - 2.5, bt - 2, 5, 3.5, 1.2);
    layers.push(crown);
    if (!flash) {
      // A gold rim along the lip and a gold shine down the dome.
      patches.push({ x: Math.round(cx - 9), y: Math.round(lipY) + 1, rows: ['hhhhhh'], key: KEY });
      patches.push({ x: Math.round(cx - 4), y: Math.round(bt + 2), rows: ['.h', 'h.', 'h.', 'h.', 'h.'], key: KEY });
    }
    fx = cx + 0.5;
    fy = bt - 2;
    tip = [fx + 4, fy - 3];
    ex = Math.round(cx - 5.5);
    ey = Math.round(bottom - 14 + bob * 0.5);
  }
  if (!flash && kind === 'hay') patches.push({ x: Math.round(cx - 10), y: Math.round(cy - 6), rows: ['hh', 'h.'], key: KEY });
  // The fuse: a curl up and to the right; when wiping, it bends over the brow.
  const fuse = new Layer('fuse', w, h, 'earth', 4, 0);
  const wipe = p.wipe ?? 0;
  const tipX = wipe > 0 ? ex + (wipe === 1 ? 6 : 2) : tip[0];
  const tipY = wipe > 0 ? ey - 1 : tip[1];
  const arcY = Math.max(1, Math.min(fy, ey) - 3);
  if (wipe > 0) fuse.capsule(fx, fy, fx, arcY, 0.65).capsule(fx, arcY, tipX + 1.5, arcY, 0.65).capsule(tipX + 1.5, arcY, tipX, tipY, 0.65);
  else fuse.capsule(fx, fy, fx + 2, fy - 2.5, 0.65).capsule(fx + 2, fy - 2.5, tip[0], tip[1], 0.65);
  layers.push(fuse);
  if (!flash) {
    const key = { ...KEY, L: [BODY[kind], 0] as Tone };
    const eye = mood === 'calm' ? REST_EYES[kind] : EYES[mood];
    const ew = eye[0]?.length ?? 3;
    const gap = ew === 4 ? 1 : 2;
    const ox = ew === 4 ? ex - 1 : ex;
    patches.push({ x: ox, y: ey, rows: eye, key }, { x: ox + ew + gap, y: ey, rows: eye, key });
    if (mood === 'panic') patches.push({ x: ox - 1, y: ey - 2, rows: ['.L.', 'L..'], key }, { x: ox + 2 * ew + gap - 2, y: ey - 2, rows: ['.L.', '..L'], key });
    const mouth = MOUTHS[kind][mood];
    const mw = mouth[0]?.length ?? 2;
    const my = ey + eye.length + (mood === 'calm' || mood === 'blink' || mood === 'laugh' ? 0 : 1);
    const mx = Math.round(ox + ew + gap / 2 - mw / 2);
    patches.push({ x: mx, y: my, rows: mouth, key });
    if (kind === 'hay' && (mood === 'calm' || mood === 'blink')) patches.push({ x: mx - 3, y: my, rows: ['h..', '.hh'], key });
    if (mood !== 'panic' && mood !== 'sleep') patches.push(px(ox - 1, ey + eye.length - 1, 'c'), px(ox + 2 * ew + gap, ey + eye.length - 1, 'c'));
    if (mood === 'panic') patches.push({ x: Math.round(cx + 6), y: Math.round(ey - 3), rows: SWEAT, key });
    if (p.zz !== undefined) patches.push({ x: 0, y: Math.max(0, Math.round(ey - 6 - p.zz)), rows: p.zz % 2 === 0 ? ['zzzz', '..z.', '.z..', 'zzzz'] : ['zzz', '.z.', 'zzz'], key });
    if (wipe === 2) patches.push({ x: Math.max(0, ex - 4), y: Math.max(0, ey - 5), rows: SWEAT, key });
    if (wipe === 1) patches.push({ x: ex + 1, y: Math.max(0, ey - 2), rows: ['.B.', 'BpB', '.B.'], key });
    if (p.sigh !== undefined && p.sigh > 0) patches.push({ x: Math.max(0, ex - 3 - p.sigh), y: my, rows: p.sigh === 1 ? ['zz', 'zz'] : ['.zz.', 'zzzz', '.zz.'], key });
  }
  // The spark; the firework's is a bigger star with coloured sparkles.
  const sx = Math.round(tipX);
  const sy = Math.round(wipe > 0 ? tipY - 1 : tipY - 1);
  const sp = p.spark ?? 0;
  if (kind === 'firework' && wipe === 0) {
    const star = STARS[sp % 2] ?? ['y'];
    patches.push({ x: sx - 3, y: sy - 3, rows: star, key: KEY });
    const bits: readonly (readonly [number, number, string])[][] = [
      [[-4, 2, 'P'], [3, -4, 'b'], [-2, -4, 'h']],
      [[-4, -2, 'b'], [4, 1, 'P'], [0, 4, 'h']],
      [[-3, 3, 'h'], [4, -2, 'P'], [-4, -3, 'b']],
      [[-4, 0, 'P'], [2, 4, 'b'], [3, -4, 'h']],
    ];
    for (const [bx, by, ch] of bits[sp % 4] ?? []) patches.push(px(sx + bx, sy + by, ch));
  } else patches.push({ x: sx - 2, y: sy - 2, rows: SPARKS[sp % 4] ?? ['y'], key: KEY });
  return compose({ w, h, layers, patches, shadow: { cx, y: h - 1, rx: r * 0.9 } });
}

/** Exactly bomb-small's animations, frame counts, and holds. */
function specialBombAnims(kind: SpecialBombKind): FrameSet[] {
  const B = (p: Pose): Img => specialBombFrame(kind, p);
  return [
    {
      name: 'idle',
      frames: [B({ spark: 0 }), B({ spark: 1 }), B({ spark: 2, bob: 1 }), B({ spark: 3, bob: 1 }), B({ mood: 'blink', spark: 0 }), B({ spark: 1, bob: -0.5 })],
      holds: [7, 6, 6, 7, 4, 6],
    },
    { name: 'flash', frames: [B({ flash: true, spark: 0 }), B({ mood: 'wake', spark: 1, bob: -1 })], holds: [2, 2] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => B({ mood: 'sleep', spark: 2, bob: i % 2 === 0 ? 0 : 1, zz: i })), holds: [16, 16, 16, 16] },
    { name: 'wake', frames: [B({ mood: 'sleep', bob: 1, spark: 0 }), B({ mood: 'wake', bob: -1.5, spark: 1 }), B({ spark: 2 })], holds: [4, 8, 10] },
    { name: 'look', frames: [B({ mood: 'look', spark: 0 }), B({ mood: 'look', spark: 2, bob: 1 })], holds: [10, 10] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => B({ mood: 'panic', spark: i, dx: i % 2 === 0 ? -1 : 1, bob: i === 1 ? -1 : 0 })), holds: [3, 3, 3, 3] },
    { name: 'relieved', frames: [B({ mood: 'wake', spark: 0, bob: -1 }), B({ mood: 'relief', spark: 2, wipe: 1 }), B({ mood: 'relief', spark: 1, bob: 1, wipe: 2, sigh: 2 })], holds: [6, 14, 22] },
    { name: 'laugh', frames: [B({ mood: 'laugh', spark: 0, bob: 2.5 }), B({ mood: 'laugh', spark: 1, bob: -2.5 }), B({ mood: 'laugh', spark: 2, bob: 2 }), B({ mood: 'laugh', spark: 3, bob: -2 })], holds: [4, 6, 4, 6] },
    { name: 'laughStill', frames: [0, 1].map((i) => B({ mood: 'laugh', spark: i * 2 })), holds: [10, 10] },
  ];
}

// ---------------------------------------------------------------------------
// The ballista

const BAL_W = 44;
const BAL_H = 52;
const BAL_ACT_H = 66;
/** The groove's angle above the horizon (degrees). */
export const BALLISTA_ANGLE = 40;
const U: readonly [number, number] = [Math.cos((BALLISTA_ANGLE * Math.PI) / 180), -Math.sin((BALLISTA_ANGLE * Math.PI) / 180)];
const N: readonly [number, number] = [-U[1], U[0]];
/** Bow arms bend back by this much on hold, and the string is pulled back this far. */
const HOLD_BEND = 6.5;
const HOLD_PULL = 13;

type BMood = 'calm' | 'sleep' | 'look' | 'panic' | 'strain' | 'blast' | 'grin';
/** Big outlined eyes (5 x 5), so the face reads on the painted plank. */
const B_EYES: Record<BMood, readonly string[]> = {
  calm: ['.LLL.', 'LWWWL', 'LKKWL', 'LKKWL', '.LLL.'],
  sleep: ['.....', '.....', 'LLLLL', '.....', '.....'],
  look: ['.LLL.', 'LKKWL', 'LKKWL', 'LWWWL', '.LLL.'],
  panic: ['.LLL.', 'LWWWL', 'LWKWL', 'LWWWL', '.LLL.'],
  // Squeezed shut with effort: > <, the right eye mirrored.
  strain: ['L....', '.LL..', '...LL', '.LL..', 'L....'],
  blast: ['.....', '.LLL.', 'L...L', '.....', '.....'],
  grin: ['.LLL.', 'LWWWL', 'LKKWL', 'LKKWL', '.LLL.'],
};
const B_MOUTHS: Record<BMood, readonly string[]> = {
  calm: ['L....L', '.LLLL.'],
  sleep: ['.LL.'],
  look: ['.LL.', 'LMML', '.LL.'],
  panic: ['L.L.L.', '.L.L.L'],
  strain: ['LLLLLL', 'LWWWWL', 'LLLLLL'],
  blast: ['LLLLLL', 'LMMMML', '.LMtL.', '..LL..'],
  grin: ['.....L', 'LLLLL.'],
};

type BOpts = { h?: number; bob?: number; dx?: number; zz?: number; bend?: number; pull?: number; knight?: boolean; streak?: number; dust?: number; creak?: number; flag?: number; burst?: boolean };

/** The ballista's frame geometry: the groove's pivot on the carriage, and the bow's centre. */
function ballistaPivot(h: number, dx = 0, bob = 0): [number, number] {
  return [16 + dx, h - 25 + bob];
}
function bowCentre(h: number, dx = 0, bob = 0): [number, number] {
  const [x, y] = ballistaPivot(h, dx, bob);
  return [x + U[0] * 19, y + U[1] * 19];
}
/** Where the knight sits on the drawn string (the nock at hold), per sheet height. */
function ballistaSeat(h: number): [number, number] {
  const [bx, by] = bowCentre(h);
  const k = HOLD_BEND + HOLD_PULL;
  return [Math.round(bx - U[0] * k), Math.round(by - U[1] * k)];
}

/** The pennant on its pole, three waves. */
const FLAGS = [
  ['RRR....', 'RttRR..', 'RttttRR', 'RhhhRR.', 'RRR....'],
  ['RR.....', 'RtRRR..', 'RtttttR', 'RhhhhR.', 'RRRR...'],
  ['RRRR...', 'RttRRR.', 'RtttRRR', 'RhhRR..', 'RR.....'],
];

function ballistaFrame(mood: BMood, o: BOpts = {}): Img {
  const w = BAL_W;
  const h = o.h ?? BAL_H;
  const dx = o.dx ?? 0;
  const bob = o.bob ?? 0;
  const bend = o.bend ?? 3;
  const pull = o.pull ?? 0;
  const [pxx, pyy] = ballistaPivot(h, dx, bob);
  const at = (t: number, s = 0): [number, number] => [pxx + U[0] * t + N[0] * s, pyy + U[1] * t + N[1] * s];
  const patches: Patch[] = [];
  // Two big wooden wheels with iron hubs and spokes typed by hand.
  const wheels = new Layer('wheels', w, h, 'wood', 5, 1);
  for (const wx of [9.5, 31.5]) {
    wheels.ellipse(wx + dx, h - 7, 6.4, 6.4);
    patches.push({ x: Math.round(wx + dx) - 3, y: h - 10, rows: ['w..w..w', '.w.w.w.', '..www..', 'wwwSwww', '..www..', '.w.w.w.', 'w..w..w'], key: KEY });
  }
  // The carriage: a red-painted box with a gold trim and iron corner plates.
  const cart = new Layer('cart', w, h, 'red', 2, 1);
  cart.roundRect(2 + dx, h - 25 + bob * 0.5, 38, 15 - bob * 0.5, 3);
  patches.push({ x: 3 + dx, y: h - 13, rows: ['g'.repeat(36)], key: KEY });
  patches.push({ x: 2 + dx, y: h - 24, rows: ['SSS', 'Ss.', 'S..'], key: KEY }, { x: 37 + dx, y: h - 24, rows: ['SSS', '.sS', '..S'], key: KEY });
  // The pennant pole at the back, its flag waving.
  const pole = new Layer('pole', w, h, 'wood', 1.5, 0);
  pole.roundRect(4 + dx, h - 44 + bob, 2, 20, 0.5);
  patches.push({ x: 6 + dx, y: h - 44 + bob, rows: FLAGS[(o.flag ?? 0) % 3] ?? ['R'], key: KEY }, { x: 4 + dx, y: h - 46 + bob, rows: ['hh', 'GG'], key: KEY });
  // The strut under the groove.
  const strut = new Layer('strut', w, h, 'wood', 1, 0);
  strut.capsule(27 + dx, h - 22, ...at(13), 1.8);
  // The groove: a thick beam at 40 degrees with a channel and an iron cap.
  const stock = new Layer('stock', w, h, 'wood', 3, 1);
  const s0 = at(-3.5);
  const s1 = at(27);
  stock.poly([
    [s0[0] + N[0] * 3, s0[1] + N[1] * 3],
    [s1[0] + N[0] * 3, s1[1] + N[1] * 3],
    [s1[0] - N[0] * 3, s1[1] - N[1] * 3],
    [s0[0] - N[0] * 3, s0[1] - N[1] * 3],
  ]);
  for (let t = -1; t <= 25; t += 1) {
    const [gx, gy] = at(t, -0.6);
    patches.push(px(gx - 0.5, gy - 0.5, 'w'));
  }
  const cap = new Layer('cap', w, h, 'steel', 4, 1);
  cap.ellipse(...at(26.5), 3.3, 3.3);
  const winch = new Layer('winch', w, h, 'steel', 4, 1);
  winch.ellipse(...at(-2), 3, 3);
  // The bow: two arms from the bow centre, bent back by `bend`, with iron tips.
  const [bx, by] = bowCentre(h, dx, bob);
  const arms = new Layer('arms', w, h, 'wood', 5, 0);
  const tips: [number, number][] = [];
  for (const s of [-1, 1]) {
    const mid: [number, number] = [bx + N[0] * s * 6 - U[0] * bend * 0.35, by + N[1] * s * 6 - U[1] * bend * 0.35];
    const tipP: [number, number] = [bx + N[0] * s * 12 - U[0] * bend, by + N[1] * s * 12 - U[1] * bend];
    arms.capsule(bx, by, mid[0], mid[1], 2).capsule(mid[0], mid[1], tipP[0], tipP[1], 1.5);
    tips.push(tipP);
  }
  const fitting = new Layer('fitting', w, h, 'steel', 6, 1);
  fitting.ellipse(bx, by, 2.6, 2.6);
  // The bowstring: from tip to nock to tip; it shivers when `creak` is set.
  const shiver = o.creak !== undefined ? (o.creak % 2 === 0 ? 0.6 : -0.6) : 0;
  const nock: [number, number] = [bx - U[0] * (bend + pull) + N[0] * shiver, by - U[1] * (bend + pull) + N[1] * shiver];
  const string = new Layer('string', w, h, 'earth', 4.5, 0, true);
  const [t0, t1] = tips as [[number, number], [number, number]];
  string.capsule(t0[0], t0[1], nock[0], nock[1], 0.6).capsule(nock[0], nock[1], t1[0], t1[1], 0.6);
  for (const t of tips) patches.push({ x: Math.round(t[0]) - 1, y: Math.round(t[1]) - 1, rows: ['kk', 'kS'], key: KEY });
  // The face on the front plank, looking left.
  const key = { ...KEY, L: ['ink', 0] as Tone };
  const eye = B_EYES[mood];
  const ew = eye[0]?.length ?? 5;
  const ex = 11 + dx;
  const ey = h - 23 + Math.round(bob * 0.5);
  patches.push({ x: ex, y: ey, rows: eye, key }, { x: ex + ew + 3, y: ey, rows: mood === 'strain' ? mirror(eye) : eye, key });
  const mouth = B_MOUTHS[mood];
  const mw = mouth[0]?.length ?? 2;
  patches.push({ x: Math.round(ex + ew + 1.5 - mw / 2), y: ey + 6, rows: mouth, key });
  if (mood !== 'panic' && mood !== 'sleep') patches.push({ x: ex - 2, y: ey + 5, rows: ['cc'], key }, { x: ex + 2 * ew + 3, y: ey + 5, rows: ['cc'], key });
  if (mood === 'panic' || mood === 'strain') patches.push({ x: ex + 2 * ew + 5, y: ey - 3, rows: SWEAT, key });
  if (o.zz !== undefined) patches.push(zzPatch(8, ey - 9, o.zz));
  // He is on the string: his helmet and plume peek over the groove.
  if (o.knight === true) patches.push({ x: Math.round(nock[0]) - 3, y: Math.round(nock[1]) - 7, rows: ['..RR..', '.RcR..', '.kkkk.', 'kSSSSk', 'kSKKSk', 'kSSSSk', '.kkkk.'], key: KEY });
  // Creak marks at the top arm while it strains.
  if (o.creak !== undefined) {
    const [cx2, cy2] = tips[0] ?? [0, 0];
    patches.push({ x: Math.round(cx2) - 5, y: Math.max(0, Math.round(cy2) - 4 - (o.creak % 2)), rows: o.creak % 2 === 0 ? ['W.W', '.W.'] : ['.W', 'W.'], key: KEY });
  }
  // The snap: a white flash burst at the bow.
  if (o.burst === true) patches.push({ x: Math.round(bx) - 4, y: Math.round(by) - 4, rows: ['y..y..y', '.yyWyy.', '.yWWWy.', 'yWWWWWy', '.yWWWy.', '.yyWyy.', 'y..y..y'], key: KEY });
  // Speed streaks along the shot, ahead of the bow.
  const streak = o.streak ?? 0;
  for (let i = 0; i < streak; i++)
    for (const s of [-8, -3, 3, 8]) {
      const len = 4 + streak * 3 - Math.abs(s) * 0.3;
      for (let t = 3 + i * 3; t < 3 + i * 3 + len; t++) {
        const x = bx + U[0] * t + N[0] * s;
        const y = by + U[1] * t + N[1] * s;
        if (x >= 0 && x < w && y >= 0 && y < h) patches.push(px(x - 0.5, y - 0.5, i === 0 ? 'W' : 'p'));
      }
    }
  // Dust kicked back from the wheels on the recoil.
  if ((o.dust ?? 0) > 0) patches.push({ x: 0, y: h - 5 - (o.dust ?? 0), rows: ['.ll.', 'llll', '.ll.'], key: KEY });
  return compose({ w, h, layers: [strut, pole, cart, stock, cap, winch, string, arms, fitting, wheels], patches, shadow: { cx: 21 + dx, y: h - 1, rx: 19 } });
}

function ballistaAnims(): FrameSet[] {
  const F = ballistaFrame;
  return [
    // A breath, the pennant waving, the string shivering once.
    { name: 'idle', frames: [F('grin', { flag: 0 }), F('grin', { bob: 1, flag: 1 }), F('calm', { bob: 1, bend: 3.4, flag: 2, creak: 0 }), F('calm', { flag: 1, creak: 1 }), F('grin', { bend: 2.6, flag: 0 })], holds: [8, 7, 7, 8, 6] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => F('sleep', { bob: i % 2, zz: i, flag: i % 2 === 0 ? 1 : 2 })), holds: [16, 16, 16, 16] },
    { name: 'look', frames: [F('look', { flag: 0 }), F('look', { bob: 1, flag: 1 })], holds: [10, 10] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => F('panic', { dx: i % 2 === 0 ? -1 : 1, bend: 3 + (i % 2), flag: i % 3 })), holds: [3, 3, 3, 3] },
    // Anticipation: the arms flex back with him on the string, the cart trembles.
    {
      name: 'hold',
      frames: [0, 1, 2, 3].map((i) => F('strain', { knight: true, bend: HOLD_BEND + (i % 2) * 0.7, pull: HOLD_PULL, dx: i === 1 ? 1 : i === 3 ? -1 : 0, creak: i, flag: i % 3 })),
      holds: [3, 3, 3, 3],
    },
    // Impact: the arms snap past straight with a flash, the cart recoils, then settles with a grin.
    {
      name: 'fire',
      frames: [F('blast', { bend: -4.5, pull: -1.5, streak: 2, dx: -1, dust: 1, burst: true, flag: 2 }), F('blast', { bend: -1.5, streak: 1, dust: 2, flag: 1 }), F('grin', { bend: 4.5, flag: 0 }), F('grin', { bend: 2, bob: -1, flag: 1 }), F('grin', { flag: 2 })],
      holds: [3, 3, 4, 6, 10],
    },
  ];
}

/** The ballista's action frames, taller like ride-cannon-act: the drawn string with him on it, then the snap. */
function ballistaActAnims(): FrameSet[] {
  const h = BAL_ACT_H;
  const F = (m: BMood, o: BOpts = {}): Img => ballistaFrame(m, { ...o, h });
  return [
    {
      name: 'hold',
      frames: [0, 1, 2, 3].map((i) => F('strain', { knight: true, bend: HOLD_BEND + (i % 2) * 0.8, pull: HOLD_PULL, dx: i === 1 ? 1 : i === 3 ? -1 : 0, bob: i === 2 ? 1 : 0, creak: i, flag: i % 3 })),
      holds: [3, 3, 3, 3],
    },
    {
      name: 'fire',
      frames: [
        F('blast', { bend: -5, pull: -2, streak: 3, dx: -2, dust: 1, burst: true, flag: 2 }),
        F('blast', { bend: -2, streak: 2, dx: -1, dust: 2, flag: 1 }),
        F('blast', { bend: 4.5, streak: 1, dust: 3, flag: 0 }),
        F('grin', { bend: 1.5, bob: -1, flag: 1 }),
        F('grin', { bend: 3.5, flag: 2 }),
        F('grin', { flag: 0 }),
      ],
      holds: [3, 3, 3, 4, 6, 10],
    },
  ];
}

// ---------------------------------------------------------------------------
// Big outlined faces for the two buildings

type BigMood = 'calm' | 'blink' | 'wide' | 'joy';
const BIG_EYES: Record<BigMood, readonly string[]> = {
  calm: ['.LLLL.', 'LWWWWL', 'LKKWWL', 'LKKWWL', 'LWWWWL', '.LLLL.'],
  blink: ['......', '......', '......', 'LLLLLL', '......', '......'],
  wide: ['.LLLL.', 'LWWWWL', 'LWKKWL', 'LWKKWL', 'LWWWWL', '.LLLL.'],
  joy: ['......', '.LLLL.', 'L....L', '......', '......', '......'],
};
const BIG_MOUTHS: Record<BigMood, readonly string[]> = {
  calm: ['L.....L', '.LLLLL.'],
  blink: ['L.....L', '.LLLLL.'],
  wide: ['..LLL..', '.LMMML.', '.LMMML.', '..LLL..'],
  joy: ['LLLLLLL', 'LMMMMML', '.LMMtL.', '..LLL..'],
};

/** A big face: eyes 6 x 6 with a 3 px gap, the mouth under, cheeks. */
function bigFace(x: number, y: number, mood: BigMood, line: Tone): Patch[] {
  const key = { ...KEY, L: line };
  const mouth = BIG_MOUTHS[mood];
  const mw = mouth[0]?.length ?? 7;
  return [
    { x, y, rows: BIG_EYES[mood], key },
    { x: x + 9, y, rows: BIG_EYES[mood], key },
    { x: Math.round(x + 7.5 - mw / 2), y: y + 7, rows: mouth, key },
    { x: x - 2, y: y + 6, rows: ['cc'], key },
    { x: x + 15, y: y + 6, rows: ['cc'], key },
  ];
}

// ---------------------------------------------------------------------------
// The windmill

const MILL_W = 96;
const MILL_H = 120;
/** The sails' hub and the bottom row, in frame px. */
export const MILL_HUB: [number, number] = [48, 50];
export const MILL_BASE = 119;
const SAIL_R = 42;

/** One windmill frame: sails at `angleDeg` (clockwise), a face, streaks when whipping, `squash` px on the tower top. */
function windmillFrame(angleDeg: number, mood: BigMood, streak = 0, squash = 0): Img {
  const w = MILL_W;
  const h = MILL_H;
  const [hx, hy0] = MILL_HUB;
  const hy = hy0 + squash;
  const patches: Patch[] = [];
  const top = 56 + squash;
  // The tower: a tapered warm tan tower with a few plank marks, a door, and windows.
  const tower = new Layer('tower', w, h, 'earth', 1, 2);
  tower.poly([
    [32.5, 121],
    [63.5, 121],
    [58.5, top],
    [37.5, top],
  ]);
  const door = new Layer('door', w, h, 'wood', 2, 1);
  door.ellipse(48, 106, 5, 5).roundRect(43, 106, 10, 14, 0);
  patches.push({ x: 47, y: 104, rows: ['w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w'], key: KEY }, px(51, 111, 'g'));
  patches.push({ x: 36, y: 98, rows: ['EEE'], key: KEY }, { x: 57, y: 92, rows: ['EEE'], key: KEY }, { x: 37, y: 66 + squash, rows: ['EEE'], key: KEY }, { x: 58, y: 108, rows: ['EE'], key: KEY }, { x: 55, y: 64 + squash, rows: ['EE'], key: KEY });
  // A little window high on the side.
  patches.push({ x: 54, y: 89, rows: ['wwww', 'wBBw', 'wbBw', 'wwww'], key: KEY });
  // The cap: a blue dome with a rim and a gold knob.
  const cap = new Layer('cap', w, h, 'blue', 3, 2);
  cap.ellipse(48, top + 1, 13, 10);
  const capCut = new Layer('capcut', w, h, 'blue', 0);
  capCut.roundRect(0, top + 2, w, 80, 0);
  cap.cut(capCut);
  cap.roundRect(34, top, 28, 3.5, 1.5);
  patches.push({ x: 47, y: top - 11, rows: ['hh', 'gG'], key: KEY });
  // The face on the tower, looking left.
  patches.push(...bigFace(39, 71 + Math.round(squash / 2), mood, ['earth', 0]));
  // The sails: four red cloth blades on lattices, turning clockwise, cloth on the trailing side of each spar.
  // They turn behind the tower and the cap, so the face is never covered; the hub sits in front.
  const spars = new Layer('spars', w, h, 'wood', 0.6, 0);
  const cloth = new Layer('cloth', w, h, 'red', 0.4, 1);
  const lattice = new Layer('lattice', w, h, 'wood', 0.5, 0, true);
  const hub = new Layer('hub', w, h, 'steel', 7, 1);
  hub.ellipse(hx, hy, 4, 4);
  patches.push({ x: hx - 1, y: hy - 1, rows: ['gg', 'gG'], key: KEY });
  const streaks = new Layer('streaks', w, h, 'ink', 0.7, 0, true);
  for (let k = 0; k < 4; k++) {
    const a = ((angleDeg + k * 90) * Math.PI) / 180;
    const d: [number, number] = [Math.cos(a), Math.sin(a)];
    // Trailing side: against the clockwise motion (screen y points down).
    const q: [number, number] = [Math.sin(a), -Math.cos(a)];
    const P = (t: number, s: number): [number, number] => [hx + d[0] * t + q[0] * s, hy + d[1] * t + q[1] * s];
    spars.capsule(hx, hy, ...P(SAIL_R, 0), 1.4);
    cloth.poly([P(10, 1), P(SAIL_R - 1, 1), P(SAIL_R - 1, 9.5), P(10, 9.5)]);
    lattice.capsule(...P(10, 5.2), ...P(SAIL_R - 1, 5.2), 0.55);
    for (let t = 17; t < SAIL_R; t += 7) lattice.capsule(...P(t, 1), ...P(t, 9.5), 0.55);
    for (let j = 0; j < streak; j++)
      for (const [rr, from, to] of [
        [SAIL_R + 1 - j * 6, 6, 30 + streak * 10],
        [SAIL_R - 3 - j * 6, 8, 20 + streak * 8],
      ] as const)
        for (let deg = from; deg <= to; deg += 0.5) {
          const b = a - (deg * Math.PI) / 180;
          streaks.set(Math.floor(hx + Math.cos(b) * rr), Math.floor(hy + Math.sin(b) * rr));
        }
  }
  return compose({ w, h, layers: [tower, door, cap, cloth, lattice, spars, hub, streaks], patches, shadow: { cx: 48, y: h - 1, rx: 20 } });
}

function windmillAnims(): FrameSet[] {
  return [
    // A quarter turn over 8 frames (the four sails make it loop), a blink on frame 6.
    { name: 'idle', frames: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => windmillFrame(i * 11.25, i === 5 ? 'blink' : 'calm')), holds: [8, 8, 8, 8, 8, 8, 8, 8] },
    // The fling: a wind-up (sails tick back, tower squashed, eyes wide), the whip with streaks, the spin on, a settle.
    { name: 'fling', frames: [windmillFrame(-8, 'wide', 0, 2), windmillFrame(30, 'joy', 2, -1), windmillFrame(62, 'joy', 1), windmillFrame(84, 'joy', 0)], holds: [6, 4, 4, 8] },
  ];
}

// ---------------------------------------------------------------------------
// The bell tower

const TOWER_W = 48;
const TOWER_H = 112;
const BELL_PIVOT: [number, number] = [24, 29];
export const TOWER_BASE = 111;

/** One bell tower frame: the bell swung `bellDeg`, a face, sound rings at `rings` steps out, a DONG flash. */
function bellTowerFrame(bellDeg: number, mood: BigMood, rings: readonly number[] = [], dong = false): Img {
  const w = TOWER_W;
  const h = TOWER_H;
  const patches: Patch[] = [];
  // The walls: red brick, with the belfry opening cut out; the dark inside shows behind the bell.
  const walls = new Layer('walls', w, h, 'red', 2, 2);
  walls.poly([
    [11, 113],
    [37, 113],
    [35.5, 24],
    [12.5, 24],
  ]);
  const hole = new Layer('hole', w, h, 'red', 0);
  hole.ellipse(24, 34, 8, 8).roundRect(16, 34, 16, 14, 0);
  walls.cut(hole);
  const inside = new Layer('inside', w, h, 'bomb', 1, 0, true);
  inside.ellipse(24, 34, 8, 8).roundRect(16, 34, 16, 14, 0);
  const plinth = new Layer('plinth', w, h, 'iron', 3, 1);
  plinth.roundRect(8, 103, 32, 9, 1.5);
  const ledges = new Layer('ledges', w, h, 'iron', 3, 1);
  ledges.roundRect(10, 47.5, 28, 4, 1.5).roundRect(9.5, 21.5, 29, 4, 1.5);
  const door = new Layer('door', w, h, 'wood', 4, 1);
  door.ellipse(24, 94, 5, 5).roundRect(19, 94, 10, 9, 0);
  patches.push({ x: 23, y: 91, rows: ['w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w', 'w'], key: KEY });
  // Brick marks.
  const brick = (x: number, y: number, row: string): Patch => ({ x, y, rows: [row], key: KEY });
  patches.push(brick(14, 56, 'rrr'), brick(30, 60, 'rrr'), brick(15, 76, 'rrr.rr'), brick(29, 82, 'rrr'), brick(16, 88, 'rr'), brick(28, 70, 'rr'), brick(30, 30, 'rr'), brick(14, 40, 'rr'));
  // The roof: a blue slate spire with a gold knob.
  const roof = new Layer('roof', w, h, 'blue', 5, 2);
  roof.poly([
    [7, 23],
    [41, 23],
    [24.6, 3],
    [23.4, 3],
  ]);
  patches.push({ x: 23, y: 0, rows: ['hh', 'gG', 'GO'], key: KEY });
  // The bell: dome, flared sides, thick lip, swung by `bellDeg` about the beam.
  const [pvx, pvy] = BELL_PIVOT;
  const a = (bellDeg * Math.PI) / 180;
  const rot = (x: number, y: number): [number, number] => [pvx + x * Math.cos(a) - y * Math.sin(a), pvy + x * Math.sin(a) + y * Math.cos(a)];
  const outline: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = Math.PI + (i / 10) * Math.PI;
    outline.push([Math.cos(t) * 5.8, 7 + Math.sin(t) * 6]);
  }
  outline.push([6.4, 11.5], [8.4, 15], [8.8, 17.5], [-8.8, 17.5], [-8.4, 15], [-6.4, 11.5]);
  const bell = new Layer('bell', w, h, 'earth', 6, 1);
  bell.poly(outline.map(([x, y]) => rot(x, y)));
  const clapper = new Layer('clapper', w, h, 'steel', 5.5, 0);
  // The clapper lags the swing, so it shows out of the lip on the hard swings.
  const lag = (Math.max(-30, Math.min(30, -bellDeg)) * Math.PI) / 180;
  const [clx, cly] = rot(Math.sin(lag) * 4, 18);
  clapper.ellipse(clx, cly, 2.2, 2.2);
  const yoke = new Layer('yoke', w, h, 'steel', 7, 1);
  yoke.roundRect(pvx - 3, pvy - 2, 6, 4, 1.5);
  patches.push({ x: 16, y: 28, rows: ['w'.repeat(16)], key: KEY });
  // The bell's gold rim and shine.
  const [gx, gy] = rot(-3.5, 4);
  patches.push({ x: Math.round(gx), y: Math.round(gy), rows: ['.h', 'h.', 'h.', 'h.'], key: KEY });
  const [lx, ly] = rot(-6, 16.5);
  patches.push({ x: Math.round(lx), y: Math.round(ly), rows: ['hhhh'], key: KEY });
  // The face under the sill, looking left.
  patches.push(...bigFace(15, 58, mood, ['red', 0]));
  // The ring: gold sound rings round the belfry, 3 px thick so they carry an outline.
  const ringL = new Layer('rings', w, h, 'gold', 8, 0);
  for (const step of rings) {
    const R = 13 + step * 5;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const ddx = x + 0.5 - 24;
        const ddy = y + 0.5 - 36;
        const d = Math.sqrt(ddx * ddx + ddy * ddy);
        const ang = Math.abs(Math.atan2(ddy, Math.abs(ddx)));
        if (d >= R && d < R + 3 && ang < 0.75 && Math.abs(ddx) > 11) ringL.set(x, y);
      }
  }
  // DONG: a white flash where the clapper strikes the lip.
  if (dong) {
    const [fx2, fy2] = rot(bellDeg > 0 ? -8 : 8, 17);
    patches.push({ x: Math.round(fx2) - 3, y: Math.round(fy2) - 3, rows: ['y..y..y', '.yyWyy.', '.yWWWy.', 'yWWWWWy', '.yWWWy.', '.yyWyy.', 'y..y..y'], key: KEY });
  }
  return compose({ w, h, layers: [inside, walls, ledges, plinth, door, roof, clapper, bell, yoke, ringL], patches, shadow: { cx: 24, y: h - 1, rx: 17 } });
}

function bellTowerAnims(): FrameSet[] {
  return [
    // The bell sways, the clapper lags; a blink.
    { name: 'idle', frames: [bellTowerFrame(6, 'calm'), bellTowerFrame(0, 'calm'), bellTowerFrame(-6, 'blink'), bellTowerFrame(0, 'calm')], holds: [14, 10, 14, 10] },
    // Anticipation (the bell pulled back, eyes wide), impact (a hard swing, DONG, the first ring), swings that die down.
    {
      name: 'ring',
      frames: [bellTowerFrame(-16, 'wide'), bellTowerFrame(38, 'joy', [0], true), bellTowerFrame(-32, 'joy', [1, 0], true), bellTowerFrame(22, 'joy', [2, 1]), bellTowerFrame(-12, 'joy', [2]), bellTowerFrame(5, 'calm')],
      holds: [6, 4, 5, 6, 6, 8],
    },
  ];
}

/** Bell centre at rest, in frame px. */
export const TOWER_BELL: [number, number] = [BELL_PIVOT[0], BELL_PIVOT[1] + 10];

// ---------------------------------------------------------------------------
// The steam piston (zones5a, the Clockwork Forge's element)

/**
 * special-piston (56 x 50, enlarged 4x like the other elements).
 * - What: a squat verdigris steam cylinder on an iron plinth, two brass bands,
 *   a steam valve on top, a big face on the cylinder; out of its right side a
 *   brass ram ends in a big red boxing glove. The glove is the feature: it is
 *   the sim's circle (point `ram`) and it punches him on.
 * - Mood: eager, puffing; punch: a wind-up (the glove pulled back, cylinder
 *   squashed, eyes wide), the punch (glove out, steam burst from the valve,
 *   speed lines, a joyful face), the slow return.
 * - Colours: verdigris (cylinder), brass (bands, ram), plate (plinth), red
 *   (glove), smoke (steam), ink (eyes).
 * - Read test at 1x: "a steam machine with a boxing glove".
 */
const PISTON_W = 56;
// 2026-11-26: raised on a riveted iron stand (13 px), so the glove (and the contact) reads above the BOOST button's
// screen area: the ram sits SPECIALS.pistonLift = 4 m up, (PISTON_BASE - PISTON_RAM[1]) / ART_PX_PER_M.
const PISTON_H = 63;
export const PISTON_BASE = 62;
/** The glove's centre at rest (the sim circle: SPECIALS.pistonLift m over the ground). */
export const PISTON_RAM: [number, number] = [36, 30];

function pistonFrame(ext: number, mood: BigMood, steam: number, squash = 0, streak = false): Img {
  const w = PISTON_W;
  const h = PISTON_H;
  const patches: Patch[] = [];
  const top = 12 + squash;
  const plinth = new Layer('plinth', w, h, 'plate', 3, 1);
  plinth.roundRect(0, 43, 26, 5, 1.5);
  // The stand: two iron legs with a cross brace down to a wide foot plate.
  const stand = new Layer('stand', w, h, 'plate', 2.5, 1);
  stand.roundRect(4, 47, 4, 13, 0).roundRect(18, 47, 4, 13, 0).roundRect(7, 52, 12, 2.5, 0).roundRect(1, 58.5, 24, 4, 1.5);
  const cyl = new Layer('cyl', w, h, 'verdigris', 2, 2);
  cyl.roundRect(2, top, 22, 44 - top, 5);
  const bands = new Layer('bands', w, h, 'brass', 2.5, 0);
  bands.roundRect(2, top + 4, 22, 3, 0).roundRect(2, 37, 22, 3, 0);
  const valve = new Layer('valve', w, h, 'brass', 4, 1);
  valve.roundRect(10, top - 4, 6, 5, 1.5);
  // The ram: a brass rod out of the cylinder to the glove.
  const gx = PISTON_RAM[0] + ext;
  const gy = PISTON_RAM[1];
  const rod = new Layer('rod', w, h, 'brass', 1.5, 1);
  rod.roundRect(20, gy - 2, Math.max(4, gx - 26), 4.5, 1.5);
  const cuff = new Layer('cuff', w, h, 'plume', 3.5, 1);
  cuff.roundRect(gx - 10, gy - 5, 5, 10.5, 1.5);
  const glove = new Layer('glove', w, h, 'red', 4, 2);
  glove.ellipse(gx, gy, 9, 8.5);
  // The thumb on top, a fold line.
  glove.ellipse(gx - 2, gy - 6, 3.5, 2.5);
  patches.push({ x: gx - 4, y: gy - 3, rows: ['.RR', 'R..'], key: KEY }, { x: gx - 3, y: gy - 5, rows: ['c'], key: KEY });
  // Rivets and the face on the cylinder.
  for (const ry of [top + 9, 34]) patches.push({ x: 4, y: ry, rows: ['h'], key: KEY }, { x: 21, y: ry, rows: ['h'], key: KEY });
  patches.push(...bigFace(5, 19 + Math.round(squash / 2), mood, ['verdigris', 0]));
  patches.push({ x: 5, y: 49, rows: ['h'], key: KEY }, { x: 19, y: 49, rows: ['h'], key: KEY }, { x: 3, y: 60, rows: ['h'], key: KEY }, { x: 22, y: 60, rows: ['h'], key: KEY });
  const layers: Layer[] = [stand, plinth, cyl, bands, valve, rod, cuff, glove];
  // Steam from the valve: 0 a wisp, 1 a puff, 2 a burst.
  if (steam > 0) {
    const st = new Layer('steam', w, h, 'plume', 6, 1);
    st.ellipse(13, top - 6, 2.5 + steam, 2 + steam * 0.6);
    if (steam > 1) st.ellipse(19, top - 8, 3.5, 2.8).ellipse(7, top - 7, 3, 2.5);
    layers.push(st);
  } else patches.push({ x: 13, y: Math.max(0, top - 7), rows: ['.z', 'z.', '.z'], key: KEY });
  if (streak) {
    const sl = new Layer('streak', w, h, 'ink', 0.5, 0, true);
    for (const yy of [gy - 6, gy, gy + 6]) sl.roundRect(Math.max(26, gx - 22), yy, 10, 1, 0);
    layers.push(sl);
  }
  return compose({ w, h, layers, patches, shadow: { cx: 14, y: h - 1, rx: 14 } });
}

function pistonAnims(): FrameSet[] {
  return [
    // Puffing: the cylinder breathes a pixel, steam wisps from the valve, a blink.
    { name: 'idle', frames: [pistonFrame(0, 'calm', 0), pistonFrame(0, 'calm', 1, 1), pistonFrame(0, 'blink', 0), pistonFrame(1, 'calm', 1)], holds: [14, 10, 6, 10] },
    // Wind-up, the PUNCH with a steam burst and speed lines, the follow-through, the slow return.
    { name: 'punch', frames: [pistonFrame(-4, 'wide', 1, 2), pistonFrame(12, 'joy', 2, -1, true), pistonFrame(10, 'joy', 2), pistonFrame(5, 'joy', 1), pistonFrame(1, 'calm', 0)], holds: [6, 6, 6, 8, 10] },
  ];
}

export type SpecialSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

/** Every special's sheet, with the points the game reads. */
export function specialSheets(): SpecialSheet[] {
  return [
    { name: 'bomb-firework', sets: specialBombAnims('firework'), points: {} },
    { name: 'bomb-hay', sets: specialBombAnims('hay'), points: {} },
    { name: 'bomb-bell', sets: specialBombAnims('bell'), points: {} },
    // zones5a.
    { name: 'bomb-puffer', sets: specialBombAnims('puffer'), points: {} },
    { name: 'bomb-cog', sets: specialBombAnims('cog'), points: {} },
    { name: 'bomb-pudding', sets: specialBombAnims('pudding'), points: {} },
    { name: 'bomb-coconut', sets: specialBombAnims('coconut'), points: {} },
    { name: 'ride-ballista', sets: ballistaAnims(), points: { angle: BALLISTA_ANGLE, seat: ballistaSeat(BAL_H) } },
    { name: 'ride-ballista-act', sets: ballistaActAnims(), points: { angle: BALLISTA_ANGLE, seat: ballistaSeat(BAL_ACT_H) } },
    { name: 'special-windmill', sets: windmillAnims(), points: { hub: MILL_HUB, base: MILL_BASE, sailRadius: SAIL_R, upscale: 4 } },
    { name: 'special-belltower', sets: bellTowerAnims(), points: { bell: TOWER_BELL, base: TOWER_BASE, upscale: 4 } },
    { name: 'special-piston', sets: pistonAnims(), points: { ram: PISTON_RAM, base: PISTON_BASE, upscale: 4 } },
  ];
}
