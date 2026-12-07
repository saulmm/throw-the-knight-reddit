/**
 * Catapult skins. Each skin is a full launcher sheet with the same frames,
 * size, and points as assets/sprites/gba/launcher.json (base with four
 * crank turns, the arm at the nine ARM_ANGLES, the bucket's front lip), so
 * the game swaps the sheet name and nothing else.
 *
 * The drawing is a copy of art/gba/props.ts launcherBase/launcherArm/
 * bucketFront with the ramps and a few extras taken from the skin. The
 * plain wood skin is the baked launcher pixel for pixel (the build checks).
 *
 * Skins:
 * - Plain Wood: the baked catapult.
 * - Circus Paint: red and white stripes, blue wheels, a gold crank.
 * - Royal Blue: blue timber, gold wheels and trim, a gold bucket.
 * - Total Wreck: odd wheels, rope lashings, a nailed-on plank.
 * - Giant Spoon: the arm is an enormous steel spoon.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from '../gba/draw';
import type { Ramp } from '../gba/style';
import { ARM_ANGLES, LAUNCHER_GROUND, LAUNCHER_H, LAUNCHER_PIVOT, LAUNCHER_W, cupPoint } from '../gba/props';
import { recolourTo } from './parts';
import type { FrameSet } from './atlas';

const W = LAUNCHER_W;
const H = LAUNCHER_H;
const KEY: Readonly<Record<string, Tone>> = { K: ['ink', 0], W: ['ink', 2], g: ['gold', 3], G: ['gold', 1], s: ['stone', 3] };
const WHITE = (s: number): readonly [Ramp, number] => (s === 1 ? ['stone', 2] : s === 2 ? ['ink', 2] : ['ink', 3]);

type Skin = {
  id: string;
  body: Ramp;
  frame: Ramp;
  wheels: Ramp;
  crank: Ramp;
  arm: Ramp;
  bucket: Ramp;
  inside: Ramp;
  /** Extra marks on the base after compose. */
  base?: (img: Img) => void;
  /** Extra marks on the arm after compose. */
  armMarks?: (img: Img, deg: number) => void;
  /** The rear wheel's radius (the wreck has a smaller one). */
  rearWheel?: number;
  spoon?: boolean;
};

function base(s: Skin, crank: number): Img {
  const body = new Layer('body', W, H, s.body, 2, 2).roundRect(8, 40, 56, 9, 3);
  const frame = new Layer('frame', W, H, s.frame, 3, 1).poly([
    [27, 42],
    [32, 42],
    [36.5, 30],
    [41, 42],
    [46, 42],
    [38, 27],
    [35, 27],
  ]);
  const r = s.rearWheel ?? 6;
  const wheels = new Layer('wheels', W, H, s.wheels, 4, 2).ellipse(17, 55 - r, r, r).ellipse(55, 49, 6, 6);
  const crankWheel = new Layer('crank', W, H, s.crank, 5, 1).ellipse(11, 37, 5.5, 5.5);
  const a = (crank * Math.PI) / 2;
  const handle = new Layer('handle', W, H, s.crank, 6, 0).capsule(11, 37, 11 + Math.cos(a) * 6, 37 + Math.sin(a) * 6, 1.3);
  const patches: Patch[] = [
    { x: 16, y: 54 - r, rows: ['KK', 'KK'], key: KEY },
    { x: 54, y: 48, rows: ['KK', 'KK'], key: KEY },
    { x: 10, y: 36, rows: ['GG', 'GG'], key: { G: [s.crank, 1] } },
    { x: 15, y: 44, rows: ['s.........................................s'], key: { s: [s.body, 1] } },
  ];
  const img = compose({ w: W, h: H, layers: [body, frame, wheels, crankWheel, handle], patches, shadow: { cx: 36, y: 55, rx: 28 } });
  s.base?.(img);
  return img;
}

function arm(s: Skin, deg: number): Img {
  const [px, py] = LAUNCHER_PIVOT;
  const [cx, cy] = cupPoint(deg);
  const beam = new Layer('arm', W, H, s.arm, 2, 1).capsule(px, py, cx, cy, s.spoon === true ? 1.7 : 2.4);
  const bucket = new Layer('bucket', W, H, s.bucket, 3, 2).ellipse(cx, cy, s.spoon === true ? 8 : 7, s.spoon === true ? 5.6 : 6);
  const inside = new Layer('inside', W, H, s.inside, 3.5, 0).ellipse(cx, cy - 1.5, s.spoon === true ? 6.4 : 5.4, 3.2);
  const pin = new Layer('pin', W, H, 'stone', 4, 0).ellipse(px, py, 2, 2);
  const img = compose({ w: W, h: H, layers: [beam, bucket, inside, pin] });
  s.armMarks?.(img, deg);
  return img;
}

