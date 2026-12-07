/**
 * The commander: a bigger knight who turns the crank and swings the hammer.
 * Second art pass (the file keeps its old name; the game reads monk.json).
 *
 * Design (pixel-drawing skill, section 1):
 * - What: a stout, proud armoured knight. The exaggerated features are the
 *   big shiny helmet with a raised visor and a tall blue plume, a barrel
 *   breastplate with round shoulder plates, a huge handlebar moustache, and
 *   a war hammer with a steel head and a wooden handle that reads as a
 *   hammer in every frame (a T: handle plus a banded steel head).
 * - Mood: proud, loud, and easily exasperated: big eyes (2 x 3 white with a
 *   1 x 2 pupil), rosy cheeks, the moustache that moves with his mood.
 * - Box 32 x 32 (unchanged), feet (13, 31). Head rows 1-14, chest rows
 *   12-23, tabard and legs rows 20-29, boots rows 29-31. His hands meet the
 *   catapult's crank at (21, 20), 11 px above the ground (the game puts the
 *   crank, launcher x 11, under MONK_HANDS_X 21). At the strike the hammer
 *   head lands at (28, 17); its front face meets the catapult's red
 *   trigger (launcher LAUNCHER_TRIGGER, 7 px right of the crank hub).
 * - Colours: steel 4, skin 4, red 4 (tabard, cheeks), wood 3 (handle,
 *   gauntlets, moustache), blue 4 (plume), gold 2 (belt), iron 2 (boots,
 *   hammer bands), ink 2: about 22, two GBA sub-palettes for a 32 px sprite.
 * - Read test at 1x: "a proud knight with a big hammer".
 */
import { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';

export const MONK_W = 32;
export const MONK_H = 32;
/** The commander's feet, the point the game puts on the ground. */
export const MONK_FEET: readonly [number, number] = [13, 31];

type P = readonly [number, number];
export type CmdEyes = 'open' | 'blink' | 'shut' | 'happy' | 'wide' | 'angry' | 'side' | 'up' | 'squint' | 'dizzy';
export type CmdMouth = 'stache' | 'grin' | 'shout' | 'frown' | 'ah' | 'choo';

export type Pose = {
  /** Mallet angle in radians from straight down; positive swings back (left) and up, negative forward. */
  hammer?: number;
  /** Where the hammer rests when he is not holding it: 'ground' (head on the ground behind him). */
  hammerRest?: 'behind' | 'none';
  /** Whole-body vertical offset (bob) and squash (positive flattens). */
  dy?: number;
  squash?: number;
  /** Body sway in px (weight shift). */
  dx?: number;
  eyes?: CmdEyes;
  mouth?: CmdMouth;
  /** Hands on the crank at this angle (radians) instead of holding the mallet. */
  crank?: number;
  /** A light crescent along the mallet's path (the smear frame) from this angle. */
  smearFrom?: number;
  /** Lean of the head in px (anticipation and follow-through). */
  lean?: number;
  /** Free hands (when the hammer is not held), in frame px. */
  handF?: P;
  handB?: P;
  /** Front foot lifted by this many px (foot tap). */
  tap?: number;
  /** A running stride: 1 front foot forward and up, -1 back foot forward, 0 feet passing under him. */
  stride?: number;
  /** Flopped on the ground: sitting, legs straight out in front, toes up (the faint). */
  sit?: boolean;
  /** The hammer's head is gone: only the handle is held (the surprise where it flies off). */
  headless?: boolean;
  /** No ground shadow (a frame lifted off the ground or turned on its side draws its own). */
  noShadow?: boolean;
  /** The helmet is off: drawn at this offset from the head instead (the toss). */
  helmetAt?: P;
  /** Impact dust left and right of the hammer head. */
  dust?: boolean;
  /** Extra hand-typed patches. */
  extra?: Patch[];
};

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  C: ['ink', 3],
  b: ['red', 3],
  h: ['wood', 1],
  H: ['wood', 0],
  n: ['skin', 1],
  m: ['skin', 0],
  g: ['gold', 2],
  G: ['gold', 0],
  s: ['steel', 3],
  d: ['steel', 0],
  r: ['red', 0],
  R: ['red', 1],
  y: ['fire', 3],
  B: ['sky', 1],
  p: ['sky', 3],
};

/** The feather duster of the daily silly moment: purple feathers on a wooden stick. */
const DUSTER: Readonly<Record<string, Tone>> = { f: ['wood', 0], p: ['purple', 3], P: ['purple', 2], H: ['wood', 0], h: ['wood', 2] };

