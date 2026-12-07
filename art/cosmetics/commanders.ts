/**
 * Commander outfits. Each outfit is a full commander sheet with the same
 * frames and animation names as assets/sprites/gba/monk.json (idle, crank,
 * take, raise, strike, celebrate, facepalm). The frames are 10 px taller
 * (32 x 42) for hats, so the feet point is (13, 41): the game must read
 * points.feet from the sheet it draws.
 *
 * The drawing is a copy of art/gba/monk.ts monkFrame with an outfit
 * parameter. The default outfit is the baked commander (the build checks).
 *
 * Outfits (he stays proud and exasperated in all of them):
 * - Old Red: the baked commander, red tabard and blue plume.
 * - Dress Blues: a blue tabard and a tall gold plume for parade.
 * - Bedtime: a long nightgown and a nightcap with a drooping bobble.
 * - Head Chef: a tall white chef's hat and a white apron.
 * - Rough Day: no helmet, his head wrapped in a bandage, a plaster on the cheek.
 * - Spare Tache: a fake black moustache tied on over his real one.
 */
import type { Img } from '../image';
import { compose, Layer as BaseLayer, type Patch, type Tone } from '../gba/draw';
import type { Ramp } from '../gba/style';
import { MONK_FEET, MONK_H, MONK_W, RAISE_ANGLES } from '../gba/monk';
import { recolourTo } from './parts';
import type { FrameSet } from './atlas';

/** Extra rows above the baked 32 x 32 frame, for hats and the parade plume. */
export const COMMANDER_TOP = 10;
const W = MONK_W;
const H = MONK_H + COMMANDER_TOP;

/** A Layer in the taller box that takes the baked commander's coordinates and moves them down by COMMANDER_TOP. */
class Layer extends BaseLayer {
  constructor(name: string, _w: number, _h: number, ramp: Ramp, z: number, band = 1, noOutline = false) {
    super(name, W, H, ramp, z, band, noOutline);
  }
  override ellipse(cx: number, cy: number, rx: number, ry: number): this {
    return super.ellipse(cx, cy + COMMANDER_TOP, rx, ry);
  }
  override roundRect(x0: number, y0: number, w: number, h: number, r: number): this {
    return super.roundRect(x0, y0 + COMMANDER_TOP, w, h, r);
  }
  override capsule(x0: number, y0: number, x1: number, y1: number, r: number): this {
    return super.capsule(x0, y0 + COMMANDER_TOP, x1, y1 + COMMANDER_TOP, r);
  }
  override poly(points: readonly (readonly [number, number])[]): this {
    return super.poly(points.map(([x, y]) => [x, y + COMMANDER_TOP] as const));
  }
}

const WHITE = (st: number): readonly [Ramp, number] => (st === 1 ? ['stone', 2] : st === 2 ? ['ink', 2] : ['ink', 3]);

type Pose = {
  hammer?: number;
  dy?: number;
  squash?: number;
  eyes?: 'open' | 'blink' | 'shut' | 'happy' | 'wide';
  crank?: number;
  smearFrom?: number;
  lean?: number;
  cheer?: boolean;
  facepalm?: boolean;
};

type Outfit = {
  id: string;
  tabard: Ramp;
  plume: Ramp | null;
  helm: boolean;
  hat?: 'nightcap' | 'chef' | 'bandage';
  apron?: boolean;
  gown?: boolean;
  fakeTache?: boolean;
};

const OUTFITS: readonly Outfit[] = [
  { id: 'commander-red', tabard: 'red', plume: 'blue', helm: true },
  { id: 'commander-blue', tabard: 'blue', plume: 'gold', helm: true },
  { id: 'commander-night', tabard: 'purple', plume: null, helm: false, hat: 'nightcap', gown: true },
  { id: 'commander-chef', tabard: 'red', plume: null, helm: false, hat: 'chef', apron: true },
  { id: 'commander-bandage', tabard: 'red', plume: null, helm: false, hat: 'bandage' },
  { id: 'commander-tache', tabard: 'red', plume: 'blue', helm: true, fakeTache: true },
];

