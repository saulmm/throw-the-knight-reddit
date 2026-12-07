import { SPRITES, TIMING } from '../config';
import type { Img } from '../image';
import { render, type Overlay, type Part } from '../raster';
import { chain, key, poseAll } from '../rig';
import {
  capsule,
  circle,
  ellipse,
  pose,
  posePoint,
  roundBox,
  tube,
  type Pose,
  type Pt,
} from '../sdf';
import type { Anim } from '../sheet';

/** Visor looks: the eye slit is the knight's only face at 20 px. */
type Visor = 'open' | 'squint' | 'shut' | 'dizzy';

type KnightPose = {
  /** 0 tucked inside the shell, 1 out to the shoulders. */
  out: number;
  /** Arm angle in degrees, 0 points right, negative up. */
  arm: number;
  /** Helm tilt in degrees about the neck. */
  tilt: number;
  /** Plume sway, in pixels at the tip. */
  plume: number;
  visor: Visor;
};

/**
 * Hand-typed visor grids, placed at the front of the helm after the render.
 * k: the dark slit; w: a glint of eye inside it.
 */
const VISORS: Record<Visor, readonly string[]> = {
  open: ['kkw', '.k.'],
  squint: ['kkk'],
  shut: ['kkk', '...', '.k.'],
  dizzy: ['k.k', '.k.'],
};
const VISOR_KEY = { k: ['ink', 0], w: ['steel', 5] } as const;

/**
 * The 32 px knight's visor: a wider slit with two eye pixels that carry the
 * emotion (W lit eye, o pupil look, - shut), and two breath holes below.
 */
const VISORS_BIG: Record<Visor, readonly string[]> = {
  open: ['kkkkkk', 'kWkkWk', '......', '.k..k.'],
  squint: ['kkkkkk', 'k-kk-k', '......', '.k..k.'],
  shut: ['kkkkkk', 'kkkkkk', '......', '.k..k.'],
  dizzy: ['kWkkok', 'kokkWk', '......', '.k..k.'],
};
const VISOR_BIG_KEY = {
  k: ['ink', 0],
  W: ['stone', 4],
  o: ['steel', 3],
  '-': ['steel', 2],
} as const;

export type KnightSize = 'small' | 'big';

/** Spiral grooves of the shell, as a height in local shell space. Off-centre, so the shell is not a perfect circle of rings. */
function whorls(x: number, y: number): number {
  const r = Math.hypot(x + 0.8, y + 0.3);
  if (r < 0.4) return 0;
  const turns =
    Math.log(r / 0.9) / 0.42 / (2 * Math.PI) -
    Math.atan2(y + 0.3, x + 0.8) / (2 * Math.PI);
  const f = turns - Math.floor(turns);
  const d = Math.min(f, 1 - f);
  return -0.6 * Math.max(0, 1 - d / 0.15);
}

/** Points along the shell's spiral: a logarithmic spiral from the centre out to the lip. */
function spiralPoints(): Pt[] {
  const out: Pt[] = [];
  for (let t = 0.6; t <= 2 * Math.PI * 2.05; t += 0.25) {
    const r = 1.1 * Math.exp(0.15 * t);
    out.push([-0.7 + r * Math.cos(t + 1.9), 0.2 + r * Math.sin(t + 1.9)]);
  }
  return out;
}
const SPIRAL = spiralPoints();

