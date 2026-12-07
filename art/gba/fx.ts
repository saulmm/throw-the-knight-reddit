/**
 * Small effects: one sheet (fx) of short animations the game can spawn.
 * New in the second art pass; the game draws most of these with shapes in
 * code today (src/client/greybox/fx.ts), so these are ready to swap in.
 *
 * Design (research section 4): flat colour, round shapes, white first,
 * 3 to 8 frames. Smoke and dust have no outline; stars, gems, coins, and
 * flames keep a coloured dark outline.
 * - dust 12 x 8: a landing or skid puff that swells, splits, and fades.
 * - sparkle 7 x 7: dot, plus, cross, plus (research star and sparkle).
 * - star-burst 20 x 20: a star pick-up: a white pop, then five small gold
 *   stars fly out and shrink.
 * - gem-burst 20 x 20: a gem pick-up: a white pop, magenta shards, a ring
 *   of sparkles.
 * - speed 16 x 3: one speed line, long then short, white and pale sky.
 * - fever 24 x 24: flames on the knight (same box and centre as the knight
 *   sheet, drawn behind him).
 * - coin 7 x 8: a spinning gold coin, 4 frames.
 * - confetti 40 x 40: a burst of confetti that falls and flutters.
 * - firework-red, firework-blue, firework-gold 48 x 48: a rising spark, a
 *   round burst of trails, then falling glitter.
 * Read test at 1x: each is what its name says.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { Ramp } from './style';

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

const KEY: Readonly<Record<string, Tone>> = {
  W: ['ink', 2],
  C: ['ink', 3],
  y: ['gold', 3],
  o: ['gold', 2],
  O: ['gold', 0],
  p: ['purple', 3],
  P: ['purple', 2],
  b: ['sky', 3],
  B: ['sky', 2],
};

function dust(f: number): Img {
  const w = 12;
  const h = 8;
  const layers: Layer[] = [];
  const puff = (x: number, y: number, r: number, ramp: Ramp = 'smoke'): void => {
    layers.push(new Layer(`p${layers.length}`, w, h, ramp, 1 + layers.length * 0.01, 1, true).ellipse(x, y, r, r));
  };
  if (f === 0) puff(6, 5.5, 2.2);
  else if (f === 1) {
    puff(4.5, 5, 2.8);
    puff(7.5, 5.5, 2.4);
  } else if (f === 2) {
    puff(3.5, 4.5, 2.4);
    puff(8.5, 4.5, 2.4);
  } else {
    puff(2.5, 3.5, 1.4);
    puff(9.5, 3.5, 1.4);
  }
  return compose({ w, h, layers });
}

function sparkle(f: number): Img {
  const rows = [
    ['.......', '.......', '.......', '...W...', '.......', '.......', '.......'],
    ['.......', '.......', '...y...', '..yWy..', '...y...', '.......', '.......'],
    ['...W...', '...y...', '...y...', 'WyyWyyW', '...y...', '...y...', '...W...'],
    ['.......', '...y...', '...y...', '.yyWyy.', '...y...', '...y...', '.......'],
  ][f] ?? [];
  return compose({ w: 7, h: 7, layers: [], patches: [{ x: 0, y: 0, rows, key: KEY }] });
}

const STAR7 = ['...W...', '..WyW..', 'WWyyyWW', '.WyoyW.', '..yyy..', '.Wy.yW.', '.W...W.'];
const STAR5 = ['..W..', '.WyW.', 'WyoyW', '.y.y.', 'W...W'];
const STAR3 = ['.W.', 'WyW', '.W.'];

function starBurst(f: number): Img {
  const w = 20;
  const h = 20;
  const c = 10;
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  if (f === 0) layers.push(new Layer('pop', w, h, 'ink', 3, 0, true).ellipse(c, c, 4, 4));
  else {
    const d = [0, 4.5, 6.5, 8, 9][f] ?? 9;
    const shape = f <= 2 ? STAR7 : f === 3 ? STAR5 : STAR3;
    const half = Math.floor(shape.length / 2);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2 + f * 0.15;
      patches.push({ x: Math.round(c + Math.cos(a) * d) - half, y: Math.round(c + Math.sin(a) * d) - half, rows: shape, key: KEY });
    }
    if (f === 1) layers.push(new Layer('pop', w, h, 'ink', 1, 0, true).ellipse(c, c, 3, 3));
  }
  return compose({ w, h, layers, patches });
}

function gemBurst(f: number): Img {
  const w = 20;
  const h = 20;
  const c = 10;
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  if (f === 0) layers.push(new Layer('pop', w, h, 'ink', 3, 0, true).ellipse(c, c, 5, 5));
  else {
    const d = [0, 4, 6, 7.5, 8.5][f] ?? 8;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const x = Math.round(c + Math.cos(a) * d);
      const y = Math.round(c + Math.sin(a) * d);
      const shard = f <= 2 ? ['.p.', 'pWp', 'pPp', '.P.'] : ['p', 'P'];
      patches.push({ x: x - (f <= 2 ? 1 : 0), y: y - 1, rows: shard, key: KEY });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.round(c + Math.cos(a) * (d + 1.5));
      const y = Math.round(c + Math.sin(a) * (d + 1.5));
      patches.push({ x: x - 1, y: y - 1, rows: (f + i) % 2 === 0 ? ['.W.', 'WWW', '.W.'] : ['...', '.W.', '...'], key: KEY });
    }
  }
  return compose({ w, h, layers, patches });
}

function speed(f: number): Img {
  const rows = [['......bbbbbbbWWW', '..bbbbbbbbbbWWWW', '......bbbbbbbWWW'], ['........bbbbbWWW', '....bbbbbbbbWWWW', '........bbbbbWWW'], ['................', '.........bbbbWWW', '................']][f] ?? [];
  return compose({ w: 16, h: 3, layers: [], patches: [{ x: 0, y: 0, rows, key: KEY }] });
}

/** Fever flames round the knight's body, licking up and back. */
function fever(f: number): Img {
  const w = 24;
  const h = 24;
  const outer = new Layer('outer', w, h, 'fire', 1, 1);
  const inner = new Layer('inner', w, h, 'gold', 2, 1, true);
  // Tongues rise from round the body and stream up and back; each frame the tips trade places.
  const lick = [0, 1.5, 0.5, -1][f] ?? 0;
  const roots: [number, number, number, number, number][] = [
    // root x, root y, tip x, tip y, radius
    [8, 17, 1, 10, 2.4],
    [9, 12, 3, 2.5, 2.3],
    [13, 10, 11, 0.5, 2.1],
    [16, 12, 17, 4, 1.7],
    [6, 20, 0.5, 18, 1.6],
  ];
  roots.forEach(([x, y, tx, ty, r], i) => {
    const d = (i + f) % 2 === 0 ? lick : -lick;
    // A tapered tongue: fat at the root, thin and curled at the tip.
    const mx = x + (tx - x) * 0.55;
    const my = y + (ty - y) * 0.55;
    outer.capsule(x, y, mx, my, r).capsule(mx, my, tx + d * 0.5 - 1, ty + d, r * 0.45);
    if (i < 3) inner.capsule(x + 0.5, y + 0.5, tx + (x - tx) * 0.45 + d * 0.3, ty + (y - ty) * 0.45 + d * 0.5, r * 0.55);
  });
  outer.ellipse(12, 15, 6.5, 6);
  inner.ellipse(12, 15.5, 4, 4);
  const patches: Patch[] = [{ x: 3 + (f % 2), y: 1 + ((f + 1) % 3), rows: ['y'], key: KEY }, { x: 18 - (f % 2), y: 2 + (f % 3), rows: ['o'], key: KEY }];
  return compose({ w, h, layers: [outer, inner], patches });
}

