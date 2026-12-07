/**
 * The zone creatures (sim creatures.ts): one themed creature per biome, each
 * with one funny rule that launches the knight further. Same method as the
 * dragon (dragonRide.ts): masses from shapes on named layers, the automatic
 * outline and light passes, and the faces typed by hand.
 *
 * Every creature sheet has the same animations, so the game drives them all
 * the same way (src/client/scene/creatures.ts):
 * - idle: a 4-frame loop (squash and bob, head a frame late, a chew or a
 *   breath); blink: the same loop with the eyes shut (the game shows it for
 *   one loop now and then);
 * - notice: he is coming; eyes wide, body up (2 frames, the last held);
 * - act: anticipation, the action (a smear frame), the follow-through (the
 *   catchers' act starts from their grab pose);
 * - grab (catchers only): holding him, a 2-frame struggle loop;
 * - recover: the pleased settle back to idle.
 * Each sheet's point `feet` is the row of the ground in each frame, and
 * `hand` is where a catcher holds the knight's centre (px from the frame's
 * top left), facing left as drawn.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';

/** The animations every creature sheet has, with their holds in 60 Hz ticks. */
export type CreatureSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

const IDLE_HOLDS = [14, 9, 14, 9];

// ---------------------------------------------------------------- goat ----

/**
 * The goat (the Siege Camp). Rule: it tosses him up and on with its horns.
 * - What: a caramel goat with a huge head, big curly grey horns, a cream
 *   goatee and a smug half-lidded eye. The exaggerated feature: the head and
 *   horns are half the sprite.
 * - Mood: smug, chewing; startled when it sees him; gleeful at the toss.
 * - Box: 36 x 32, facing left; head cols 2-18 rows 4-21, horns rows 0-10,
 *   body cols 13-32 rows 13-26, legs rows 24-30, ground row 31.
 * - Colours: earth (body), stone (horns), smoke (beard, muzzle), skin (nose),
 *   wood (hooves), ink (eye): 14 at most.
 * - Read test at 1x: "a smug goat".
 */
const GOAT_W = 36;
const GOAT_H = 32;

const GK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  e: ['earth', 0],
  b: ['earth', 1],
  n: ['skin', 1],
  p: ['skin', 2],
  s: ['stone', 0],
};

type GoatEye = 'smug' | 'open' | 'wide' | 'shut' | 'happy' | 'fierce';
type GoatMouth = 'chewA' | 'chewB' | 'shut' | 'open' | 'grin';

type GoatPose = {
  /** Body bob (px, down positive). */
  bob?: number;
  /** Head offset (px) and whether it is tossed up (the horns point back) or down (the horns point forward). */
  hx?: number;
  hy?: number;
  head?: 'level' | 'down' | 'up';
  /** Front legs lifted (px): the rear and the toss. */
  rear?: number;
  eye: GoatEye;
  mouth: GoatMouth;
  /** Tail up (px). */
  tail?: number;
};

const GOAT_EYES: Record<GoatEye, readonly string[]> = {
  smug: ['....', 'eeee', 'KWKK', 'KKKK', '.KK.'],
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'eeee', '....'],
  happy: ['....', '.ee.', 'e..e', '....', '....'],
  fierce: ['ee..', '.eee', 'KWKK', 'KKKK', '.KK.'],
};

const GOAT_MOUTHS: Record<GoatMouth, readonly string[]> = {
  chewA: ['.ee.', '..e.'],
  chewB: ['ee..', '.ee.'],
  shut: ['eee.', '....'],
  open: ['eeee', 'nnne', '.ee.'],
  grin: ['eeeee', '.nnne', '..ee.'],
};

export function goatFrame(o: GoatPose): Img {
  const W = GOAT_W;
  const H = GOAT_H;
  const by = o.bob ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by;
  const rear = o.rear ?? 0;
  const tail = o.tail ?? 0;
  const head = o.head ?? 'level';
  // Legs: stubby; the back pair firm on the ground, the front pair lifted by `rear`.
  const legsB = new Layer('legsB', W, H, 'earth', 1, 1);
  legsB.capsule(18, 25 + by - rear, 17 - rear, 29 - rear * 1.5, 1.6);
  legsB.capsule(29, 25 + by, 29.5, 29, 1.6);
  const legsF = new Layer('legsF', W, H, 'earth', 3, 1);
  legsF.capsule(21.5, 25 + by - rear, 21 - rear, 29 - rear * 1.5, 1.7);
  legsF.capsule(26, 25 + by, 26, 29, 1.7);
  const hooves = new Layer('hooves', W, H, 'wood', 3.5, 0);
  for (const [x, y] of [
    [17 - rear, 29.5 - rear * 1.5],
    [21 - rear, 29.5 - rear * 1.5],
    [26, 29.5],
    [29.5, 29.5],
  ] as const)
    hooves.roundRect(x - 1.8, y - 0.8, 3.6, 2, 0.8);
  // Body: a round barrel, tilted up at the front when it rears.
  const body = new Layer('body', W, H, 'earth', 2, 2);
  body.ellipse(24, 21 + by - rear * 0.5, 9, 6);
  body.ellipse(28, 21.5 + by, 5.5, 5.5);
  const tailL = new Layer('tail', W, H, 'earth', 1.5, 1).capsule(32, 18 + by, 34, 14 + by - tail, 1.4);
  const belly = new Layer('belly', W, H, 'skin', 2.5, 0, true).ellipse(23.5, 25.5 + by - rear * 0.5, 6, 1.7);
  for (let i = 0; i < belly.mask.length; i++) if (body.mask[i] !== 1) belly.mask[i] = 0;
  // The head: big and round, its centre at (10 + hx, 13 + hy). The neck sits behind the body and the head.
  const cx = 10 + hx;
  const cy = 13 + hy;
  const neck = new Layer('neck', W, H, 'earth', 1.8, 1).capsule(cx + 4, cy + 3, 19, 18 + by - rear * 0.5, 4);
  const headL = new Layer('head', W, H, 'earth', 5, 2);
  headL.ellipse(cx + 0.5, cy, 8.2, 7.6);
  const muzzle = new Layer('muzzle', W, H, 'skin', 6, 1).ellipse(cx - 5, cy + 3.5, 3.8, 3.4);
  const ear = new Layer('ear', W, H, 'earth', 4.5, 1);
  if (head === 'up') ear.capsule(cx + 6, cy - 1, cx + 10, cy + 2, 1.5);
  else ear.capsule(cx + 6, cy + 1, cx + 10, cy + (head === 'down' ? -2 : 4), 1.5);
  const beard = new Layer('beard', W, H, 'plume', 6.5, 1).poly([
    [cx - 6.5, cy + 5],
    [cx - 0.5, cy + 5],
    [cx - 2.5, cy + 9],
    [cx - 4, cy + 11.5],
    [cx - 5.5, cy + 9],
  ]);
  // Horns: fat curls from the crown. Level: back over the neck. Down: forward, a battering ram. Up: back, flung.
  const horn = new Layer('horn', W, H, 'stone', 7, 1);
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
  const layers = [neck, legsB, tailL, body, belly, legsF, hooves, ear, headL, beard, muzzle, horn];
  const patches: Patch[] = [];
  const eye = GOAT_EYES[o.eye];
  const ew = eye[0]?.length ?? 4;
  patches.push({ x: cx - 3 - (ew === 5 ? 1 : 0), y: cy - 3 - (eye.length === 5 ? 1 : 0), rows: eye, key: GK });
  // Cheek, nostril and mouth on the muzzle.
  if (o.eye !== 'wide') patches.push({ x: cx + 1, y: cy + 2, rows: ['pp'], key: GK });
  patches.push({ x: cx - 8, y: cy + 1, rows: ['e'], key: GK });
  patches.push({ x: cx - 8, y: cy + 4, rows: GOAT_MOUTHS[o.mouth], key: GK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 24, y: 31, rx: 9 } });
}

function goatSheet(): CreatureSheet {
  const G = goatFrame;
  const loop = (eye: GoatEye): Img[] => [
    G({ bob: 0, hy: 0, eye, mouth: 'chewA' }),
    G({ bob: 1, hy: 0, eye, mouth: 'chewB' }),
    G({ bob: 1, hy: 1, eye, mouth: 'chewA', tail: 1 }),
    G({ bob: 0, hy: 1, eye, mouth: 'chewB', tail: 1 }),
  ];
  return {
    name: 'creature-goat',
    points: { feet: 31, mid: 22, actFrom: 7 },
    sets: [
      { name: 'idle', frames: loop('smug'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [G({ bob: -1, hy: -2, eye: 'wide', mouth: 'shut', tail: 2 }), G({ bob: 0, hy: -1, eye: 'fierce', mouth: 'shut', tail: 2 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // Head down, horns forward: the wind-up.
          G({ bob: 1, hx: -1, hy: 6, head: 'down', eye: 'fierce', mouth: 'shut', tail: 3 }),
          // The toss: head flung up and back, front legs off the ground.
          G({ bob: -1, hx: 2, hy: -3, head: 'up', rear: 2, eye: 'shut', mouth: 'open', tail: 3 }),
          G({ bob: -1, hx: 2, hy: -3, head: 'up', rear: 3, eye: 'shut', mouth: 'grin', tail: 2 }),
          G({ bob: 0, hx: 1, hy: -1, head: 'level', rear: 1, eye: 'happy', mouth: 'grin', tail: 1 }),
        ],
        holds: [7, 3, 12, 8],
      },
      { name: 'recover', frames: [G({ bob: 1, eye: 'happy', mouth: 'grin' }), G({ bob: 0, eye: 'smug', mouth: 'chewA' }), G({ bob: 0, eye: 'smug', mouth: 'chewB' })], holds: [14, 12, 12] },
    ],
  };
}

// ----------------------------------------------------------------- cow ----

/**
 * The cow (the Mill Fields). Rule: it bucks him high, rodeo style.
 * - What: a round white cow with black patches, a huge pink muzzle with two
 *   nostrils, little cream horns, floppy ears, a gold bell on a red collar,
 *   and a tufted tail. The exaggerated feature: the big head and the huge
 *   pink muzzle, on a fat barrel body.
 * - Mood: dopey and content, chewing; wide-eyed when she sees him; eyes
 *   shut in a mighty MOO at the buck; proud after.
 * - Box: 40 x 32, facing left; head cols 1-17 rows 5-22, body cols 12-37
 *   rows 10-25, legs rows 23-30, ground row 31.
 * - Colours: plume (body), storm (patches), pig (muzzle, udder), wood
 *   (hooves), gold (bell), red (collar), smoke (horns), ink (eyes): 15 at most.
 * - Read test at 1x: "a happy cow".
 */
const COW_W = 40;
const COW_H = 32;

const CK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['plume', 0],
  n: ['pig', 0],
  m: ['pig', 1],
  g: ['gold', 3],
};

type CowEye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze';
type CowMouth = 'chewA' | 'chewB' | 'moo' | 'smile';

type CowPose = {
  bob?: number;
  /** Head offset (px). */
  hx?: number;
  hy?: number;
  /** The rump raised (px): the buck. */
  buck?: number;
  /** The back legs kicked out behind (px). */
  kick?: number;
  eye: CowEye;
  mouth: CowMouth;
  /** Tail swish: -1 down, 0 out, 1 up. */
  tail?: number;
  /** Ears: 0 floppy, 1 up. */
  ears?: number;
};

const COW_EYES: Record<CowEye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', 'oooo', '....', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['o...', '.oo.', '..oo', '.oo.', 'o...'],
};

const COW_MOUTHS: Record<CowMouth, readonly string[]> = {
  chewA: ['.nn..', '..n..'],
  chewB: ['nn...', '.nn..'],
  moo: ['.nnn.', 'nKKKn', 'nKmKn', '.nnn.'],
  smile: ['n...n', '.nnn.'],
};

export function cowFrame(o: CowPose): Img {
  const W = COW_W;
  const H = COW_H;
  const by = o.bob ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by;
  const buck = o.buck ?? 0;
  const kick = o.kick ?? 0;
  const tail = o.tail ?? 0;
  // Legs: front pair planted; back pair rise with the rump and kick out behind.
  const legsB = new Layer('legsB', W, H, 'plume', 1, 1);
  legsB.capsule(18, 24 + by, 17, 29, 1.8);
  legsB.capsule(32, 23 + by - buck, 33 + kick, 29 - buck - kick * 0.6, 1.8);
  const legsF = new Layer('legsF', W, H, 'plume', 3, 1);
  legsF.capsule(14, 24 + by, 14, 29, 1.9);
  legsF.capsule(29, 23 + by - buck, 30 + kick * 0.8, 29 - buck - kick * 0.4, 1.9);
  const hooves = new Layer('hooves', W, H, 'wood', 3.5, 0);
  for (const [x, y] of [
    [14, 29.5],
    [17, 29.5],
    [30 + kick * 0.8, 29.5 - buck - kick * 0.4],
    [33 + kick, 29.5 - buck - kick * 0.6],
  ] as const)
    hooves.roundRect(x - 2, y - 0.8, 4, 2, 0.8);
  // The barrel body: front and rump, the rump raised by `buck`.
  const body = new Layer('body', W, H, 'plume', 2, 2);
  body.ellipse(20, 18 + by, 8.5, 7);
  body.ellipse(28, 17.5 + by - buck * 0.7, 9, 7);
  body.capsule(20, 18 + by, 28, 17.5 + by - buck * 0.7, 6.5);
  // Black patches, inside the body only.
  const spots = new Layer('spots', W, H, 'storm', 2.2, 0, true);
  spots.ellipse(23, 15 + by - buck * 0.3, 3.6, 2.8);
  spots.ellipse(31, 19 + by - buck * 0.7, 3, 3.4);
  spots.ellipse(17, 21 + by, 2, 1.8);
  for (let i = 0; i < spots.mask.length; i++) if (body.mask[i] !== 1) spots.mask[i] = 0;
  const udder = new Layer('udder', W, H, 'pig', 1.5, 1).ellipse(25, 24.5 + by - buck * 0.5, 2.8, 2);
  // The tail: a rope with a dark tuft, swishing.
  const tailL = new Layer('tail', W, H, 'plume', 1.4, 1);
  const tx = 36.5;
  const ty = 14 + by - buck;
  const tipX = tail > 0 ? 39 : tail < 0 ? 37.5 : 39.5;
  const tipY = tail > 0 ? ty - 5 : tail < 0 ? ty + 8 : ty + 4;
  tailL.capsule(tx, ty, tipX, tipY, 0.9);
  const tuft = new Layer('tuft', W, H, 'storm', 1.45, 1).ellipse(tipX, tipY + (tail > 0 ? -1 : 1), 1.6, 1.8);
  // The head: big and round, centre (9 + hx, 13 + hy); the muzzle a wide pink oval.
  const cx = 9 + hx;
  const cy = 13 + hy;
  const headL = new Layer('head', W, H, 'plume', 5, 2).ellipse(cx + 0.5, cy - 1, 7.5, 7);
  const headSpot = new Layer('hspot', W, H, 'storm', 5.2, 0, true).ellipse(cx + 5, cy - 5, 3.2, 2.6);
  for (let i = 0; i < headSpot.mask.length; i++) if (headL.mask[i] !== 1) headSpot.mask[i] = 0;
  const muzzle = new Layer('muzzle', W, H, 'pig', 6, 1).ellipse(cx - 2, cy + 4.5, 6.2, 4);
  const ears = new Layer('ears', W, H, 'plume', 4.5, 1);
  if ((o.ears ?? 0) > 0) {
    ears.capsule(cx + 5, cy - 4, cx + 9, cy - 8, 1.4);
  } else {
    ears.capsule(cx + 5, cy - 3, cx + 10, cy - 1, 1.5);
  }
  const horns = new Layer('horns', W, H, 'smoke', 4.8, 1);
  horns.capsule(cx - 1, cy - 7, cx - 3, cy - 10, 1.2);
  horns.capsule(cx + 3, cy - 7, cx + 4, cy - 10.5, 1.2);
  // The collar and its bell under the chin.
  const collar = new Layer('collar', W, H, 'red', 5.5, 0).capsule(cx + 3, cy + 5, cx + 7, cy + 7, 1);
  const bell = new Layer('bell', W, H, 'gold', 6.5, 1).ellipse(cx + 5, cy + 9.5, 2, 2.1);
  const layers = [legsB, udder, tailL, tuft, body, spots, legsF, hooves, ears, horns, headL, headSpot, collar, muzzle, bell];
  const patches: Patch[] = [];
  const eye = COW_EYES[o.eye];
  const ew = eye[0]?.length ?? 4;
  patches.push({ x: cx - 3 - (ew === 5 ? 1 : 0), y: cy - 5 - (eye.length === 6 ? 1 : 0), rows: eye, key: CK });
  // Nostrils, mouth, a bell glint.
  patches.push({ x: cx - 6, y: cy + 3, rows: ['n..n'], key: CK });
  patches.push({ x: cx - 4, y: cy + 6, rows: COW_MOUTHS[o.mouth], key: CK });
  patches.push({ x: cx + 4, y: cy + 8, rows: ['g'], key: CK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 23, y: 31, rx: 12 } });
}