/** Eyes: two of these, 2 px wide, 2 px apart. */
const EYES: Record<CmdEyes, readonly string[]> = {
  open: ['WW', 'WK', 'WK'],
  wide: ['WW', 'WK', 'WK', 'WW'],
  side: ['WW', 'KW', 'KW'],
  up: ['WK', 'WK', 'WW'],
  blink: ['..', '..', 'KK'],
  shut: ['..', 'KK', '..'],
  squint: ['..', 'KK', 'WK'],
  happy: ['.K', 'K.', '..'],
  angry: ['K.', 'WK', 'WK'],
  // Dazed: a zigzag swirl.
  dizzy: ['K.', '.K', 'K.'],
};

const MOUTHS: Record<CmdMouth, readonly string[]> = {
  // The moustache is the mouth: its shape carries the mood.
  stache: ['.hhhhhhh.', 'hhHhhhHhh', 'H.......H'],
  grin: ['H.hhhhh.H', '.hhHhHhh.', '..KWWWK..'],
  shout: ['.hhhhhhh.', 'hhH...Hhh', '..KrrrK..', '...KKK...'],
  frown: ['..hhhhh..', '.hhHhHhh.', 'hH.....Hh'],
  ah: ['.hhhhhhh.', 'hhH.K.Hhh', '....K....'],
  choo: ['.hhhhhhh.', 'hhKKKKKhh', '..KrrrK..', '...KKK...'],
};

/** The helmet: a steel dome with cheek guards (a face opening when worn) and a tall blue plume. */
function helmetLayers(w: number, h: number, hx: number, hy: number, worn: boolean): Layer[] {
  const helm = new Layer('helm', w, h, 'steel', 4.5, 2);
  helm.ellipse(hx, hy - 2, 7, 5.8);
  helm.roundRect(hx - 6.5, hy - 2, 3.2, 7, 1.2);
  if (worn) helm.cut(new Layer('face', w, h, 'ink', 0).ellipse(hx + 2, hy + 2.6, 4.9, 4.4));
  else helm.cut(new Layer('inside', w, h, 'ink', 0).ellipse(hx + 1, hy + 3.5, 5.5, 3));
  const crest = new Layer('crest', w, h, 'blue', 4.6, 1);
  crest.capsule(hx - 0.5, hy - 7.2, hx - 4.5, hy - 8.5, 2.1).capsule(hx - 4.5, hy - 8.5, hx - 9, hy - 5.5, 1.8);
  return [helm, crest];
}

/** The raised visor band with two slits, and a shine on the dome. */
function helmetPatches(hx: number, hy: number): Patch[] {
  return [
    { x: Math.round(hx) - 6, y: Math.round(hy) - 3, rows: ['.dddddddddd.', 'dsssKssKsssd', '.dddddddddd.'], key: KEY },
    { x: Math.round(hx) - 4, y: Math.round(hy) - 7, rows: ['.ss', 'ss.'], key: KEY },
  ];
}

/** The helmet on its own, 18 x 14, for the toss. */
function helmetSprite(): Img {
  return compose({ w: 18, h: 14, layers: helmetLayers(18, 14, 10, 9, false), patches: helmetPatches(10, 9) });
}

/**
 * Where each frame's helmet top sits (the front of the dome, px in the frame), for overlays such as the streak party
 * hat (src/client/scene/partyHat.ts). Frames without a worn helmet (the toss, sitting flat) have none.
 */
const HEADS = new WeakMap<Img, readonly [number, number]>();

/** The helmet-top anchor of each frame in the sets, by sheet key (`<anim>-<i>`), for the sheet's `points.heads`. */
export function headPoints(sets: readonly FrameSet[]): Record<string, readonly [number, number]> {
  const out: Record<string, readonly [number, number]> = {};
  for (const s of sets)
    s.frames.forEach((f, i) => {
      const h = HEADS.get(f);
      if (h !== undefined) out[`${s.name}-${i}`] = h;
    });
  return out;
}

function headAt(dst: Img, src: Img, dy: number): void {
  const h = HEADS.get(src);
  if (h !== undefined) HEADS.set(dst, [h[0], h[1] + dy]);
}

