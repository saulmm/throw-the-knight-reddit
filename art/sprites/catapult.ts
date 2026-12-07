import { SPRITES } from '../config';
import type { Img } from '../image';
import { render, type Part } from '../raster';
import { posePart } from '../rig';
import {
  capsule,
  circle,
  polygon,
  pose,
  roundBox,
  subtract,
  union,
  type Pt,
} from '../sdf';
import type { Anim } from '../sheet';

/** The axle, in cell pixels. The arm sprites share the frame's cell, so they line up at (0, 0). */
const PIVOT: Pt = [34, 23];
const GROUND = 54;
/** The whole engine is drawn at this scale about its ground point, so beams are thick enough to shade. */
const SCALE = 1.2;
/** Ground line in the cell. */
const CELL_GROUND = SPRITES.catapult.h - 2;
const PLACE = {
  ox: 34,
  oy: GROUND,
  x: 30,
  y: CELL_GROUND,
  sx: SCALE,
  sy: SCALE,
};
/** Arm length from the axle to the middle of the cup. */
const ARM = 26;

function wheel(cx: number, cy: number, z: number): Part[] {
  const spokes = [0, 60, 120].map((a) => {
    const r = (a * Math.PI) / 180 + 0.3;
    return capsule(
      cx - 4.6 * Math.cos(r),
      cy - 4.6 * Math.sin(r),
      cx + 4.6 * Math.cos(r),
      cy + 4.6 * Math.sin(r),
      0.6
    );
  });
  return [
    // Rim 1 px wider than tall, so wheels are not perfect circles.
    {
      name: 'rim',
      material: 'timber',
      z,
      bevel: 1.6,
      sdf: subtract(
        pose(circle(0, 0, 6.2), { x: cx, y: cy, sx: 1.04 }),
        circle(cx, cy, 4.4)
      ),
    },
    {
      name: 'spokes',
      material: 'timber',
      z: z - 0.1,
      bevel: 0.6,
      tone: -1,
      sdf: union(...spokes),
    },
    {
      name: 'hub',
      material: 'steel',
      z: z + 0.1,
      bevel: 1,
      specular: 0.5,
      sdf: circle(cx, cy, 1.5),
    },
  ];
}

/** The frame: sled beam, wheels, A-frame, brace, torsion skein, axle. */
function frameParts(): Part[] {
  return [
    {
      name: 'beam',
      material: 'timber',
      z: 1,
      bevel: 2,
      sdf: roundBox(34, 47.5, 27, 2.6, 1.2),
      // Authored grain: two wavy lines along the beam and a knot, not a repeating stripe.
      relief: (x, y) => {
        const line = (y0: number, ph: number): number =>
          Math.max(
            0,
            1 - Math.abs(y - y0 - 0.5 * Math.sin(x * 0.31 + ph)) / 0.32
          );
        const knot = Math.max(
          0,
          1 - Math.hypot((x - 27) / 1.6, y - 47.2) / 0.9
        );
        return (
          -0.4 *
          Math.max(
            line(46.4, 0),
            line(48.6, 2.1) * (x > 12 && x < 44 ? 1 : 0),
            knot
          )
        );
      },
    },
    {
      // Iron straps round the beam, with rivets.
      name: 'straps',
      material: 'steel',
      z: 1.3,
      bevel: 0.8,
      specular: 0.5,
      sdf: union(
        roundBox(20, 47.5, 1.0, 3.2, 0.4),
        roundBox(48, 47.5, 1.0, 3.2, 0.4)
      ),
    },
    {
      name: 'rivets',
      material: 'steel',
      z: 1.4,
      flat: true,
      tone: 5,
      outline: 'none',
      sdf: union(
        circle(20, 46.4, 0.5),
        circle(20, 48.6, 0.5),
        circle(48, 46.4, 0.5),
        circle(48, 48.6, 0.5),
        circle(8.4, 46.2, 0.5),
        circle(59.6, 46.2, 0.5)
      ),
    },
    {
      name: 'beam-end',
      material: 'steel',
      z: 1.2,
      bevel: 0.8,
      specular: 0.4,
      sdf: union(
        roundBox(8.4, 47.5, 1.2, 3, 0.5),
        roundBox(59.6, 47.5, 1.2, 3, 0.5)
      ),
    },
    ...wheel(15, 48.5, 3),
    ...wheel(53, 48.5, 3),
    {
      name: 'post-back',
      material: 'timber',
      z: 0.5,
      bevel: 1.4,
      tone: -1,
      sdf: polygon([
        [21, 46],
        [25, 46],
        [36, 22],
        [33, 21],
      ]),
    },
    {
      name: 'post-front',
      material: 'timber',
      z: 2,
      bevel: 1.4,
      sdf: polygon([
        [43, 46],
        [47, 46],
        [35.6, 21.4],
        [32.8, 22.4],
      ]),
    },
    {
      name: 'brace',
      material: 'timber',
      z: 2.2,
      bevel: 1,
      sdf: capsule(25.5, 36, 43.5, 36, 1.4),
    },
    {
      name: 'skein',
      material: 'earth',
      z: 2.4,
      bevel: 2,
      sdf: circle(PIVOT[0], PIVOT[1], 3.6),
      relief: (x, y) =>
        -0.35 * Math.max(0, 1 - Math.abs(((x - y + 40) % 2.2) - 1.1) / 0.45),
    },
    {
      // An iron plate where the posts meet the brace, riveted.
      name: 'joint',
      material: 'steel',
      z: 2.3,
      bevel: 0.8,
      specular: 0.5,
      sdf: union(
        roundBox(28.6, 36, 1.6, 1.8, 0.5),
        roundBox(40.4, 36, 1.6, 1.8, 0.5)
      ),
    },
    {
      name: 'joint-rivets',
      material: 'steel',
      z: 2.35,
      flat: true,
      tone: 5,
      outline: 'none',
      sdf: union(circle(28.6, 35.4, 0.5), circle(40.4, 35.4, 0.5)),
    },
    {
      name: 'axle',
      material: 'steel',
      z: 2.6,
      bevel: 1,
      specular: 0.7,
      sdf: circle(PIVOT[0], PIVOT[1], 1.6),
    },
  ];
}

