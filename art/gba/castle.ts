/**
 * The castle at the start: the throw's origin, directly behind the catapult.
 * Second art pass.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: the knights' own storybook castle, lived in and a bit battered.
 *   The exaggerated features: a short left tower that leans, with ivy and a
 *   crooked roof, and a tall right tower with the commander's balcony; a
 *   wall with a patched hole (planks nailed over it), a raised portcullis,
 *   and a long banner with the game's emblem (a gold bomb on blue).
 * - Stone in courses: block lines every 6 rows, staggered joints, a few lit
 *   and a few shadowed blocks. Arched windows, one lit warm.
 * - Three guards on the wall: they look towards the throw, cheer (jump,
 *   arms up, helmets bob), and duck behind the battlements.
 * - Box 128 x 120 (unchanged), ground at row 119.
 * - Colours: stone 4, red 4 (roofs), blue 4 and gold 3 (banners, emblem),
 *   wood 3 (gate, planks), iron 2 (portcullis), leaf 3 (ivy), steel 3
 *   (guards), ink 2.
 * - Read test at 1x: "a castle where the knights live".
 */
import { hex, type Img } from '../image';
import { applyPatch, compose, Layer, type Patch, type Tone } from './draw';
import { GBA } from './style';

export const CASTLE_W = 128;
export const CASTLE_H = 120;
export const CASTLE_GROUND = 119;

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  d: ['stone', 1],
  D: ['stone', 0],
  l: ['stone', 3],
  y: ['gold', 3],
  o: ['gold', 2],
  O: ['gold', 0],
  w: ['wood', 1],
  v: ['wood', 2],
  g: ['leaf', 2],
  G: ['leaf', 1],
  L: ['leaf', 3],
  i: ['iron', 0],
  I: ['iron', 2],
  s: ['steel', 3],
  b: ['blue', 2],
  B: ['bomb', 2],
  r: ['red', 2],
};

type Guards = 'idle' | 'look' | 'cheer-up' | 'cheer-down' | 'duck';