function front(s: Skin, deg: number): Img {
  const [cx, cy] = cupPoint(deg);
  const rx = s.spoon === true ? 8.2 : 7.2;
  const lip = new Layer('lip', W, H, s.bucket, 3, 2).ellipse(cx, cy + 1, rx, 5.4).cut(new Layer('top', W, H, 'ink', 0).roundRect(cx - 10, cy - 9, 20, 9.5, 0));
  return compose({ w: W, h: H, layers: [lip] });
}

/** Pixels along the arm at a distance t (px) from the pivot, within `half` px of its line. */
function alongArm(deg: number, test: (t: number) => boolean, half = 3): (x: number, y: number) => boolean {
  const [px, py] = LAUNCHER_PIVOT;
  const r = (deg * Math.PI) / 180;
  const dx = Math.cos(r);
  const dy = -Math.sin(r);
  return (x, y) => {
    const qx = x + 0.5 - px;
    const qy = y + 0.5 - py;
    const t = qx * dx + qy * dy;
    const n = Math.abs(-qx * dy + qy * dx);
    return n < half && test(t);
  };
}

const SKINS: readonly Skin[] = [
  { id: 'catapult-wood', body: 'wood', frame: 'wood', wheels: 'stone', crank: 'gold', arm: 'wood', bucket: 'wood', inside: 'earth' },
  {
    id: 'catapult-stripes',
    body: 'red',
    frame: 'gold',
    wheels: 'blue',
    crank: 'gold',
    arm: 'red',
    bucket: 'blue',
    inside: 'sky',
    base: (img) => recolourTo(img, 'red', WHITE, (x, y) => y >= 40 && y < 49 && Math.floor((x - 8) / 4) % 2 === 1),
    armMarks: (img, deg) => recolourTo(img, 'red', WHITE, alongArm(deg, (t) => t > 3 && Math.floor(t / 3) % 2 === 1)),
  },
  {
    id: 'catapult-royal',
    body: 'blue',
    frame: 'blue',
    wheels: 'gold',
    crank: 'gold',
    arm: 'blue',
    bucket: 'gold',
    inside: 'red',
    base: (img) => recolourTo(img, 'blue', (s) => ['gold', s === 1 ? 1 : 2], (_x, y) => y === 42 || y === 46, [1, 2, 3]),
    armMarks: (img, deg) => recolourTo(img, 'blue', (s) => ['gold', s === 1 ? 1 : s], alongArm(deg, (t) => (t > 8 && t < 10) || (t > 17 && t < 19))),
  },
  {
    id: 'catapult-wreck',
    body: 'wood',
    frame: 'wood',
    wheels: 'stone',
    crank: 'stone',
    arm: 'wood',
    bucket: 'wood',
    inside: 'earth',
    rearWheel: 4.5,
    base: (img) => {
      // A pale plank nailed over a hole, and rope round the frame's legs.
      recolourTo(img, 'wood', (s) => ['earth', s === 1 ? 2 : 3], (x, y) => x >= 44 && x <= 52 && y >= 41 && y <= 44, [1, 2, 3]);
      for (const [x, y] of [
        [45, 42],
        [51, 42],
      ] as const)
        img.set(x, y, [27, 25, 46]);
      recolourTo(img, 'wood', (s) => ['gold', s === 1 ? 1 : 2], (x, y) => (y === 36 || y === 38) && x >= 28 && x <= 45, [1, 2, 3]);
    },
    armMarks: (img, deg) => recolourTo(img, 'wood', (s) => ['gold', s === 1 ? 1 : 2], alongArm(deg, (t) => (t > 11 && t < 12.2) || (t > 13.4 && t < 14.6) || (t > 15.8 && t < 17))),
  },
  { id: 'catapult-spoon', body: 'wood', frame: 'wood', wheels: 'stone', crank: 'gold', arm: 'steel', bucket: 'steel', inside: 'stone', spoon: true },
];

export const CATAPULT_IDS = SKINS.map((s) => s.id);

/** One full launcher sheet per skin, in the baked launcher's animation names. */
export function catapultSheets(): Record<string, FrameSet[]> {
  const out: Record<string, FrameSet[]> = {};
  for (const s of SKINS)
    out[s.id] = [
      { name: 'base', frames: [0, 1, 2, 3].map((c) => base(s, c)), holds: [6, 6, 6, 6] },
      { name: 'arm', frames: ARM_ANGLES.map((d) => arm(s, d)), holds: ARM_ANGLES.map(() => 6) },
      { name: 'front', frames: ARM_ANGLES.map((d) => front(s, d)), holds: ARM_ANGLES.map(() => 6) },
    ];
  return out;
}

export const CATAPULT_POINTS = { pivot: LAUNCHER_PIVOT, ground: LAUNCHER_GROUND, armAngles: ARM_ANGLES, cups: ARM_ANGLES.map(cupPoint) };