export function monkFrame(p: Pose = {}): Img {
  const w = MONK_W;
  const h = MONK_H;
  const dy = p.dy ?? 0;
  const sq = p.squash ?? 0;
  const dx = p.dx ?? 0;
  const lean = p.lean ?? 0;
  const layers: Layer[] = [];
  // Legs in steel with dark boots; the front foot can tap.
  const tap = p.tap ?? 0;
  // A stride swings the feet: the forward foot reaches ahead and lifts, the other pushes back.
  const st = p.stride ?? 0;
  const fF = st > 0 ? 5 : st < 0 ? -3 : 0;
  const fB = st < 0 ? 4 : st > 0 ? -4 : 0;
  const lF = tap + (st > 0 ? 2 : st < 0 ? 1 : 0);
  const lB = st < 0 ? 3 : 0;
  if (p.sit === true) {
    // Legs straight out in front along the ground, boots toes-up at the ends.
    // In front of the belly: a side view of a man sitting with his legs out.
    layers.push(new Layer('legs', w, h, 'steel', 3.3, 1).capsule(13, 29, 26, 29, 2.0));
    layers.push(new Layer('boots', w, h, 'iron', 3.4, 0).ellipse(27.5, 27.5, 1.7, 3));
  } else {
    layers.push(new Layer('legs', w, h, 'steel', 1.5, 1).capsule(10 + dx * 0.5, 24, 9.5 + fB, 28.5 - lB, 2.1).capsule(16.5 + dx * 0.5, 24, 17 + fF, 28.5 - lF, 2.1));
    layers.push(new Layer('boots', w, h, 'iron', 1.6, 0).ellipse(9.2 + fB, 30 - lB, 3, 1.5).ellipse(17.8 + tap * 0.3 + fF, 30 - lF, 3, 1.5));
  }
  // The tabard skirt below the breastplate, red, flaring a little.
  const by = 19 + dy + sq * 2;
  layers.push(
    new Layer('tabard', w, h, 'red', 2, 1).poly([
      [8 + dx, by + 1],
      [18.5 + dx, by + 1],
      [20 + dx, 27.5],
      [6.5 + dx, 27.5],
    ])
  );
  // Breastplate: a barrel chest.
  layers.push(new Layer('chest', w, h, 'steel', 3, 2).ellipse(13 + dx, by - 0.5, 7.4 + sq * 2, 5.6 - sq));
  // Head, then the helmet over it with a face opening; a tall plume.
  const hx = 13.5 + lean + dx;
  const hy = 8 + dy + sq * 2;
  const head = new Layer('head', w, h, 'skin', 4, 2);
  head.ellipse(hx + 0.5, hy + 0.5, 5.6, 5.4);
  layers.push(head);
  const bald = p.helmetAt !== undefined;
  if (!bald) layers.push(...helmetLayers(w, h, hx, hy, true));
  // Shoulders, arms, hands.
  const sxF = 18 + dx;
  const sxB = 8 + dx;
  const sy = by - 3;
  const armB = new Layer('armB', w, h, 'steel', 1.8, 1);
  const handB = new Layer('handB', w, h, 'wood', 1.9, 0);
  const armF = new Layer('armF', w, h, 'steel', 5, 1);
  const handF = new Layer('handF', w, h, 'wood', 6, 0);
  layers.push(new Layer('padB', w, h, 'steel', 2.9, 1).ellipse(sxB, sy, 2.6, 2.4));
  const padF = new Layer('padF', w, h, 'steel', 5.5, 1).ellipse(sxF - 0.5, sy, 2.7, 2.5);
  const holdHammer = (a: number, hand: P, z: number): void => {
    // The handle runs from a short pommel past the hands to the head; the head is a banded steel drum across it.
    const ux = -Math.sin(a);
    const uy = Math.cos(a);
    const ex = hand[0] + ux * 9;
    const ey = hand[1] + uy * 9;
    layers.push(new Layer('handle', w, h, 'wood', z, 0).capsule(hand[0] - ux * 2, hand[1] - uy * 2, ex, ey, 1.05));
    if (p.headless === true) return;
    const px = Math.cos(a);
    const py = Math.sin(a);
    layers.push(new Layer('mallet', w, h, 'steel', z + 0.2, 1).capsule(ex - px * 3.6, ey - py * 3.6, ex + px * 3.6, ey + py * 3.6, 2.7));
    // Dark iron bands at both ends of the head.
    layers.push(new Layer('bands', w, h, 'iron', z + 0.3, 0).capsule(ex - px * 3.6, ey - py * 3.6, ex - px * 3.1, ey - py * 3.1, 2.75).capsule(ex + px * 3.1, ey + py * 3.1, ex + px * 3.6, ey + py * 3.6, 2.75));
  };
  let front: P;
  let back: P;
  if (p.crank !== undefined) {
    // The front hand turns the crank in front of him; the back fist sits on his hip.
    front = [21 + Math.cos(p.crank) * 2.5, 20 + dy + Math.sin(p.crank) * 2.5];
    back = [6.5 + dx, by + 1.5];
  } else if (p.hammer !== undefined) {
    const a = p.hammer;
    // Both hands on the handle, 4 px from the shoulder line along the hammer.
    // Raised behind him, the hands sit at the back shoulder so the head shows up and to the left of the helmet.
    const up = a > 1.6;
    const hs: P = up ? [9.5 + dx - Math.sin(a) * 3, 15 + dy + sq * 2 + Math.cos(a) * 3] : [15 + dx - Math.sin(a) * 4, 17 + dy + sq * 2 + Math.cos(a) * 4];
    front = hs;
    back = [hs[0] - Math.cos(a) * 0.5 - 1, hs[1] - Math.sin(a) * 0.5];
    holdHammer(a, hs, up ? 4.55 : 6.2);
    if (p.smearFrom !== undefined) {
      // The smear: a light crescent along the arc the head just swept, no outline.
      const smear = new Layer('smear', w, h, 'ink', 6.1, 0, true);
      for (let t = 0; t <= 1; t += 0.05) {
        const aa = p.smearFrom + (a - p.smearFrom) * t;
        const r = 13;
        smear.ellipse(15 - Math.sin(aa) * r, 17 + Math.cos(aa) * r, 1.8 * t + 0.4, 1.8 * t + 0.4);
      }
      layers.push(smear);
    }
  } else {
    front = p.handF ?? [21, 22 + dy];
    back = p.handB ?? [6.5 + dx, by + 1.5];
  }
  if (p.handF !== undefined) front = p.handF;
  if (p.handB !== undefined) back = p.handB;
  if (p.hammerRest === 'behind') {
    // The hammer stands on its head behind him, handle up, waiting.
    layers.push(new Layer('handle', w, h, 'wood', 0.5, 0).capsule(3.5, 15, 4, 26, 1.05));
    layers.push(new Layer('mallet', w, h, 'steel', 0.6, 1).capsule(0.6, 28, 7.4, 28, 2.6));
    layers.push(new Layer('bands', w, h, 'iron', 0.7, 0).capsule(0.6, 28, 1.1, 28, 2.65).capsule(6.9, 28, 7.4, 28, 2.65));
  }
  armB.capsule(sxB, sy + 1, back[0], back[1], 1.6);
  handB.ellipse(back[0], back[1], 1.9, 1.9);
  armF.capsule(sxF, sy + 1, front[0], front[1], 1.6);
  handF.ellipse(front[0], front[1], 1.9, 1.9);
  layers.push(armB, handB, armF, handF, padF);
  const patches: Patch[] = [];
  // Helmet details: a raised visor band across the brow with two slits, and a shine on the dome.
  if (!bald) patches.push(...helmetPatches(hx, hy));
  else {
    // Bald without the helmet: a shine on the scalp and a fringe of grey hair round the back.
    patches.push({ x: Math.round(hx) - 2, y: Math.round(hy) - 4, rows: ['.CC', 'C..'], key: KEY });
    patches.push({ x: Math.round(hx) - 6, y: Math.round(hy), rows: ['ss.', 'sss', '.ss'], key: KEY });
  }
  const ex = Math.round(hx) + 1;
  const ey = Math.round(hy) + 1;
  const eye = EYES[p.eyes ?? 'open'];
  patches.push({ x: ex - 1, y: ey, rows: eye, key: KEY });
  patches.push({ x: ex + 3, y: ey, rows: eye, key: KEY });
  // A nose, rosy cheeks, and the moustache.
  patches.push({ x: ex + 2, y: ey + 2, rows: ['n'], key: KEY });
  patches.push({ x: ex - 2, y: ey + 3, rows: ['b......b'], key: KEY });
  patches.push({ x: ex - 2, y: ey + 3, rows: MOUTHS[p.mouth ?? 'stache'], key: KEY });
  // The gold belt with a buckle, and a gold lion pixel on the tabard.
  patches.push({ x: 7 + Math.round(dx), y: Math.round(by) + 1, rows: ['gggggggggggg', '.....GG.....'], key: KEY });
  patches.push({ x: 12 + Math.round(dx), y: Math.round(by) + 4, rows: ['.g.', 'ggg', '.g.'], key: KEY });
  if (p.dust === true) {
    // The hit on the trigger: a white star at the head's front face and two dust puffs.
    patches.push({ x: 29, y: 11, rows: ['..y..', '..y..', 'yyWyy', '..y..', '..y..'], key: KEY });
    patches.push({ x: 23, y: 20, rows: ['.CC..', 'CCCC.', '.CC..'], key: KEY });
    patches.push({ x: 29, y: 19, rows: ['.CC', 'CCC'], key: KEY });
  }
  patches.push(...(p.extra ?? []));
  const img = compose({ w, h, layers, patches, ...(p.noShadow === true ? {} : { shadow: MONK_SHADOW }) });
  if (!bald && p.sit !== true) HEADS.set(img, [Math.round(hx), Math.round(hy - 7)]);
  return img;
}