function cowSheet(): CreatureSheet {
  const C = cowFrame;
  const loop = (eye: CowEye): Img[] => [
    C({ bob: 0, eye, mouth: 'chewA', tail: 0 }),
    C({ bob: 1, eye, mouth: 'chewB', tail: -1 }),
    C({ bob: 1, hy: 1, eye, mouth: 'chewA', tail: -1 }),
    C({ bob: 0, hy: 1, eye, mouth: 'chewB', tail: 0 }),
  ];
  return {
    name: 'creature-cow',
    points: { feet: 31, mid: 22, actFrom: 8 },
    sets: [
      { name: 'idle', frames: loop('open'), holds: [16, 10, 16, 10] },
      { name: 'blink', frames: loop('shut'), holds: [16, 10, 16, 10] },
      { name: 'notice', frames: [C({ bob: -1, hy: -2, eye: 'wide', mouth: 'smile', tail: 1, ears: 1 }), C({ bob: 0, hy: -1, eye: 'wide', mouth: 'smile', tail: 1, ears: 1 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // The crouch: head down, rump low, ready.
          C({ bob: 2, hx: -1, hy: 2, eye: 'squeeze', mouth: 'smile', tail: 1, ears: 1 }),
          // The buck: rump up, back legs kicking out behind, head down, a mighty MOO.
          C({ bob: 0, hx: -1, hy: 3, buck: 5, kick: 3, eye: 'shut', mouth: 'moo', tail: 1, ears: 1 }),
          C({ bob: 0, hx: -1, hy: 3, buck: 6, kick: 4, eye: 'shut', mouth: 'moo', tail: 0, ears: 1 }),
          C({ bob: 1, hy: 1, buck: 2, kick: 1, eye: 'shut', mouth: 'moo', tail: -1 }),
        ],
        holds: [8, 3, 14, 8],
      },
      { name: 'recover', frames: [C({ bob: 1, eye: 'happy', mouth: 'smile', tail: 1 }), C({ bob: 0, eye: 'happy', mouth: 'smile', tail: 0 }), C({ bob: 0, eye: 'open', mouth: 'chewA', tail: -1 })], holds: [14, 12, 12] },
    ],
  };
}

// ------------------------------------------------------- shared faces ----

/** Eye shapes shared by the later creatures: K pupil, W glint, o the lid line in the creature's outline tone. */
type Eye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze' | 'fierce';
const EYES: Record<Eye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['o...', '.oo.', '..oo', '.oo.', 'o...'],
  fierce: ['oo..', '.ooo', 'KWKK', 'KKKK', '.KK.'],
};

/** An eye patch with its top-left corner at (x, y) for a 4-wide eye; the 5-wide wide eye grows up and left. */
function eyePatch(eye: Eye, x: number, y: number, key: Readonly<Record<string, Tone>>): Patch {
  const rows = EYES[eye];
  const big = (rows[0]?.length ?? 4) === 5;
  return { x: x - (big ? 1 : 0), y: y - (big ? 1 : 0), rows, key };
}

/** Keeps only the pixels of `l` inside `inside` (a belly inside a body). */
function clip(l: Layer, inside: Layer): Layer {
  for (let i = 0; i < l.mask.length; i++) if (inside.mask[i] !== 1) l.mask[i] = 0;
  return l;
}

// ------------------------------------------------------------- rooster ----

/**
 * The rooster (the Village). Rule: his fat belly is a trampoline; the harder
 * the knight falls on it, the higher he bounces.
 * - What: a round golden rooster, nearly a ball, with a huge white belly,
 *   a red comb and wattle, an orange beak, a teal sickle tail, and tiny
 *   orange legs. The exaggerated feature: the belly, half the sprite.
 * - Mood: proud and pompous; affronted when he sees the knight; eyes shut
 *   and beak wide in a crow at the bounce; smug after.
 * - Box: 32 x 36, facing left; comb rows 0-6, head cols 3-16 rows 3-16,
 *   body cols 4-28 rows 10-31, legs rows 30-34, ground row 35.
 * - Colours: gold (back), plume (belly), red (comb, wattle), fire (beak,
 *   legs), leaf (tail), ink (eyes): 15 at most.
 * - Read test at 1x: "a fat proud rooster".
 */
const ROO_W = 32;
const ROO_H = 36;
const RK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['gold', 0], r: ['red', 1], f: ['fire', 1] };

type RoosterPose = {
  bob?: number;
  hx?: number;
  hy?: number;
  /** Belly: 0 rest, -1 sucked in (taller), 1 big bulge (wider, the bounce). */
  belly?: number;
  eye: Eye;
  /** Beak open. */
  open?: boolean;
  /** Tail up (px). */
  tail?: number;
};

export function roosterFrame(o: RoosterPose): Img {
  const W = ROO_W;
  const H = ROO_H;
  const by = o.bob ?? 0;
  const bl = o.belly ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by + (bl < 0 ? -1 : bl > 0 ? 1 : 0);
  const tail = o.tail ?? 0;
  const legs = new Layer('legs', W, H, 'fire', 1, 1);
  legs.capsule(13, 29, 12, 33.5, 1);
  legs.capsule(19, 29, 19, 33.5, 1);
  legs.capsule(10, 34, 13, 34, 0.8);
  legs.capsule(17, 34, 20, 34, 0.8);
  // The sickle tail: three teal feathers arching up behind.
  const tailL = new Layer('tail', W, H, 'leaf', 1.5, 1);
  tailL.capsule(24, 20 + by, 29, 9 + by - tail, 2.2);
  tailL.capsule(25, 21 + by, 31, 14 + by - tail, 1.8);
  tailL.capsule(23, 19 + by, 25, 7 + by - tail, 1.6);
  // The ball body: rx and ry trade with the belly (sucked in: taller; bulge: wider and lower).
  const rx = 11 + bl * 1.5;
  const ry = 10 - bl * 1.2;
  const body = new Layer('body', W, H, 'gold', 2, 2).ellipse(16, 30 - ry + by, rx, ry);
  const belly = clip(new Layer('belly', W, H, 'plume', 3, 2).ellipse(12.5 - bl * 0.5, 31 - ry * 0.85 + by, rx * 0.72, ry * 0.8), body);
  const wing = new Layer('wing', W, H, 'gold', 3.5, 1).ellipse(20.5, 23 + by, 5, 3.6);
  // The head on top of the ball, a little forward.
  const cx = 10 + hx;
  const cy = 12 + hy;
  const head = new Layer('head', W, H, 'gold', 5, 2).ellipse(cx, cy, 6.5, 6);
  const comb = new Layer('comb', W, H, 'red', 4.5, 1);
  comb.ellipse(cx - 3, cy - 5.5, 2, 2.2);
  comb.ellipse(cx, cy - 6.5, 2.2, 2.4);
  comb.ellipse(cx + 3, cy - 5.5, 2, 2.2);
  const wattle = new Layer('wattle', W, H, 'red', 6, 1).ellipse(cx - 4, cy + 6, 1.8, 2.4);
  const beak = new Layer('beak', W, H, 'fire', 6.5, 1);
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
  const layers = [legs, tailL, body, belly, wing, comb, head, wattle, beak];
  const patches: Patch[] = [eyePatch(o.eye, cx - 3, cy - 3, RK)];
  // Belly button and two feather marks on the wing.
  patches.push({ x: 20, y: 22 + by, rows: ['o..', '.o.', '..o'], key: RK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 16, y: 35, rx: 9 + bl } });
}