function coin(f: number): Img {
  // Turning: full face, narrow, edge, narrow.
  const rows = [
    ['.OOOO.', 'OyyooO', 'OyoooO', 'OyoooO', 'OoooOO', 'OooooO', '.OOOO.'],
    ['..OO..', '.OyoO.', '.OyoO.', '.OyoO.', '.OooO.', '.OooO.', '..OO..'],
    ['..OO..', '..OO..', '..Oy..', '..OO..', '..OO..', '..OO..', '..OO..'],
    ['..OO..', '.OoyO.', '.OoyO.', '.OooO.', '.OooO.', '.OooO.', '..OO..'],
  ][f] ?? [];
  return compose({ w: 6, h: 7, layers: [], patches: [{ x: 0, y: 0, rows, key: KEY }] });
}

/** Confetti: bits thrown up from the centre, then falling and turning. */
function confetti(f: number): Img {
  const w = 40;
  const h = 40;
  const ramps: Ramp[] = ['red', 'gold', 'blue', 'grass', 'purple'];
  const layers: Layer[] = [];
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + ((i - 6.5) / 14) * 2.4;
    const v = 2.6 + (i % 4) * 0.5;
    const t = f * 2;
    const x = 20 + Math.cos(a) * v * t + Math.sin(f + i) * 1.2;
    const y = 30 + Math.sin(a) * v * t + 0.32 * t * t;
    if (y > h - 2 || x < 1 || x > w - 2) continue;
    const l = new Layer(`c${i}`, w, h, ramps[i % ramps.length] ?? 'red', 1 + i * 0.01, 0, true);
    // Each bit flips between a flat and a tall rectangle: it turns as it falls.
    if ((i + f) % 2 === 0) l.roundRect(x - 1.5, y - 1, 3, 2, 0);
    else l.roundRect(x - 1, y - 1.5, 2, 3, 0);
    layers.push(l);
  }
  return compose({ w, h, layers });
}