const MONK_SHADOW = { cx: 13.5, y: 31, rx: 9 };

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

/** The mallet angles of the power poses: low behind him to high over his head. */
export const RAISE_ANGLES = [0.6, 1.3, 2.0, 2.6, 3.0];

/** The angle at the strike: the handle level, the head on the catapult's trigger at (28, 17). */
const IMPACT = -Math.PI / 2;

export function monkAnims(): FrameSet[] {
  return [
    {
      // Idle: weight shifts from foot to foot, the head follows a frame late, one blink; the hammer waits behind him.
      name: 'idle',
      frames: [
        monkFrame({ hammerRest: 'behind', dx: 0, eyes: 'side' }),
        monkFrame({ hammerRest: 'behind', dx: 1, dy: 1, squash: 0.15, lean: 0, eyes: 'side' }),
        monkFrame({ hammerRest: 'behind', dx: 1, dy: 1, squash: 0.15, lean: 1, eyes: 'blink' }),
        monkFrame({ hammerRest: 'behind', dx: 0, lean: 1, eyes: 'open' }),
      ],
      holds: [24, 10, 6, 14],
    },
    {
      // Cranking with effort: the body dips on the push stroke, the face strains.
      name: 'crank',
      frames: [0, 1, 2, 3].map((i) => monkFrame({ hammerRest: 'behind', crank: (i * Math.PI) / 2, dy: i % 2, squash: i === 1 ? 0.15 : 0, lean: i === 1 ? 1 : 0, eyes: i === 1 ? 'squint' : 'open', mouth: i === 1 ? 'frown' : 'stache' })),
      holds: [6, 6, 6, 6],
    },
    {
      // Taking the hammer: a glance back, then he hefts it to his shoulder.
      name: 'take',
      frames: [monkFrame({ hammerRest: 'behind', handF: [8, 18], handB: [5, 16], lean: -1, eyes: 'side', mouth: 'ah' }), monkFrame({ hammer: 0.5, dy: 1, squash: 0.2, eyes: 'angry' })],
      holds: [6, 8],
    },
    {
      // The power poses: the hammer climbs behind him; he leans back and screws his eyes shut at the top.
      name: 'raise',
      frames: RAISE_ANGLES.map((a, i) => monkFrame({ hammer: a, lean: -Math.round(i / 2), eyes: i >= 3 ? 'shut' : 'angry', mouth: i >= 3 ? 'frown' : 'stache', squash: i === 4 ? -0.15 : 0 })),
      holds: [6, 6, 6, 6, 6],
    },
    {
      // Anticipation, smear, impact with a squash and a spark on the trigger, hold, follow-through.
      name: 'strike',
      frames: [
        monkFrame({ hammer: 3.1, lean: -2, eyes: 'shut', mouth: 'frown', squash: -0.2 }),
        monkFrame({ hammer: -0.3, smearFrom: 3.0, lean: 1, eyes: 'wide', mouth: 'shout' }),
        monkFrame({ hammer: IMPACT, lean: 2, squash: 0.45, eyes: 'shut', mouth: 'shout', dust: true }),
        monkFrame({ hammer: IMPACT + 0.1, lean: 1, squash: 0.2, eyes: 'open', mouth: 'grin' }),
        monkFrame({ hammer: -0.9, lean: 0, eyes: 'happy', mouth: 'grin' }),
      ],
      holds: [4, 2, 6, 8, 10],
    },
    {
      // Arms up, the hammer held high, a jump.
      name: 'celebrate',
      frames: [monkFrame({ hammer: 3.0, dy: -3, eyes: 'happy', mouth: 'grin', squash: -0.2, handB: [6, 6] }), monkFrame({ hammer: 2.8, dy: 0, eyes: 'happy', mouth: 'shout', squash: 0.2, handB: [5, 9] })],
      holds: [8, 8],
    },
    {
      // A gauntlet over the eyes, the moustache drooping.
      name: 'facepalm',
      frames: [monkFrame({ hammerRest: 'behind', handF: [17, 10], dy: 1, squash: 0.15, eyes: 'shut', mouth: 'frown', lean: 1 })],
      holds: [30],
    },
  ];
}