function roosterSheet(): CreatureSheet {
  const R = roosterFrame;
  const loop = (eye: Eye): Img[] => [R({ bob: 0, eye }), R({ bob: 1, hy: 0, eye, tail: 1 }), R({ bob: 1, hy: 1, eye, tail: 1 }), R({ bob: 0, hy: 1, eye })];
  return {
    name: 'creature-rooster',
    points: { feet: 35, mid: 16, actFrom: 8 },
    sets: [
      { name: 'idle', frames: loop('open'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [R({ bob: -1, hy: -2, eye: 'wide', open: true, tail: 2 }), R({ bob: 0, hy: -1, eye: 'fierce', tail: 2 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // He sucks his belly in, ready.
          R({ bob: 0, belly: -1, eye: 'squeeze', tail: 2 }),
          // BOING: the belly bulges out huge.
          R({ bob: 1, belly: 1, eye: 'shut', open: true, tail: 0 }),
          R({ bob: 0, belly: 0, hy: -2, eye: 'shut', open: true, tail: 3 }),
          // The crow: head high, beak wide.
          R({ bob: -1, hy: -3, eye: 'shut', open: true, tail: 3 }),
        ],
        holds: [8, 4, 6, 18],
      },
      { name: 'recover', frames: [R({ bob: 0, hy: -1, eye: 'happy', tail: 2 }), R({ bob: 1, eye: 'happy', tail: 1 }), R({ bob: 0, eye: 'open' })], holds: [14, 10, 12] },
    ],
  };
}

// ---------------------------------------------------------------- bear ----

/**
 * The bear (the Old Wood). Rule: it catches him, then flings him on over
 * its head.
 * - What: a big round brown bear standing up, with a cream belly and
 *   muzzle, round ears, a black nose, and big paws. The exaggerated
 *   feature: the round head and the huge paws.
 * - Mood: sleepy and friendly; delighted when he comes ("a ball!");
 *   focused while it holds him; a big happy grin at the throw.
 * - Box: 40 x 40, facing left; ears rows 1-6, head cols 4-24 rows 2-19,
 *   body cols 9-32 rows 14-35, feet rows 34-38, ground row 39.
 * - Colours: wood (fur), earth (belly, muzzle), ink (eyes, nose), pig
 *   (inner ears, tongue): 13 at most.
 * - Read test at 1x: "a friendly bear".
 * Points: `hand`, the paws' grip in the grab pose.
 */
const BEAR_W = 40;
const BEAR_H = 42;
const BK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['wood', 0], m: ['pig', 1], p: ['pig', 2] };

type BearPose = {
  bob?: number;
  hx?: number;
  hy?: number;
  /** Arms: down (idle), up (a stretch, notice), grab (forward and up, holding), back (behind the head, the throw), over (thrown forward over the head). */
  arms: 'down' | 'up' | 'grab' | 'back' | 'over';
  eye: Eye;
  mouth: 'smile' | 'grin' | 'o' | 'flat';
  /** Lean back (px), for the throw. */
  lean?: number;
};

export function bearFrame(o: BearPose): Img {
  const W = BEAR_W;
  const H = BEAR_H;
  const by = (o.bob ?? 0) + 2;
  const lean = o.lean ?? 0;
  const hx = (o.hx ?? 0) + lean;
  const hy = (o.hy ?? 0) + by;
  const feet = new Layer('feet', W, H, 'wood', 1, 1);
  feet.ellipse(15, 39, 4, 2.2);
  feet.ellipse(26, 39, 4, 2.2);
  const body = new Layer('body', W, H, 'wood', 2, 2).ellipse(21 + lean * 0.5, 26 + by, 11, 11);
  const belly = clip(new Layer('belly', W, H, 'earth', 3, 1).ellipse(18 + lean * 0.5, 28 + by, 7, 7.5), body);
  const cx = 14 + hx;
  const cy = 11 + hy;
  const ears = new Layer('ears', W, H, 'wood', 4, 1);
  ears.ellipse(cx - 5, cy - 7, 3, 3);
  ears.ellipse(cx + 6, cy - 7, 3, 3);
  const head = new Layer('head', W, H, 'wood', 5, 2).ellipse(cx + 0.5, cy, 9.5, 8.5);
  const muzzle = new Layer('muzzle', W, H, 'skin', 6, 1).ellipse(cx - 4, cy + 3.5, 4.5, 3.5);
  // Arms: thick capsules from the shoulders, paws at the ends.
  // Raised for the throw, the near arm passes behind the head, so the face stays clear.
  const high = o.arms === 'back' || o.arms === 'over' || o.arms === 'up';
  const arms = new Layer('arms', W, H, 'wood', high ? 4.2 : 6.5, 1);
  const sh: [number, number] = [14 + lean * 0.5, 20 + by];
  const sh2: [number, number] = [28 + lean * 0.5, 20 + by];
  let paw1: [number, number];
  let paw2: [number, number];
  switch (o.arms) {
    case 'up':
      paw1 = [26 + lean, 3 + by];
      paw2 = [34 + lean, 7 + by];
      break;
    case 'grab':
      paw1 = [5 + lean, 13 + by];
      paw2 = [9 + lean, 9 + by];
      break;
    case 'back':
      paw1 = [28 + lean, 2 + by];
      paw2 = [34 + lean, 6 + by];
      break;
    case 'over':
      paw1 = [20 + lean, -1 + by];
      paw2 = [27 + lean, 0 + by];
      break;
    default:
      paw1 = [9 + lean, 28 + by];
      paw2 = [33 + lean, 28 + by];
  }
  arms.capsule(sh[0], sh[1], paw1[0], paw1[1], 3);
  const armBack = new Layer('armB', W, H, 'wood', 1.5, 1).capsule(sh2[0], sh2[1], paw2[0], paw2[1], 3);
  const paws = new Layer('paws', W, H, 'wood', high ? 4.3 : 7, 1).ellipse(paw1[0], paw1[1], 3.4, 3.2);
  const pawB = new Layer('pawB', W, H, 'wood', 1.6, 1).ellipse(paw2[0], paw2[1], 3.4, 3.2);
  const layers = [armBack, pawB, feet, body, belly, ears, head, muzzle, arms, paws];
  const patches: Patch[] = [];
  patches.push(eyePatch(o.eye, cx - 4, cy - 4, BK));
  patches.push(eyePatch(o.eye, cx + 3, cy - 4, BK));
  // Inner ears, the nose, the mouth.
  patches.push({ x: cx - 6, y: cy - 8, rows: ['pp'], key: BK });
  patches.push({ x: cx + 5, y: cy - 8, rows: ['pp'], key: BK });
  patches.push({ x: cx - 6, y: cy + 1, rows: ['.KK.', 'KKKK', '.KK.'], key: BK });
  const mouth: Record<BearPose['mouth'], readonly string[]> = {
    smile: ['o....o', '.oooo.'],
    grin: ['oooooo', 'oKmmKo', '.oooo.'],
    o: ['.oo.', 'oKKo', '.oo.'],
    flat: ['.oooo.'],
  };
  patches.push({ x: cx - 7, y: cy + 4, rows: mouth[o.mouth], key: BK });
  // Claws on the front paw.
  if (!high) patches.push({ x: Math.round(paw1[0]) - 2, y: Math.round(paw1[1]) - 3, rows: ['W.W'], key: BK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 21, y: 41, rx: 11 } });
}

function bearSheet(): CreatureSheet {
  const B = bearFrame;
  const loop = (eye: Eye): Img[] => [
    B({ bob: 0, arms: 'down', eye, mouth: 'smile' }),
    B({ bob: 1, arms: 'down', eye, mouth: 'smile' }),
    B({ bob: 1, hy: 1, arms: 'down', eye, mouth: 'smile' }),
    B({ bob: 0, hy: 1, arms: 'down', eye, mouth: 'smile' }),
  ];
  return {
    name: 'creature-bear',
    points: { feet: 41, mid: 21, hand: [7, 13] },
    sets: [
      { name: 'idle', frames: loop('happy'), holds: [18, 12, 18, 12] },
      { name: 'blink', frames: loop('shut'), holds: [18, 12, 18, 12] },
      { name: 'notice', frames: [B({ bob: -1, hy: -2, arms: 'up', eye: 'wide', mouth: 'o' }), B({ bob: 0, hy: -1, arms: 'grab', eye: 'open', mouth: 'grin' })], holds: [8, 30] },
      // Holding him: a little struggle.
      { name: 'grab', frames: [B({ bob: 0, arms: 'grab', eye: 'fierce', mouth: 'flat' }), B({ bob: 1, hx: 1, arms: 'grab', eye: 'fierce', mouth: 'flat' })], holds: [5, 5] },
      {
        name: 'act',
        frames: [
          // The throw: paws swing up and over the head, leaning back.
          B({ bob: -1, arms: 'over', eye: 'shut', mouth: 'grin', lean: 1 }),
          B({ bob: -1, arms: 'back', eye: 'shut', mouth: 'grin', lean: 2 }),
          B({ bob: 0, arms: 'back', eye: 'happy', mouth: 'grin', lean: 1 }),
        ],
        holds: [4, 14, 10],
      },
      { name: 'recover', frames: [B({ bob: 1, arms: 'up', eye: 'happy', mouth: 'grin' }), B({ bob: 0, arms: 'down', eye: 'happy', mouth: 'smile' }), B({ bob: 0, arms: 'down', eye: 'happy', mouth: 'smile' })], holds: [16, 12, 12] },
    ],
  };
}

// ---------------------------------------------------------------- frog ----

/**
 * The frog (the Fen). Rule: its tongue grabs him from afar, then it flings
 * him up and on.
 * - What: a fat round green frog sitting, with huge bulging eyes on top, a
 *   wide smile, a gold belly, and folded legs. The exaggerated feature:
 *   the eyes and the mouth that splits the head.
 * - Mood: dozy and pleased; eyes popping when he comes; straining while the
 *   tongue holds him; a big flick back at the fling.
 * - Box: 32 x 28, facing left; eyes rows 2-10, body cols 4-28 rows 6-25,
 *   ground row 27.
 * - Colours: grass (skin), gold (belly), red (mouth), ink (eyes): 12 at most.
 * - Read test at 1x: "a fat frog".
 * Points: `mouth`, where the game starts the tongue (px).
 */
const FROG_W = 32;
const FROG_H = 30;
const FK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['grass', 0], r: ['red', 1], R: ['red', 0], p: ['pig', 2] };

type FrogPose = {
  bob?: number;
  /** Head tipped back (px up at the front), the fling. */
  tip?: number;
  /** Body stretched up (px): the fling jump. */
  up?: number;
  eye: Eye;
  mouth: 'smile' | 'open' | 'wide' | 'grin';
  /** Throat puff (the idle breath). */
  puff?: number;
};

export function frogFrame(o: FrogPose): Img {
  const W = FROG_W;
  const H = FROG_H;
  const by = (o.bob ?? 0) + 2;
  const up = o.up ?? 0;
  const tip = o.tip ?? 0;
  // Front-on, turned a little to the left (the knight's side): the left eye is the bigger one.
  const legs = new Layer('legs', W, H, 'grass', 1, 1);
  legs.ellipse(5, 25 - up * 0.3, 4.5, 3.5);
  legs.ellipse(27, 25 - up * 0.3, 4.5, 3.5);
  const feet = new Layer('feet', W, H, 'grass', 3.5, 1);
  feet.ellipse(10, 27.5, 3.2, 1.7);
  feet.ellipse(22, 27.5, 3.2, 1.7);
  const body = new Layer('body', W, H, 'grass', 2, 2).ellipse(16, 17 + by - up, 13, 8.5 + up * 0.5);
  const belly = clip(new Layer('belly', W, H, 'gold', 3, 1).ellipse(16, 23 + by - up, 8.5, 5 + (o.puff ?? 0)), body);
  const ey = 8 + by - up - tip;
  const eyeL = new Layer('eyeL', W, H, 'grass', 4, 1).ellipse(9, ey, 5, 5);
  const eyeR = new Layer('eyeR', W, H, 'grass', 3.8, 1).ellipse(23, ey + 0.5, 4.5, 4.5);
  const layers = [legs, body, belly, eyeR, eyeL, feet];
  const patches: Patch[] = [];
  patches.push(eyePatch(o.eye, 7, ey - 2, FK));
  patches.push(eyePatch(o.eye, 21, ey - 2, FK));
  // The mouth: a wide line across the face, from cheek to cheek.
  const my = 14 + by - up - tip;
  const mouths: Record<FrogPose['mouth'], readonly string[]> = {
    smile: ['o..................o', '.oo..............oo.', '...oooooooooooooo...'],
    open: ['oooooooooooooooooooo', '.oRrrrrrrrrrrrrrrRo.', '..ooRRRRRRRRRRRRoo..', '....oooooooooooo....'],
    wide: ['oooooooooooooooooooo', 'oRrrrrrpppprrrrrrrRo', '.oRrrrrpppprrrrrrRo.', '..oRRRRRRRRRRRRRRo..', '....oooooooooooo....'],
    grin: ['o..................o', '.oooooooooooooooooo.', '..oRRRRRRRRRRRRRRo..', '....oooooooooooo....'],
  };
  patches.push({ x: 6, y: my, rows: mouths[o.mouth], key: FK });
  // Nostrils and two pink cheeks.
  patches.push({ x: 14, y: my - 2, rows: ['o..o'], key: FK });
  if (o.mouth === 'smile') patches.push({ x: 4, y: my - 1, rows: ['pp..................pp'], key: FK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 16, y: 29, rx: 13 } });
}

function frogSheet(): CreatureSheet {
  const F = frogFrame;
  const loop = (eye: Eye): Img[] => [F({ bob: 0, eye, mouth: 'smile' }), F({ bob: 0, eye, mouth: 'smile', puff: 1.5 }), F({ bob: 1, eye, mouth: 'smile', puff: 1.5 }), F({ bob: 1, eye, mouth: 'smile' })];
  return {
    name: 'creature-frog',
    points: { feet: 29, mid: 16, mouth: [9, 18] },
    sets: [
      { name: 'idle', frames: loop('happy'), holds: [16, 12, 16, 12] },
      { name: 'blink', frames: loop('shut'), holds: [16, 12, 16, 12] },
      { name: 'notice', frames: [F({ bob: -1, up: 1, eye: 'wide', mouth: 'smile' }), F({ bob: 0, eye: 'wide', mouth: 'grin' })], holds: [6, 30] },
      // The tongue holds him: mouth wide, straining.
      { name: 'grab', frames: [F({ bob: 1, eye: 'squeeze', mouth: 'wide' }), F({ bob: 0, eye: 'squeeze', mouth: 'wide' })], holds: [4, 4] },
      {
        name: 'act',
        frames: [
          // The fling: head flicked back, body up.
          F({ bob: 0, up: 3, tip: 3, eye: 'shut', mouth: 'open' }),
          F({ bob: 0, up: 2, tip: 2, eye: 'shut', mouth: 'grin' }),
          F({ bob: 1, eye: 'happy', mouth: 'grin' }),
        ],
        holds: [5, 12, 10],
      },
      { name: 'recover', frames: [F({ bob: 0, eye: 'happy', mouth: 'grin', puff: 2 }), F({ bob: 1, eye: 'happy', mouth: 'smile', puff: 1 }), F({ bob: 0, eye: 'happy', mouth: 'smile' })], holds: [14, 12, 12] },
    ],
  };
}

// ---------------------------------------------------------------- pony ----

