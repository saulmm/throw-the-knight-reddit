/**
 * The zone creatures of the Giant's Banquet and the Vine Temple (zones5b, 2026-11-25): the giant's cat and the vine
 * monkey, each with its creature sheet (creature-<kind>, facing left, the animations of creatures.ts) and its ride sheet
 * (ride-<kind>, facing right, the animations of creatureRidesCrystal.ts plus `breach`, the airborne pose the game shows
 * while the ride is off the ground). Same method as creatures.ts: masses from shapes on named layers, the automatic
 * outline and light passes, faces typed by hand. A ride frame is the creature frame with its masks mirrored before the
 * light pass, so the light stays upper left.
 *
 * The cat (the Giant's Banquet). Rule: it bats him on with a big paw; ride: a wiggle, then one huge pounce arc.
 * - What: a plump grey-blue tabby, a loaf of a cat, with a big round head, pointed ears, a white muzzle and chest,
 *   green eyes, and a tail that curls up. The exaggerated feature: the head and the smug half-lidded eyes.
 * - Mood: lazy and smug; ears up and eyes round when he comes; a butt wiggle, then the swat; smug after.
 * - Box: 44 x 34, facing left; head cols 3-23 rows 2-24, body cols 14-40 rows 14-31, tail rows 4-24, ground row 33.
 * - Colours: steel (fur, stripes), plume (muzzle, chest, paws), pig (nose, ears), leaf (eyes), ink: 13 at most.
 * - Read test at 1x: "a smug fat cat".
 *
 * The monkey (the Vine Temple). Rule: it grabs him and swings him on; ride: three vine swings, each higher.
 * - What: a small round brown monkey with a big head, a heart-shaped pale face, huge round ears, long arms, and a long
 *   tail curled at the tip. The exaggerated feature: the ears and the long arms.
 * - Mood: cheeky; a wide grin when he comes; a wind-up and the fling; a hoot after.
 * - Box: 36 x 40, facing left; ears and head rows 3-22, body rows 18-35, legs rows 31-38, ground row 39.
 * - Colours: earth (fur), skin (face, hands, ears), red (mouth), ink: 12 at most.
 * - Read test at 1x: "a cheeky monkey".
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';
import type { Ramp } from './style';

type Sheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };
type Frame = { img: Img; seat: [number, number]; hand: [number, number] };
type P = Patch & { keep?: boolean };

const IDLE_HOLDS = [14, 9, 14, 9];
/** The game puts the rider's centre this many px above the top of the creature's back (creatureRides.ts). */
const SEAT_ABOVE = 8;

function mirrorLayer(l: Layer): Layer {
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

/** Composes a frame facing left, or mirrored to face right (masks mirrored before the light pass; patch rows reversed unless `keep`). */
function build(w: number, h: number, layers: Layer[], ps: P[], shadow: { cx: number; y: number; rx: number }, flip: boolean): Img {
  if (!flip) return compose({ w, h, layers, patches: ps, shadow });
  const patches: Patch[] = ps.map((p) => {
    const pw = p.rows[0]?.length ?? 0;
    return { x: w - p.x - pw, y: p.y, rows: p.keep === true ? p.rows : p.rows.map((r) => [...r].reverse().join('')), key: p.key };
  });
  return compose({ w, h, layers: layers.map(mirrorLayer), patches, shadow: { ...shadow, cx: w - shadow.cx } });
}

// ------------------------------------------------------------------ cat ----

const CAT_KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  g: ['leaf', 3],
  G: ['leaf', 2],
  s: ['steel', 1],
  S: ['steel', 0],
  p: ['pig', 2],
  P: ['pig', 1],
  w: ['plume', 2],
  m: ['red', 1],
};

