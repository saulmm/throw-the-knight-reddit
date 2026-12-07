import { SPRITES, TIMING } from '../config';
import type { Img } from '../image';
import { render, type Overlay, type Part } from '../raster';
import { key, posePart } from '../rig';
import {
  bezier,
  capsule,
  circle,
  ellipse,
  polygon,
  pose,
  posePoint,
  roundBox,
  smoothUnion,
  tube,
  type Pose,
  type Pt,
} from '../sdf';
import type { Anim } from '../sheet';

type Face = 'calm' | 'blink' | 'effort' | 'shout';

/** Drawn torso shapes: each pose picks one, instead of rotating a single torso. */
type Torso = 'upright' | 'arched' | 'hunched';

type MonkPose = {
  torso: Torso;
  /** Mallet angle, degrees: 0 points right, -90 up, 180 back. */
  mallet: number;
  /** Where the hands grip the handle, in the 44 px rig's units. */
  grip: Pt;
  /** Elbows of the front and back arm: drawn per pose, so the arms change shape. */
  elbowFront: Pt;
  elbowBack: Pt;
  /** Head centre offset from the upright position, and breath stretch of the torso. */
  head: Pt;
  breath: number;
  /** Whole-body squash at impact, about the feet. */
  sx: number;
  sy: number;
  face: Face;
  smearFrom?: number;
};

const HIPS: Pt = [20, 33];
const GROUND = 50;

/**
 * The 56 px head, hand-typed: profile facing right, bald crown lit from the
 * upper left, tonsure ring at the back (h, H), brow (b), eye (e), a nose that
 * breaks the outline, mouth (m).
 */
const HEAD = [
  '....ooooooo.....',
  '..oo4444333oo...',
  '.o44444333333o..',
  '.ohH443333333o..',
  'ohhH433333333o..',
  'ohhhH333333b33o.',
  'ohhhH3133332e3o.',
  'ohhh31133332222o',
  'oh11333333222oo.',
  '.o1133332m22o...',
  '..o11122222o....',
  '...o111222o.....',
  '....oooooo......',
] as const;

function headRows(face: Face): string[] {
  const rows = HEAD.map((r) => r.split(''));
  const put = (x: number, y: number, c: string): void => {
    const row = rows[y];
    if (row !== undefined) row[x] = c;
  };
  if (face === 'blink') put(12, 6, 'm');
  if (face === 'effort') {
    put(11, 5, 'b');
    put(12, 5, 'b');
    put(12, 6, 'm');
    put(9, 9, 'e');
    put(10, 9, 'e');
  }
  if (face === 'shout') {
    put(9, 9, 'e');
    put(10, 9, 'e');
    put(9, 10, 'e');
  }
  return rows.map((r) => r.join(''));
}

const HEAD_KEY = {
  o: ['robe', 0],
  h: ['robe', 2],
  H: ['robe', 3],
  '1': ['skin', 1],
  '2': ['skin', 2],
  '3': ['skin', 3],
  '4': ['skin', 4],
  e: ['ink', 0],
  b: ['robe', 2],
  m: ['skin', 0],
} as const;

/** Torso shapes in the 44 px rig's units: upright, arched back for the wind-up, hunched over the blow. */
function torsoShape(t: Torso, breath: number): ReturnType<typeof ellipse> {
  const ry = 9 * breath;
  if (t === 'arched')
    return smoothUnion(
      2.4,
      pose(ellipse(18.6, 24.4, 6.4, ry), { ox: 20, oy: 33, rot: -14 }),
      ellipse(20, 30, 6.4, 3)
    );
  if (t === 'hunched')
    return smoothUnion(
      2.4,
      pose(ellipse(22, 25, 7.0, ry * 0.92), { ox: 20, oy: 33, rot: 16 }),
      ellipse(20.6, 30, 6.6, 3),
      circle(20.4, 20.4, 4.6)
    );
  return smoothUnion(2, ellipse(20, 24, 6.5, ry), ellipse(20, 30, 6.4, 3));
}