/** Extra frames in a taller box (32 x 42, feet (13, 41)): ten rows of headroom for a tossed helmet. */
export const EXTRA_H = 42;
export const EXTRA_FEET: readonly [number, number] = [13, 41];

/** The ground shadow alone, 32 x 32 like a frame, for frames lifted off the ground or lying down. */
function shadowOnly(rx = MONK_SHADOW.rx, cx = MONK_SHADOW.cx): Img {
  return compose({ w: MONK_W, h: MONK_H, layers: [], patches: [], shadow: { ...MONK_SHADOW, rx, cx } });
}

/** A frame lifted `lift` px off the ground (a jump): drawn without its shadow, with the shadow left on the ground. */
function jump(pose: Pose, lift: number): Img {
  const out = new Img(MONK_W, EXTRA_H);
  out.blit(shadowOnly(lift > 3 ? 7 : 8), 0, EXTRA_H - MONK_H);
  const body = monkFrame({ ...pose, noShadow: true });
  out.blit(body, 0, EXTRA_H - MONK_H - lift);
  headAt(out, body, EXTRA_H - MONK_H - lift);
  return out;
}

/** Flopped on the ground, head back, eyes swirling: the faint's last pose, with optional patches (dizzy stars) on top. */
function flat(extra: Patch[] = []): Img {
  return tall(monkFrame({ hammerRest: 'none', sit: true, dy: 5, lean: -3, handF: [19, 23], handB: [5, 29], eyes: 'dizzy', mouth: 'ah' }), undefined, extra);
}