type CatEye = 'smug' | 'open' | 'wide' | 'shut' | 'happy' | 'fierce';
const CAT_EYES: Record<CatEye, readonly string[]> = {
  smug: ['....', 'SSSS', 'KgKK', '.KK.'],
  open: ['.KK.', 'KgWK', 'KgKK', 'KGKK', '.KK.'],
  wide: ['.KKK.', 'KgWWK', 'KgKgK', 'KgKgK', 'KGGGK', '.KKK.'],
  shut: ['....', '....', '....', 'SSSS'],
  happy: ['....', '.SS.', 'S..S', '....'],
  fierce: ['S...', '.SSS', 'KgKK', '.KK.'],
};

type CatPose = {
  bob?: number;
  /** Head up (px). */
  hy?: number;
  eye: CatEye;
  mouth: 'w' | 'o' | 'grin' | 'yowl';
  /** The batting paw: 0 down, 1 raised, 2 swatting out (with a smear), 3 follow-through. */
  paw?: number;
  /** Butt up and wiggling (px of sway), for the crouch before a pounce or a swat. */
  wiggle?: number;
  /** Tail: 0 curled up, 1 swishing out, 2 straight back (the leap). */
  tail?: number;
  /** The leap: body stretched long, legs reaching. */
  leap?: boolean;
  /** Seat lift (px): he bounces off its back. */
  lift?: number;
};

