import { BACKGROUND, INTERNAL } from '../config';
import { Img } from '../image';
import { colour, type RGB } from '../palette';
import { render, type Part } from '../raster';
import {
  capsule,
  circle,
  ellipse,
  intersect,
  polygon,
  roundBox,
  union,
} from '../sdf';
import type { Anim } from '../sheet';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2 x 2 ordered dither: true where the lower band shows through. */
function dither(x: number, y: number, level: number): boolean {
  const m = [0, 2, 3, 1][(y % 2) * 2 + (x % 2)] ?? 0;
  return m < level * 4;
}

/** Sky: five bands from deep blue to pale at the horizon, two dither rows between bands. */
export function sky(): Img {
  const img = new Img(INTERNAL.w, INTERNAL.h);
  // The sky is at most half the frame: its bands end at the horizon near y = 150.
  const stops = [0, 34, 68, 102, 136];
  for (let y = 0; y < img.h; y++) {
    let band = 0;
    for (const [i, s] of stops.entries()) if (y >= s) band = i;
    const next = stops[band + 1];
    for (let x = 0; x < img.w; x++) {
      let tone = band;
      // Two rows before each band change, the lighter band dithers in at 25% then 50%.
      if (
        next !== undefined &&
        next - y <= 2 &&
        dither(x, y, next - y === 1 ? 0.5 : 0.25)
      )
        tone = band + 1;
      img.set(x, y, colour('sky', Math.min(4, tone)));
    }
  }
  return img;
}

/** Clouds: unions of hand-placed circles with a flat base, two tones, no outline. */
export function clouds(): Img {
  const w = BACKGROUND.widths.far;
  const img = new Img(w, 70);
  const clusters: [number, number, [number, number, number][]][] = [
    [
      40,
      30,
      [
        [0, 0, 9],
        [10, -5, 11],
        [22, -1, 8],
        [31, 2, 6],
      ],
    ],
    [
      170,
      46,
      [
        [0, 0, 6],
        [8, -4, 8],
        [17, 0, 6],
      ],
    ],
    [
      290,
      24,
      [
        [0, 0, 8],
        [11, -6, 12],
        [25, -3, 10],
        [36, 1, 7],
        [44, 2, 5],
      ],
    ],
    [
      110,
      12,
      [
        [0, 0, 5],
        [7, -3, 6],
        [14, 0, 4],
      ],
    ],
    [
      235,
      58,
      [
        [0, 0, 4],
        [6, -2, 5],
        [12, 0, 4],
      ],
    ],
    [
      345,
      50,
      [
        [0, 0, 6],
        [9, -4, 8],
        [18, -1, 6],
      ],
    ],
  ];
  for (const [cx, cy, circles] of clusters) {
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < w; x++) {
        if (y > cy + 2) continue;
        const inside = circles.some(
          ([dx, dy, r]) => Math.hypot(x - cx - dx, y - cy - dy) < r
        );
        if (!inside) continue;
        // Lower rows of each cloud take the shaded tone; the top stays pale.
        const shade =
          y > cy - 3 ||
          circles.every(
            ([dx, dy, r]) => Math.hypot(x - cx - dx + 2, y - cy - dy + 2) >= r
          );
        img.set(x, y, colour('sky', shade ? 3 : 4));
      }
    }
  }
  return img;
}