export const COMMANDER_IDS = OUTFITS.map((o) => o.id);

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  b: ['red', 3],
  h: ['earth', 1],
  H: ['earth', 0],
  l: ['skin', 3],
  m: ['skin', 0],
  g: ['gold', 2],
  G: ['gold', 0],
  k: ['ink', 1],
  w: ['ink', 3],
  r: ['red', 2],
  s: ['stone', 2],
};

const EYES: Record<NonNullable<Pose['eyes']>, readonly string[]> = {
  open: ['KK..KK', 'WK..WK', 'KK..KK'],
  wide: ['KK..KK', 'WK..WK', 'KK..KK', 'KK..KK'],
  blink: ['......', '......', 'KK..KK'],
  shut: ['......', 'KK..KK', '......'],
  happy: ['.K...K', 'K.K.K.', '......'],
};

function frame(o: Outfit, p: Pose = {}): Img {
  const w = MONK_W;
  const h = MONK_H;
  void h;
  const dy = p.dy ?? 0;
  const sq = p.squash ?? 0;
  const lean = p.lean ?? 0;
  const robe = new Layer('robe', w, h, o.tabard, 2, 2);
  robe.ellipse(13, 19.5 + dy + sq * 2, 8.2 + sq * 2, 6.6 - sq);
  if (o.gown === true) robe.roundRect(5.4 - sq, 19 + dy, 15.2 + sq * 2, 11.5 - dy, 3);
  const legs = new Layer('legs', w, h, 'steel', 1.5, 1);
  legs.capsule(10, 24, 9.5, 28.5, 2.1).capsule(16.5, 24, 17, 28.5, 2.1);
  const head = new Layer('head', w, h, 'skin', 4, 2);
  const hx = 13.5 + lean;
  const hy = 8 + dy + sq * 2;
  head.ellipse(hx, hy, 7.2, 6.8);
  const layers: Layer[] = [legs, robe, head];
  if (o.apron === true) layers.push(new Layer('apron', w, h, 'stone', 2.5, 1).roundRect(9 + lean * 0.3, 18 + dy, 10, 11 - dy, 2));
  if (o.helm) {
    const helm = new Layer('helm', w, h, 'steel', 4.5, 2);
    helm.ellipse(hx, hy - 1.5, 7.8, 6.2).cut(new Layer('face', w, h, 'ink', 0).ellipse(hx + 2.4, hy + 2.4, 5, 4.2));
    helm.capsule(hx + 2.5, hy - 2, hx + 2.5, hy + 1, 0.7);
    layers.push(helm);
  }
  if (o.plume !== null) {
    const crest = new Layer('crest', w, h, o.plume, 4.6, 1);
    if (o.plume === 'gold')
      crest.capsule(hx - 1, hy - 6.5, hx - 3, hy - 10, 2).capsule(hx - 3, hy - 10, hx - 7.5, hy - 9.5, 1.6);
    else crest.capsule(hx - 1, hy - 6.5, hx - 5, hy - 7, 2).capsule(hx - 5, hy - 7, hx - 9, hy - 4.5, 1.8);
    layers.push(crest);
  }
  if (o.hat === 'nightcap') {
    const cap = new Layer('cap', w, h, 'purple', 4.6, 1);
    cap.ellipse(hx - 0.5, hy - 3.6, 7.4, 4.2).cut(new Layer('cut', w, h, 'ink', 0).roundRect(0, hy - 2.2, w, h, 0));
    cap.capsule(hx - 3, hy - 6, hx - 8, hy - 5, 2.2).capsule(hx - 8, hy - 5, hx - 10.5, hy - 1, 1.5);
    const bob = new Layer('bobble', w, h, 'gold', 4.8, 1).ellipse(hx - 10.6, hy + 0.4, 1.8, 1.8);
    layers.push(cap, bob);
  }
  if (o.hat === 'chef') {
    const band = new Layer('band', w, h, 'stone', 4.6, 1).roundRect(hx - 6.5, hy - 6.6, 13, 4.2, 1);
    const puff = new Layer('puff', w, h, 'stone', 4.5, 1).ellipse(hx - 3.5, hy - 9.4, 4, 3.4).ellipse(hx + 1.5, hy - 10.2, 4.4, 3.6).ellipse(hx + 4.2, hy - 8.4, 3, 3);
    layers.push(puff, band);
  }
  if (o.hat === 'bandage') {
    const wrap = new Layer('wrap', w, h, 'stone', 4.6, 1);
    wrap.ellipse(hx, hy - 2.2, 7.6, 5.2).cut(new Layer('cut', w, h, 'ink', 0).roundRect(0, hy - 0.4, w, h, 0));
    const tail = new Layer('tail', w, h, 'stone', 3.9, 1).capsule(hx - 6, hy - 1.6, hx - 9.5, hy + 1.5, 1.1);
    layers.push(wrap, tail);
  }
  const feet = new Layer('feet', w, h, 'bomb', 1, 0);
  feet.ellipse(9.5, 30, 2.8, 1.5).ellipse(17.5, 30, 2.8, 1.5);
  layers.push(feet);
  const sx = 15;
  const sy = 17 + dy + sq * 2;
  const arm = new Layer('arm', w, h, 'steel', 5, 1);
  const hand = new Layer('hand', w, h, 'skin', 6, 0);
  if (p.cheer === true) {
    arm.capsule(sx - 7, sy, sx - 12, sy - 7, 1.6).capsule(sx + 2, sy, sx + 8, sy - 7, 1.6);
    hand.ellipse(sx - 12, sy - 8, 1.7, 1.7).ellipse(sx + 8, sy - 8, 1.7, 1.7);
  } else if (p.facepalm === true) {
    arm.capsule(sx, sy, hx + 3, hy + 3, 1.6);
    hand.ellipse(hx + 3.5, hy + 1.5, 2, 1.8);
  } else if (p.crank !== undefined) {
    const handX = 21 + Math.cos(p.crank) * 2.5;
    const handY = 20 + dy + Math.sin(p.crank) * 2.5;
    arm.capsule(sx, sy, handX, handY, 1.6);
    hand.ellipse(handX, handY, 1.7, 1.7);
  } else {
    const a = p.hammer ?? 0.5;
    const handX = sx - Math.sin(a) * 4;
    const handY = sy + Math.cos(a) * 4;
    arm.capsule(sx, sy, handX, handY, 1.6);
    hand.ellipse(handX, handY, 1.8, 1.8);
    const ex = handX - Math.sin(a) * 9;
    const ey = handY + Math.cos(a) * 9;
    const handle = new Layer('handle', w, h, 'gold', a > 1.6 ? 3 : 6, 0);
    handle.capsule(handX, handY, ex, ey, 1.1);
    const mallet = new Layer('mallet', w, h, 'wood', 7, 1);
    const px = Math.cos(a);
    const py = Math.sin(a);
    mallet.capsule(ex - px * 3.2, ey - py * 3.2, ex + px * 3.2, ey + py * 3.2, 2.9);
    layers.push(handle, mallet);
    if (p.smearFrom !== undefined) {
      const smear = new Layer('smear', w, h, 'ink', 0, 0, true);
      for (let t = 0; t <= 1; t += 0.05) {
        const aa = p.smearFrom + (a - p.smearFrom) * t;
        smear.ellipse(sx - Math.sin(aa) * 13, sy + Math.cos(aa) * 13, 2.2 * t + 0.6, 2.2 * t + 0.6);
      }
      layers.push(smear);
    }
  }
  layers.push(arm, hand);
  const patches: Patch[] = [];
  const ex = Math.round(hx);
  const ey = Math.round(hy) + 1;
  if (o.helm) {
    patches.push({ x: Math.round(hx) - 4, y: Math.round(hy) - 6, rows: ['.ss', 'ss.'], key: { s: ['steel', 3] } });
    patches.push({ x: Math.round(hx) - 7, y: Math.round(hy) - 2, rows: ['dddddddd'], key: { d: ['steel', 0] } });
    patches.push({ x: Math.round(hx) - 6, y: Math.round(hy) - 1, rows: ['r.r.r'], key: { r: ['steel', 1] } });
  }
  if (o.hat === 'bandage') patches.push({ x: Math.round(hx) - 3, y: Math.round(hy) - 5, rows: ['rr', 'r.'], key: KEY });
  if (o.hat === 'chef') patches.push({ x: Math.round(hx) - 5, y: Math.round(hy) - 5, rows: ['s.s.s.s.s'], key: { s: ['stone', 1] } });
  if (p.facepalm !== true) {
    patches.push({ x: ex, y: ey, rows: EYES[p.eyes ?? 'open'], key: KEY });
    patches.push({ x: ex - 1, y: ey + 3, rows: ['b.....b'], key: KEY });
    patches.push({ x: ex - 1, y: ey + 4, rows: ['H.hhhh.H', '.hhHHhh.'], key: KEY });
    if (o.fakeTache === true) {
      // The fake one, bigger and blacker, tied on with a string; the real one peeks out above it.
      patches.push({ x: ex - 3, y: ey + 5, rows: ['k.kkkkkkk.k', 'kkkKKKKkkkk', '.kk.....kk.'], key: KEY });
      patches.push({ x: ex - 6, y: ey + 4, rows: ['KKK'], key: { K: ['ink', 1] } });
    }
    if (o.hat === 'bandage') patches.push({ x: ex + 5, y: ey + 3, rows: ['ww', 'ww'], key: { w: ['skin', 1] } });
  } else {
    patches.push({ x: ex, y: ey + 1, rows: ['KK....'], key: KEY });
  }
  const belt = o.gown === true ? null : o.apron === true ? 'stone' : 'gold';
  if (belt !== null) patches.push({ x: 6, y: 23 + Math.round(dy), rows: ['gggggggggggggg', '......GG......'], key: belt === 'gold' ? KEY : { g: ['stone', 1], G: ['stone', 1] } });
  const img = compose({ w: W, h: H, layers, patches: patches.map((pt) => ({ ...pt, y: pt.y + COMMANDER_TOP })), shadow: { cx: 13.5, y: 31 + COMMANDER_TOP, rx: 9 } });
  // Apron, chef's hat, and bandage are white cloth: stone becomes white, keeping the shade.
  if (o.apron === true || o.hat === 'chef' || o.hat === 'bandage') recolourTo(img, 'stone', WHITE, () => true);
  return img;
}