/** A firework in one colour: a rising spark, a round burst of trails, then falling glitter. */
function firework(ramp: Ramp, f: number): Img {
  const w = 48;
  const h = 48;
  const c = 24;
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  const key: Readonly<Record<string, Tone>> = { W: ['ink', 2], a: [ramp, 3], b: [ramp, 2], c: [ramp, 1] };
  if (f <= 1) {
    const y = f === 0 ? 40 : 30;
    patches.push({ x: c, y, rows: ['W', 'a', 'b', 'c'].slice(0, 4), key });
    return compose({ w, h, layers, patches });
  }
  if (f === 2) {
    layers.push(new Layer('pop', w, h, 'ink', 2, 0, true).ellipse(c, c, 5, 5));
    return compose({ w, h, layers, patches });
  }
  const t = f - 2;
  const r = [0, 8, 13, 16, 18, 19][t] ?? 19;
  const fall = t > 2 ? (t - 2) * (t - 2) * 0.8 : 0;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r + fall;
    // A trail back towards the centre, bright at the head.
    const tail = t <= 2 ? 4 : t === 3 ? 3 : 1;
    for (let j = 0; j < tail; j++) {
      const px = Math.round(x - Math.cos(a) * j * 1.5);
      const py = Math.round(y - Math.sin(a) * j * 1.5 - (t > 2 ? j * 0.6 : 0));
      const ch = j === 0 ? (t >= 5 && i % 2 === 1 ? 'b' : 'W') : j === 1 ? 'a' : j === 2 ? 'b' : 'c';
      if (px >= 0 && py >= 0 && px < w && py < h) patches.push({ x: px, y: py, rows: [ch], key });
    }
    if (t >= 4 && (i + t) % 3 === 0) patches.push({ x: Math.round(x) - 1, y: Math.round(y) + 2, rows: ['.a.', 'aWa', '.a.'], key });
  }
  return compose({ w, h, layers, patches });
}

export function fxAnims(): FrameSet[] {
  const n = (k: number): number[] => Array.from({ length: k }, (_, i) => i);
  return [
    { name: 'dust', frames: n(4).map(dust), holds: [3, 4, 4, 5] },
    { name: 'sparkle', frames: n(4).map(sparkle), holds: [3, 3, 3, 3] },
    { name: 'star-burst', frames: n(5).map(starBurst), holds: [2, 3, 3, 4, 4] },
    { name: 'gem-burst', frames: n(5).map(gemBurst), holds: [2, 3, 3, 4, 4] },
    { name: 'speed', frames: n(3).map(speed), holds: [2, 2, 2] },
    { name: 'fever', frames: n(4).map(fever), holds: [4, 4, 4, 4] },
    { name: 'coin', frames: n(4).map(coin), holds: [4, 3, 3, 3] },
    { name: 'confetti', frames: n(8).map(confetti), holds: [3, 3, 4, 4, 5, 5, 6, 6] },
    ...(['red', 'blue', 'gold'] as const).map((r) => ({ name: `firework-${r}`, frames: n(8).map((f) => firework(r, f)), holds: [5, 5, 2, 3, 4, 5, 6, 8] })),
  ];
}