/** Far hills with quantised slopes (1:1, 2:1, 3:1, flat) and a castle built from typed modules. */
export function far(): Img {
  const w = BACKGROUND.widths.far;
  const h = 190;
  const img = new Img(w, h);
  const rnd = mulberry32(BACKGROUND.seed);
  // Walk the ridge: each step holds a slope for a few pixels, so lines are clean pixel ramps.
  const ridge: number[] = [];
  let y = 82;
  let x = 0;
  while (x < w) {
    const slopes: [number, number][] = [
      [0, 1],
      [1, 1],
      [1, 2],
      [1, 3],
      [-1, 1],
      [-1, 2],
      [-1, 3],
    ];
    const pick = slopes[Math.floor(rnd() * slopes.length)] ?? [0, 1];
    const run = 4 + Math.floor(rnd() * 14);
    for (let k = 0; k < run && x < w; k++, x++) {
      if (k % pick[1] === 0) y += pick[0];
      y = Math.max(62, Math.min(102, y));
      ridge.push(y);
    }
  }
  // The ridge must wrap: blend the last 30 px back to the start height.
  const start = ridge[0] ?? 82;
  for (let k = 0; k < 30; k++) {
    const i = w - 30 + k;
    ridge[i] = Math.round(
      (ridge[i] ?? start) * (1 - k / 30) + start * (k / 30)
    );
  }
  for (let xx = 0; xx < w; xx++) {
    const top = ridge[xx] ?? 70;
    for (let yy = top; yy < h; yy++)
      img.set(xx, yy, colour('hills', yy === top ? 3 : yy < top + 3 ? 2 : 1));
  }
  // Castle on the highest stretch: towers, curtain wall, merlons; one merlon broken, one tower leans 1 px, a flag.
  const castle = (cx: number, base: number): void => {
    const dark: RGB = colour('hills', 0);
    const lit: RGB = colour('hills', 1);
    const rect = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      c: RGB
    ): void => {
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) img.set(xx, yy, c);
    };
    // A mound under the castle, so it stands on a hill rather than floating on the ridge line.
    for (let xx = cx - 40; xx <= cx + 40; xx++) {
      const top = Math.round(base - 2 + ((xx - cx) / 40) ** 2 * 18);
      for (let yy = top; yy < h; yy++)
        img.set(xx, yy, colour('hills', yy === top ? 3 : yy < top + 3 ? 2 : 1));
    }
    rect(cx - 22, base - 16, cx + 22, base, dark);
    for (let m = cx - 22; m < cx + 22; m += 4)
      if (m !== cx + 6) rect(m, base - 19, m + 2, base - 16, dark);
    rect(cx + 6, base - 17, cx + 8, base - 16, dark);
    const tower = (tx: number, th: number, lean: number): void => {
      for (let yy = base - th; yy < base; yy++) {
        const shift = lean !== 0 && yy < base - th / 2 ? lean : 0;
        for (let xx = tx - 5; xx < tx + 5; xx++) img.set(xx + shift, yy, dark);
        img.set(tx - 5 + shift, yy, lit);
      }
      for (let m = tx - 5; m < tx + 5; m += 3)
        rect(m + lean, base - th - 3, m + 2 + lean, base - th, dark);
      rect(
        tx - 1 + lean,
        base - th + 6,
        tx + 1 + lean,
        base - th + 9,
        colour('sky', 2)
      );
    };
    tower(cx - 22, 30, 0);
    tower(cx + 22, 26, 1);
    tower(cx, 38, 0);
    rect(cx, base - 48, cx + 1, base - 38, dark);
    rect(cx + 1, base - 48, cx + 6, base - 45, colour('red', 3));
    rect(cx + 1, base - 45, cx + 4, base - 44, colour('red', 2));
  };
  let best = 0;
  for (let xx = 40; xx < w - 40; xx++)
    if ((ridge[xx] ?? 99) < (ridge[best] ?? 99)) best = xx;
  castle(best, (ridge[best] ?? 60) + 6);
  return img;
}

/** Hand-typed grass tufts, placed along the ground edge. */
const TUFTS: readonly (readonly string[])[] = [
  ['.g.', 'gGg'],
  ['g..g', '.gG.', 'gGGg'],
  ['..g..', '.gGg.', 'gG.Gg'],
  ['g.', 'Gg'],
  ['.g.g.', 'gGgGg'],
  ['..g', '.gG', 'gGG'],
];

