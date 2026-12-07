/**
 * The launcher, the ink pot, and the two kegs.
 *
 * Launcher design:
 * - What: a toy catapult on two wheels. The exaggerated features are the
 *   big back crank wheel and the long arm with a round cup.
 * - Box 56 x 40, ground at row 39. Base rows 28-35, wheels rows 32-39, the
 *   A-frame to the pivot at (26, 22), the arm 22 px long.
 * - Colours (11): wood 4, stone 3 (wheels), gold 3 (crank), earth 1 (cup).
 * - Read test: "a little wooden catapult".
 *
 * Ink pot design: a round blue pot with a cork, 16 x 16, ground at row 15;
 * colours blue 4, wood 2, ink 1. Kegs: wooden barrels with iron bands and a
 * short fuse, 20 and 28 px; the giant keg is painted red.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';

export const LAUNCHER_W = 76;
export const LAUNCHER_H = 56;
/** The arm's pivot and the ground row, in launcher pixels. */
export const LAUNCHER_PIVOT: readonly [number, number] = [36, 30];
export const LAUNCHER_GROUND = 55;
export const ARM_LENGTH = 28;
/** Baked arm angles in degrees (y up): the aim range in 8 steps, then the recoil past vertical. */
export const ARM_ANGLES = [10, 20, 30, 40, 50, 60, 70, 80, 100];

const KEY: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], g: ['gold', 3], G: ['gold', 1], s: ['stone', 3] };

/** The crank hub: the game puts the commander's hands (monk x 21, 11 px above his feet) here. */
export const LAUNCHER_CRANK: readonly [number, number] = [11, 44];
/** The trigger peg's knob: the commander's hammer head lands on it at the strike. */
export const LAUNCHER_TRIGGER: readonly [number, number] = [22.5, 37.5];

const BASE_KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  g: ['gold', 3],
  o: ['gold', 2],
  O: ['gold', 0],
  w: ['wood', 1],
  l: ['wood', 3],
  i: ['iron', 0],
  I: ['iron', 2],
  s: ['steel', 3],
  e: ['earth', 3],
  E: ['earth', 2],
  r: ['red', 3],
};

/**
 * The base: a toy siege cart. Second art pass.
 * - A heavy timber bed with authored grain and iron straps with bolts.
 * - Two wooden wheels with iron tyres, spokes, and steel hubs.
 * - An A-frame with a cross brace and a coil of rope round the pivot.
 * - A gold ratchet crank on the back end at LAUNCHER_CRANK: a toothed wheel
 *   with a handle that turns a quarter per frame, and an iron pawl.
 * - A red trigger peg standing on the bed at LAUNCHER_TRIGGER, where the
 *   commander's hammer lands.
 */
export function launcherBase(crank: number): Img {
  const w = LAUNCHER_W;
  const h = LAUNCHER_H;
  const body = new Layer('body', w, h, 'wood', 2, 2);
  body.roundRect(8, 40, 56, 9, 2);
  const frame = new Layer('frame', w, h, 'wood', 3, 1);
  frame
    .poly([
      [26, 42],
      [30.5, 42],
      [37.5, 29],
      [34.5, 28],
    ])
    .poly([
      [42, 42],
      [46.5, 42],
      [38.5, 28],
      [35.5, 29],
    ]);
  frame.roundRect(30, 35, 13, 2.2, 0.5);
  const straps = new Layer('straps', w, h, 'iron', 2.5, 0, true);
  for (const x of [21, 33, 47, 60]) straps.roundRect(x, 40, 2, 9, 0);
  for (let i = 0; i < straps.mask.length; i++) if (body.mask[i] !== 1) straps.mask[i] = 0;
  const wheels: Layer[] = [];
  for (const [wx, wy] of [
    [17, 49],
    [55, 49],
  ] as const) {
    wheels.push(new Layer('tyre', w, h, 'iron', 4, 1).ellipse(wx, wy, 6.2, 6.2));
    wheels.push(new Layer('rim', w, h, 'wood', 4.1, 1, true).ellipse(wx, wy, 4.3, 4.3));
  }
  const trigger = new Layer('trigger', w, h, 'wood', 3.2, 0);
  trigger.roundRect(21.5, 37.5, 2, 3, 0.5);
  const knob = new Layer('knob', w, h, 'red', 3.3, 1);
  knob.ellipse(LAUNCHER_TRIGGER[0], LAUNCHER_TRIGGER[1], 2.1, 1.8);
  const [kx, ky] = LAUNCHER_CRANK;
  const gear = new Layer('gear', w, h, 'gold', 5, 1);
  gear.ellipse(kx, ky, 4.6, 4.6);
  const a = (crank * Math.PI) / 2;
  const handle = new Layer('handle', w, h, 'iron', 6, 0);
  handle.capsule(kx, ky, kx + Math.cos(a) * 3.5, ky + Math.sin(a) * 3.5, 0.9);
  const grip = new Layer('grip', w, h, 'wood', 6.5, 1);
  grip.ellipse(kx + Math.cos(a) * 3.5, ky + Math.sin(a) * 3.5, 1.5, 1.5);
  const patches: Patch[] = [
    // Wood grain: a few long deliberate lines and a knot.
    { x: 11, y: 43, rows: ['www.......wwwwww'], key: BASE_KEY },
    { x: 36, y: 46, rows: ['wwwwwww....ww'], key: BASE_KEY },
    { x: 50, y: 43, rows: ['.ww.', 'w..w', '.ww.'], key: BASE_KEY },
    // Bolts on the straps.
    { x: 21, y: 41, rows: ['s.', '..', '..', '..', '..', '..', 's.'], key: BASE_KEY },
    { x: 47, y: 41, rows: ['s.', '..', '..', '..', '..', '..', 's.'], key: BASE_KEY },
    // Spokes and hubs.
    { x: 15, y: 47, rows: ['w.w.w', '.www.', 'wwsww', '.www.', 'w.w.w'], key: BASE_KEY },
    { x: 53, y: 47, rows: ['w.w.w', '.www.', 'wwsww', '.www.', 'w.w.w'], key: BASE_KEY },
    // The rope coil round the pivot: twisted turns.
    { x: 33, y: 28, rows: ['.eEeEeE.', 'eEeEeEeE', '.EeEeEe.'], key: BASE_KEY },
    // The ratchet's spokes turn an eighth per frame; the hub is a dark pin.
    { x: kx - 3, y: ky - 3, rows: crank % 2 === 0 ? ['...O...', '...O...', '...O...', 'OOOOOOO', '...O...', '...O...', '...O...'].map((r, i) => (i === 3 ? '.OOOOO.' : r)).slice(0, 7) : ['O.....O', '.O...O.', '..O.O..', '...O...', '..O.O..', '.O...O.', 'O.....O'].map((r, i) => (i === 0 || i === 6 ? '.......' : r)), key: BASE_KEY },
    { x: kx - 1, y: ky - 1, rows: ['ii', 'ii'], key: BASE_KEY },
  ];
  return compose({ w, h, layers: [body, straps, frame, ...wheels, trigger, knob, gear, handle, grip], patches, shadow: { cx: 36, y: 55, rx: 28 } });
}