function anims(o: Outfit): FrameSet[] {
  const f = (p: Pose): Img => frame(o, p);
  return [
    { name: 'idle', frames: [f({ hammer: 2.7 }), f({ hammer: 2.75, dy: 1, squash: 0.2 }), f({ hammer: 2.75, dy: 1, squash: 0.2, eyes: 'blink' }), f({ hammer: 2.7, dy: 0 })], holds: [24, 10, 6, 14] },
    { name: 'crank', frames: [0, 1, 2, 3].map((i) => f({ crank: (i * Math.PI) / 2, dy: i % 2, lean: i === 1 ? 1 : 0 })), holds: [6, 6, 6, 6] },
    { name: 'take', frames: [f({ hammer: 0.2, eyes: 'wide' }), f({ hammer: 0.5, dy: 1, squash: 0.2 })], holds: [6, 8] },
    { name: 'raise', frames: RAISE_ANGLES.map((a, i) => f({ hammer: a, lean: -Math.round(i / 2), eyes: i >= 3 ? 'shut' : 'open', squash: i === 4 ? -0.15 : 0 })), holds: [6, 6, 6, 6, 6] },
    {
      name: 'strike',
      frames: [
        f({ hammer: 3.1, lean: -2, eyes: 'shut', squash: -0.2 }),
        f({ hammer: -0.4, smearFrom: 3.0, lean: 1, eyes: 'wide' }),
        f({ hammer: -1.15, lean: 2, squash: 0.45, eyes: 'shut' }),
        f({ hammer: -1.0, lean: 1, squash: 0.2, eyes: 'open' }),
        f({ hammer: -0.6, lean: 0, eyes: 'happy' }),
      ],
      holds: [4, 2, 6, 8, 10],
    },
    { name: 'celebrate', frames: [f({ cheer: true, dy: -3, eyes: 'happy', squash: -0.2 }), f({ cheer: true, dy: 0, eyes: 'happy', squash: 0.2 })], holds: [8, 8] },
    { name: 'facepalm', frames: [f({ facepalm: true, dy: 1, squash: 0.15 })], holds: [30] },
  ];
}

export function commanderSheets(): Record<string, FrameSet[]> {
  return Object.fromEntries(OUTFITS.map((o) => [o.id, anims(o)]));
}

export const COMMANDER_POINTS = { feet: [MONK_FEET[0], MONK_FEET[1] + COMMANDER_TOP], raiseAngles: RAISE_ANGLES };