/**
 * The pony (the Moor). Rule: as the knight passes, it kicks him on with its
 * back hooves, long and flat.
 * - What: a short, round, lilac-grey moor pony with a huge purple mane and
 *   a fringe over its eyes, a long purple tail, and stubby legs. The
 *   exaggerated feature: the shaggy mane, a third of the sprite.
 * - Mood: shy and sleepy under the fringe; one eye peeks wide when he
 *   comes; a cheeky grin and a flick of the tail after the kick.
 * - Box: 40 x 34, facing left; head cols 1-15 rows 4-21, mane rows 1-18,
 *   body cols 11-35 rows 11-26, legs rows 24-32, ground row 33.
 * - Colours: stone (coat), purple (mane, tail), wood (hooves), skin
 *   (muzzle), ink (eye): 15 at most.
 * - Read test at 1x: "a shaggy pony".
 */
const PONY_W = 40;
const PONY_H = 34;
const PK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['stone', 0], n: ['stone', 0], m: ['purple', 1], p: ['skin', 2] };

type PonyPose = {
  bob?: number;
  hy?: number;
  /** Head down (px) and rump up (px): the kick. */
  dip?: number;
  /** Back legs kicked out behind (px). */
  kick?: number;
  eye: Eye | 'hidden';
  mouth: 'shut' | 'grin';
  tail?: number;
  /** Mane blown back (px). */
  blow?: number;
};

export function ponyFrame(o: PonyPose): Img {
  const W = PONY_W;
  const H = PONY_H;
  const by = o.bob ?? 0;
  const dip = o.dip ?? 0;
  const kick = o.kick ?? 0;
  const tail = o.tail ?? 0;
  const blow = o.blow ?? 0;
  const hy = (o.hy ?? 0) + by + dip;
  const rump = by - dip;
  const legsB = new Layer('legsB', W, H, 'stone', 1, 1);
  legsB.capsule(16, 25 + by, 15, 31, 1.9);
  legsB.capsule(31, 24 + rump, 33 + kick, 31 + rump - kick * 0.5, 1.9);
  const legsF = new Layer('legsF', W, H, 'stone', 3, 1);
  legsF.capsule(13, 25 + by, 12, 31, 2);
  legsF.capsule(28, 24 + rump, 30 + kick * 1.2, 31 + rump - kick * 0.3, 2);
  const hooves = new Layer('hooves', W, H, 'wood', 3.5, 0);
  for (const [x, y] of [
    [12, 31.5],
    [15, 31.5],
    [30 + kick * 1.2, 31.5 + rump - kick * 0.3],
    [33 + kick, 31.5 + rump - kick * 0.5],
  ] as const)
    hooves.roundRect(x - 2, y - 0.8, 4, 2, 0.8);
  const body = new Layer('body', W, H, 'stone', 2, 2);
  body.ellipse(20, 19 + by, 9, 7);
  body.ellipse(29, 18.5 + rump, 8, 7);
  body.capsule(20, 19 + by, 29, 18.5 + rump, 6.5);
  const tailL = new Layer('tail', W, H, 'purple', 1.5, 1);
  tailL.capsule(35, 15 + rump, 38, 22 + rump - tail * 4, 2.4);
  tailL.capsule(38, 22 + rump - tail * 4, 37, 28 + rump - tail * 7, 1.8);
  const cx = 8;
  const cy = 13 + hy;
  const neck = new Layer('neck', W, H, 'stone', 1.8, 1).capsule(cx + 3, cy + 2, 17, 17 + by, 4.5);
  const head = new Layer('head', W, H, 'stone', 5, 2);
  head.ellipse(cx + 1.5, cy - 1, 7.5, 7);
  // The muzzle: a long rounded snout in the coat's colour, its own mass so the jaw line shows, with a pale nose.
  const muzzle = new Layer('muzzle', W, H, 'stone', 5.5, 1);
  muzzle.ellipse(cx - 3.5, cy + 3, 5, 3.6);
  muzzle.capsule(cx - 1, cy + 1, cx + 2, cy + 3, 2.8);
  const nose = clip(new Layer('nose', W, H, 'smoke', 5.6, 0, true).ellipse(cx - 6.5, cy + 3.5, 2.6, 3), muzzle);
  const ear = new Layer('ear', W, H, 'stone', 4.5, 1).capsule(cx + 3, cy - 6, cx + 4, cy - 10, 1.4);
  // The mane: a big shaggy mass over the crown and the neck, and the fringe over the eyes.
  const mane = new Layer('mane', W, H, 'purple', 7, 2);
  // A short crest along the top of the neck: the body shows below it.
  mane.ellipse(cx + 5 + blow, cy - 5, 4.5, 3.2);
  mane.ellipse(cx + 9 + blow, cy - 2, 3.6, 2.8);
  mane.ellipse(cx + 12.5 + blow * 0.5, cy + 1.5, 3, 2.4);
  // The fringe: a shaggy tuft over the forehead, down to the eye.
  const fringe = new Layer('fringe', W, H, 'purple', 7.5, 1).poly([
    [cx - 3, cy - 7],
    [cx + 5, cy - 8],
    [cx + 4, cy - 2],
    [cx + 1, cy - 4],
    [cx - 2, cy - 3],
  ]);
  const layers = [neck, legsB, tailL, body, legsF, hooves, ear, head, muzzle, nose, mane, fringe];
  const patches: Patch[] = [];
  patches.push(eyePatch(o.eye === 'hidden' ? 'happy' : o.eye, cx - 2, cy - 3, PK));
  // A pink cheek.
  if (o.eye !== 'wide') patches.push({ x: cx + 2, y: cy + 1, rows: ['pp'], key: PK });
  // A nostril and the mouth along the snout.
  patches.push({ x: cx - 7, y: cy + 2, rows: ['nn', 'n.'], key: PK });
  patches.push({ x: cx - 7, y: cy + 5, rows: o.mouth === 'grin' ? ['n....n', '.nnnn.'] : ['.nnnn.'], key: PK });
  // A few dapples on the rump.
  patches.push({ x: 27, y: 15 + rump, rows: ['o..', '...', '..o'], key: PK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 22, y: 33, rx: 12 } });
}