/** The bucket centre for an arm angle, in launcher pixels. */
export function cupPoint(deg: number): [number, number] {
  const r = (deg * Math.PI) / 180;
  return [LAUNCHER_PIVOT[0] + Math.cos(r) * ARM_LENGTH, LAUNCHER_PIVOT[1] - Math.sin(r) * ARM_LENGTH];
}

/**
 * The arm at one angle: a beam from the pivot with two iron bands, bent a
 * little under the load at the low aim angles, and a deep wooden bucket
 * with an iron rim at the end (its back half; the front lip is separate).
 */
export function launcherArm(deg: number): Img {
  const w = LAUNCHER_W;
  const h = LAUNCHER_H;
  const [px, py] = LAUNCHER_PIVOT;
  const [cx, cy] = cupPoint(deg);
  // The bend: the middle of the beam sags by up to 1.5 px when the arm is low and loaded.
  const sag = deg <= 40 ? 1.5 - deg / 40 : 0;
  const r = (deg * Math.PI) / 180;
  const mx = (px + cx) / 2 + Math.sin(r) * sag;
  const my = (py + cy) / 2 + Math.cos(r) * sag;
  const arm = new Layer('arm', w, h, 'wood', 2, 1);
  arm.capsule(px, py, mx, my, 2.5).capsule(mx, my, cx, cy, 2.3);
  const bands = new Layer('bands', w, h, 'iron', 2.5, 0, true);
  for (const t of [0.35, 0.7]) {
    const bx = px + (cx - px) * t + (t === 0.35 ? Math.sin(r) * sag * 0.7 : Math.sin(r) * sag * 0.6);
    const by = py + (cy - py) * t + (t === 0.35 ? Math.cos(r) * sag * 0.7 : Math.cos(r) * sag * 0.6);
    bands.ellipse(bx, by, 1.6, 1.6);
  }
  for (let i = 0; i < bands.mask.length; i++) if (arm.mask[i] !== 1) bands.mask[i] = 0;
  const bucket = new Layer('bucket', w, h, 'wood', 3, 2);
  bucket.ellipse(cx, cy, 7, 6);
  const inside = new Layer('inside', w, h, 'earth', 3.5, 0);
  inside.ellipse(cx, cy - 1.5, 5.4, 3.2);
  const rim = new Layer('rim', w, h, 'iron', 3.6, 0, true);
  rim.ellipse(cx, cy - 1.5, 6.6, 3.9).cut(new Layer('cut', w, h, 'ink', 0).ellipse(cx, cy - 1.5, 5.6, 3.1));
  for (let i = 0; i < rim.mask.length; i++) if (bucket.mask[i] !== 1) rim.mask[i] = 0;
  const pin = new Layer('pin', w, h, 'steel', 4, 1);
  pin.ellipse(px, py, 2.2, 2.2);
  return compose({ w, h, layers: [arm, bands, bucket, inside, rim, pin] });
}