/** Near ground: grass edge with tufts, dirt in two layers, lit stones. */
export function near(): Img {
  const w = BACKGROUND.widths.near;
  const h = INTERNAL.h - BACKGROUND.groundY + 6;
  const img = new Img(w, h);
  const rnd = mulberry32(BACKGROUND.seed + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = y < 3 ? 'green' : 'earth';
      const tone = y === 0 ? 3 : y < 3 ? 2 : y < 5 ? 1 : y < 16 ? 2 : 1;
      // Rough ground edge: the dirt line wobbles by a pixel with a slow pattern.
      const edge = y === 5 && (x * 7 + Math.floor(x / 5)) % 9 === 0;
      img.set(x, y, colour(t, edge ? 3 : tone));
    }
  }
  // Tufts by a simple blue-noise rule: at least 9 px apart, random offsets.
  let x = 3;
  while (x < w - 6) {
    const tuft = TUFTS[Math.floor(rnd() * TUFTS.length)] ?? [];
    tuft.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const c = row[rx];
        if (c === 'g')
          img.set(x + rx, ry - tuft.length + 1, colour('green', 3));
        if (c === 'G')
          img.set(x + rx, ry - tuft.length + 1, colour('green', 4));
      }
    });
    x += 9 + Math.floor(rnd() * 14);
  }
  // Stones: small lit ellipses rendered with the sprite pipeline, then stamped into the dirt.
  for (let k = 0; k < 7; k++) {
    const sw = 9 + Math.floor(rnd() * 6);
    const sh = 5 + Math.floor(rnd() * 3);
    const stone: Part[] = [
      {
        name: 'stone',
        material: 'stone',
        z: 1,
        bevel: 2,
        sdf: ellipse(sw / 2, sh / 2, sw / 2 - 0.6, sh / 2 - 0.6),
      },
    ];
    const img2 = render(stone, sw, sh);
    img.blit(
      img2,
      Math.floor(rnd() * (w - sw)),
      7 + Math.floor(rnd() * (h - sh - 8))
    );
  }
  return img;
}

/**
 * Mid layer: a siege camp on the meadow. Trees, striped tents, banners, and a
 * siege tower as the set piece. No outlines and one step darker, for depth.
 */