function ponySheet(): CreatureSheet {
  const P = ponyFrame;
  const loop = (eye: Eye | 'hidden'): Img[] => [
    P({ bob: 0, eye, mouth: 'shut', tail: 0 }),
    P({ bob: 1, eye, mouth: 'shut', tail: 0 }),
    P({ bob: 1, hy: 1, eye, mouth: 'shut', tail: 1 }),
    P({ bob: 0, hy: 1, eye, mouth: 'shut', tail: 0 }),
  ];
  return {
    name: 'creature-pony',
    points: { feet: 33, mid: 24, actFrom: 6 },
    sets: [
      { name: 'idle', frames: loop('open'), holds: [18, 12, 18, 12] },
      { name: 'blink', frames: loop('shut'), holds: [18, 12, 18, 12] },
      { name: 'notice', frames: [P({ bob: -1, hy: -2, eye: 'wide', mouth: 'shut', tail: 1, blow: 1 }), P({ bob: 0, hy: -1, eye: 'open', mouth: 'grin', tail: 1 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // Weight forward, ready.
          P({ bob: 1, dip: 1, eye: 'fierce', mouth: 'grin', tail: 1 }),
          // The kick: head down, rump up, back hooves out behind.
          P({ bob: 0, dip: 3, kick: 4, eye: 'shut', mouth: 'grin', tail: 1, blow: 1 }),
          P({ bob: 0, dip: 3, kick: 5, eye: 'shut', mouth: 'grin', tail: 0, blow: 1 }),
          P({ bob: 1, dip: 1, kick: 1, eye: 'happy', mouth: 'grin', tail: 1 }),
        ],
        holds: [6, 3, 14, 8],
      },
      { name: 'recover', frames: [P({ bob: 1, eye: 'happy', mouth: 'grin', tail: 1 }), P({ bob: 0, eye: 'happy', mouth: 'grin', tail: 0 }), P({ bob: 0, eye: 'open', mouth: 'shut', tail: 0 })], holds: [14, 12, 12] },
    ],
  };
}

// --------------------------------------------------------------- whale ----

/**
 * The whale (the Storm Coast). Rule: it spouts him straight up, high.
 * - What: a round blue whale lying in a small pool of sea water sunk in the
 *   beach, its back and head out, a pale belly line, a blowhole, and a
 *   flipper. The exaggerated feature: the huge round head with a wide
 *   grin and a tiny eye; the spout column at the act, as tall as the whale.
 * - Mood: lazy and happy, puffing small mists; eyes wide when he comes;
 *   cheeks puffed, then a joyful spout; content after.
 * - Box: 44 x 52, facing left; spout rows 0-27 (act only), whale cols 3-41
 *   rows 26-47, the pool's water rows 44-49 with its rim, ground row 47.
 * - Colours: blue (body), sky (belly, water, spout), plume (foam), ink
 *   (eye), pig (cheek): 14 at most.
 * - Read test at 1x: "a happy whale in a pool".
 */
const WH_W = 44;
const WH_H = 52;
const WK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['blue', 0], p: ['pig', 2], f: ['plume', 3], s: ['sky', 3] };

type WhalePose = {
  bob?: number;
  /** Spout height (px over the blowhole), 0 for none. */
  spout?: number;
  /** A little mist puff over the blowhole (idle). */
  mist?: number;
  /** Cheeks puffed (the wind-up). */
  puff?: boolean;
  eye: Eye;
  mouth: 'smile' | 'grin' | 'o';
  /** Flipper: 0 down, 1 up (a wave). */
  flip?: number;
};

export function whaleFrame(o: WhalePose): Img {
  const W = WH_W;
  const H = WH_H;
  const by = o.bob ?? 0;
  const G = 47;
  // The pool: water sunk into the beach, rim at the ground row.
  const pool = new Layer('pool', W, H, 'blue', 1, 1).roundRect(1, G - 3, 42, 7, 3);
  const body = new Layer('body', W, H, 'blue', 2, 2);
  body.ellipse(18, G - 6 + by + (o.puff === true ? -1 : 0), 15 + (o.puff === true ? 1 : 0), 12);
  body.ellipse(32, G - 4 + by, 10, 8);
  // The tail flukes up behind.
  const tail = new Layer('tail', W, H, 'blue', 1.5, 1);
  tail.capsule(37, G - 6 + by, 40, G - 14 + by, 2);
  tail.ellipse(38, G - 16 + by, 4, 2);
  tail.ellipse(42, G - 15 + by, 2.5, 2);
  // The belly band: pale, along the front of the head.
  const belly = clip(new Layer('belly', W, H, 'sky', 3, 1).ellipse(12, G + 1 + by, 12, 7), body);
  const flipper = new Layer('flip', W, H, 'blue', 4, 1);
  if ((o.flip ?? 0) > 0) flipper.capsule(22, G - 5 + by, 27, G - 12 + by, 2);
  else flipper.capsule(22, G - 4 + by, 28, G - 1 + by, 2);
  // Water over the whale's lower edge: the front of the pool, deep blue with a pale surface line.
  const lip = new Layer('lip', W, H, 'blue', 5, 1).roundRect(1, G - 1, 42, 4, 2);
  // The rim: round beach stones at both ends of the pool and along its front.
  const rim = new Layer('rim', W, H, 'stone', 5.5, 1);
  rim.ellipse(2.5, G, 3, 2.6);
  rim.ellipse(41, G, 3, 2.6);
  rim.ellipse(7, G + 2.5, 2.4, 1.8);
  rim.ellipse(37, G + 2.5, 2.4, 1.8);
  const layers = [pool, tail, body, belly, flipper, lip, rim];
  const top = G - 18 + by;
  if ((o.spout ?? 0) > 0) {
    const h = o.spout ?? 0;
    const sp = new Layer('spout', W, H, 'sky', 6, 1);
    // The column: narrow at the blowhole, wider up top, then a crown of water arcing over to both sides.
    sp.poly([[16.5, top + 1], [19.5, top + 1], [21.5, top - h], [14.5, top - h]]);
    sp.ellipse(18, top - h - 1, 4.5, 3.2);
    sp.ellipse(13, top - h + 1, 3.6, 2.6);
    sp.ellipse(23, top - h + 1, 3.6, 2.6);
    sp.ellipse(9, top - h + 4, 2.4, 2.2);
    sp.ellipse(27, top - h + 4, 2.4, 2.2);
    // Drops falling away from the crown, lower as the column grows.
    const drops = new Layer('drops', W, H, 'sky', 6.2, 1);
    for (const [dx, dy] of [[-12, 8], [12, 9], [-15, 14], [15, 15]] as const) if (h > 10) drops.ellipse(18 + dx, top - h + dy + h * 0.15, 1.6, 1.8);
    layers.push(drops);
    layers.push(sp);
  } else if ((o.mist ?? 0) > 0) {
    const m = new Layer('mist', W, H, 'sky', 6, 1);
    m.ellipse(17, top - 2 - (o.mist ?? 0), 2.2, 1.8);
    m.ellipse(20, top - 3 - (o.mist ?? 0), 1.8, 1.6);
    layers.push(m);
  }
  const patches: Patch[] = [];
  patches.push(eyePatch(o.eye, 9, G - 12 + by, WK));
  if (o.eye !== 'wide') patches.push({ x: 12, y: G - 7 + by, rows: ['pp'], key: WK });
  const mouth: Record<WhalePose['mouth'], readonly string[]> = {
    smile: ['o.........', '.ooooooooo'],
    grin: ['oooooooooo', '.oKKKKKKo.', '..oooooo..'],
    o: ['.oo.', 'oKKo', '.oo.'],
  };
  patches.push({ x: 4, y: G - 5 + by, rows: mouth[o.mouth], key: WK });
  // The blowhole, foam on the water line.
  patches.push({ x: 17, y: top + 1, rows: ['oo'], key: WK });
  patches.push({ x: 5, y: G - 1, rows: ['ss..f.....ss......f.....ss...f..'], key: WK });
  if ((o.spout ?? 0) > 0) {
    const h = o.spout ?? 0;
    // A white highlight down the column and glints on the crown.
    for (let y = top - h + 2; y < top - 1; y += 3) patches.push({ x: 17, y, rows: ['f', 'f'], key: WK });
    patches.push({ x: 15, y: top - h - 3, rows: ['f..f', '.f..'], key: WK });
  }
  return compose({ w: W, h: H, layers, patches });
}

function whaleSheet(): CreatureSheet {
  const Wf = whaleFrame;
  const loop = (eye: Eye): Img[] => [Wf({ bob: 0, eye, mouth: 'smile' }), Wf({ bob: 1, eye, mouth: 'smile', mist: 1 }), Wf({ bob: 1, eye, mouth: 'smile', mist: 3 }), Wf({ bob: 0, eye, mouth: 'smile' })];
  return {
    name: 'creature-whale',
    points: { feet: 47, mid: 18, actFrom: 6 },
    sets: [
      { name: 'idle', frames: loop('happy'), holds: [18, 12, 18, 12] },
      { name: 'blink', frames: loop('shut'), holds: [18, 12, 18, 12] },
      { name: 'notice', frames: [Wf({ bob: -1, eye: 'wide', mouth: 'o', flip: 1 }), Wf({ bob: 0, eye: 'wide', mouth: 'smile', flip: 1 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // Cheeks puffed: the breath in.
          Wf({ bob: 1, eye: 'squeeze', mouth: 'smile', puff: true }),
          // The spout: up fast, a tall column, then it sinks.
          Wf({ bob: -1, eye: 'shut', mouth: 'grin', spout: 14 }),
          Wf({ bob: -1, eye: 'shut', mouth: 'grin', spout: 26, flip: 1 }),
          Wf({ bob: 0, eye: 'happy', mouth: 'grin', spout: 18, flip: 1 }),
          Wf({ bob: 0, eye: 'happy', mouth: 'grin', spout: 8 }),
        ],
        holds: [6, 3, 12, 6, 6],
      },
      { name: 'recover', frames: [Wf({ bob: 1, eye: 'happy', mouth: 'grin', mist: 2 }), Wf({ bob: 0, eye: 'happy', mouth: 'smile', mist: 3 }), Wf({ bob: 0, eye: 'happy', mouth: 'smile' })], holds: [14, 12, 12] },
    ],
  };
}

// ------------------------------------------------------------ sandworm ----

/**
 * The sand worm (the Dune Sea). Rule: it bursts up out of the sand under
 * him and flings him high.
 * - What: a round pink worm with a lilac belly, big eyes, and a toothless
 *   grin, living under a mound of sand. The exaggerated feature: the surprise
 *   of size: idle it is two eyes peeking over a mound; at the act it shoots
 *   up three times as tall.
 * - Mood: curious and shy, peeking; eyes pop when he comes; a gleeful
 *   "ta-da!" stretch at the act; it sinks back giggling.
 * - Box: 32 x 52, facing left; the worm cols 8-24, up to rows 4-47; the
 *   mound cols 2-30 rows 41-47; ground row 47.
 * - Colours: pig (worm), purple (belly rings), earth (sand), ink (eyes):
 *   13 at most.
 * - Read test at 1x: "a worm popping out of the sand".
 */
const SW_W = 32;
const SW_H = 52;
const SK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['pig', 0], r: ['red', 1], e: ['earth', 1] };

type WormPose = {
  /** How far the worm is out of the sand (px of body over the mound top). */
  out: number;
  /** Lean (px, left negative). */
  lean?: number;
  eye: Eye;
  mouth: 'none' | 'smile' | 'grin' | 'o';
  /** Sand spray thrown up (px), the burst. */
  spray?: number;
};

export function wormFrame(o: WormPose): Img {
  const W = SW_W;
  const H = SW_H;
  const G = 47;
  const lean = o.lean ?? 0;
  const out = o.out;
  const headY = G - 6 - out;
  const body = new Layer('worm', W, H, 'pig', 2, 2);
  // The body: a column from the mound to the head, thinner up top; the head a round bulb.
  if (out > 4) body.capsule(16, G - 4, 16 + lean * 0.6, headY + 4, 5.5);
  body.ellipse(16 + lean, headY, 7.5, 7);
  const rings = new Layer('rings', W, H, 'purple', 2.5, 0, true);
  for (let y = headY + 9; y < G - 5; y += 5) rings.capsule(11, y, 21, y, 0.6);
  clip(rings, body);
  const mound = new Layer('mound', W, H, 'earth', 4, 2).ellipse(16, G + 1, 14, 6.5);
  const layers = [body, rings, mound];
  if ((o.spray ?? 0) > 0) {
    const sp = new Layer('spray', W, H, 'earth', 5, 1);
    const k = o.spray ?? 0;
    sp.ellipse(4, G - 3 - k, 2, 2);
    sp.ellipse(28, G - 4 - k, 2.2, 2);
    sp.ellipse(7, G - 8 - k * 1.4, 1.5, 1.5);
    sp.ellipse(25, G - 9 - k * 1.3, 1.6, 1.5);
    layers.push(sp);
  }
  const patches: Patch[] = [];
  const ex = 11 + lean;
  const ey = headY - 4;
  patches.push(eyePatch(o.eye, ex, ey, SK));
  patches.push(eyePatch(o.eye, ex + 6, ey, SK));
  const mouth: Record<WormPose['mouth'], readonly string[]> = {
    none: [],
    smile: ['o....o', '.oooo.'],
    grin: ['oooooo', 'orrrro', '.oooo.'],
    o: ['.oo.', 'oKKo', '.oo.'],
  };
  const m = mouth[o.mouth];
  if (m.length > 0) patches.push({ x: 13 + lean + (m[0]?.length === 4 ? 1 : 0), y: headY + 2, rows: m, key: SK });
  // Pebbles on the mound.
  patches.push({ x: 6, y: G - 2, rows: ['e.......e.......e'], key: SK });
  return compose({ w: W, h: H, layers, patches });
}

function wormSheet(): CreatureSheet {
  const Sf = wormFrame;
  const peek = (eye: Eye): Img[] => [Sf({ out: 0, eye, mouth: 'none' }), Sf({ out: 1, eye, mouth: 'none' }), Sf({ out: 1, lean: 1, eye, mouth: 'none' }), Sf({ out: 0, lean: 1, eye, mouth: 'none' })];
  return {
    name: 'creature-worm',
    points: { feet: 47, mid: 16, actFrom: 5 },
    sets: [
      { name: 'idle', frames: peek('open'), holds: [18, 12, 18, 12] },
      { name: 'blink', frames: peek('shut'), holds: [18, 12, 18, 12] },
      { name: 'notice', frames: [Sf({ out: 6, eye: 'wide', mouth: 'o' }), Sf({ out: 4, lean: -1, eye: 'wide', mouth: 'smile' })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // Ducks down, out of sight but for the eyes.
          Sf({ out: -2, eye: 'squeeze', mouth: 'none' }),
          // The burst: up three times its size, sand flying.
          Sf({ out: 26, lean: 1, eye: 'shut', mouth: 'grin', spray: 3 }),
          Sf({ out: 32, eye: 'shut', mouth: 'grin', spray: 8 }),
          Sf({ out: 28, eye: 'happy', mouth: 'grin', spray: 12 }),
          Sf({ out: 16, eye: 'happy', mouth: 'smile' }),
        ],
        holds: [5, 3, 10, 8, 8],
      },
      { name: 'recover', frames: [Sf({ out: 8, eye: 'happy', mouth: 'smile' }), Sf({ out: 3, eye: 'happy', mouth: 'smile' }), Sf({ out: 0, eye: 'open', mouth: 'none' })], holds: [12, 12, 14] },
    ],
  };
}

// ------------------------------------------------------------ puffball ----

/**
 * The puffball (the Mushroom Grove). Rule: it poofs him up on a cloud of
 * spores, high and long.
 * - What: a fat round cream puffball mushroom with violet spots, a tiny
 *   cap on top, little stubby feet, and a sleepy face. The exaggerated
 *   feature: the round body that squashes flat and bursts back at the poof.
 * - Mood: sleepy and soft; startled when he comes; squeezed shut and then
 *   delighted at the POOF; dozy after.
 * - Box: 32 x 34, facing left; body cols 3-29 rows 5-30, feet rows 29-32,
 *   ground row 33.
 * - Colours: smoke (body), purple (spots, cap), pig (cheeks), ink (eyes):
 *   12 at most. The spore cloud is its own larger sheet (sporeCloudSheet).
 * - Read test at 1x: "a round mushroom friend".
 */
const PB_W = 32;
/** The drawing's left offset in the frame (0: the frame keeps the size the game first shipped with). */
const PB_X = 0;
const PB_H = 34;
const PBK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['stone', 0], p: ['pig', 2], v: ['purple', 2] };

type PuffPose = {
  bob?: number;
  /** -1 squashed flat (the wind-up), 0 rest, 1 stretched tall (the poof). */
  squash?: number;
  eye: Eye;
  mouth: 'smile' | 'o' | 'grin';
};

export function puffFrame(o: PuffPose): Img {
  const W = PB_W;
  const H = PB_H;
  const by = o.bob ?? 0;
  const sq = o.squash ?? 0;
  const rx = 12 + sq * -2;
  const ry = 12 + sq * 2.5;
  // Whole pixels: the face patches are placed from cy.
  const cy = Math.round(31 - ry + by * 0.5);
  const feet = new Layer('feet', W, H, 'smoke', 1, 1);
  feet.ellipse(11 + PB_X, 31.5, 3, 1.6);
  feet.ellipse(21 + PB_X, 31.5, 3, 1.6);
  const body = new Layer('body', W, H, 'smoke', 2, 2).ellipse(16 + PB_X, cy + 1, rx, ry);
  const spots = clip(new Layer('spots', W, H, 'purple', 2.5, 0, true), body);
  spots.ellipse(22 + PB_X, cy - 5, 2.4, 2);
  spots.ellipse(26 + PB_X, cy + 3, 1.8, 2);
  spots.ellipse(9 + PB_X, cy - 7, 1.6, 1.4);
  clip(spots, body);
  const cap = new Layer('cap', W, H, 'purple', 3, 1).ellipse(16 + PB_X, cy - ry + 2, 5, 2.6);
  const layers = [feet, body, spots, cap];
  const patches: Patch[] = [];
  patches.push(eyePatch(o.eye, 8 + PB_X, cy - 1, PBK));
  patches.push(eyePatch(o.eye, 15 + PB_X, cy - 1, PBK));
  if (o.eye !== 'wide') patches.push({ x: 6 + PB_X, y: cy + 4, rows: ['pp.........pp'], key: PBK });
  const mouth: Record<PuffPose['mouth'], readonly string[]> = { smile: ['o..o', '.oo.'], o: ['.oo.', 'oKKo', '.oo.'], grin: ['oooo', 'oKKo', '.oo.'] };
  patches.push({ x: 11 + PB_X, y: cy + 5, rows: mouth[o.mouth], key: PBK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 16 + PB_X, y: 33, rx: 11 + (sq < 0 ? 2 : 0) } });
}

function puffSheet(): CreatureSheet {
  const P = puffFrame;
  const loop = (eye: Eye): Img[] => [P({ bob: 0, eye, mouth: 'smile' }), P({ bob: 1, squash: -0.4, eye, mouth: 'smile' }), P({ bob: 1, squash: -0.4, eye, mouth: 'smile' }), P({ bob: 0, eye, mouth: 'smile' })];
  return {
    name: 'creature-puffball',
    points: { feet: 33, mid: 16 + PB_X, actFrom: 7 },
    sets: [
      { name: 'idle', frames: loop('happy'), holds: [20, 12, 20, 12] },
      { name: 'blink', frames: loop('shut'), holds: [20, 12, 20, 12] },
      { name: 'notice', frames: [P({ bob: -1, squash: 0.5, eye: 'wide', mouth: 'o' }), P({ bob: 0, eye: 'wide', mouth: 'smile' })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          P({ bob: 1, squash: -1, eye: 'squeeze', mouth: 'smile' }),
          // POOF: it shoots up tall in a cloud of spores.
          P({ bob: -1, squash: 1, eye: 'shut', mouth: 'grin' }),
          P({ bob: 0, squash: 0.5, eye: 'shut', mouth: 'grin' }),
          P({ bob: 0, squash: 0, eye: 'happy', mouth: 'grin' }),
        ],
        holds: [7, 3, 10, 10],
      },
      { name: 'recover', frames: [P({ bob: 1, squash: -0.4, eye: 'happy', mouth: 'smile' }), P({ bob: 0, eye: 'happy', mouth: 'smile' }), P({ bob: 0, eye: 'happy', mouth: 'smile' })], holds: [12, 12, 12] },
    ],
  };
}