function tall(img: Img, helmet?: P, extra: Patch[] = []): Img {
  const out = new Img(MONK_W, EXTRA_H);
  out.blit(img, 0, EXTRA_H - MONK_H);
  if (helmet === undefined) headAt(out, img, EXTRA_H - MONK_H);
  if (extra.length > 0) out.blit(compose({ w: MONK_W, h: EXTRA_H, layers: [], patches: extra }), 0, 0);
  if (helmet !== undefined) out.blit(helmetSprite(), helmet[0], helmet[1]);
  return out;
}

/**
 * The commander's new moments (sheet commander-extra): idle variations and
 * reactions the game can wire. Same look as monk.json, taller box.
 */
/**
 * A wristwatch on the raised forearm, just behind the gauntlet (the hand at hx, hy): a dark strap across the arm
 * and a round gold face with a white dial and one hand. `tick` moves the hand a step.
 */
function watchOn(hx: number, hy: number, tick = false): Patch[] {
  const x = Math.round(hx) - 5;
  const y = Math.round(hy) - 2;
  return [
    { x: x + 1, y: y - 1, rows: ['K..K', 'K..K', '....', '....', 'K..K', 'K..K'], key: KEY },
    { x, y: y, rows: ['.GG.', 'GWWG', tick ? 'GWKG' : 'GKWG', '.GG.'], key: WATCH },
  ];
}

const WATCH: Readonly<Record<string, Tone>> = { G: ['gold', 1], W: ['ink', 3], K: ['ink', 0] };

/** The bare hammer handle held upright (the surprise): wood with a dark edge and a splintered top, typed by hand. */
const HANDLE: readonly string[] = ['.K.', 'KhK', 'KhK', 'KhK', 'KhK', 'KhK', 'KhK', 'KhK', 'KhK', 'KHK'];