/** Neck position for each torso shape. */
function neckOf(t: Torso): Pt {
  return t === 'arched'
    ? [18.4, 15.8]
    : t === 'hunched'
      ? [24.4, 17.4]
      : [21.5, 15.5];
}

function monk(p: MonkPose): { parts: Part[]; headAt: Pt } {
  const neck = neckOf(p.torso);
  const shoulderF: Pt = [neck[0] - 0.5, neck[1] + 3];
  const shoulderB: Pt = [neck[0] - 2.5, neck[1] + 3.2];
  const m = (p.mallet * Math.PI) / 180;
  const dir: Pt = [Math.cos(m), Math.sin(m)];
  const hand1: Pt = [p.grip[0] - dir[0] * 1.5, p.grip[1] - dir[1] * 1.5];
  const hand2: Pt = [p.grip[0] + dir[0] * 2.5, p.grip[1] + dir[1] * 2.5];
  const butt: Pt = [p.grip[0] - dir[0] * 4, p.grip[1] - dir[1] * 4];
  const headEnd: Pt = [p.grip[0] + dir[0] * 14, p.grip[1] + dir[1] * 14];
  const lean = p.torso === 'arched' ? -5 : p.torso === 'hunched' ? 6 : 0;
  const skirt = polygon([
    ...bezier([14, 31], [13, 38], [10, 45], [9.5, 50]),
    [12, 50.6],
    [16, 49.8],
    [20, 50.6],
    [25, 49.8],
    [30.5, 50.4],
    ...bezier([30.5, 50], [30, 44], [28, 37], [26.5, 31]),
  ]);
  // Two fold clusters: long folds down the skirt, and a fan of shorter folds at the chest.
  const skirtFolds = (x: number): number =>
    -0.28 * Math.max(0, 1 - Math.abs(((x - 12.5) % 5.5) - 2.75) / 0.8);
  const chestFolds = (x: number, y: number): number =>
    y < 27 && y > 18
      ? -0.22 *
        Math.max(0, 1 - Math.abs(((x - y * 0.35 + 10) % 3.4) - 1.7) / 0.5)
      : 0;
  const parts: Part[] = [
    {
      name: 'foot-back',
      material: 'earth',
      z: 0,
      bevel: 1,
      tone: -1,
      sdf: ellipse(15.5, 50, 2.6, 1.3),
    },
    {
      name: 'foot-front',
      material: 'earth',
      z: 0.5,
      bevel: 1,
      sdf: ellipse(27.5, 50, 3.0, 1.3),
    },
    {
      name: 'skirt',
      material: 'robe',
      z: 1,
      bevel: 4,
      sdf: pose(skirt, { ox: HIPS[0], oy: GROUND, rot: lean }),
      relief: skirtFolds,
    },
    {
      name: 'torso',
      material: 'robe',
      z: 2,
      bevel: 4,
      bias: 0.04,
      sdf: torsoShape(p.torso, p.breath),
      relief: chestFolds,
    },
    {
      name: 'cowl',
      material: 'robe',
      z: 2.5,
      bevel: 2,
      tone: -1,
      sdf: ellipse(neck[0] - 5.6, neck[1] + 2, 4.0, 3.2),
    },
    // Rope belt with a knot and two frayed ends.
    {
      name: 'belt',
      material: 'earth',
      z: 3,
      bevel: 0.8,
      tone: 1,
      sdf: capsule(14, 31.2, 26.5, 30.6, 0.8),
    },
    {
      name: 'knot',
      material: 'earth',
      z: 3.1,
      bevel: 0.8,
      tone: 1,
      sdf: circle(24.4, 31, 1.3),
    },
    {
      name: 'cord',
      material: 'earth',
      z: 3.05,
      bevel: 0.6,
      tone: 1,
      sdf: smoothUnion(
        0.4,
        tube(
          [
            [24.2, 31.6],
            [24.9, 34.5],
            [24.4, 38.2],
          ],
          0.6,
          0.5
        ),
        tube(
          [
            [24.8, 31.6],
            [26.2, 34.4],
            [26.4, 37.0],
          ],
          0.55,
          0.45
        )
      ),
    },
    {
      name: 'arm-back',
      material: 'robe',
      z: 1.5,
      bevel: 1.6,
      tone: -1,
      sdf: smoothUnion(
        1,
        capsule(
          shoulderB[0],
          shoulderB[1],
          p.elbowBack[0],
          p.elbowBack[1],
          2.2
        ),
        capsule(p.elbowBack[0], p.elbowBack[1], hand2[0], hand2[1], 2.0, 2.4)
      ),
    },
    {
      name: 'hand-back',
      material: 'skin',
      z: 1.6,
      bevel: 1.2,
      tone: -1,
      sdf: circle(hand2[0], hand2[1], 1.6),
    },
    {
      name: 'handle',
      material: 'timber',
      z: 4,
      bevel: 0.8,
      sdf: capsule(butt[0], butt[1], headEnd[0], headEnd[1], 0.85),
    },
    {
      name: 'mallet-head',
      material: 'timber',
      z: 4.5,
      bevel: 2,
      sdf: pose(roundBox(0, 0, 3.2, 4.2, 1.2), {
        x: headEnd[0],
        y: headEnd[1],
        rot: p.mallet,
      }),
    },
    {
      name: 'mallet-band',
      material: 'steel',
      z: 4.6,
      bevel: 0.8,
      specular: 0.4,
      outline: 'none',
      sdf: pose(roundBox(0, 0, 0.7, 4.2, 0.4), {
        x: headEnd[0] + dir[0] * 1.6,
        y: headEnd[1] + dir[1] * 1.6,
        rot: p.mallet,
      }),
    },
    {
      name: 'arm-front',
      material: 'robe',
      z: 5,
      bevel: 1.8,
      sdf: smoothUnion(
        1,
        capsule(
          shoulderF[0],
          shoulderF[1],
          p.elbowFront[0],
          p.elbowFront[1],
          2.4
        ),
        capsule(p.elbowFront[0], p.elbowFront[1], hand1[0], hand1[1], 2.2, 2.8)
      ),
    },
    {
      name: 'hand-front',
      material: 'skin',
      z: 5.5,
      bevel: 1.2,
      sdf: circle(hand1[0], hand1[1], 1.7),
    },
    {
      name: 'neck',
      material: 'skin',
      z: 5.8,
      bevel: 1,
      tone: -1,
      sdf: capsule(
        neck[0],
        neck[1] + 1,
        neck[0] + p.head[0] + 0.6,
        neck[1] - 2 + p.head[1],
        2.2
      ),
    },
  ];
  if (p.smearFrom !== undefined) {
    // The smear: the mallet head stretched along its arc in the light timber tone, one frame only.
    const a0 = (p.smearFrom * Math.PI) / 180;
    const pts: Pt[] = [];
    for (let k = 0; k <= 6; k++) {
      const a = a0 + ((m - a0) * k) / 6;
      pts.push([p.grip[0] + Math.cos(a) * 14, p.grip[1] + Math.sin(a) * 14]);
    }
    const arc = pts
      .slice(1)
      .map((q, i) =>
        capsule(key(pts, i)[0], key(pts, i)[1], q[0], q[1], 1.2 + (2.4 * i) / 6)
      );
    parts.push({
      name: 'smear',
      material: 'timber',
      z: 3.9,
      flat: true,
      tone: 5,
      outline: 'none',
      sdf: smoothUnion(1, ...arc),
    });
  }
  return {
    parts,
    headAt: [neck[0] + 0.6 + p.head[0], neck[1] - 4.4 + p.head[1]],
  };
}