/**
 * The puffball's spore cloud (src/client/scene/creatures.ts draws it behind the puffball at its POOF): the 32 px
 * creature frame clipped the cloud, so it has its own larger sheet.
 * - What: a big soft cloud of round cream puffs that bursts out low, billows up round the puffball, then drifts up
 *   and thins to wisps, with pink and violet spores. The exaggerated feature: its size, twice the puffball's width.
 * - Box: 64 x 48; the bottom centre (32, 47) sits on the puffball's feet.
 * - Colours: smoke (puffs), pig and purple (spores): 8 at most.
 * - Animation: poof, 5 frames (burst, billow, full, drift, wisps).
 */
function sporeFrame(puffs: readonly (readonly [number, number, number, number])[], spores: readonly (readonly [number, number, 'p' | 'v'])[]): Img {
  const W = 64;
  const H = 48;
  const key: Readonly<Record<string, Tone>> = { p: ['pig', 2], v: ['purple', 2], w: ['ink', 3] };
  // The low puffs (y over 30) sit in front, with their own outline, so each puff reads round.
  const back = new Layer('cloud', W, H, 'smoke', 1, 2);
  const front = new Layer('cloudF', W, H, 'smoke', 2, 2);
  for (const [x, y, rx, ry] of puffs) (y > 30 ? front : back).ellipse(x, y, rx, ry);
  const patches: Patch[] = spores.map(([x, y, c]) => ({ x, y, rows: [c + c, c + c], key }));
  return compose({ w: W, h: H, layers: [back, front], patches });
}

export function sporeCloudSheet(): CreatureSheet {
  const f = sporeFrame;
  return {
    name: 'creature-sporecloud',
    points: { feet: 47, mid: 32 },
    sets: [
      {
        name: 'poof',
        frames: [
          // The burst: puffs squirt out low on both sides.
          f([[19, 42, 6, 4], [45, 42, 6, 4], [32, 41, 8, 5]], [[12, 38, 'p'], [51, 37, 'v']]),
          // The billow: up round the body.
          f([[13, 40, 8, 6], [51, 40, 8, 6], [21, 31, 8, 7], [43, 31, 8, 7], [32, 25, 8, 7], [32, 39, 10, 7]], [[8, 30, 'v'], [55, 29, 'p'], [30, 15, 'p'], [40, 18, 'v']]),
          // Full: a great soft dome, twice the puffball's width.
          f([[9, 38, 9, 7], [55, 38, 9, 7], [17, 26, 9, 8], [47, 26, 9, 8], [32, 16, 11, 9], [24, 13, 6, 5], [41, 12, 6, 5], [32, 24, 11, 7], [32, 36, 14, 9]], [[4, 26, 'p'], [60, 24, 'v'], [14, 9, 'v'], [50, 7, 'p'], [32, 3, 'p'], [6, 44, 'v'], [58, 43, 'p']]),
          // Drift: it rises and breaks into puffs.
          f([[11, 30, 7, 5], [53, 29, 7, 5], [19, 18, 7, 6], [45, 17, 7, 6], [32, 9, 8, 6], [32, 26, 9, 6]], [[6, 18, 'v'], [58, 16, 'p'], [28, 2, 'v'], [40, 4, 'p']]),
          // Wisps: a few small puffs high up.
          f([[17, 16, 4, 3], [47, 14, 4, 3], [32, 6, 4, 3], [33, 20, 3, 2]], [[10, 10, 'p'], [55, 8, 'v']]),
        ],
        holds: [4, 8, 14, 14, 12],
      },
    ],
  };
}

// ---------------------------------------------------------------- yeti ----

/**
 * The yeti (the Frost Ridge). Rule: it catches him, packs him into a
 * snowball, and bowls him on, low and fast.
 * - What: a big shaggy white yeti with a pale blue face, a huge grin with
 *   two flat teeth, long arms, and big blue feet. The exaggerated feature:
 *   the long arms and the grin.
 * - Mood: playful and goofy; thrilled when he comes; tongue out with focus
 *   while packing the snowball; a big grin at the throw.
 * - Box: 40 x 42, facing left; head cols 6-26 rows 3-20, body cols 8-32
 *   rows 14-37, feet rows 36-40, ground row 41.
 * - Colours: plume (fur), sky (face, feet), ink (eyes, mouth), red
 *   (tongue): 13 at most.
 * - Read test at 1x: "a goofy yeti".
 */
const YE_W = 40;
const YE_H = 42;
const YK: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], o: ['plume', 0], r: ['red', 2], b: ['sky', 0] };

type YetiPose = {
  bob?: number;
  hx?: number;
  hy?: number;
  arms: 'down' | 'up' | 'pack' | 'wind' | 'throw';
  eye: Eye;
  mouth: 'grin' | 'tongue' | 'o' | 'smile';
};

export function yetiFrame(o: YetiPose): Img {
  const W = YE_W;
  const H = YE_H;
  const by = o.bob ?? 0;
  const hx = o.hx ?? 0;
  const hy = (o.hy ?? 0) + by;
  const feet = new Layer('feet', W, H, 'sky', 1, 1);
  feet.ellipse(14, 39, 4.5, 2.2);
  feet.ellipse(26, 39, 4.5, 2.2);
  const body = new Layer('body', W, H, 'plume', 2, 2).ellipse(20, 27 + by, 12, 11);
  // Shaggy fur: a few bumps along the body's edge.
  body.ellipse(9, 30 + by, 2.5, 2.5);
  body.ellipse(31, 30 + by, 2.5, 2.5);
  const cx = 15 + hx;
  const cy = 12 + hy;
  const head = new Layer('head', W, H, 'plume', 5, 2).ellipse(cx + 1, cy, 10, 9);
  head.ellipse(cx - 2, cy - 8, 3, 2.5);
  head.ellipse(cx + 4, cy - 9, 3, 2.5);
  const face = new Layer('face', W, H, 'sky', 6, 1).ellipse(cx - 2, cy + 1, 6.5, 6);
  let p1: [number, number];
  let p2: [number, number];
  switch (o.arms) {
    case 'up':
      p1 = [5, 6 + by];
      p2 = [36, 6 + by];
      break;
    case 'pack':
      p1 = [4, 20 + by];
      p2 = [8, 14 + by];
      break;
    case 'wind':
      p1 = [33, 8 + by];
      p2 = [37, 14 + by];
      break;
    case 'throw':
      p1 = [2, 24 + by];
      p2 = [6, 28 + by];
      break;
    default:
      p1 = [7, 34 + by];
      p2 = [34, 34 + by];
  }
  const back = o.arms === 'wind' || o.arms === 'up';
  const arm1 = new Layer('arm1', W, H, 'plume', back ? 4 : 7, 1).capsule(14, 21 + by, p1[0], p1[1], 3);
  const arm2 = new Layer('arm2', W, H, 'plume', 1.5, 1).capsule(27, 21 + by, p2[0], p2[1], 3);
  const hands = new Layer('hands', W, H, 'sky', back ? 4.1 : 7.1, 1).ellipse(p1[0], p1[1], 2.6, 2.4);
  const handB = new Layer('handB', W, H, 'sky', 1.6, 1).ellipse(p2[0], p2[1], 2.6, 2.4);
  const layers = [arm2, handB, feet, body, head, face, arm1, hands];
  const patches: Patch[] = [];
  // Goofy: one eye bigger than the other, bushy brows, and a huge mouth with one buck tooth.
  const big: Eye = o.eye === 'open' ? 'wide' : o.eye;
  patches.push(eyePatch(big, cx - 7, cy - 3, YK));
  patches.push(eyePatch(o.eye, cx - 1, cy - 2, YK));
  if (o.eye !== 'shut' && o.eye !== 'happy') patches.push({ x: cx - 8, y: cy - 6, rows: ['bbbb.....', '....b.bbb'], key: YK });
  const mouth: Record<YetiPose['mouth'], readonly string[]> = {
    grin: ['KKKKKKKK', 'KWW.KrrK', '.KWKrrK.', '..KKKK..'],
    tongue: ['KKKKKKK.', '.KWrrK..', '..Krr...', '...rr...'],
    o: ['.KKKK.', 'KKrrKK', 'KKrrKK', '.KKKK.'],
    smile: ['K......K', '.KWKKKK.'],
  };
  patches.push({ x: cx - 7, y: cy + 3, rows: mouth[o.mouth], key: YK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 20, y: 41, rx: 12 } });
}

function yetiSheet(): CreatureSheet {
  const Y = yetiFrame;
  const loop = (eye: Eye): Img[] => [
    Y({ bob: 0, arms: 'down', eye, mouth: 'smile' }),
    Y({ bob: 1, arms: 'down', eye, mouth: 'smile' }),
    Y({ bob: 1, hy: 1, arms: 'down', eye, mouth: 'smile' }),
    Y({ bob: 0, hy: 1, arms: 'down', eye, mouth: 'smile' }),
  ];
  return {
    name: 'creature-yeti',
    points: { feet: 41, mid: 20 },
    sets: [
      { name: 'idle', frames: loop('open'), holds: [16, 12, 16, 12] },
      { name: 'blink', frames: loop('shut'), holds: [16, 12, 16, 12] },
      { name: 'notice', frames: [Y({ bob: -1, hy: -2, arms: 'up', eye: 'open', mouth: 'o' }), Y({ bob: 0, arms: 'pack', eye: 'open', mouth: 'grin' })], holds: [6, 30] },
      // Packing him into a snowball: tongue out, patting.
      { name: 'grab', frames: [Y({ bob: 0, arms: 'pack', eye: 'squeeze', mouth: 'tongue' }), Y({ bob: 1, hx: 1, arms: 'wind', eye: 'squeeze', mouth: 'tongue' })], holds: [6, 6] },
      {
        name: 'act',
        frames: [
          // The bowl: the arm swings through low and forward.
          Y({ bob: 1, hx: -1, arms: 'throw', eye: 'shut', mouth: 'grin' }),
          Y({ bob: 0, hx: -1, arms: 'throw', eye: 'happy', mouth: 'grin' }),
          Y({ bob: 0, arms: 'up', eye: 'happy', mouth: 'grin' }),
        ],
        holds: [4, 12, 14],
      },
      { name: 'recover', frames: [Y({ bob: 1, arms: 'up', eye: 'happy', mouth: 'grin' }), Y({ bob: 0, arms: 'down', eye: 'happy', mouth: 'smile' }), Y({ bob: 0, arms: 'down', eye: 'open', mouth: 'smile' })], holds: [14, 12, 12] },
    ],
  };
}

// --------------------------------------------------------------- golem ----

/**
 * The crystal golem (the Edge of the World). Rule: it punts him on with a
 * mighty kick, the strongest of all.
 * - What: a chunky golem of two stones: pale cut blocks for the head, the chest
 *   plate and the shoulder boulders, dark rough rock for the trunk and the
 *   legs. A cap of moss on the crown and the left shoulder, violet crystals
 *   growing out of the moss, and one big boot. The exaggerated feature: the
 *   massive body on tiny legs, and the crystals.
 * - Mood: gentle giant with a crooked smile: a heavy brow, one side raised,
 *   glowing eyes deep in their sockets, square teeth; slow blinks; eyes flare
 *   when he comes; a happy rumble after the punt.
 * - Box: 40 x 42, facing left; crystals rows 0-8, head cols 5-27 rows 5-21,
 *   body cols 6-36 rows 14-35, legs rows 31-40, ground row 41.
 * - Colours: stone (pale blocks), iron (dark rock), leaf (moss), purple
 *   (crystals), sky (eye glow), ink: 12 at most.
 * - Read test at 1x: "a friendly mossy rock giant with crystals".
 */
const GO_W = 40;
const GO_H = 42;
const GOK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  c: ['sky', 3],
  C: ['sky', 1],
  o: ['iron', 1],
  m: ['stone', 1],
  p: ['purple', 1],
  v: ['purple', 3],
  g: ['leaf', 2],
  G: ['leaf', 3],
};

type GolemPose = {
  bob?: number;
  /** The front leg: 0 planted, 1 drawn back (wind-up), 2 kicked forward (the punt). */
  leg?: number;
  eye: 'glow' | 'wide' | 'shut' | 'happy';
  mouth: 'flat' | 'grin' | 'o';
  /** Lean back (px) for the punt. */
  lean?: number;
};

