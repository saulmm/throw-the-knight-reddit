/**
 * The knight's skeleton for the cosmetic layers.
 *
 * Every layer sprite (cape, body, helmet, plume, hands) is drawn in the
 * same padded frame box, from the same pose table as the baked knight in
 * art/gba/knight.ts. The poses here are a copy of that table: if a pose
 * changes there, change it here too (the build compares the default
 * loadout with the baked knight-balanced sheet and prints the difference).
 *
 * Box: the knight's 24 x 24 frame sits at (PAD, PAD_TOP) inside a
 * BOX_W x BOX_H frame, so tall hats, plumes, and long capes have room in every roll.
 */
import { KNIGHT_CENTRE } from '../gba/knight';
import type { Tone } from '../gba/draw';

/** Margin left and right of the knight's 24 px frame. */
export const PAD = 12;
/** Margin above it: hats and plumes need more room up than down. */
export const PAD_TOP = 12;
export const BOX_W = 24 + PAD * 2;
export const BOX_H = 24 + PAD_TOP + PAD;
/** The body centre in the padded box: the point the game puts on the simulated flier position. */
export const CENTRE: readonly [number, number] = [KNIGHT_CENTRE[0] + PAD, KNIGHT_CENTRE[1] + PAD_TOP];

export type Eyes = 'open' | 'blink' | 'wide' | 'dizzy' | 'happy';

/** A copy of the Pose type in art/gba/knight.ts. */
export type Pose = {
  tilt?: number;
  squash?: number;
  dy?: number;
  cape?: 'hang' | 'flow' | 'flap';
  plume?: readonly [number, number];
  eyes?: Eyes;
  roll?: number;
  wave?: boolean;
  boots?: boolean;
  stars?: number;
  sit?: boolean;
};

export type AnimSpec = { name: string; poses: Pose[]; holds: number[] };

/** The knight's animations, pose for pose as in knightAnims() of art/gba/knight.ts. */
export const ANIMS: readonly AnimSpec[] = [
  {
    name: 'loaded',
    poses: [{ sit: true, cape: 'hang' }, { sit: true, dy: 1, squash: 0.15, plume: [0, 1] }, { sit: true, dy: 1, squash: 0.15, eyes: 'blink' }, { sit: true, wave: true, plume: [0, -1] }],
    holds: [20, 8, 6, 14],
  },
  { name: 'launch', poses: [{ squash: -0.35, boots: false, cape: 'flow', eyes: 'wide', plume: [-1, 2] }], holds: [6] },
  { name: 'fly', poses: [-40, -20, 0, 20, 40].map((t) => ({ tilt: t, boots: false, cape: 'flow', plume: [-1, 0], eyes: 'wide' })), holds: [6, 6, 6, 6, 6] },
  {
    name: 'flap',
    poses: [
      { boots: false, cape: 'flap', plume: [-1, 1] },
      { boots: false, cape: 'flap', dy: -1, plume: [-1, 2] },
      { boots: false, cape: 'flow', plume: [-1, 0] },
    ],
    holds: [3, 5, 4],
  },
  {
    name: 'boost',
    poses: [
      { squash: -0.35, boots: false, cape: 'flow', eyes: 'wide', plume: [-2, 1] },
      { squash: -0.15, boots: false, cape: 'flow', eyes: 'wide', plume: [-2, 0] },
    ],
    holds: [4, 6],
  },
  {
    name: 'bonk',
    poses: [
      { squash: 0.5, eyes: 'dizzy', plume: [0, 1] },
      { roll: -45, eyes: 'dizzy', cape: 'flow' },
      { roll: -90, eyes: 'dizzy', cape: 'flow' },
      { roll: -150, eyes: 'dizzy', cape: 'flow' },
    ],
    holds: [3, 4, 4, 5],
  },
  { name: 'dizzy', poses: [0, 1, 2, 3].map((i) => ({ sit: true, eyes: 'dizzy', stars: 3, tilt: [-6, 0, 6, 0][i] ?? 0, plume: [i % 2 === 0 ? 1 : -1, 0] })), holds: [8, 8, 8, 8] },
  { name: 'land-face', poses: [{ roll: -120, eyes: 'dizzy', cape: 'flap', squash: 0.1 }, { roll: -115, eyes: 'dizzy', cape: 'flow', squash: 0.15 }], holds: [24, 24] },
  { name: 'land-belly', poses: [{ roll: -88, eyes: 'blink', cape: 'flow', squash: 0.35 }, { roll: -88, eyes: 'dizzy', cape: 'flow', squash: 0.3 }], holds: [30, 30] },
  { name: 'land-back', poses: [{ roll: 95, eyes: 'dizzy', cape: 'hang', stars: 3 }, { roll: 92, eyes: 'dizzy', cape: 'hang', stars: 3 }], holds: [16, 16] },
  {
    name: 'ride',
    poses: [
      { sit: true, tilt: 8, cape: 'flow', eyes: 'wide', plume: [-2, 0] },
      { sit: true, tilt: 8, cape: 'flap', eyes: 'wide', plume: [-2, 1], dy: -1 },
      { sit: true, tilt: 8, cape: 'flow', eyes: 'wide', plume: [-1, -1] },
    ],
    holds: [4, 4, 4],
  },
  { name: 'clamp', poses: [{ sit: true, squash: 0.5, cape: 'flap', eyes: 'wide', plume: [0, 2] }], holds: [10] },
  { name: 'squish', poses: [{ squash: 0.6, eyes: 'blink', cape: 'hang', plume: [0, 2] }, { squash: -0.45, eyes: 'wide', boots: false, cape: 'flap', plume: [0, 3] }], holds: [5, 8] },
  {
    name: 'cheer',
    poses: [
      { dy: -2, eyes: 'happy', squash: -0.2, wave: true, plume: [0, -1] },
      { dy: 0, eyes: 'happy', squash: 0.15, wave: true, plume: [0, 1] },
    ],
    holds: [8, 8],
  },
];