function catFrame(o: CatPose, flip: boolean, W = 44, H = 34, OX = 0, OY = 0): Frame {
  const by = (o.bob ?? 0) + OY;
  const hy = o.hy ?? 0;
  const wig = o.wiggle ?? 0;
  const leap = o.leap === true;
  const L = (name: string, ramp: Ramp, z: number, band = 1): Layer => new Layer(name, W, H, ramp, z, band);
  const X = (x: number): number => x + OX;
  const tail = L('tail', 'steel', 0.5, 1);
  const t = o.tail ?? 0;
  if (leap || t === 2) tail.capsule(X(38), 20 + by, X(43), 16 + by, 2).capsule(X(43), 16 + by, X(47), 14 + by, 1.8);
  else if (t === 1) tail.capsule(X(38), 25 + by, X(42), 18 + by, 2).capsule(X(42), 18 + by, X(43), 10 + by, 2).capsule(X(43), 10 + by, X(41), 7 + by, 1.8);
  else tail.capsule(X(37), 26 + by, X(41), 18 + by, 2).capsule(X(41), 18 + by, X(40), 10 + by, 2).capsule(X(40), 10 + by, X(37), 7 + by, 1.8);
  const legsB = L('legsB', 'steel', 0.8, 1);
  const body = L('body', 'steel', 1, 2);
  const chest = L('chest', 'plume', 1.4, 1);
  const legsF = L('legsF', 'steel', 2.5, 1);
  // The batting paw, in front of the head.
  const swat = L('swat', 'steel', 3.6, 1);
  if (leap) {
    body.ellipse(X(26), 18 + by, 15, 6.5);
    legsB.capsule(X(34), 21 + by, X(42), 27 + by, 2.2);
    legsF.capsule(X(16), 21 + by, X(5), 25 + by, 2.2).capsule(X(19), 21 + by, X(9), 27 + by, 2);
    chest.ellipse(X(16), 21 + by, 5, 3.5);
  } else {
    // The loaf: the haunch rises with the wiggle (butt up), the front stays low.
    body.ellipse(X(27), 23 + by - wig * 0.5, 13, 8.5);
    body.ellipse(X(33 + Math.sign(wig) * Math.min(1, Math.abs(wig))), 23 + by - Math.abs(wig), 7, 7);
    legsB.roundRect(X(30), 27 + by, 8, 6 - (o.bob ?? 0), 3);
    chest.ellipse(X(17), 25 + by, 5, 6);
    const paw = o.paw ?? 0;
    legsF.roundRect(X(18), 26 + by, 4, 7 - (o.bob ?? 0), 2);
    if (paw === 0 || paw === 3) legsF.roundRect(X(12), 26 + by, 4, 7 - (o.bob ?? 0), 2);
    else if (paw === 1) swat.capsule(X(16), 24 + by, X(9), 12 + by, 2);
    else swat.capsule(X(16), 23 + by, X(1), 19 + by, 2.3);
  }
  clip(chest, body.shifted(0, 0)).ellipse(X(leap ? 14 : 15), (leap ? 20 : 25) + by, 3.5, 4);
  const hcx = X(leap ? 10 : 12);
  const hcy = (leap ? 14 : 15) + by - hy;
  const head = L('head', 'steel', 3, 2).ellipse(hcx, hcy, 10, 8.5);
  const ears = L('ears', 'steel', 2.8, 1)
    .poly([
      [hcx - 9, hcy - 3],
      [hcx - 7, hcy - 12],
      [hcx - 2, hcy - 7],
    ])
    .poly([
      [hcx + 2, hcy - 7],
      [hcx + 7, hcy - 12],
      [hcx + 9, hcy - 3],
    ]);
  const muzzle = L('muzzle', 'plume', 3.2, 1).ellipse(hcx - 3, hcy + 4, 5, 3.5);
  const layers = [tail, legsB, body, chest, legsF, ears, head, muzzle, swat];
  const ps: P[] = [];
  // Inner ears, tabby stripes on the brow and back.
  ps.push({ x: hcx - 7, y: hcy - 9, rows: ['p.', 'pp'], key: CAT_KEY }, { x: hcx + 5, y: hcy - 9, rows: ['.p', 'pp'], key: CAT_KEY });
  ps.push({ x: hcx - 2, y: hcy - 7, rows: ['s.s', 's.s', '.s.'], key: CAT_KEY });
  if (!leap) ps.push({ x: X(25), y: 15 + by - Math.round(wig * 0.5), rows: ['s..s..s', 's..s..s'], key: CAT_KEY });
  else ps.push({ x: X(22), y: 12 + by, rows: ['s..s..s'], key: CAT_KEY });
  // The face: eyes, nose, mouth, whiskers.
  const eye = CAT_EYES[o.eye];
  const big = (eye[0]?.length ?? 4) === 5;
  const ey = hcy - 3 - (big ? 1 : 0);
  ps.push({ x: hcx - 8 - (big ? 1 : 0), y: ey, rows: eye, key: CAT_KEY, keep: true }, { x: hcx - 1, y: ey, rows: eye, key: CAT_KEY, keep: true });
  ps.push({ x: hcx - 4, y: hcy + 2, rows: ['pp'], key: CAT_KEY });
  const mouths: Record<CatPose['mouth'], readonly string[]> = {
    w: ['S..S', '.SS.'],
    o: ['.SS.', 'SKKS', '.SS.'],
    grin: ['SSSSS', 'SmmmS', '.SSS.'],
    yowl: ['.SSS.', 'SKKKS', 'SKmKS', '.SSS.'],
  };
  ps.push({ x: hcx - 6, y: hcy + 4, rows: mouths[o.mouth], key: CAT_KEY });
  ps.push({ x: hcx - 12, y: hcy + 3, rows: ['WW', '..'], key: CAT_KEY }, { x: hcx + 3, y: hcy + 3, rows: ['.WW'], key: CAT_KEY });
  // White paw tips.
  if (!leap) ps.push({ x: X(18), y: 31 + by - (o.bob ?? 0), rows: ['wwww'], key: CAT_KEY });
  if ((o.paw ?? 0) === 1) ps.push({ x: X(8), y: 10 + by, rows: ['ww', 'ww'], key: CAT_KEY });
  if ((o.paw ?? 0) === 2) ps.push({ x: X(0), y: 18 + by, rows: ['ww', 'ww'], key: CAT_KEY }, { x: X(0), y: 12 + by, rows: ['W....', '.W.W.', '..W.W'], key: CAT_KEY });
  const img = build(W, H, layers, ps, { cx: X(26), y: H - 1, rx: leap ? 11 : 15 }, flip);
  const sx = X(27);
  const seatY = topAt(body, sx) - SEAT_ABOVE - (o.lift ?? 0);
  return { img, seat: [flip ? W - 1 - sx : sx, seatY], hand: [flip ? W - 1 - hcx : hcx, hcy] };
}