/** The knight and his shell in local space: shell centre at the origin. About 20 px across. */
function knight(p: KnightPose): { parts: Part[]; visor: Pt } {
  const lift = 2.6 * p.out;
  const neck: Pt = [5.8, -4.6 - lift];
  const head: Pose = { ox: neck[0], oy: neck[1], rot: p.tilt };
  const shoulder: Pt = [7.0, -3.8 - lift];
  const a = (p.arm * Math.PI) / 180;
  const hand: Pt = [
    shoulder[0] + 3.8 * Math.cos(a),
    shoulder[1] + 3.8 * Math.sin(a),
  ];
  const plume: Pt[] = [
    [neck[0] + 0.6, neck[1] - 6.8],
    [neck[0] - 1.6, neck[1] - 8.4 - p.plume * 0.3],
    [neck[0] - 4.0, neck[1] - 8.0 - p.plume * 0.6],
    [neck[0] - 5.4, neck[1] - 6.2 - p.plume],
  ];
  const parts: Part[] = [
    // The shell is wider than tall by 1 px, so it is not a perfect circle.
    {
      name: 'shell',
      material: 'shell',
      z: 1,
      bevel: 4.5,
      sdf: ellipse(0, 0, 7.6, 7.1),
      relief: whorls,
    },
    // The groove of the whorls, drawn as its own dark line so the spiral reads at 15 px.
    {
      name: 'groove',
      material: 'shell',
      z: 1.5,
      flat: true,
      tone: 1,
      outline: 'none',
      sdf: tube(SPIRAL, 0.55, 0.75),
    },
    {
      name: 'aperture',
      material: 'shell',
      z: 2,
      flat: true,
      tone: 0,
      outline: 'none',
      sdf: pose(ellipse(0, 0, 2.2, 3.4), { x: 5.4, y: -0.8, rot: -16 }),
    },
    // The tabard is 4 px of cloth: one flat tone keeps the knight within 20 colours.
    {
      name: 'tabard',
      material: 'blue',
      z: 3,
      flat: true,
      tone: 3,
      sdf: ellipse(5.6, -2.4 - lift, 2.4, 3.0),
    },
    {
      name: 'plume',
      material: 'red',
      z: 4,
      bevel: 1.6,
      bias: 0.3,
      sdf: pose(tube(plume, 1.6, 0.8), head),
    },
    {
      name: 'arm',
      material: 'steel',
      z: 5,
      bevel: 1,
      specular: 0.4,
      sdf: capsule(shoulder[0], shoulder[1], hand[0], hand[1], 1.25, 1.1),
    },
    {
      name: 'hand',
      material: 'steel',
      z: 5,
      bevel: 1.2,
      specular: 0.4,
      sdf: circle(hand[0], hand[1], 1.6),
    },
    {
      // A great helm: a rounded barrel, lit as a cylinder, with a flat top.
      name: 'helm',
      material: 'steel',
      z: 6,
      bevel: 2.4,
      specular: 0.7,
      bias: -0.04,
      sdf: pose(roundBox(neck[0] + 0.6, neck[1] - 3.4, 3.1, 3.6, 1.6), head),
    },
  ];
  const visor = posePoint(neck[0] + 1.6, neck[1] - 3.8, head);
  return { parts, visor };
}

type FrameSpec = KnightPose & { place: Pose; extra?: Overlay[] };

function frameOf(size: KnightSize, f: FrameSpec): Img {
  const big = size === 'big';
  const cell = big ? SPRITES.knightBig : SPRITES.knight;
  const k = big ? SPRITES.knightBig.scale : 1;
  const { w, h } = cell;
  // The big knight is the same rig posed larger before rendering, so the outline stays 1 px and detail grows.
  const [ox, oy] = big ? SPRITES.knightBig.offset : [0, 0];
  const place: Pose = {
    ...f.place,
    x: (f.place.x ?? 0) * k + ox,
    y: (f.place.y ?? 0) * k + oy,
    sx: (f.place.sx ?? 1) * k,
    sy: (f.place.sy ?? 1) * k,
  };
  const { parts, visor } = knight(f);
  const placed = poseAll(parts, place);
  const [vx, vy] = chain(place, {})(visor[0], visor[1]);
  const extra = (f.extra ?? []).map((o) => ({
    ...o,
    x: Math.round(o.x * k + ox),
    y: Math.round(o.y * k + oy),
  }));
  const showVisor = f.out > 0.25;
  const overlays: Overlay[] = showVisor
    ? [
        {
          x: Math.round(vx - (big ? 2 : 1)),
          y: Math.round(vy - (big ? 1 : 0.5)),
          rows: big ? VISORS_BIG[f.visor] : VISORS[f.visor],
          key: big ? VISOR_BIG_KEY : VISOR_KEY,
        },
      ]
    : [];
  return render(placed, w, h, [...overlays, ...extra]);
}

const STAR = {
  rows: ['.g.', 'gGg', '.g.'],
  key: { g: ['shell', 3], G: ['shell', 4] },
} as const;
const SPEED = (y: number, x: number, len: number): Overlay => ({
  x,
  y,
  rows: ['s'.repeat(len)],
  key: { s: ['steel', 4] },
});