export function golemFrame(o: GolemPose): Img {
  const W = GO_W;
  const H = GO_H;
  const by = o.bob ?? 0;
  const lean = o.lean ?? 0;
  const leg = o.leg ?? 0;
  // Dark rock: the trunk, the legs and the boot.
  const legB = new Layer('legB', W, H, 'iron', 1, 1).roundRect(23 + lean, 31 + by, 6, 9 - by, 2);
  const legF = new Layer('legF', W, H, 'iron', 3, 1);
  if (leg === 1) legF.capsule(16 + lean, 32 + by, 22 + lean, 37, 3);
  else if (leg === 2) legF.capsule(16 + lean, 32 + by, 8 + lean, 33, 3);
  else legF.roundRect(12 + lean, 31 + by, 7, 9 - by, 2);
  const boot = new Layer('boot', W, H, 'stone', 3.5, 1);
  if (leg === 1) boot.ellipse(23 + lean, 38, 4, 2.5);
  else if (leg === 2) boot.ellipse(6 + lean, 33, 3.5, 3);
  else boot.ellipse(14.5 + lean, 39, 5, 2);
  const body = new Layer('body', W, H, 'iron', 2, 2).ellipse(20 + lean, 26 + by, 14, 10);
  // Pale cut stone: the chest plate (inside the trunk) and the two shoulder boulders.
  const chest = clip(new Layer('chest', W, H, 'stone', 2.2, 2).ellipse(21 + lean, 24 + by, 9, 6), body);
  const shoulders = new Layer('shoulders', W, H, 'stone', 2.4, 2);
  shoulders.ellipse(8 + lean, 20 + by, 5, 5);
  shoulders.ellipse(32 + lean, 20 + by, 5.5, 5);
  const cx = Math.round(16 + lean * 1.5);
  const cy = 14 + by;
  const head = new Layer('head', W, H, 'stone', 5, 2).roundRect(cx - 11, cy - 8, 22, 17, 5);
  // Moss: the crown of the head and the top of the left shoulder, with a lumpy top edge.
  const moss = new Layer('moss', W, H, 'leaf', 5.5, 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (head.has(x, y) && y <= cy - 6) moss.set(x, y);
  moss.ellipse(cx - 6, cy - 8, 3.2, 1.6);
  moss.ellipse(cx + 1, cy - 8.5, 3.6, 1.6);
  moss.ellipse(cx + 7, cy - 8, 3, 1.5);
  // The shoulder's moss sits behind the head, with the boulder.
  const mossS = new Layer('mossS', W, H, 'leaf', 2.5, 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (shoulders.has(x, y) && y <= 17 + by) mossS.set(x, y);
  // Crystals grow out of the moss: a tall spire, a short one, and a cluster on the right shoulder.
  const cry = new Layer('crystals', W, H, 'purple', 6, 1);
  cry.poly([[cx - 5, cy - 7], [cx - 2, cy - 15], [cx + 1, cy - 7]]);
  cry.poly([[cx + 3, cy - 7], [cx + 6, cy - 12], [cx + 8, cy - 7]]);
  cry.poly([[30 + lean, 17 + by], [34 + lean, 7 + by], [37 + lean, 17 + by]]);
  cry.poly([[35 + lean, 18 + by], [38 + lean, 12 + by], [39 + lean, 19 + by]]);
  const layers = [legB, body, chest, legF, boot, shoulders, mossS, head, moss, cry];
  const patches: Patch[] = [];
  // Moss drips over the brow and a few bright tufts; glints on the crystals.
  patches.push({ x: cx - 9, y: cy - 5, rows: ['g...g.......g...'], key: GOK });
  patches.push({ x: cx - 7, y: cy - 8, rows: ['G....G...G'], key: GOK });
  patches.push({ x: cx - 3, y: cy - 12, rows: ['v', 'v'], key: GOK });
  patches.push({ x: 33 + lean, y: 11 + by, rows: ['v', 'v'], key: GOK });
  // The heavy brow: a dark ridge over each eye, the right one raised (a crooked, friendly look).
  const browY = cy - 4 - (o.eye === 'wide' ? 1 : 0);
  if (o.eye !== 'happy') {
    patches.push({ x: cx - 10, y: browY, rows: ['.ooooo'], key: GOK });
    patches.push({ x: cx - 1, y: browY - 1, rows: ['ooooo.', '.....o'], key: GOK });
  }
  // Eyes: glowing light in dark sockets.
  const eyes: Record<GolemPose['eye'], readonly string[]> = {
    glow: ['.KKK....KKK.', 'KWccK..KWccK', 'KcCcK..KcCcK', '.KKK....KKK.'],
    wide: ['.KKKK....KKKK.', 'KWWccK..KWWccK', 'KWcccK..KWcccK', 'KccCcK..KccCcK', '.KKKK....KKKK.'],
    shut: ['............', '............', 'KKKKK..KKKKK', '............'],
    happy: ['.ooo....ooo.', 'o...o..o...o', '............', '............'],
  };
  patches.push({ x: cx - 10 - (o.eye === 'wide' ? 1 : 0), y: cy - 3 - (o.eye === 'wide' ? 1 : 0), rows: eyes[o.eye], key: GOK });
  // A rock nose bump and the mouth: a crooked smile with square teeth.
  patches.push({ x: cx - 2, y: cy + 1, rows: ['.m', 'mm'], key: GOK });
  const mouth: Record<GolemPose['mouth'], readonly string[]> = {
    flat: ['K......', '.KKKKKK'],
    grin: ['KKKKKKK', 'KWKWWKK', '.KKKKK.'],
    o: ['.KKK.', 'K...K', '.KKK.'],
  };
  patches.push({ x: cx - 6, y: cy + 4, rows: mouth[o.mouth], key: GOK });
  // One crystal vein across the dark rock, and violet cheeks.
  patches.push({ x: 26 + lean, y: 27 + by, rows: ['...p', '..vp', '.p..', 'p...'], key: GOK });
  if (o.eye !== 'wide') patches.push({ x: cx - 10, y: cy + 3, rows: ['vv................vv'.slice(0, 19)], key: GOK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 20, y: 41, rx: 12 } });
}

function golemSheet(): CreatureSheet {
  const G = golemFrame;
  const loop = (eye: GolemPose['eye']): Img[] => [G({ bob: 0, eye, mouth: 'flat' }), G({ bob: 1, eye, mouth: 'flat' }), G({ bob: 1, eye, mouth: 'flat' }), G({ bob: 0, eye, mouth: 'flat' })];
  return {
    name: 'creature-golem',
    points: { feet: 41, mid: 20, actFrom: 9 },
    sets: [
      { name: 'idle', frames: loop('glow'), holds: [22, 14, 22, 14] },
      { name: 'blink', frames: loop('shut'), holds: [22, 14, 22, 14] },
      { name: 'notice', frames: [G({ bob: -1, eye: 'wide', mouth: 'o' }), G({ bob: 0, eye: 'wide', mouth: 'grin' })], holds: [8, 30] },
      {
        name: 'act',
        frames: [
          G({ bob: 0, leg: 1, eye: 'glow', mouth: 'grin', lean: 1 }),
          // The punt: the boot swings through, the body leans back.
          G({ bob: 0, leg: 2, eye: 'shut', mouth: 'grin', lean: 2 }),
          G({ bob: 0, leg: 2, eye: 'happy', mouth: 'grin', lean: 2 }),
          G({ bob: 1, leg: 0, eye: 'happy', mouth: 'grin', lean: 1 }),
        ],
        holds: [9, 3, 14, 10],
      },
      { name: 'recover', frames: [G({ bob: 1, eye: 'happy', mouth: 'grin' }), G({ bob: 0, eye: 'happy', mouth: 'grin' }), G({ bob: 0, eye: 'glow', mouth: 'flat' })], holds: [14, 14, 14] },
    ],
  };
}

/**
 * The yeti's snowball (src/client/scene/creatures.ts draws it over the knight):
 * - What: a round, shaded ball of packed snow with a few clumps on its edge,
 *   the knight's red plume poking out of the top. The exaggerated feature:
 *   it is fat and lumpy, a ball packed by big hands.
 * - Box: 32 x 32; the ball centre (16, 17), radius up to 12; the plume rows 1-6.
 * - Colours: plume (snow), sky (shade), red (the plume): 9 at most.
 * - Animations: pack (it grows round him, 2 frames), roll (2 frames, the
 *   clumps turn), burst (3 frames, chunks fly apart).
 */
function snowballFrame(r: number, turn: number, burst = 0): Img {
  const W = 32;
  const H = 32;
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  const key: Readonly<Record<string, Tone>> = { s: ['sky', 1], w: ['ink', 2], r: ['red', 2], R: ['red', 1] };
  if (burst === 0) {
    const ball = new Layer('ball', W, H, 'plume', 2, 2).ellipse(16, 17, r, r);
    // Clumps on the edge, moved round by `turn`.
    const clumps = new Layer('clumps', W, H, 'plume', 2.5, 1);
    const at = turn === 0 ? [[-0.7, -0.7], [0.9, 0.2], [-0.2, 0.95]] : [[0.2, -0.95], [0.75, 0.65], [-0.95, 0.15]];
    for (const [ux, uy] of at) clumps.ellipse(16 + (ux ?? 0) * r, 17 + (uy ?? 0) * r, r * 0.28, r * 0.26);
    // The shade: a pale blue crescent low on the right.
    // The ball's own light band shades it (light upper left, shade lower right); two pale blue marks give it texture.
    layers.push(ball, clumps);
    patches.push({ x: 16 + Math.round(r * 0.3), y: 17 + Math.round(r * 0.35), rows: ['ss.', '..s'], key });
    if (r >= 10) {
      const plume = new Layer('plume', W, H, 'red', 3, 1);
      plume.capsule(16, 17 - r + 2, 14 + turn, 17 - r - 3, 1.5);
      layers.push(plume);
      patches.push({ x: 11, y: 11, rows: ['.ww', 'ww.', 'w..'], key });
      patches.push({ x: turn === 0 ? 20 : 12, y: turn === 0 ? 14 : 22, rows: ['s.', '.s'], key });
    }
  } else {
    // The burst: four chunks flying out, smaller each frame.
    const ch = new Layer('chunks', W, H, 'plume', 2, 1);
    const d = 4 + burst * 4;
    const cr = 4.2 - burst;
    for (const [ux, uy] of [[-1, -0.8], [1, -0.7], [-0.9, 0.8], [0.9, 0.9]] as const) ch.ellipse(16 + ux * d, 17 + uy * d, cr, cr * 0.9);
    layers.push(ch);
  }
  return compose({ w: W, h: H, layers, patches });
}

export function snowballSheet(): CreatureSheet {
  return {
    name: 'creature-snowball',
    points: { centre: [16, 17] },
    sets: [
      { name: 'pack', frames: [snowballFrame(7, 0), snowballFrame(10, 1)], holds: [8, 8] },
      { name: 'roll', frames: [snowballFrame(12, 0), snowballFrame(12, 1)], holds: [5, 5] },
      { name: 'burst', frames: [snowballFrame(12, 0, 1), snowballFrame(12, 0, 2), snowballFrame(12, 0, 3)], holds: [4, 5, 6] },
    ],
  };
}

/** Every creature drawn so far, one sheet each. */

// ---------------------------------------------------------- salamander ----

/**
 * The lava salamander (the Ember Foothills). Rule: it burps a fireball under
 * him and he shoots on, up and long. Rideable later (rides.ts): it is long
 * and low with a flat back, and the point `seat` marks where a rider sits.
 * - What: a long, low, chubby orange salamander with a huge round head, a
 *   gold belly, dark spots, a row of little flames along its back, and a
 *   curled tail. The exaggerated feature: the big head and wide mouth, which
 *   puffs up round before the burp.
 * - Mood: cheerful and greedy; startled when he comes; cheeks puffed, then a
 *   huge open-mouthed BURP with a fireball; smug after.
 * - Box: 48 x 30, facing left; head cols 1-19 rows 6-24, body cols 14-38
 *   rows 12-25, tail cols 34-47 rows 4-22, legs rows 23-28, ground row 29.
 * - Colours: red (body), gold (belly), basalt (spots), fire (back flames,
 *   fireball), pig (cheeks), ink (eyes): 15 at most.
 * - Read test at 1x: "a happy fire lizard".
 */
const SA_W = 48;
const SA_H = 30;
const SAK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['red', 0],
  s: ['basalt', 1],
  S: ['basalt', 2],
  p: ['pig', 2],
  f: ['fire', 1],
  y: ['fire', 2],
  Y: ['fire', 3],
  g: ['gold', 3],
};

type SalPose = {
  bob?: number;
  /** Head up (px, positive lifts it). */
  hy?: number;
  /** -1 cheeks drawn in, 0 rest, 1 puffed round (the inhale). */
  puff?: number;
  eye: Eye;
  mouth: 'smile' | 'grin' | 'open' | 'o';
  /** The fireball in front of the mouth: 0 none, 1 a burst, 2 a big puff. */
  fire?: number;
  /** Tail tip lift (px). */
  tail?: number;
  /** Back flames height (px). */
  flame?: number;
};