/** `wave` 0-3 moves the banners; `guards` sets the guards' pose; `blink` closes their eyes. */
export function castleFrame(wave: number, guards: Guards, blink = false): Img {
  const w = CASTLE_W;
  const h = CASTLE_H;
  const g = CASTLE_GROUND;
  const layers: Layer[] = [];
  const wall = new Layer('wall', w, h, 'stone', 2, 2);
  wall.roundRect(24, 62, 80, g - 62 + 1, 0);
  for (let x = 26; x < 102; x += 8) wall.roundRect(x, 56, 5, 7, 0);
  layers.push(wall);
  // The left tower is shorter and leans a little; the right one is tall and straight.
  const left = new Layer('left', w, h, 'stone', 3, 2);
  left.poly([
    [5, g + 1],
    [29, g + 1],
    [30, 40],
    [7, 38],
  ]);
  for (let k = 0; k < 4; k++) left.roundRect(7.5 + k * 6.2, 33 - k * 0.3, 4.5, 7, 0);
  const right = new Layer('right', w, h, 'stone', 3, 2);
  right.roundRect(98, 26, 26, g - 26 + 1, 3);
  for (let k = 0; k < 4; k++) right.roundRect(98 + k * 7, 20, 5, 7, 0);
  // The balcony on the right tower: a stone ledge on two brackets.
  right.roundRect(93, 60, 8, 3, 0).roundRect(94, 63, 2, 3, 0);
  layers.push(left, right);
  const roofs = new Layer('roofs', w, h, 'red', 4, 2);
  // The left roof is crooked: its tip leans back.
  roofs.poly([
    [3, 35],
    [33, 37],
    [14, 9],
    [12, 8],
  ]);
  roofs.poly([
    [95, 22],
    [127, 22],
    [111, 0],
  ]);
  layers.push(roofs);
  // The gate: a wooden frame with a dark passage and a portcullis raised halfway.
  const gate = new Layer('gate', w, h, 'wood', 5, 1);
  gate.roundRect(53, 85, 24, g - 85 + 1, 0).ellipse(65, 87, 12, 10);
  const dark = new Layer('dark', w, h, 'bomb', 6, 0, true);
  dark.roundRect(57, 92, 16, g - 92 + 1, 0).ellipse(65, 92, 8, 7);
  layers.push(gate, dark);
  // The patched hole: planks nailed over a gap in the wall.
  const planks = new Layer('planks', w, h, 'wood', 5.5, 1);
  planks.roundRect(33, 92, 12, 3, 0.5).roundRect(32, 96, 13, 3, 0.5).roundRect(34, 100, 11, 3, 0.5);
  layers.push(planks);
  // Ivy climbing the left tower.
  const ivy = new Layer('ivy', w, h, 'leaf', 5.2, 1);
  ivy.ellipse(9, 100, 4, 6).ellipse(12, 90, 3.5, 4.5).ellipse(8, 82, 3, 4).ellipse(13, 112, 5, 6).ellipse(26, 108, 3.5, 4);
  layers.push(ivy);
  // Banners: a long pennant on each tower and the emblem banner down the right tower.
  const sway = [0, 1, 2, 1][wave % 4] ?? 0;
  const flags = new Layer('flags', w, h, 'blue', 5, 1);
  flags.poly([
    [13, 10],
    [13, 3],
    [27 - sway * 0.5, 4 + sway],
    [23 - sway * 0.5, 7 + sway * 0.5],
  ]);
  const flags2 = new Layer('flags2', w, h, 'gold', 5, 1);
  flags2.poly([
    [111, 3],
    [111, -3],
    [125 - sway * 0.5, -2 + sway],
    [120 - sway * 0.5, 1 + sway * 0.5],
  ]);
  const banner = new Layer('banner', w, h, 'blue', 5.3, 1);
  const hem = [0, 1, 0, -1][wave % 4] ?? 0;
  banner.poly([
    [103, 32],
    [119, 32],
    [119 + hem, 54],
    [111 + hem, 50],
    [103 + hem, 54],
  ]);
  const poles = new Layer('poles', w, h, 'wood', 6, 0);
  poles.capsule(13, 10, 12.5, 3, 0.6).capsule(111, 3, 111, -2, 0.6);
  layers.push(flags, flags2, banner, poles);
  // Guards on the wall: little knights in helmets with tabards.
  const guardsL = new Layer('guards', w, h, 'steel', 7, 1);
  const arms = new Layer('arms', w, h, 'steel', 7.5, 1);
  const tabards = new Layer('tabards', w, h, 'red', 7.2, 0);
  const lift = guards === 'cheer-up' ? -2 : guards === 'duck' ? 5 : 0;
  const xs = [40, 64, 88];
  xs.forEach((gx, i) => {
    const gy = 52 + lift + (guards === 'cheer-up' && i === 1 ? -1 : 0);
    guardsL.ellipse(gx, gy, 3.2, 3.2).roundRect(gx - 3, gy + 2, 6, 4, 1);
    tabards.roundRect(gx - 2, gy + 3, 4, 3, 0);
    if (guards === 'cheer-up' || guards === 'cheer-down') {
      const up = guards === 'cheer-up' ? 0 : 2;
      arms.capsule(gx - 3, gy + 3, gx - 5, gy - 2 + up, 0.9).capsule(gx + 3, gy + 3, gx + 5, gy - 2 + up, 0.9);
    }
  });
  layers.push(guardsL, tabards, arms);
  // The battlements are in front of ducking guards: redraw the wall top over them.
  if (guards === 'duck') {
    const front = new Layer('merlons', w, h, 'stone', 8, 1);
    for (let x = 26; x < 102; x += 8) front.roundRect(x, 56, 5, 7, 0);
    front.roundRect(24, 62, 80, 3, 0);
    layers.push(front);
  }
  const patches: Patch[] = [];
  /** Course marks, clipped afterwards to the stone of the wall and towers. */
  const courses: Patch[] = [];
  // Stone courses: horizontal joints every 6 rows, staggered vertical joints, a few lit and dark blocks.
  for (let y = 68; y < g - 2; y += 6)
    for (let x = 26 + ((y / 6) % 2) * 5; x < 102; x += 10) {
      if (x > 50 && x < 80 && y > 82) continue;
      if (x > 30 && x < 46 && y > 89 && y < 104) continue;
      courses.push({ x, y, rows: ['dddddddd', 'd.......'], key: KEY });
    }
  for (const [x, y] of [
    [27, 69],
    [83, 75],
    [47, 111],
    [91, 99],
  ] as const)
    courses.push({ x, y, rows: ['lllllll'], key: KEY });
  for (const [x, y] of [
    [77, 81],
    [26, 87],
    [86, 111],
  ] as const)
    courses.push({ x, y, rows: ['DDDDDDD', 'ddddddd'], key: KEY });
  for (const [x0, y0, x1] of [
    [9, 46, 28],
    [100, 36, 122],
  ] as const)
    for (let y = y0; y < g - 2; y += 7)
      for (let x = x0 + (((y - y0) / 7) % 2) * 4; x < x1; x += 9) {
        if (x0 === 9 && y > 76) continue;
        courses.push({ x, y, rows: ['ddddddd', 'd......'], key: KEY });
      }
  // Arched windows; the commander's window on the right tower is lit.
  for (const [x, y, lit] of [
    [14, 52, false],
    [109, 64, true],
    [109, 88, false],
  ] as const)
    patches.push({ x, y, rows: lit ? ['.KK.', 'KyyK', 'KoyK', 'KooK', 'KKKK'] : ['.KK.', 'KKKK', 'KKKK', 'KKKK', 'DDDD'], key: KEY });
  // The portcullis: iron bars and two cross bars in the upper arch.
  patches.push({ x: 57, y: 86, rows: ['..i.i.i.i.i.i...', '.iiiiiiiiiiiii..', '.i.i.i.i.i.i.i..', '.i.i.i.i.i.i.i..', 'iiiiiiiiiiiiiiii', 'i.i.i.i.i.i.i.i.', 'I.I.I.I.I.I.I.I.'], key: KEY });
  // Nails on the planks.
  patches.push({ x: 34, y: 93, rows: ['s.........s'], key: KEY }, { x: 33, y: 97, rows: ['s..........s'], key: KEY });
  // The emblem on the banner: a gold bomb with a spark.
  patches.push({ x: 107 + Math.round(hem * 0.5), y: 37, rows: ['.....y.', '....K.y', '..KKK..', '.KoyoK.', '.KoooK.', '.KoooK.', '..KKK..'], key: KEY });
  // Ivy leaves and a lighter tip or two.
  patches.push({ x: 7, y: 79, rows: ['L.', '.g'], key: KEY }, { x: 15, y: 108, rows: ['.L', 'L.'], key: KEY });
  // Guards' faces: eyes in the visor, looking along the throw (right) or blinking.
  xs.forEach((gx) => {
    const gy = 52 + lift;
    if (guards === 'duck') {
      patches.push({ x: gx - 2, y: 56, rows: ['.s.', 'sss'], key: KEY });
      return;
    }
    const eyes = blink ? ['KKKK'] : guards === 'look' || guards.startsWith('cheer') ? ['KWKW'] : ['WKWK'];
    patches.push({ x: gx - 1, y: gy, rows: eyes, key: KEY });
    if (guards === 'cheer-up') patches.push({ x: gx, y: gy + 2, rows: ['KK'], key: KEY });
  });
  const img = compose({ w, h, layers, patches: [], shadow: { cx: 64, y: g, rx: 62 } });
  // The course marks go only on stone base pixels, so they never cross an outline, a window, or the ivy.
  const base = hex(GBA.stone[2]);
  const isBase = (x: number, y: number): boolean => {
    const i = (y * w + x) * 4;
    return img.data[i] === base[0] && img.data[i + 1] === base[1] && img.data[i + 2] === base[2] && (img.data[i + 3] ?? 0) > 0;
  };
  for (const c of courses) {
    const keep = c.rows.map((row, ry) => [...row].map((ch, rx) => (ch !== '.' && isBase(c.x + rx, c.y + ry) ? ch : '.')).join(''));
    applyPatch(img, { ...c, rows: keep });
  }
  for (const p of patches) applyPatch(img, p);
  return img;
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

export function castleAnims(): FrameSet[] {
  return [
    // Banners wave in four steps; the guards blink now and then.
    { name: 'idle', frames: [castleFrame(0, 'idle'), castleFrame(1, 'idle'), castleFrame(2, 'idle', true), castleFrame(3, 'idle')], holds: [14, 12, 6, 12] },
    // A long throw: the guards jump with their arms up, four beats.
    { name: 'cheer', frames: [castleFrame(0, 'cheer-up'), castleFrame(1, 'cheer-down'), castleFrame(2, 'cheer-up'), castleFrame(3, 'cheer-down')], holds: [7, 7, 7, 7] },
    // New: the guards turn to watch the knight fly.
    { name: 'look', frames: [castleFrame(0, 'look'), castleFrame(1, 'look'), castleFrame(2, 'look'), castleFrame(3, 'look')], holds: [12, 12, 12, 12] },
    // New: the guards duck behind the battlements (a blast near the castle, a knight flying back at them).
    { name: 'duck', frames: [castleFrame(0, 'cheer-down'), castleFrame(1, 'duck'), castleFrame(2, 'duck')], holds: [4, 14, 14] },
  ];
}