/** The bucket's front lip, drawn over the seated knight so he sits inside it: wood with an iron band. */
export function bucketFront(deg: number): Img {
  const w = LAUNCHER_W;
  const h = LAUNCHER_H;
  const [cx, cy] = cupPoint(deg);
  const lip = new Layer('lip', w, h, 'wood', 3, 2);
  lip.ellipse(cx, cy + 1, 7.2, 5.4).cut(new Layer('top', w, h, 'ink', 0).roundRect(cx - 9, cy - 9, 18, 9.5, 0));
  const band = new Layer('band', w, h, 'iron', 3.5, 0, true);
  band.roundRect(cx - 8, cy + 2, 16, 1.6, 0);
  for (let i = 0; i < band.mask.length; i++) if (lip.mask[i] !== 1) band.mask[i] = 0;
  const patches: Patch[] = [{ x: Math.round(cx) - 5, y: Math.round(cy) + 4, rows: ['w....w'], key: BASE_KEY }];
  return compose({ w, h, layers: [lip, band], patches });
}

export const POT_W = 16;
export const POT_H = 16;

/** The ink pot: wobble is a 1 px lean, `flash` turns it white for the instant before the blast. */
export function potFrame(lean: number, flash: boolean): Img {
  const w = POT_W;
  const h = POT_H;
  const body = new Layer('body', w, h, flash ? 'ink' : 'blue', 2, 1);
  body.ellipse(8 + lean * 0.5, 10.5, 6, 5);
  // The neck is part of the body's mass, so no line crosses where they join.
  body.roundRect(5 + lean, 3.5, 6, 5, 1.5);
  const cork = new Layer('cork', w, h, 'wood', 4, 1);
  cork.roundRect(5.5 + lean, 1, 5, 3, 1);
  const patches: Patch[] = flash ? [] : [{ x: 4, y: 8, rows: ['W.', 'W.'], key: KEY }];
  return compose({ w, h, layers: [body, cork], patches, shadow: { cx: 8, y: 15, rx: 5 } });
}

/** A powder keg: a barrel with two iron bands and a fuse. `size` 20 or 28; `red` paints the giant one. */
export function kegFrame(size: number, red: boolean, lean: number, flash: boolean): Img {
  const w = size;
  const h = size;
  const body = new Layer('body', w, h, flash ? 'ink' : red ? 'red' : 'wood', 2, size > 24 ? 2 : 1);
  body.roundRect(2 + lean, 3, size - 4, size - 5, size * 0.28);
  const bands = new Layer('bands', w, h, 'steel', 3, 0);
  bands.roundRect(2 + lean, Math.round(size * 0.32), size - 4, 2, 0).roundRect(2 + lean, Math.round(size * 0.7), size - 4, 2, 0);
  bands.cut(new Layer('x', w, h, 'ink', 0).roundRect(0, 0, w, 3, 0));
  const fuse = new Layer('fuse', w, h, 'earth', 4, 0);
  fuse.capsule(size / 2 + lean, 3, size / 2 + 2 + lean, 0.5, 0.7);
  const patches: Patch[] = [{ x: Math.round(size / 2 + 2 + lean), y: 0, rows: ['g'], key: KEY }];
  return compose({ w, h, layers: [body, bands, fuse], patches, shadow: { cx: size / 2, y: size - 1, rx: size / 2 - 2 } });
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

export function propAnims(): { launcher: FrameSet[]; pot: FrameSet[]; keg: FrameSet[]; giantKeg: FrameSet[] } {
  return {
    launcher: [
      { name: 'base', frames: [0, 1, 2, 3].map(launcherBase), holds: [6, 6, 6, 6] },
      { name: 'arm', frames: ARM_ANGLES.map(launcherArm), holds: ARM_ANGLES.map(() => 6) },
      { name: 'front', frames: ARM_ANGLES.map(bucketFront), holds: ARM_ANGLES.map(() => 6) },
    ],
    pot: [
      { name: 'idle', frames: [potFrame(0, false), potFrame(1, false), potFrame(0, false), potFrame(-1, false)], holds: [16, 10, 16, 10] },
      { name: 'flash', frames: [potFrame(0, true), potFrame(0, false)], holds: [2, 2] },
    ],
    keg: [
      { name: 'idle', frames: [kegFrame(20, false, 0, false), kegFrame(20, false, 1, false), kegFrame(20, false, 0, false), kegFrame(20, false, -1, false)], holds: [18, 10, 18, 10] },
      { name: 'flash', frames: [kegFrame(20, false, 0, true), kegFrame(20, false, 0, false)], holds: [2, 2] },
    ],
    giantKeg: [
      { name: 'idle', frames: [kegFrame(28, true, 0, false), kegFrame(28, true, 1, false), kegFrame(28, true, 0, false), kegFrame(28, true, -1, false)], holds: [20, 10, 20, 10] },
      { name: 'flash', frames: [kegFrame(28, true, 0, true), kegFrame(28, true, 0, false)], holds: [2, 2] },
    ],
  };
}