export function salamanderFrame(o: SalPose): Img {
  const W = SA_W;
  const H = SA_H;
  const by = o.bob ?? 0;
  const hy = o.hy ?? 0;
  const puff = o.puff ?? 0;
  const tl = o.tail ?? 0;
  const fl = o.flame ?? 2;
  // Legs: stubby, the back pair behind the body.
  const legB = new Layer('legB', W, H, 'red', 0.5, 1);
  legB.roundRect(17, 22 + by, 4, 6 - by, 1.5);
  legB.roundRect(33, 22 + by, 4, 6 - by, 1.5);
  const legF = new Layer('legF', W, H, 'red', 2.5, 1);
  legF.roundRect(13, 23 + by, 5, 5 - by, 2);
  legF.roundRect(29, 23 + by, 5, 5 - by, 2);
  // The tail curls up behind.
  const tail = new Layer('tail', W, H, 'red', 0.8, 1);
  tail.capsule(36, 21 + by, 43, 18 + by - tl * 0.5, 3.2);
  tail.capsule(43, 18 + by - tl * 0.5, 45, 11 - tl, 2.2);
  tail.capsule(45, 11 - tl, 42, 7 - tl, 1.6);
  const body = new Layer('body', W, H, 'red', 1, 2).ellipse(26, 19 + by, 13, 6.5);
  const belly = clip(new Layer('belly', W, H, 'gold', 1.2, 1).ellipse(25, 24 + by, 11, 3.5), body);
  // Dark spots on the back.
  const spots = clip(new Layer('spots', W, H, 'basalt', 1.4, 0, true), body);
  spots.ellipse(24, 15 + by, 1.8, 1.3);
  spots.ellipse(31, 16 + by, 1.5, 1.2);
  spots.ellipse(36, 19 + by, 1.2, 1);
  clip(spots, body);
  // The head: big and round; it swells at the inhale.
  const hcx = 11;
  const hcy = 16 + by - hy;
  const head = new Layer('head', W, H, 'red', 3, 2).ellipse(hcx, hcy, 9.5 + puff, 7.5 + puff * 0.8);
  const chin = clip(new Layer('chin', W, H, 'gold', 3.2, 1).ellipse(hcx - 1, hcy + 6 + puff * 0.6, 7 + puff, 2.6), head);
  const layers = [legB, tail, body, belly, spots, legF, head, chin];
  // Back flames: three little licks along the spine.
  if (fl > 0) {
    const flames = new Layer('flames', W, H, 'fire', 0.9, 1);
    for (const [x, k] of [
      [22, 1],
      [28, 1.2],
      [34, 0.9],
    ] as const)
      flames.poly([
        [x - 2.5, 14 + by],
        [x + 0.5, 13 + by - (fl + 2) * k],
        [x + 2.5, 14 + by],
      ]);
    layers.splice(1, 0, flames);
  }
  const patches: Patch[] = [];
  // Eyes on top of the head: big and close, looking left.
  const ey = hcy - 5 - Math.round(puff * 0.5);
  patches.push(eyePatch(o.eye, hcx - 7, ey, SAK));
  patches.push(eyePatch(o.eye, hcx, ey, SAK));
  if (o.eye !== 'wide' && puff <= 0) patches.push({ x: hcx - 8, y: ey + 5, rows: ['pp.......pp'], key: SAK });
  if (puff > 0) patches.push({ x: hcx - 9, y: ey + 5, rows: ['ppp.......ppp'], key: SAK });
  // The mouth: a wide line across the face, open huge at the burp.
  const my = hcy + 2;
  const mouths: Record<SalPose['mouth'], readonly string[]> = {
    smile: ['o.........', '.oooooooo.'],
    grin: ['oooooooooo', 'oKKKKKKKKo', '.oKKKKKKo.'],
    open: ['.oooooooo.', 'oKKKKKKKKo', 'oKfffffKKo', 'oKKffffKKo', '.oKKKKKKo.'],
    o: ['..ooo..', '.oKKKo.', '..ooo..'],
  };
  patches.push({ x: hcx - (o.mouth === 'o' ? 5 : 9), y: my, rows: mouths[o.mouth], key: SAK });
  // Back flame cores.
  if (fl > 1) patches.push({ x: 22, y: 12 + by - fl, rows: ['y.....y.....y'], key: SAK });
  // The fireball, low in front of the mouth (it lands under him).
  if ((o.fire ?? 0) === 1)
    patches.push({ x: 0, y: my - 1, rows: ['.ff..', 'fyyf.', 'fyYyf', 'fyyf.', '.ff..'], key: SAK });
  else if ((o.fire ?? 0) === 2)
    patches.push({ x: 0, y: my - 4, rows: ['..ff...', '.fyyff.', 'fyYYyyf', 'fyYWYyf', 'fyYYyyf', '.fyyyf.', '..fff..'], key: SAK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 24, y: 29, rx: 17 } });
}

function salamanderSheet(): CreatureSheet {
  const S = salamanderFrame;
  const loop = (eye: Eye): Img[] => [
    S({ bob: 0, eye, mouth: 'smile', flame: 2 }),
    S({ bob: 1, eye, mouth: 'smile', flame: 3, tail: 1 }),
    S({ bob: 1, eye, mouth: 'smile', flame: 2, tail: 1 }),
    S({ bob: 0, eye, mouth: 'smile', flame: 3 }),
  ];
  return {
    name: 'creature-salamander',
    // seat: where a rider would sit (the middle of its back, px from the frame's top left), for a ride later.
    points: { feet: 29, mid: 24, actFrom: 8, seat: [27, 12] },
    sets: [
      { name: 'idle', frames: loop('open'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [S({ bob: -1, hy: 2, eye: 'wide', mouth: 'o', flame: 4, tail: 2 }), S({ bob: 0, hy: 1, eye: 'wide', mouth: 'smile', flame: 3 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // The inhale: cheeks puffed round, head back.
          S({ bob: 1, hy: 2, puff: 1.5, eye: 'squeeze', mouth: 'o', flame: 4, tail: 2 }),
          // BURP: the mouth opens wide and the fireball bursts under him.
          S({ bob: -1, hy: -1, puff: 0, eye: 'shut', mouth: 'open', fire: 2, flame: 5, tail: 3 }),
          S({ bob: 0, hy: 0, eye: 'happy', mouth: 'open', fire: 1, flame: 4, tail: 2 }),
          S({ bob: 0, eye: 'happy', mouth: 'grin', flame: 3, tail: 1 }),
        ],
        holds: [8, 4, 10, 10],
      },
      { name: 'recover', frames: [S({ bob: 1, eye: 'happy', mouth: 'grin', flame: 2 }), S({ bob: 0, eye: 'happy', mouth: 'smile', flame: 2 }), S({ bob: 0, eye: 'open', mouth: 'smile', flame: 2 })], holds: [12, 12, 12] },
    ],
  };
}

// ---------------------------------------------------------------- mole ----

/**
 * The gem mole (the Crystal Canyon). Rule: it pops up under him and sneezes
 * him up and on in a cloud of crystal dust (ACHOO!). Rideable (rides.ts): a
 * broad round back, and the point `seat` marks where a rider sits.
 * - What: a chubby warm-brown mole, nearly a ball, with a huge pink star nose,
 *   big pale digging paws with claws, tiny squinting eyes, and a cluster of
 *   teal crystals growing out of its back. The exaggerated feature: the nose,
 *   which swells before the sneeze. Warm brown and pink on purpose: it must
 *   read against the canyon's dark blue rock.
 * - Mood: sleepy and good-natured; blinking at him when he comes; the nose
 *   twitches and swells, then a huge eyes-shut ACHOO with a burst of sparkles;
 *   sheepish after.
 * - Box: 40 x 30, facing left; head and nose cols 0-16 rows 8-24, body cols
 *   8-36 rows 6-27, crystals cols 18-32 rows 0-12, paws rows 22-28, ground row 29.
 * - Colours: earth (fur), skin (paws, muzzle), pig (nose), teal (crystals),
 *   gem (one crystal), ink (eyes): 15 at most.
 * - Read test at 1x: "a chubby mole with crystals on its back".
 */
const MO_W = 40;
const MO_H = 30;
const MOK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['earth', 0],
  p: ['pig', 2],
  P: ['pig', 1],
  t: ['teal', 3],
  T: ['teal', 2],
  s: ['skin', 3],
};

type MolePose = {
  bob?: number;
  /** Head up (px, positive lifts it). */
  hy?: number;
  /** Nose size: -1 scrunched, 0 rest, 1 swollen (the inhale). */
  nose?: number;
  eye: Eye;
  mouth: 'smile' | 'o' | 'open' | 'grin';
  /** The sneeze cloud: 0 none, 1 a burst, 2 a big sparkle cloud. */
  achoo?: number;
  /** Paws raised (px). */
  paw?: number;
};

export function moleFrame(o: MolePose): Img {
  const W = MO_W;
  const H = MO_H;
  const by = o.bob ?? 0;
  const hy = o.hy ?? 0;
  const nz = o.nose ?? 0;
  const pw = o.paw ?? 0;
  // Crystals growing from the back: behind the body.
  const crys = new Layer('crys', W, H, 'teal', 0.5, 1);
  for (const [x, h, tilt] of [
    [22, 9, -2],
    [27, 12, 0],
    [32, 8, 2],
  ] as const)
    crys.poly([
      [x - 2.5, 12 + by],
      [x - 2.5 + tilt * 0.5, 12 + by - h + 3],
      [x + tilt, 12 + by - h],
      [x + 2.5 + tilt * 0.5, 12 + by - h + 3],
      [x + 2.5, 12 + by],
    ]);
  const gem = new Layer('gem', W, H, 'gem', 0.6, 1).poly([
    [17, 13 + by],
    [17, 8 + by],
    [18.5, 5 + by],
    [20, 8 + by],
    [20, 13 + by],
  ]);
  const pawB = new Layer('pawB', W, H, 'skin', 0.8, 1);
  pawB.roundRect(28, 23 + by, 7, 5 - by, 2);
  const body = new Layer('body', W, H, 'earth', 1, 2).ellipse(23, 19 + by, 14, 9.5);
  const belly = clip(new Layer('belly', W, H, 'earth', 1.2, 1).ellipse(21, 25 + by, 10, 4), body);
  const hcx = 11;
  const hcy = 17 + by - hy;
  const head = new Layer('head', W, H, 'earth', 2, 2).ellipse(hcx, hcy, 9, 7.5);
  const muzzle = new Layer('muzzle', W, H, 'skin', 2.2, 1).ellipse(hcx - 5, hcy + 2.5, 4.5, 3);
  // The star nose: a big pink blob on the snout tip, swelling at the inhale.
  const nose = new Layer('nose', W, H, 'pig', 3, 1).ellipse(hcx - 9, hcy + 1.5, 3.8 + nz * 1.2, 3.2 + nz);
  const pawF = new Layer('pawF', W, H, 'skin', 3.5, 1);
  pawF.roundRect(9, 23 + by - pw, 8, 5 - by, 2.5);
  pawF.roundRect(19, 24 + by - pw * 0.5, 7, 4 - by, 2);
  const layers = [crys, gem, pawB, body, belly, head, muzzle, nose, pawF];
  const patches: Patch[] = [];
  // Tiny eyes high on the head, squinty at rest (a mole barely sees).
  const ey = hcy - 4;
  if (o.eye === 'open') patches.push({ x: hcx - 4, y: ey + 1, rows: ['K..K', 'K..K'], key: MOK });
  else patches.push(eyePatch(o.eye, hcx - 6, ey - 1, MOK), eyePatch(o.eye, hcx, ey - 1, MOK));
  // Claws on the front paws.
  patches.push({ x: 9, y: 27 + by - pw, rows: ['W.W.W'], key: MOK });
  // The mouth under the muzzle.
  const mouths: Record<MolePose['mouth'], readonly string[]> = {
    smile: ['o...o', '.ooo.'],
    o: ['.oo.', 'oKKo', '.oo.'],
    open: ['.oooo.', 'oKKKKo', 'oKPPKo', '.oooo.'],
    grin: ['oooooo', 'oKKKKo', '.oooo.'],
  };
  patches.push({ x: hcx - 7, y: hcy + 4, rows: mouths[o.mouth], key: MOK });
  // The nose's star points and shine.
  patches.push({ x: hcx - 10 - Math.round(nz), y: hcy, rows: ['.W.', 'p..'], key: MOK });
  // Crystal glints.
  patches.push({ x: 26, y: 2 + by, rows: ['t'], key: MOK }, { x: 21, y: 5 + by, rows: ['t'], key: MOK });
  // The sneeze: a sparkle cloud of crystal dust in front of the nose (it lands under him).
  if ((o.achoo ?? 0) === 1) patches.push({ x: 0, y: hcy - 3, rows: ['.t..', 't.T.', '.TW.', 't.T.', '.t..'], key: MOK });
  else if ((o.achoo ?? 0) === 2) patches.push({ x: 0, y: hcy - 7, rows: ['.t...', 't..W.', '..T..', 'TWtWT', '..T..', '.W..t', 't....', '..t..'], key: MOK });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 22, y: 29, rx: 15 } });
}

function moleSheet(): CreatureSheet {
  const M = moleFrame;
  const loop = (eye: Eye): Img[] => [
    M({ bob: 0, eye, mouth: 'smile' }),
    M({ bob: 1, eye, mouth: 'smile', nose: -0.4 }),
    M({ bob: 1, eye, mouth: 'smile', nose: 0.3 }),
    M({ bob: 0, eye, mouth: 'smile' }),
  ];
  return {
    name: 'creature-mole',
    points: { feet: 29, mid: 22, actFrom: 8, seat: [24, 9] },
    sets: [
      { name: 'idle', frames: loop('open'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [M({ bob: -1, hy: 2, eye: 'wide', mouth: 'o', paw: 2 }), M({ bob: 0, hy: 1, eye: 'wide', mouth: 'smile', paw: 1 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // The inhale: head back, nose swollen, eyes squeezed.
          M({ bob: 1, hy: 3, nose: 1.4, eye: 'squeeze', mouth: 'o', paw: 2 }),
          // ACHOO: head snaps forward and down, a sparkle cloud bursts under him.
          M({ bob: -1, hy: -1, nose: -0.6, eye: 'shut', mouth: 'open', achoo: 2, paw: 3 }),
          M({ bob: 0, hy: 0, eye: 'shut', mouth: 'open', achoo: 1, paw: 1 }),
          M({ bob: 0, eye: 'happy', mouth: 'grin' }),
        ],
        holds: [10, 4, 10, 10],
      },
      { name: 'recover', frames: [M({ bob: 1, eye: 'happy', mouth: 'grin', nose: 0.2 }), M({ bob: 0, eye: 'happy', mouth: 'smile' }), M({ bob: 0, eye: 'open', mouth: 'smile' })], holds: [12, 12, 12] },
    ],
  };
}

export function creatureSheets(): CreatureSheet[] {
  return [goatSheet(), cowSheet(), roosterSheet(), bearSheet(), frogSheet(), ponySheet(), whaleSheet(), wormSheet(), puffSheet(), yetiSheet(), golemSheet(), salamanderSheet(), moleSheet()];
}