/** One frame of one animation, with its index in the flat frame list. */
export type FrameRef = { anim: string; i: number; key: string; pose: Pose; n: number };

export const FRAMES: readonly FrameRef[] = ANIMS.flatMap((a) => a.poses.map((pose, i) => ({ anim: a.name, i, key: `${a.name}-${i}`, pose }))).map((f, n) => ({ ...f, n }));

export const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  y: ['gold', 3],
  s: ['steel', 3],
};

/** The eye pixels inside the visor, by mood (a copy of art/gba/knight.ts). */
export const EYE_ROWS: Record<Eyes, readonly string[]> = {
  open: ['W.W', 'W.W'],
  wide: ['W.W', 'W.W', 'W.W'],
  blink: ['...', 'W.W'],
  happy: ['W.W', '...'],
  dizzy: ['y.y', '...'],
};

/**
 * The pose turned into numbers every layer needs. Coordinates passed to R()
 * are in the knight's own 24 x 24 frame; R() returns box coordinates, turned
 * about the body centre by the lean (or the roll for body parts).
 */
export class Rig {
  readonly tilt: number;
  readonly roll: number;
  readonly sq: number;
  readonly dy: number;
  readonly eyes: Eyes;

  /** `n` is the frame's index in FRAMES: small animations (a propeller, a flame) step with it. */
  constructor(
    readonly pose: Pose,
    readonly n = 0,
  ) {
    this.roll = pose.roll ?? 0;
    this.tilt = (pose.tilt ?? 0) + this.roll;
    this.sq = pose.squash ?? 0;
    this.dy = pose.dy ?? 0;
    this.eyes = pose.eyes ?? 'open';
  }

  /** A knight-frame point turned by `deg` (the lean by default) and moved into the box. */
  R(x: number, y: number, deg = this.tilt): [number, number] {
    const [cx, cy] = KNIGHT_CENTRE;
    const a = (-deg * Math.PI) / 180;
    const dx = x - cx;
    const dy = y + this.dy - cy;
    return [cx + dx * Math.cos(a) - dy * Math.sin(a) + PAD, cy + dx * Math.sin(a) + dy * Math.cos(a) + PAD_TOP];
  }

  /** The same turn for an offset (a direction), without the move: for anchors and lag. */
  turn(dx: number, dy: number, deg = this.tilt): [number, number] {
    const a = (-deg * Math.PI) / 180;
    return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
  }

  /** The default helmet's centre, squash included. */
  head(): [number, number] {
    const [hx, hy] = this.R(12.5, 8.5);
    return [hx, hy + this.sq];
  }

  /** Top-left pixel of the eye block (the left eye), as the baked knight places it. */
  eyeAt(): [number, number] {
    const [vx, vy] = this.R(13.5, 9);
    return [Math.round(vx) - 1, Math.round(vy + this.sq) - 1];
  }

  /** The eye rows for this pose's mood. */
  eyeRows(): readonly string[] {
    return EYE_ROWS[this.eyes];
  }
}