export function commanderExtraAnims(): FrameSet[] {
  return [
    {
      // Waiting for the player: arms folded, the front foot taps, a sideways look.
      name: 'tap',
      frames: [0, 1, 0, 1].map((t, i) => tall(monkFrame({ hammerRest: 'behind', handF: [15, 17], handB: [11, 18], tap: t * 2, eyes: i === 2 ? 'blink' : 'side', mouth: 'frown' }))),
      holds: [8, 6, 8, 6],
    },
    {
      // A shrug: palms up, eyebrows up, moustache flat.
      name: 'shrug',
      frames: [tall(monkFrame({ hammerRest: 'behind', handF: [22, 16], handB: [4, 16], dy: -1, eyes: 'up', mouth: 'stache' })), tall(monkFrame({ hammerRest: 'behind', handF: [22, 15], handB: [4, 15], dy: -1, lean: 1, eyes: 'blink', mouth: 'stache' }))],
      holds: [16, 20],
    },
    {
      // Hands on his helmet: so close.
      name: 'hands-on-head',
      frames: [tall(monkFrame({ hammerRest: 'behind', handF: [19, 4], handB: [8, 4], eyes: 'wide', mouth: 'shout' })), tall(monkFrame({ hammerRest: 'behind', handF: [19, 5], handB: [8, 5], dy: 1, eyes: 'wide', mouth: 'frown' }))],
      holds: [12, 18],
    },
    {
      // Covering his eyes on a weak launch, peeking through the fingers.
      name: 'cover-eyes',
      frames: [tall(monkFrame({ hammerRest: 'behind', handF: [17, 9], handB: [13, 9], eyes: 'shut', mouth: 'frown' })), tall(monkFrame({ hammerRest: 'behind', handF: [18, 9], handB: [12, 9], eyes: 'squint', mouth: 'frown' }))],
      holds: [20, 14],
    },
    {
      // A record: he throws his helmet up, watches it, catches it, and plants it back on.
      name: 'helmet-toss',
      frames: [
        tall(monkFrame({ hammerRest: 'behind', handF: [18, 12], handB: [9, 12], dy: 1, squash: 0.2, eyes: 'happy', mouth: 'grin' })),
        tall(monkFrame({ hammerRest: 'behind', handF: [19, 3], handB: [8, 4], helmetAt: [0, 0], dy: -1, eyes: 'up', mouth: 'shout' }), [4, 3]),
        tall(monkFrame({ hammerRest: 'behind', handF: [20, 6], handB: [6, 6], helmetAt: [0, 0], dy: -2, eyes: 'up', mouth: 'shout' }), [5, 0]),
        tall(monkFrame({ hammerRest: 'behind', handF: [20, 6], handB: [6, 6], helmetAt: [0, 0], dy: -1, eyes: 'up', mouth: 'grin' }), [4, 2]),
        tall(monkFrame({ hammerRest: 'behind', handF: [19, 7], handB: [8, 7], helmetAt: [0, 0], eyes: 'happy', mouth: 'grin' }), [4, 6]),
        tall(monkFrame({ hammerRest: 'behind', handF: [20, 8], handB: [5, 8], dy: 1, squash: 0.2, eyes: 'happy', mouth: 'grin' })),
      ],
      holds: [6, 6, 10, 8, 6, 16],
    },
    {
      // The daily silly moment: a feather duster out of nowhere, a proud little polish of the catapult, humming.
      name: 'dust',
      frames: [0, 1, 2, 3, 4, 5].map((i) => {
        const up = i % 2 === 0;
        const hand: P = up ? [25, 15] : [26, 19];
        const duster: readonly string[] = up ? ['.fff..', 'fpppf.', 'fpPppf', 'fpPPpf', '.fppf.', '..fH..', '...h..', '...h..'] : ['.fff.....', 'fpppf....', 'fppPpf...', 'fpPPpf...', '.fpPfHh..', '..ff...h.'];
        const puff: Patch[] = up ? [] : [{ x: 18 + (i % 4 === 1 ? 0 : 1), y: 12 + (i % 4 === 1 ? 0 : 1), rows: ['.C', 'CC'], key: KEY }, { x: 16, y: 16 + (i % 4 === 1 ? 1 : 0), rows: ['C'], key: KEY }];
        return tall(
          monkFrame({
            hammerRest: 'behind',
            handF: hand,
            handB: [10, 18],
            lean: up ? 1 : 2,
            dy: up ? 0 : 1,
            eyes: i === 5 ? 'blink' : 'happy',
            mouth: i === 4 ? 'grin' : 'stache',
            extra: [{ x: hand[0] - (up ? 3 : 7), y: hand[1] - (up ? 8 : 5), rows: duster, key: DUSTER }, ...puff],
          })
        );
      }),
      holds: [8, 8, 8, 8, 10, 16],
    },
    {
      // The rare silly idle: a sneeze that builds (ah, ah) and bursts (choo), then a sniff.
      name: 'sneeze',
      frames: [
        tall(monkFrame({ hammerRest: 'behind', lean: -1, dy: -1, eyes: 'squint', mouth: 'ah' })),
        tall(monkFrame({ hammerRest: 'behind', lean: -2, dy: -2, squash: -0.2, eyes: 'shut', mouth: 'ah' })),
        tall(monkFrame({ hammerRest: 'behind', lean: 3, dy: 1, squash: 0.35, eyes: 'shut', mouth: 'choo', extra: [{ x: 22, y: 8, rows: ['.CC.', 'CCCC', '.CC.'], key: KEY }] })),
        tall(monkFrame({ hammerRest: 'behind', lean: 1, eyes: 'blink', mouth: 'stache' })),
      ],
      holds: [16, 14, 8, 18],
    },
    {
      // Aim idle: he raises his wrist to his eyes, peers at his wristwatch (the hand ticks), then folds his arms and gives the player a look.
      name: 'watch',
      frames: [
        tall(monkFrame({ hammerRest: 'behind', handF: [25, 15], handB: [6.5, 20], eyes: 'open', mouth: 'stache', extra: watchOn(25, 15) })),
        tall(monkFrame({ hammerRest: 'behind', handF: [26, 12], handB: [6.5, 20], lean: 1, eyes: 'squint', mouth: 'stache', extra: watchOn(26, 12) })),
        tall(monkFrame({ hammerRest: 'behind', handF: [26, 12], handB: [6.5, 20], lean: 2, eyes: 'squint', mouth: 'frown', extra: watchOn(26, 12, true) })),
        tall(monkFrame({ hammerRest: 'behind', handF: [15, 17], handB: [11, 18], eyes: 'side', mouth: 'frown' })),
      ],
      holds: [10, 26, 8, 30],
    },
    {
      // The surprise: the hammer's head flew off on a PERFECT. He holds the bare handle up to his face and stares at
      // it, then a slow blink.
      name: 'handle',
      frames: [
        tall(monkFrame({ hammerRest: 'none', handF: [25, 17], handB: [7, 20], lean: 1, eyes: 'side', mouth: 'ah', extra: [{ x: 24, y: 6, rows: HANDLE, key: KEY }] })),
        tall(monkFrame({ hammerRest: 'none', handF: [25, 16], handB: [7, 20], lean: 1, eyes: 'side', mouth: 'frown', extra: [{ x: 24, y: 5, rows: HANDLE, key: KEY }] })),
        tall(monkFrame({ hammerRest: 'none', handF: [25, 16], handB: [7, 20], lean: 1, eyes: 'blink', mouth: 'frown', extra: [{ x: 24, y: 5, rows: HANDLE, key: KEY }] })),
      ],
      holds: [20, 40, 12],
    },
    {
      // A huge throw (past 500 m): he jumps on the spot, both arms up, waving, shouting. Crouch, up, wave, land.
      name: 'cheer-wild',
      frames: [
        tall(monkFrame({ hammerRest: 'behind', handF: [20, 11], handB: [7, 11], dy: 1, squash: 0.3, eyes: 'happy', mouth: 'grin' })),
        jump({ hammerRest: 'behind', handF: [23, 2], handB: [4, 3], tap: 2, lean: 1, eyes: 'happy', mouth: 'shout' }, 4),
        jump({ hammerRest: 'behind', handF: [21, 1], handB: [6, 2], tap: 1, lean: -1, eyes: 'happy', mouth: 'shout' }, 5),
        jump({ hammerRest: 'behind', handF: [24, 3], handB: [3, 4], lean: 0, eyes: 'happy', mouth: 'grin' }, 2),
      ],
      holds: [6, 7, 9, 6],
    },
    {
      // A new record is too much: hand to the brow, a dazed wobble, the knees go, and he flops to the ground.
      name: 'faint',
      frames: [
        tall(monkFrame({ hammerRest: 'behind', handF: [18, 6], handB: [5, 15], lean: -1, eyes: 'up', mouth: 'ah' })),
        tall(monkFrame({ hammerRest: 'behind', handF: [23, 13], handB: [4, 12], lean: 2, dx: 1, eyes: 'dizzy', mouth: 'frown' })),
        tall(monkFrame({ hammerRest: 'behind', handF: [22, 12], handB: [3, 13], lean: -2, dx: -1, dy: 1, squash: 0.15, eyes: 'dizzy', mouth: 'frown' })),
        tall(monkFrame({ hammerRest: 'behind', handF: [21, 19], handB: [6, 19], lean: -1, dy: 3, squash: 0.45, eyes: 'shut', mouth: 'ah' })),
        flat(),
      ],
      holds: [16, 10, 10, 8, 10],
    },
    {
      // Flopped down: little stars circle over his helmet, two frames.
      name: 'faint-lie',
      frames: [
        flat([{ x: 5, y: 10, rows: ['.y.', 'yWy', '.y.'], key: KEY }, { x: 12, y: 7, rows: ['y'], key: KEY }, { x: 17, y: 10, rows: ['.y.', 'yWy', '.y.'], key: KEY }]),
        flat([{ x: 9, y: 7, rows: ['.y.', 'yWy', '.y.'], key: KEY }, { x: 18, y: 9, rows: ['y'], key: KEY }, { x: 4, y: 11, rows: ['y'], key: KEY }]),
      ],
      holds: [12, 12],
    },
    {
      // After a huge launch he runs after the knight a few steps: leaning in, arms pumping, the hammer left behind.
      name: 'run',
      frames: [
        tall(monkFrame({ hammerRest: 'none', stride: 1, lean: 2, dx: 1, handF: [15, 22], handB: [12, 14], eyes: 'wide', mouth: 'shout' })),
        tall(monkFrame({ hammerRest: 'none', stride: 0, lean: 2, dx: 1, dy: -1, handF: [20, 17], handB: [6, 19], eyes: 'wide', mouth: 'shout' })),
        tall(monkFrame({ hammerRest: 'none', stride: -1, lean: 2, dx: 1, handF: [24, 14], handB: [3, 21], eyes: 'wide', mouth: 'grin' })),
        tall(monkFrame({ hammerRest: 'none', stride: 0, lean: 2, dx: 1, dy: -1, handF: [19, 18], handB: [7, 17], eyes: 'wide', mouth: 'grin' })),
      ],
      holds: [5, 4, 5, 4],
    },
  ];
}