function catSheet(): Sheet {
  const C = (o: CatPose): Img => catFrame(o, false).img;
  const loop = (eye: CatEye): Img[] => [C({ eye, mouth: 'w' }), C({ bob: 1, eye, mouth: 'w', tail: 1 }), C({ bob: 1, hy: 1, eye, mouth: 'w', tail: 1 }), C({ hy: 1, eye, mouth: 'w' })];
  return {
    name: 'creature-cat',
    points: { feet: 33, mid: 22, actFrom: 10 },
    sets: [
      { name: 'idle', frames: loop('smug'), holds: [18, 12, 18, 12] },
      { name: 'blink', frames: loop('shut'), holds: [18, 12, 18, 12] },
      { name: 'notice', frames: [C({ bob: -1, hy: 2, eye: 'wide', mouth: 'o', tail: 1 }), C({ wiggle: 2, eye: 'fierce', mouth: 'w', tail: 1 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // The wiggle (anticipation), the paw up, the swat with a smear, the follow-through.
          C({ wiggle: -2, bob: 1, eye: 'fierce', mouth: 'w', paw: 1, tail: 1 }),
          C({ wiggle: 2, eye: 'fierce', mouth: 'o', paw: 1, tail: 1 }),
          C({ bob: -1, hy: 1, eye: 'shut', mouth: 'yowl', paw: 2, tail: 2 }),
          C({ eye: 'happy', mouth: 'grin', paw: 3 }),
        ],
        holds: [6, 6, 10, 12],
      },
      { name: 'recover', frames: [C({ bob: 1, eye: 'happy', mouth: 'grin' }), C({ eye: 'smug', mouth: 'w', tail: 1 }), C({ eye: 'smug', mouth: 'w' })], holds: [12, 12, 12] },
    ],
  };
}

type Sets = { name: string; frames: Frame[]; holds: number[] }[];

function catRide(): Sheet {
  const W = 52;
  const H = 44;
  const OX = 4;
  const OY = 9;
  const F = (o: CatPose): Frame => catFrame(o, true, W, H, OX, OY);
  const sets: Sets = [
    { name: 'mount', frames: [F({ bob: 2, hy: -1, eye: 'wide', mouth: 'o', tail: 1 }), F({ wiggle: 2, eye: 'fierce', mouth: 'w', tail: 1 })], holds: [8, 10] },
    // The crouch before the pounce: the butt wiggles side to side, the tail swishes.
    { name: 'ride', frames: [0, 1, 2, 3].map((i) => F({ bob: 1, wiggle: [2, 0, -2, 0][i] ?? 0, eye: 'fierce', mouth: 'w', tail: i % 2 === 0 ? 1 : 0 })), holds: [5, 4, 5, 4] },
    // The pounce: stretched long, paws reaching, tail straight back.
    { name: 'breach', frames: [F({ leap: true, eye: 'wide', mouth: 'yowl', tail: 2 }), F({ leap: true, bob: 1, eye: 'happy', mouth: 'grin', tail: 2 })], holds: [10, 30] },
    { name: 'act', frames: [F({ leap: true, eye: 'fierce', mouth: 'o', tail: 2 }), F({ leap: true, eye: 'shut', mouth: 'yowl', tail: 2, lift: 2 })], holds: [5, 12] },
    { name: 'toss', frames: [F({ wiggle: 2, eye: 'fierce', mouth: 'w', tail: 1 }), F({ bob: -1, eye: 'shut', mouth: 'yowl', paw: 2, lift: 4 }), F({ eye: 'happy', mouth: 'grin', lift: 10 })], holds: [6, 5, 14] },
  ];
  return rideSheet('ride-cat', sets, OY + 33, W, H);
}

function rideSheet(name: string, sets: Sets, feet: number, W: number, H: number, extra: Record<string, unknown> = {}): Sheet {
  const seat = sets.find((s) => s.name === 'ride')?.frames[0]?.seat ?? [0, 0];
  const seats: Record<string, [number, number][]> = {};
  for (const s of sets) seats[s.name] = s.frames.map((f) => f.seat);
  return { name, sets: sets.map((s) => ({ name: s.name, frames: s.frames.map((f) => f.img), holds: s.holds })), points: { seat, seats, feet, size: [W, H], ...extra } };
}

// --------------------------------------------------------------- monkey ----

const MK_KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['earth', 0],
  r: ['red', 1],
  R: ['red', 2],
  s: ['skin', 1],
};

type MkEye = 'open' | 'wide' | 'shut' | 'happy';
const MK_EYES: Record<MkEye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....'],
};

