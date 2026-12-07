import { SPRITES, TIMING } from '../config';
import type { Img } from '../image';
import { render, type Overlay, type Part } from '../raster';
import { capsule, ellipse, roundBox, smoothUnion, tube, type Pt } from '../sdf';
import type { Anim } from '../sheet';

/** The ink pot, about 12 x 14 px, standing on the ground line of its cell. */
function potParts(fuse: boolean, wobble: number): Part[] {
  const parts: Part[] = [
    {
      // Belly and neck in one blue glazed body; the belly is 1 px lower on the right, so it is not symmetric.
      name: 'body',
      material: 'blue',
      z: 1,
      bevel: 3.2,
      specular: 0.45,
      bias: -0.22,
      // Squat: an ink pot sits low and wide, unlike a potion bottle.
      sdf: smoothUnion(
        1.8,
        ellipse(8 + wobble, 19.2, 6.4, 4.4),
        roundBox(8 + wobble * 0.5, 14.6, 3.4, 1.6, 1)
      ),
    },
    {
      name: 'lip',
      material: 'blue',
      z: 2,
      bevel: 1,
      bias: -0.1,
      sdf: roundBox(8, 13.0, 4.0, 1.1, 0.8),
    },
    // A cork in the mouth; the lit pot's fuse comes out of it.
    {
      name: 'cork',
      material: 'timber',
      z: 3,
      bevel: 1,
      bias: 0.3,
      sdf: roundBox(8, 11.4, 2.4, 1.7, 0.8),
    },
    {
      name: 'drip',
      material: 'ink',
      z: 2.6,
      flat: true,
      tone: 1,
      outline: 'none',
      sdf: capsule(10.6, 14.2, 10.8, 16.6, 0.55),
    },
  ];
  if (fuse) {
    const cord: Pt[] = [
      [8.4, 10.6],
      [9.6, 8.4],
      [9.0, 6.4],
      [10.2, 4.6],
    ];
    parts.push({
      name: 'fuse',
      material: 'earth',
      z: 4,
      bevel: 0.6,
      tone: 1,
      sdf: tube(cord, 0.75, 0.6),
    });
  }
  return parts;
}

/** Hand-typed sparks at the fuse tip: four frames of a crackling flame. */
const SPARKS: readonly (readonly string[])[] = [
  ['.y..', 'yWy.', '.o..'],
  ['..y.', '.yW.', 'yoo.'],
  ['y.y.', '.Wy.', '.o..'],
  ['.y.y', 'oWy.', '..o.'],
];
const SPARK_KEY = { W: ['fire', 6], y: ['fire', 5], o: ['fire', 3] } as const;

function frame(fuse: boolean, wobble: number, spark: number): Img {
  const { w, h } = SPRITES.pot;
  const overlays: Overlay[] = fuse
    ? [
        {
          x: 9,
          y: 3,
          rows: SPARKS[spark % SPARKS.length] ?? [],
          key: SPARK_KEY,
        },
      ]
    : [];
  // A clear specular highlight on the glaze, hand-placed: a 2 px streak and a dot.
  const glint: Overlay = {
    x: 4,
    y: 16,
    rows: ['w.', 'w.', '.W'],
    key: { w: ['blue', 5], W: ['stone', 4] },
  };
  return render(potParts(fuse, wobble), w, h, [glint, ...overlays]);
}

export function potAnims(): Anim[] {
  const n = SPRITES.pot.frames;
  return [
    {
      name: 'idle',
      frames: Array.from({ length: n.idle }, (_, i) =>
        frame(false, i === 1 ? 0.4 : 0, 0)
      ),
      holds: [TIMING.idleTicks * 2, TIMING.idleTicks],
    },
    {
      name: 'lit',
      frames: Array.from({ length: n.lit }, (_, i) =>
        frame(true, i % 2 === 0 ? 0 : 0.3, i)
      ),
      holds: [3, 3, 2, 4],
    },
  ];
}