function frame(p: MonkPose): Img {
  const { w, h, scale, feetX } = SPRITES.monk;
  const { parts, headAt } = monk(p);
  // The 44 px rig is drawn at 56 px: posed larger about the feet, never scaled as pixels.
  const place: Pose = {
    ox: HIPS[0],
    oy: GROUND,
    x: feetX,
    y: h - 2,
    sx: p.sx * scale,
    sy: p.sy * scale,
  };
  const placed = parts.map((q) => posePart(q, place));
  const [hx, hy] = posePoint(headAt[0], headAt[1], place);
  const head: Overlay = {
    x: Math.round(hx) - 8,
    y: Math.round(hy) - 6,
    rows: headRows(p.face),
    key: HEAD_KEY,
  };
  return render(placed, w, h, [head]);
}

const REST: MonkPose = {
  torso: 'upright',
  mallet: -140,
  grip: [25, 23],
  elbowFront: [23.5, 25.5],
  elbowBack: [27, 21.5],
  head: [0, 0],
  breath: 1,
  sx: 1,
  sy: 1,
  face: 'calm',
};

export function monkAnims(): Anim[] {
  const n = SPRITES.monk.frames;
  const idle = Array.from({ length: n.idle }, (_, i) => {
    const ph = (i / n.idle) * 2 * Math.PI;
    return frame({
      ...REST,
      breath: 1 + 0.025 * (1 - Math.cos(ph)),
      mallet: -140 + 2 * Math.sin(ph),
      face: i === 4 ? 'blink' : 'calm',
    });
  });
  // Strike, pose to pose. Each key draws its own torso and elbows: the arms are redrawn, not rotated.
  const keys: MonkPose[] = [
    { ...REST },
    {
      ...REST,
      torso: 'arched',
      mallet: -168,
      grip: [15, 19],
      elbowFront: [21, 22],
      elbowBack: [18, 16],
      head: [-1, 0],
      face: 'effort',
    },
    {
      ...REST,
      torso: 'arched',
      mallet: -188,
      grip: [12.5, 16],
      elbowFront: [19, 19],
      elbowBack: [15, 13],
      head: [-1.5, 0],
      sy: 1.03,
      sx: 0.98,
      face: 'effort',
    },
    {
      ...REST,
      torso: 'upright',
      mallet: -112,
      grip: [24, 4.5],
      elbowFront: [26, 10],
      elbowBack: [23, 8.5],
      face: 'shout',
    },
    {
      ...REST,
      torso: 'hunched',
      mallet: -35,
      grip: [29, 21],
      elbowFront: [27, 22],
      elbowBack: [29.5, 18.5],
      head: [1, 1],
      face: 'shout',
      smearFrom: -110,
    },
    {
      ...REST,
      torso: 'hunched',
      mallet: 22,
      grip: [30, 27],
      elbowFront: [27, 25],
      elbowBack: [30, 23],
      head: [1.5, 2],
      sx: 1.05,
      sy: 0.95,
      face: 'effort',
    },
    {
      ...REST,
      torso: 'hunched',
      mallet: 34,
      grip: [30.5, 28.5],
      elbowFront: [27.4, 26],
      elbowBack: [30.5, 24.5],
      head: [2, 2.5],
      face: 'effort',
    },
    {
      ...REST,
      torso: 'hunched',
      mallet: 16,
      grip: [29.5, 26.5],
      elbowFront: [27, 24.5],
      elbowBack: [30, 23],
      head: [1, 1.5],
      face: 'calm',
    },
    {
      ...REST,
      torso: 'upright',
      mallet: -70,
      grip: [26.5, 21],
      elbowFront: [24.5, 25],
      elbowBack: [28, 20],
      face: 'calm',
    },
  ];
  return [
    {
      name: 'idle',
      frames: idle,
      holds: Array.from(
        { length: n.idle },
        (_, i) => TIMING.idleTicks + (i === 0 ? 4 : 0)
      ),
    },
    {
      name: 'strike',
      frames: keys.map(frame),
      holds: [6, 10, 7, 3, 2, 6, 4, 5, 8],
    },
  ];
}