type MkPose = {
  bob?: number;
  hy?: number;
  eye: MkEye;
  mouth: 'grin' | 'o' | 'hoot' | 'smile';
  /** Arms: down, scratch (one up to the head), grab (both reaching forward), back (wound up behind), fling (thrown forward), vine (one straight up). */
  arms: 'down' | 'scratch' | 'grab' | 'back' | 'fling' | 'vine';
  /** Legs tucked up (in the air). */
  tuck?: boolean;
  /** Knuckle-walk phase 0-3, or -1 standing. */
  step?: number;
  lift?: number;
  hx?: number;
};

function monkeyFrame(o: MkPose, flip: boolean, W = 36, H = 40, OX = 0, OY = 0): Frame {
  const by = (o.bob ?? 0) + OY;
  const hy = o.hy ?? 0;
  const L = (name: string, ramp: Ramp, z: number, band = 1): Layer => new Layer(name, W, H, ramp, z, band);
  const X = (x: number): number => x + OX + (o.hx ?? 0);
  const tail = L('tail', 'earth', 0.5, 1)
    .capsule(X(24), 33 + by, X(31), 31 + by, 1.6)
    .capsule(X(31), 31 + by, X(33), 22 + by, 1.6)
    .capsule(X(33), 22 + by, X(29), 18 + by, 1.5)
    .capsule(X(29), 18 + by, X(28), 21 + by, 1.3);
  const legs = L('legs', 'earth', 1.5, 1);
  if (o.tuck === true) legs.ellipse(X(15), 33 + by, 4, 3).ellipse(X(23), 33 + by, 4, 3);
  else {
    const sw = o.step === undefined || o.step < 0 ? 0 : ([1.5, 0, -1.5, 0][o.step % 4] ?? 0);
    legs.roundRect(X(11 + sw), 31 + by, 6, 8 - (o.bob ?? 0), 2.5).roundRect(X(20 - sw), 31 + by, 6, 8 - (o.bob ?? 0), 2.5);
  }
  const body = L('body', 'earth', 1, 2).ellipse(X(18), 27 + by, 8.5, 8.5);
  const belly = clip(L('belly', 'skin', 1.2, 1).ellipse(X(16), 29 + by, 5, 5.5), body);
  const hcx = X(15);
  const hcy = 13 + by - hy;
  const ears = L('ears', 'earth', 2.6, 1).ellipse(hcx - 9, hcy, 4, 4).ellipse(hcx + 9, hcy, 4, 4);
  const head = L('head', 'earth', 3, 2).ellipse(hcx, hcy, 8.5, 8);
  const face = L('face', 'skin', 3.2, 1).ellipse(hcx - 3, hcy, 3.6, 3.6).ellipse(hcx + 3, hcy, 3.6, 3.6).ellipse(hcx, hcy + 3.5, 6, 3.8);
  const arms = L('arms', 'earth', 4, 1);
  const hands = L('hands', 'skin', 4.2, 1);
  // The shoulder; where each arm's hand ends.
  const sh: [number, number] = [X(13), 22 + by];
  let hand: [number, number] = [X(9), 33 + by];
  const arm = (to: [number, number]): void => {
    arms.capsule(sh[0], sh[1], to[0], to[1], 1.8);
    hands.ellipse(to[0], to[1], 2.2, 2.2);
  };
  if (o.arms === 'down') arm([X(8), 33 + by]);
  else if (o.arms === 'scratch') {
    arm([X(8), 33 + by]);
    arms.capsule(X(22), 22 + by, X(25), 12 + by - hy, 1.7);
    hands.ellipse(X(24), 10 + by - hy, 2.2, 2.2);
  } else if (o.arms === 'grab') {
    hand = [X(2), 21 + by];
    arm(hand);
    arms.capsule(X(20), 22 + by, X(4), 24 + by, 1.7);
    hands.ellipse(X(4), 24 + by, 2.2, 2.2);
  } else if (o.arms === 'back') {
    hand = [X(26), 6 + by];
    arm(hand);
  } else if (o.arms === 'fling') {
    hand = [X(1), 16 + by];
    arm(hand);
  } else {
    // Hanging from a vine: one arm straight up, the other out for balance.
    hand = [X(12), 1 + by];
    arms.capsule(sh[0], sh[1], hand[0], hand[1] + 1, 1.8);
    hands.ellipse(hand[0], hand[1], 2.2, 2.2);
    arms.capsule(X(21), 22 + by, X(28), 26 + by, 1.6);
    hands.ellipse(X(28), 26 + by, 2, 2);
  }
  const layers = [tail, legs, body, belly, ears, head, face, arms, hands];
  const ps: P[] = [];
  ps.push({ x: hcx - 10, y: hcy - 1, rows: ['ss', 's.'], key: MK_KEY }, { x: hcx + 8, y: hcy - 1, rows: ['ss', '.s'], key: MK_KEY });
  // A tuft on the crown.
  ps.push({ x: hcx - 1, y: hcy - 10, rows: ['o.o', '.o.'], key: MK_KEY });
  const eye = MK_EYES[o.eye];
  const big = (eye[0]?.length ?? 4) === 5;
  ps.push({ x: hcx - 6 - (big ? 1 : 0), y: hcy - 3 - (big ? 1 : 0), rows: eye, key: MK_KEY, keep: true }, { x: hcx + 1, y: hcy - 3 - (big ? 1 : 0), rows: eye, key: MK_KEY, keep: true });
  ps.push({ x: hcx - 2, y: hcy + 2, rows: ['o.o'], key: MK_KEY });
  const mouths: Record<MkPose['mouth'], readonly string[]> = {
    smile: ['o...o', '.ooo.'],
    grin: ['ooooooo', 'oWWWWWo', '.ooooo.'],
    o: ['.oo.', 'oKKo', '.oo.'],
    hoot: ['.ooo.', 'oKKKo', 'oKrKo', '.ooo.'],
  };
  const mw = mouths[o.mouth][0]?.length ?? 5;
  ps.push({ x: Math.round(hcx - mw / 2), y: hcy + 4, rows: mouths[o.mouth], key: MK_KEY });
  if (o.arms === 'fling') ps.push({ x: X(0), y: 10 + by, rows: ['W...', '.W..', 'W.W.', '.W.W'], key: MK_KEY });
  const img = build(W, H, layers, ps, { cx: X(18), y: H - 1, rx: o.tuck === true ? 9 : 12 }, flip);
  // The seat: on its back behind the head, so his legs hang over its shoulders and its face shows.
  const sx = X(23);
  const seatY = topAt(body, sx) - SEAT_ABOVE + 2 - (o.lift ?? 0);
  return { img, seat: [flip ? W - 1 - sx : sx, seatY], hand: [flip ? W - 1 - hand[0] : hand[0], hand[1]] };
}