/** The throwing arm at one launch angle: a tapered beam with a spoon cup and iron bands. */
function armParts(deg: number): Part[] {
  const a = (-deg * Math.PI) / 180;
  const tip: Pt = [PIVOT[0] + ARM * Math.cos(a), PIVOT[1] + ARM * Math.sin(a)];
  const tail: Pt = [PIVOT[0] - 8 * Math.cos(a), PIVOT[1] - 8 * Math.sin(a)];
  const rot = -deg;
  const local: Part[] = [
    {
      name: 'arm',
      material: 'timber',
      z: 4,
      bevel: 1.4,
      sdf: capsule(tail[0], tail[1], tip[0], tip[1], 2.0, 1.4),
      // Grain along the arm: one wavy line in the arm's own frame.
      relief: (x, y) => {
        const along =
          (x - PIVOT[0]) * Math.cos(a) + (y - PIVOT[1]) * Math.sin(a);
        const across =
          -(x - PIVOT[0]) * Math.sin(a) + (y - PIVOT[1]) * Math.cos(a);
        return (
          -0.4 *
          Math.max(
            0,
            1 - Math.abs(across + 0.5 - 0.4 * Math.sin(along * 0.4)) / 0.3
          ) *
          (along > -4 && along < 20 ? 1 : 0)
        );
      },
    },
    {
      // The cup opens upwards in the arm's frame: a bowl made of a disc minus its top.
      name: 'cup',
      material: 'timber',
      z: 4.5,
      bevel: 1.6,
      tone: -1,
      sdf: pose(subtract(circle(0, 0, 4.8), circle(0, -2.4, 3.4)), {
        x: tip[0],
        y: tip[1],
        rot,
      }),
    },
    {
      name: 'bands',
      material: 'steel',
      z: 4.6,
      bevel: 0.6,
      specular: 0.5,
      outline: 'none',
      sdf: union(
        pose(roundBox(0, 0, 0.6, 2.1, 0.3), {
          x: PIVOT[0] + 9 * Math.cos(a),
          y: PIVOT[1] + 9 * Math.sin(a),
          rot,
        }),
        pose(roundBox(0, 0, 0.6, 1.8, 0.3), {
          x: PIVOT[0] + 21 * Math.cos(a),
          y: PIVOT[1] + 21 * Math.sin(a),
          rot,
        })
      ),
    },
    {
      name: 'cap',
      material: 'steel',
      z: 4.7,
      bevel: 1,
      specular: 0.7,
      sdf: circle(PIVOT[0], PIVOT[1], 1.6),
    },
  ];
  return local.map((p) => posePart(p, PLACE));
}

/** Where the knight sits for an arm angle: the middle of the cup, in cell pixels. */
export function cupPoint(deg: number): Pt {
  const a = (-deg * Math.PI) / 180;
  const local: Pt = [
    PIVOT[0] + ARM * Math.cos(a) - 2 * Math.sin(-a),
    PIVOT[1] + ARM * Math.sin(a) - 2 * Math.cos(a),
  ];
  return [
    30 + (local[0] - 34) * SCALE,
    CELL_GROUND + (local[1] - GROUND) * SCALE,
  ];
}

export function armAngles(): number[] {
  const c = SPRITES.catapult;
  return Array.from(
    { length: c.armAngles },
    (_, i) =>
      c.armMinDeg + ((c.armMaxDeg - c.armMinDeg) * i) / (c.armAngles - 1)
  );
}

export function catapultAnims(): Anim[] {
  const { w, h } = SPRITES.catapult;
  const frame: Img = render(
    frameParts().map((p) => posePart(p, PLACE)),
    w,
    h
  );
  const arms = armAngles().map((deg) => render(armParts(deg), w, h));
  return [
    { name: 'frame', frames: [frame] },
    { name: 'arm', frames: arms },
  ];
}