export function mid(): Img {
  const w = BACKGROUND.widths.mid;
  const h = 80;
  const gl = 44;
  const parts: Part[] = [];
  const add = (p: Omit<Part, 'outline' | 'bias'> & { bias?: number }): void => {
    parts.push({ ...p, outline: 'none', bias: (p.bias ?? 0) - 0.15 });
  };
  add({
    name: 'meadow',
    material: 'green',
    z: 0,
    bevel: 6,
    sdf: (x, y) => gl + 1.5 * Math.sin(x * 0.05) - y,
  });
  const tree = (x: number, s: number): void => {
    add({
      name: 'trunk',
      material: 'timber',
      z: 1,
      bevel: 1,
      sdf: capsule(x, gl, x, gl - 9 * s, 1.2 * s),
    });
    add({
      name: 'canopy',
      material: 'green',
      z: 2,
      bevel: 4 * s,
      sdf: union(
        circle(x, gl - 13 * s, 6 * s),
        circle(x - 4.5 * s, gl - 9.5 * s, 4.4 * s),
        circle(x + 4.6 * s, gl - 10 * s, 4.6 * s)
      ),
    });
  };
  for (const [x, s] of [
    [18, 1.1],
    [64, 0.9],
    [150, 1.2],
    [228, 0.85],
    [330, 1.05],
    [410, 0.95],
  ] as const)
    tree(x, s);
  const tent = (x: number, s: number): void => {
    const shape = polygon([
      [x - 9 * s, gl],
      [x, gl - 12 * s],
      [x + 9 * s, gl],
    ]);
    add({ name: 'tent', material: 'red', z: 3, bevel: 3, sdf: shape });
    // White stripes fanning from the top, clipped to the tent.
    const stripes = union(
      polygon([
        [x, gl - 12 * s],
        [x - 5 * s, gl],
        [x - 2.4 * s, gl],
      ]),
      polygon([
        [x, gl - 12 * s],
        [x + 2.4 * s, gl],
        [x + 5 * s, gl],
      ])
    );
    add({
      name: 'stripe',
      material: 'stone',
      z: 3.1,
      bevel: 2,
      sdf: intersect(stripes, shape),
    });
    add({
      name: 'door',
      material: 'robe',
      z: 3.2,
      flat: true,
      tone: 1,
      sdf: polygon([
        [x - 1.5 * s, gl],
        [x, gl - 5 * s],
        [x + 1.5 * s, gl],
      ]),
    });
    add({
      name: 'pole',
      material: 'timber',
      z: 3.3,
      bevel: 0.5,
      sdf: capsule(x, gl - 12 * s, x, gl - 15 * s, 0.5),
    });
    add({
      name: 'pennon',
      material: 'blue',
      z: 3.4,
      flat: true,
      tone: 3,
      sdf: polygon([
        [x, gl - 15.4 * s],
        [x + 4 * s, gl - 14.4 * s],
        [x, gl - 13.4 * s],
      ]),
    });
  };
  for (const [x, s] of [
    [96, 1],
    [118, 0.85],
    [272, 1.1],
  ] as const)
    tent(x, s);
  const banner = (x: number, colourName: 'red' | 'blue'): void => {
    add({
      name: 'bpole',
      material: 'timber',
      z: 4,
      bevel: 0.6,
      sdf: capsule(x, gl, x, gl - 24, 0.6),
    });
    add({
      name: 'flag',
      material: colourName,
      z: 4.1,
      bevel: 2,
      sdf: polygon([
        [x + 0.5, gl - 24],
        [x + 7, gl - 23],
        [x + 5, gl - 19],
        [x + 7, gl - 15],
        [x + 0.5, gl - 16],
      ]),
    });
  };
  banner(178, 'red');
  banner(300, 'blue');
  // The set piece: a siege tower with planks, a ladder, a crenellated top, and a flag.
  const tx = 360;
  add({
    name: 'tower',
    material: 'timber',
    z: 5,
    bevel: 3,
    sdf: roundBox(tx, gl - 22, 8, 22, 1),
    relief: (_x, y) =>
      -0.3 * Math.max(0, 1 - Math.abs(((y + 40) % 4) - 2) / 0.5),
  });
  add({
    name: 'top',
    material: 'timber',
    z: 5.1,
    bevel: 2,
    sdf: union(
      roundBox(tx, gl - 45, 10, 3, 0.5),
      roundBox(tx - 7, gl - 49, 2, 2, 0.4),
      roundBox(tx, gl - 49, 2, 2, 0.4),
      roundBox(tx + 7, gl - 49, 2, 2, 0.4)
    ),
  });
  add({
    name: 'ladder',
    material: 'timber',
    z: 5.2,
    bevel: 0.6,
    tone: 1,
    sdf: union(
      capsule(tx - 3, gl, tx - 3, gl - 40, 0.5),
      capsule(tx + 3, gl, tx + 3, gl - 40, 0.5),
      ...Array.from({ length: 8 }, (_, i) =>
        capsule(tx - 3, gl - 4 - i * 5, tx + 3, gl - 4 - i * 5, 0.4)
      )
    ),
  });
  add({
    name: 'wheel',
    material: 'timber',
    z: 5.3,
    bevel: 1,
    tone: -1,
    sdf: union(circle(tx - 6, gl - 1, 2.6), circle(tx + 6, gl - 1, 2.6)),
  });
  add({
    name: 'tflag',
    material: 'red',
    z: 5.4,
    bevel: 1,
    sdf: union(
      capsule(tx, gl - 51, tx, gl - 60, 0.5),
      polygon([
        [tx + 0.5, gl - 60],
        [tx + 7, gl - 58],
        [tx + 0.5, gl - 55],
      ])
    ),
  });
  return render(parts, w, h);
}

export function backgroundAnims(): Anim[] {
  return [
    { name: 'sky', frames: [sky()], effect: true },
    { name: 'clouds', frames: [clouds()], effect: true },
    { name: 'far', frames: [far()], effect: true },
    { name: 'mid', frames: [mid()], effect: true },
    { name: 'near', frames: [near()], effect: true },
  ];
}