function monkeySheet(): Sheet {
  const M = (o: MkPose): Img => monkeyFrame(o, false).img;
  const loop = (eye: MkEye): Img[] => [
    M({ eye, mouth: 'smile', arms: 'down' }),
    M({ bob: 1, eye, mouth: 'smile', arms: 'scratch' }),
    M({ bob: 1, hy: 1, eye, mouth: 'smile', arms: 'scratch' }),
    M({ hy: 1, eye, mouth: 'smile', arms: 'down' }),
  ];
  return {
    name: 'creature-monkey',
    points: { feet: 39, mid: 24, hand: monkeyFrame({ eye: 'open', mouth: 'grin', arms: 'grab' }, false).hand, actFrom: 0 },
    sets: [
      { name: 'idle', frames: loop('open'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [M({ bob: -2, hy: 2, eye: 'wide', mouth: 'o', arms: 'down' }), M({ eye: 'open', mouth: 'grin', arms: 'grab' })], holds: [6, 30] },
      // Holding him: a little tug of war.
      { name: 'grab', frames: [M({ eye: 'happy', mouth: 'grin', arms: 'grab' }), M({ bob: 1, hx: 1, eye: 'happy', mouth: 'grin', arms: 'grab' })], holds: [5, 5] },
      {
        name: 'act',
        frames: [
          // The wind-up behind its head, the fling with a smear, the hoot.
          M({ bob: 1, hy: -1, eye: 'shut', mouth: 'grin', arms: 'back' }),
          M({ bob: -1, eye: 'wide', mouth: 'hoot', arms: 'fling' }),
          M({ eye: 'happy', mouth: 'hoot', arms: 'down' }),
        ],
        holds: [6, 12, 12],
      },
      { name: 'recover', frames: [M({ bob: 1, eye: 'happy', mouth: 'grin', arms: 'scratch' }), M({ eye: 'open', mouth: 'smile', arms: 'down' }), M({ eye: 'open', mouth: 'smile', arms: 'down' })], holds: [12, 12, 12] },
    ],
  };
}

function monkeyRide(): Sheet {
  const W = 44;
  const H = 48;
  const OX = 4;
  const OY = 8;
  const F = (o: MkPose): Frame => monkeyFrame(o, true, W, H, OX, OY);
  const breach = [F({ eye: 'happy', mouth: 'hoot', arms: 'vine', tuck: true }), F({ bob: -1, eye: 'open', mouth: 'grin', arms: 'vine', tuck: true })];
  const sets: Sets = [
    { name: 'mount', frames: [F({ bob: 2, hy: -1, eye: 'wide', mouth: 'o', arms: 'grab' }), F({ eye: 'happy', mouth: 'grin', arms: 'down', step: 0 })], holds: [8, 10] },
    // Between swings: a quick knuckle-run, arms reaching for the next vine.
    { name: 'ride', frames: [0, 1, 2, 3].map((i) => F({ bob: i % 2 === 1 ? -1 : 0, eye: 'open', mouth: i === 2 ? 'grin' : 'smile', arms: i % 2 === 0 ? 'down' : 'scratch', step: i })), holds: [4, 4, 4, 4] },
    // The swing: hanging from a vine (the game draws the vine up from `vine`), legs tucked.
    { name: 'breach', frames: breach, holds: [10, 30] },
    { name: 'act', frames: [F({ bob: 1, eye: 'shut', mouth: 'grin', arms: 'vine', tuck: true }), F({ bob: -2, eye: 'wide', mouth: 'hoot', arms: 'vine', tuck: true })], holds: [5, 12] },
    { name: 'toss', frames: [F({ bob: 1, eye: 'shut', mouth: 'grin', arms: 'back' }), F({ bob: -1, eye: 'wide', mouth: 'hoot', arms: 'fling', lift: 4 }), F({ eye: 'happy', mouth: 'hoot', arms: 'down', lift: 10 })], holds: [6, 5, 14] },
  ];
  // `vine`: the gripping hand per frame of the swing poses, where the vine starts.
  return rideSheet('ride-monkey', sets, OY + 39, W, H, { vine: { breach: breach.map((f) => f.hand), act: sets[3]?.frames.map((f) => f.hand) } });
}

export function creatureSheets5(): Sheet[] {
  return [catSheet(), monkeySheet()];
}

export function creatureRideSheets5(): Sheet[] {
  return [catRide(), monkeyRide()];
}