export function knightAnims(size: KnightSize = 'small'): Anim[] {
  const cx = 14;
  const cy = 19;
  const n = SPRITES.knight.frames;
  const T = TIMING;

  // Breathing under a pixel: the sub-pixel bob changes colours at the edges more than positions.
  const idle = Array.from({ length: n.idle }, (_, i) => {
    const ph = (i / n.idle) * 2 * Math.PI;
    return frameOf(size, {
      out: 1,
      arm: -40 + 10 * Math.sin(ph),
      tilt: 3 * Math.sin(ph),
      plume: 0.8 * Math.sin(ph + 1),
      visor: i === 2 ? 'squint' : 'open',
      place: { x: cx, y: cy + key([0, -0.35, -0.6, -0.35], i) },
    });
  });

  // Tumble: the rig turns at full precision and is lit again each frame from the fixed light.
  // Frames 3 and 7 are smears: stretched along the flight, with speed lines in the light colour.
  const spin = Array.from({ length: n.spin }, (_, i) => {
    const smear = i === 3 || i === 7;
    return frameOf(size, {
      out: 0.45,
      arm: -100 + 60 * Math.sin((i / n.spin) * 4 * Math.PI),
      tilt: -8 + 10 * Math.cos((i / n.spin) * 4 * Math.PI),
      plume: 1.6 * Math.sin((i / n.spin) * 4 * Math.PI),
      visor: 'open',
      place: {
        x: 16,
        y: 16,
        rot: i * (360 / n.spin),
        sx: smear ? 1.18 : 1,
        sy: smear ? 0.86 : 1,
      },
      extra: smear ? [SPEED(12, 0, 4), SPEED(16, 1, 3), SPEED(20, 0, 4)] : [],
    });
  });

  const flapArm = [-100, -35, 40, -15];
  const flapS: readonly (readonly [number, number])[] = [
    [0.94, 1.06],
    [1.0, 1.0],
    [1.08, 0.92],
    [1.0, 1.0],
  ];
  const flap = Array.from({ length: n.flap }, (_, i) =>
    frameOf(size, {
      out: 1.2,
      arm: key(flapArm, i),
      tilt: key([-8, -2, 6, 0], i),
      plume: key([-1.4, 0, 1.8, 0.4], i),
      visor: 'open',
      place: {
        x: cx,
        y: cy,
        sx: key(flapS, i)[0],
        sy: key(flapS, i)[1],
        ox: 0,
        oy: 7,
      },
      extra: i === 2 ? [SPEED(29, 6, 3), SPEED(30, 11, 3)] : [],
    })
  );

  // Impact: flatten 3 px against the ground, rebound 2 px tall, settle. Area stays near constant.
  const squashS: readonly (readonly [number, number])[] = [
    [1.3, 0.72],
    [0.86, 1.16],
    [1.05, 0.96],
  ];
  const squash = squashS.map(([sx, sy], i) =>
    frameOf(size, {
      out: key([0, 0.4, 0.9], i),
      arm: key([50, -110, -50], i),
      tilt: 0,
      plume: key([2, -1.6, 0.4], i),
      visor: i === 0 ? 'shut' : 'open',
      place: { x: cx, y: 30, ox: 0, oy: 7, sx, sy },
    })
  );

  const dizzy = Array.from({ length: n.dizzy }, (_, i) => {
    const a = (i / n.dizzy) * 2 * Math.PI;
    const stars: Overlay[] = [0, 1, 2].map((k) => ({
      x: Math.round(20 + 6 * Math.cos(a + (k * 2 * Math.PI) / 3)) - 1,
      y: Math.round(4 + 1.6 * Math.sin(a + (k * 2 * Math.PI) / 3)) - 1,
      ...STAR,
    }));
    return frameOf(size, {
      out: 0.9,
      arm: 55 + 8 * Math.sin(a),
      tilt: 12 * Math.sin(a),
      plume: 1.6 + Math.sin(a),
      visor: 'dizzy',
      place: { x: cx, y: 22, rot: -10 },
      extra: stars,
    });
  });

  return [
    {
      name: 'idle',
      frames: idle,
      holds: [T.idleTicks + 4, T.idleTicks, T.idleTicks + 2, T.idleTicks],
    },
    { name: 'spin', frames: spin, holds: [4, 4, 4, 2, 4, 4, 4, 2] },
    { name: 'flap', frames: flap, holds: [4, 3, 5, 6] },
    { name: 'squash', frames: squash, holds: [4, 5, 8] },
    {
      name: 'dizzy',
      frames: dizzy,
      holds: [T.idleTicks, T.idleTicks, T.idleTicks, T.idleTicks],
    },
  ];
}
