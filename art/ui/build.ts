/**
 * The interface art: the result card, the per-throw ticket, the record
 * celebration, and the combo ladder. Palette and helpers come from
 * art/gba (read only). Run: npx tsx art/ui/build.ts
 *
 * Outputs in assets/sprites/gba/ui/:
 * - ui.png + ui.json: one sheet for the game canvas and the card's icons.
 * - frame-<zone>.png: a 9-slice card frame (8 px corners) per zone.
 * - button-main.png, button-alt.png: 9-slice buttons (5 px corners, 2 px lip).
 * - ticket.png: the 9-slice per-throw ticket (6 px corners, punched holes).
 * Review views go to docs/shots/ui/art-*.png.
 *
 * Design notes, one per piece (the pixel-drawing skill, part 1):
 * - crown: a fat three-point gold crown with a red and a blue jewel; it must
 *   read as "king" on the knight's 24 px head at 1x. 11 x 8.
 * - crown-big: the card's crown for all missions, 16 x 12, same design.
 * - ribbon-<look>-l/m/r: a banner ribbon in three slices; the ends fold back
 *   with a forked tail. 18 px tall; the middle stretches.
 * - conf-<colour>: one confetti flake that flips in 4 frames (wide, thin,
 *   edge, back), 6 x 5 box.
 * - shard: three pieces of a broken counter (cream with ink outline).
 * - zone-<i> and zone-<i>-off: 14 x 14 marks for the eight zones: tent, mill,
 *   house, tree, reeds, standing stone, wave, floating island, ringed planet,
 *   and the later biomes: a ruined tower on a dune, a spotted toadstool, a
 *   snowy pine. Off is the same shape in the stone ramp.
 * - flame: the streak flame, 10 x 14, 4 frames of flicker with holds.
 * - star, star-dim: the card's star, 9 x 9.
 * - tick, box: mission state, 9 x 9.
 * - mystery: tomorrow's empty framed slot with a "?", 18 x 18.
 * - peak: the highest point (a mountain with a flag), 11 x 10.
 * - bomb: the combo icon, a small round bomb with a lit fuse, 10 x 10.
 * - firework-<gold|red|blue>: a big burst, 64 x 64, 10 frames, trails that droop and fall.
 */
import { mkdirSync } from 'node:fs';
import { Img, hex } from '../image';
import { GBA, type Ramp } from '../gba/style';
import { compose, Layer, reviewSheet, type Patch, type Tone } from '../gba/draw';
import { writeGbaSheet, type FrameSet } from '../gba/sheet';

const DIR = 'assets/sprites/gba/ui';
const REVIEW = 'docs/shots/ui';

/** The theme ramp of each zone: header, border, and numerals of the card. */
/** UI ramp per biome, in the order of src/shared/sim/zones.ts BIOMES (the Beyond last). */
export const ZONE_RAMPS: readonly Ramp[] = ['red', 'gold', 'purple', 'leaf', 'sky', 'purple', 'blue', 'blue', 'purple', 'earth', 'skin', 'sky', 'fire', 'teal', 'coral', 'brass', 'red', 'lime'];

const tone = (r: Ramp, i: number): [number, number, number] => {
  const c = hex(GBA[r][i] ?? GBA[r][2]);
  return [c[0], c[1], c[2]];
};

// ---------------------------------------------------------------- crowns
function crown(big: boolean): Img {
  const w = big ? 16 : 11;
  const h = big ? 12 : 8;
  const body = new Layer('crown', w, h, 'gold', 1, 1);
  if (big) {
    body.poly([
      [1, 3],
      [5, 7],
      [8, 1],
      [11, 7],
      [15, 3],
      [14, 11],
      [2, 11],
    ]);
  } else {
    body.poly([
      [0.5, 1.5],
      [3.5, 4.5],
      [5.5, 0.2],
      [7.5, 4.5],
      [10.5, 1.5],
      [10, 7.6],
      [1, 7.6],
    ]);
  }
  const KEY: Record<string, Tone> = { r: ['red', 2], R: ['red', 3], b: ['blue', 2], w: ['ink', 2], y: ['gold', 3] };
  const patches: Patch[] = big
    ? [
        { x: 7, y: 7, rows: ['rR'], key: KEY },
        { x: 3, y: 8, rows: ['b'], key: KEY },
        { x: 12, y: 8, rows: ['b'], key: KEY },
        { x: 3, y: 3, rows: ['w'], key: KEY },
      ]
    : [
        { x: 5, y: 5, rows: ['r'], key: KEY },
        { x: 2, y: 5, rows: ['b'], key: KEY },
        { x: 8, y: 5, rows: ['b'], key: KEY },
      ];
  return compose({ w, h, layers: [body], patches });
}

// ---------------------------------------------------------------- ribbon
/** The ribbon looks: front ramp and the folded-back tail ramp. */
const RIBBONS: Record<string, { front: Ramp; back: Ramp }> = {
  gold: { front: 'gold', back: 'fire' },
  record: { front: 'purple', back: 'red' },
  fire: { front: 'fire', back: 'red' },
  blue: { front: 'blue', back: 'purple' },
};

function ribbonEnd(look: string): Img {
  const r = RIBBONS[look];
  if (r === undefined) throw new Error(look);
  const w = 14;
  const h = 18;
  // The tail sits low and behind, with a fork cut into its outer edge; the front band starts at x 8.
  const tail = new Layer('tail', w, h, r.back, 1, 1).poly([
    [0, 6],
    [9, 6],
    [9, 17],
    [0, 17],
    [3.5, 11.5],
  ]);
  const fold = new Layer('fold', w, h, r.back, 2, 0).poly([
    [6, 13],
    [10, 13],
    [10, 17],
  ]);
  const front = new Layer('front', w, h, r.front, 3, 1).roundRect(7, 1, 8, 13, 1);
  return compose({ w, h, layers: [tail, fold, front] });
}

function ribbonMid(look: string): Img {
  const r = RIBBONS[look];
  if (r === undefined) throw new Error(look);
  const img = new Img(4, 18);
  for (let x = 0; x < 4; x++) {
    img.set(x, 1, tone(r.front, 0));
    img.set(x, 2, tone(r.front, 3));
    img.set(x, 3, tone(r.front, 3));
    for (let y = 4; y < 12; y++) img.set(x, y, tone(r.front, 2));
    img.set(x, 12, tone(r.front, 1));
    img.set(x, 13, tone(r.front, 1));
    img.set(x, 14, tone(r.front, 0));
  }
  return img;
}

function mirror(img: Img): Img {
  const out = new Img(img.w, img.h);
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      if ((img.data[i + 3] ?? 0) === 0) continue;
      out.set(img.w - 1 - x, y, [img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0]);
    }
  return out;
}

// ---------------------------------------------------------------- confetti and shards
const CONFETTI: Record<string, Ramp> = { red: 'red', gold: 'gold', blue: 'blue', green: 'grass', pink: 'purple', sky: 'sky' };

function flake(r: Ramp, f: number): Img {
  // A paper flake 4 x 3 at its widest, turning over: wide, narrow, edge, and the darker back.
  const img = new Img(6, 5);
  const L = tone(r, 3);
  const B = tone(r, 2);
  const S = tone(r, 1);
  const rows = [
    ['......', '.LLBB.', '.LBBS.', '.BBSS.', '......'],
    ['......', '..LB..', '..BS..', '..BS..', '......'],
    ['......', '..L...', '..B...', '..S...', '......'],
    ['......', '.SSSB.', '.SSBB.', '.SBBB.', '......'],
  ][f] ?? [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && img.set(x, y, ch === 'L' ? L : ch === 'B' ? B : S)));
  return img;
}

function shard(f: number): Img {
  const KEY: Record<string, Tone> = { k: ['ink', 0], c: ['ink', 3], s: ['stone', 2] };
  const rows = [
    ['.kkk.', 'kccck', 'kcsk.', '.kk..'],
    ['kk...', 'kck..', 'kcck.', '.kssk', '..kk.'],
    ['.kk.', 'kcck', 'kssk', '.kk.'],
  ][f] ?? [];
  const w = rows[0]?.length ?? 1;
  return compose({ w, h: rows.length, layers: [], patches: [{ x: 0, y: 0, rows, key: KEY }] });
}

// ---------------------------------------------------------------- zone marks
function zoneMark(i: number, off: boolean): Img {
  const w = 14;
  const h = 14;
  const R = (r: Ramp): Ramp => (off ? 'stone' : r);
  const L: Layer[] = [];
  const P: Patch[] = [];
  const KEY: Record<string, Tone> = {
    k: [off ? 'stone' : 'ink', 0],
    w: [off ? 'stone' : 'ink', 3],
    y: [R('gold'), 2],
    Y: [R('gold'), 3],
    r: [R('red'), 2],
    b: [R('wood'), 1],
    B: [R('wood'), 2],
    g: [R('grass'), 2],
    G: [R('grass'), 3],
    s: [R('sky'), 3],
  };
  const ground = (ramp: Ramp): void => {
    L.push(new Layer('ground', w, h, R(ramp), 0, 1).roundRect(0, 10, 14, 4, 1.5));
  };
  switch (i) {
    case 0: {
      // A striped tent with a pennant.
      ground('grass');
      L.push(new Layer('tent', w, h, R('red'), 1, 1).poly([[7, 2], [13.5, 12], [0.5, 12]]));
      P.push({ x: 6, y: 8, rows: ['kk', 'kk', 'kk'], key: KEY });
      P.push({ x: 7, y: 0, rows: ['ry', 'k.'], key: KEY });
      break;
    }
    case 1: {
      // A windmill: a stone tower with four sails.
      ground('grass');
      L.push(new Layer('tower', w, h, R('earth'), 1, 1).poly([[5, 5], [9, 5], [10.5, 12], [3.5, 12]]));
      L.push(new Layer('sail1', w, h, R('wood'), 2, 0).capsule(3, 2, 11, 9, 0.9));
      L.push(new Layer('sail2', w, h, R('wood'), 2, 0).capsule(11, 2, 3, 9, 0.9));
      P.push({ x: 6, y: 9, rows: ['kk', 'kk'], key: KEY });
      P.push({ x: 6, y: 5, rows: ['YY'], key: KEY });
      break;
    }
    case 2: {
      // A cottage: a cream wall, a red roof, a lit window.
      ground('grass');
      L.push(new Layer('wall', w, h, R('smoke'), 1, 1).roundRect(2.5, 6, 9, 6, 0.5));
      L.push(new Layer('roof', w, h, R('red'), 2, 1).poly([[7, 1], [13.5, 7.5], [0.5, 7.5]]));
      P.push({ x: 4, y: 8, rows: ['yy', 'yy'], key: KEY });
      P.push({ x: 8, y: 9, rows: ['bb', 'bb', 'bb'], key: KEY });
      break;
    }
    case 3: {
      // A round old tree.
      ground('leaf');
      L.push(new Layer('trunk', w, h, R('wood'), 1, 1).roundRect(5.5, 7, 3, 6, 0.5));
      L.push(new Layer('crown', w, h, R('leaf'), 2, 1).ellipse(7, 5.5, 6, 5));
      P.push({ x: 4, y: 3, rows: ['G'], key: KEY });
      break;
    }
    case 4: {
      // Reeds in water.
      L.push(new Layer('water', w, h, R('sky'), 0, 1).roundRect(0, 10, 14, 4, 1.5));
      L.push(new Layer('reed1', w, h, R('grass'), 1, 0).capsule(4, 4, 4, 11, 0.8));
      L.push(new Layer('reed2', w, h, R('grass'), 1, 0).capsule(8, 2, 8, 11, 0.8));
      L.push(new Layer('reed3', w, h, R('grass'), 1, 0).capsule(11, 5, 11, 11, 0.8));
      L.push(new Layer('cat1', w, h, R('wood'), 2, 0).capsule(8, 2.5, 8, 5, 1.1));
      L.push(new Layer('cat2', w, h, R('wood'), 2, 0).capsule(4, 4.5, 4, 6.5, 1.1));
      break;
    }
    case 5: {
      // A standing stone on heather.
      ground('purple');
      L.push(new Layer('stone', w, h, R('stone'), 1, 1).roundRect(4, 1, 6, 11.5, 2.5));
      P.push({ x: 6, y: 4, rows: ['w'], key: KEY });
      break;
    }
    case 6: {
      // A curling wave.
      L.push(new Layer('sea', w, h, R('blue'), 0, 1).roundRect(0, 9, 14, 5, 1.5));
      const crest = new Layer('crest', w, h, R('blue'), 1, 1).ellipse(8, 7, 5.5, 5);
      crest.cut(new Layer('hollow', w, h, 'blue', 0).ellipse(10.5, 7.5, 2.6, 2.6));
      L.push(crest);
      P.push({ x: 4, y: 2, rows: ['ww.', '.ww'], key: KEY });
      break;
    }
    case 8: {
      // The Beyond: a ringed planet among stars.
      L.push(new Layer('planet', w, h, R('purple'), 1, 1).ellipse(7, 7.5, 4.5, 4.5));
      L.push(new Layer('ring', w, h, R('gold'), 2, 0).capsule(1, 9.5, 13, 5.5, 0.9));
      P.push({ x: 1, y: 1, rows: ['w....', '.....', '.....'], key: KEY });
      P.push({ x: 11, y: 1, rows: ['.Y.', 'YyY', '.Y.'], key: KEY });
      P.push({ x: 2, y: 12, rows: ['w'], key: KEY });
      break;
    }
    case 9: {
      // The Dune Sea: a broken sandstone tower on a dune.
      L.push(new Layer('dune', w, h, R('earth'), 0, 1).ellipse(7, 13.5, 8, 4));
      L.push(new Layer('tower', w, h, R('skin'), 1, 1).poly([[4, 12], [4.5, 3], [6.5, 1.5], [8, 3.5], [9.5, 2], [10, 12]]));
      P.push({ x: 6, y: 6, rows: ['kk', 'kk'], key: KEY });
      break;
    }
    case 10: {
      // The Mushroom Grove: a red toadstool with white spots on pink moss.
      ground('skin');
      L.push(new Layer('stem', w, h, R('smoke'), 1, 1).roundRect(5, 6, 4, 6.5, 1));
      L.push(new Layer('cap', w, h, R('red'), 2, 1).ellipse(7, 6.5, 6.5, 5).cut(new Layer('under', w, h, 'red', 0).roundRect(0, 7, 14, 7, 0)));
      P.push({ x: 4, y: 3, rows: ['w..w', '....', '.w..'], key: KEY });
      break;
    }
    case 11: {
      // The Frost Ridge: a pine under snow on a snowbank.
      L.push(new Layer('snow', w, h, R('smoke'), 0, 1).roundRect(0, 10, 14, 4, 1.5));
      L.push(new Layer('trunk', w, h, R('wood'), 1, 1).roundRect(6, 9, 2, 3, 0.3));
      L.push(new Layer('pine', w, h, R('leaf'), 2, 1).poly([[7, 0.5], [12.5, 10], [1.5, 10]]));
      P.push({ x: 5, y: 2, rows: ['.ww.', 'wwww'], key: KEY });
      P.push({ x: 4, y: 7, rows: ['ww.www'], key: KEY });
      break;
    }
    case 12: {
      // The Ember Foothills: a little volcano with a glowing crater and a lava trickle.
      ground('ash');
      L.push(new Layer('cone', w, h, R('basalt'), 1, 1).poly([[1, 12], [5.5, 3.5], [8.5, 3.5], [13, 12]]));
      P.push({ x: 5, y: 2, rows: ['.yy.', 'yYYy'], key: KEY });
      P.push({ x: 6, y: 4, rows: ['r.', '.r', 'r.', '.r'], key: KEY });
      break;
    }
    case 13: {
      // The Crystal Canyon: a tall teal crystal with a small magenta one beside it, on slate.
      ground('slate');
      L.push(new Layer('crystal', w, h, R('teal'), 1, 1).poly([[4, 12], [4, 5], [6.5, 1.5], [9, 5], [9, 12]]));
      L.push(new Layer('gem', w, h, R('gem'), 2, 1).poly([[9, 12], [9.5, 8], [11, 6], [12.5, 8], [13, 12]]));
      P.push({ x: 5, y: 4, rows: ['w', 'w', '.'], key: KEY });
      break;
    }
    case 14: {
      // The Sunken Reef (zones5a): a coral branch and a bubble on pale sand under the water.
      ground('stone');
      L.push(new Layer('coral', w, h, R('coral'), 1, 1).roundRect(5, 4, 3, 8, 1).roundRect(2, 6, 3, 2, 1).roundRect(2, 3, 2, 4, 1).roundRect(8, 7, 3, 2, 1).roundRect(9, 4, 2, 4, 1));
      P.push({ x: 10, y: 0, rows: ['.s.', 's.s', '.s.'], key: KEY });
      break;
    }
    case 15: {
      // The Clockwork Forge (zones5a): a brass cog on an iron plate.
      ground('plate');
      L.push(new Layer('cog', w, h, R('brass'), 1, 1).ellipse(7, 6.5, 4.5, 4.5).roundRect(6, 0.5, 2, 2, 0).roundRect(6, 10.5, 2, 1, 0).roundRect(1, 5.5, 2, 2, 0).roundRect(11, 5.5, 2, 2, 0));
      P.push({ x: 6, y: 5, rows: ['kk', 'kk'], key: KEY });
      break;
    }
    case 16: {
      // The Giant's Banquet: a silver goblet of red wine on a checked cloth.
      L.push(new Layer('cloth', w, h, R('red'), 0, 1).roundRect(0, 10, 14, 4, 1.5));
      L.push(new Layer('goblet', w, h, R('steel'), 1, 1).ellipse(7, 4, 4.5, 3.5).roundRect(6, 6, 2, 4, 0.3).roundRect(4, 9, 6, 1.6, 0.6));
      P.push({ x: 4, y: 2, rows: ['rrrrrr'], key: KEY });
      P.push({ x: 1, y: 11, rows: ['w.w.w.w.w.w.'], key: KEY });
      break;
    }
    case 17: {
      // The Vine Temple: a stepped golden temple under a hanging vine.
      ground('jungle');
      L.push(new Layer('temple', w, h, R('tstone'), 1, 1).roundRect(1.5, 9, 11, 3, 0.3).roundRect(3, 6, 8, 3.5, 0.3).roundRect(4.5, 3, 5, 3.5, 0.3));
      P.push({ x: 6, y: 9, rows: ['kk', 'kk', 'kk'], key: KEY });
      P.push({ x: 12, y: 0, rows: ['g', 'G', 'g', 'G'], key: KEY });
      break;
    }
    default: {
      // A floating island with a star over it.
      L.push(new Layer('rock', w, h, R('earth'), 1, 1).poly([[1, 8], [13, 8], [8, 13.5], [6, 13.5]]));
      L.push(new Layer('turf', w, h, R('grass'), 2, 1).roundRect(0.5, 6.5, 13, 3, 1));
      P.push({ x: 5, y: 0, rows: ['..Y..', '.YyY.', '..Y..'], key: KEY });
      break;
    }
  }
  return compose({ w, h, layers: L, patches: P });
}

// ---------------------------------------------------------------- small icons
function flame(f: number): Img {
  const w = 10;
  const h = 14;
  const sway = [0, 1, 0, -1][f] ?? 0;
  const tip = [0.5, 1.5, 0.8, 1.8][f] ?? 0.5;
  const outer = new Layer('outer', w, h, 'fire', 1, 1).poly([
    [5 + sway, tip],
    [8.5, 6],
    [9.5, 10],
    [7.5, 13.5],
    [2.5, 13.5],
    [0.5, 10],
    [2, 6],
    [3.5 + sway * 0.5, 5],
  ]);
  const inner = new Layer('inner', w, h, 'gold', 2, 0, true).ellipse(5 + sway * 0.5, 10.5, 2.4, 3 + (f % 2) * 0.5);
  const core = new Layer('core', w, h, 'fire', 3, 0, true).ellipse(5, 11.5, 1.2, 1.5);
  const img = compose({ w, h, layers: [outer, inner, core] });
  return img;
}

function star(dim: boolean): Img {
  const r: Ramp = dim ? 'stone' : 'gold';
  const KEY: Record<string, Tone> = { k: [r, 0], y: [r, 2], w: [r, 3], o: [r, 1] };
  const rows = ['....k....', '...kyk...', '...kwk...', 'kkkywykkk', 'kyywwyyok', '.kyyyyok.', '.kyyoyok.', 'kyok.koyk', 'kkk...kkk'];
  return compose({ w: 9, h: 9, layers: [], patches: [{ x: 0, y: 0, rows, key: KEY }] });
}

function tick(done: boolean): Img {
  const KEY: Record<string, Tone> = { k: ['ink', 0], c: ['ink', 3], g: ['grass', 2], G: ['grass', 3], d: ['grass', 0] };
  const rows = done
    ? ['kkkkkkk.d', 'kcccccdGd', 'kccccdGd.', 'kdcccdgd.', 'dGdcdGdk.', 'kdGdGdck.', 'kcdgdcck.', 'kccdccck.', 'kkkkkkkk.']
    : ['kkkkkkkk.', 'kcccccck.', 'kcccccck.', 'kcccccck.', 'kcccccck.', 'kcccccck.', 'kcccccck.', 'kcccccck.', 'kkkkkkkk.'];
  return compose({ w: 9, h: 9, layers: [], patches: [{ x: 0, y: 0, rows, key: KEY }] });
}

function mystery(): Img {
  const w = 18;
  const h = 18;
  const frame = new Layer('frame', w, h, 'stone', 1, 1).roundRect(0, 0, 18, 18, 3);
  const well = new Layer('well', w, h, 'ink', 2, 0, true).roundRect(2, 2, 14, 14, 2);
  const KEY: Record<string, Tone> = { q: ['gold', 2], Q: ['gold', 3], k: ['gold', 0], d: ['ink', 1] };
  const rows = ['.kkkk.', 'kQQqqk', 'kqk.kqk', '...kqk', '..kqk.', '..kqk.', '...k..', '..kqk.', '..kk..'].map((r) => r.padEnd(7, '.'));
  return compose({ w, h, layers: [frame, well], patches: [{ x: 6, y: 4, rows, key: KEY }] });
}

function peak(): Img {
  const w = 11;
  const h = 10;
  const hill = new Layer('hill', w, h, 'stone', 1, 1).poly([[5.5, 2], [11, 10], [0, 10]]);
  const KEY: Record<string, Tone> = { w: ['ink', 3], r: ['red', 2], k: ['ink', 0] };
  return compose({ w, h, layers: [hill], patches: [{ x: 5, y: 0, rows: ['krr', 'k..'], key: KEY }, { x: 4, y: 4, rows: ['ww'], key: KEY }] });
}

function bomb(): Img {
  const w = 10;
  const h = 10;
  const body = new Layer('body', w, h, 'bomb', 1, 1).ellipse(4.5, 6, 4, 4);
  const cap = new Layer('cap', w, h, 'steel', 2, 0).roundRect(5, 1.5, 3, 2.5, 0.5);
  const KEY: Record<string, Tone> = { y: ['fire', 2], w: ['fire', 3], s: ['steel', 3] };
  return compose({ w, h, layers: [body, cap], patches: [{ x: 7, y: 0, rows: ['yw', '.y'], key: KEY }, { x: 2, y: 4, rows: ['s'], key: KEY }] });
}

// ---------------------------------------------------------------- fireworks
/**
 * A big firework, 64 x 64, 10 frames: a rising spark (0-1), a white pop (2),
 * then 14 trails that fly out with bright heads (3-6), droop as they slow
 * (7-8), and break into falling glitter (9). Three looks by ramp.
 */
function firework(ramp: Ramp, f: number): Img {
  const S = 64;
  const c = 32;
  const img = new Img(S, S);
  const W = tone('ink', 2);
  const head = tone(ramp, 3);
  const body = tone(ramp, 2);
  const tail = tone(ramp, 1);
  // Trails are 2 px thick so they read at the world texel, with an outline added at the end.
  const fat = f >= 3 && f <= 7;
  const dot = (x: number, y: number, col: [number, number, number]): void => {
    img.set(Math.round(x), Math.round(y), col);
    if (fat) img.set(Math.round(x) + 1, Math.round(y), col);
  };
  const out = (): Img => {
    const edge = tone(ramp, 0);
    const marks: [number, number][] = [];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) if (!img.opaque(x, y) && (img.opaque(x + 1, y) || img.opaque(x - 1, y) || img.opaque(x, y + 1) || img.opaque(x, y - 1))) marks.push([x, y]);
    for (const [x, y] of marks) img.set(x, y, edge);
    return img;
  };
  if (f <= 1) {
    // The rising spark with a short trail below it.
    const y = 52 - f * 12;
    dot(c, y, W);
    dot(c, y + 1, head);
    dot(c, y + 2, body);
    dot(c, y + 4, tail);
    return out();
  }
  if (f === 2) {
    // The pop: a white plus with a ring of light.
    for (let i = -3; i <= 3; i++) {
      dot(c + i, c, W);
      dot(c, c + i, W);
    }
    for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) dot(c + dx, c + dy, head);
    return out();
  }
  const n = 14;
  // Radius of the head by frame, and the drop (px) that gravity adds.
  const R = [0, 0, 0, 9, 16, 21, 25, 27, 28, 28][f] ?? 28;
  const drop = [0, 0, 0, 0, 1, 2, 4, 7, 10, 14][f] ?? 14;
  const len = [0, 0, 0, 6, 9, 9, 8, 6, 4, 0][f] ?? 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.11;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    if (f === 9) {
      // Glitter: two loose sparks per trail, falling.
      if (i % 2 === 0) dot(c + ca * R, c + sa * R + drop, head);
      dot(c + ca * (R - 6), c + sa * (R - 6) + drop + 3, i % 3 === 0 ? W : body);
      continue;
    }
    for (let k = len; k >= 0; k--) {
      const r = R - k;
      if (r < 2) continue;
      // The drop grows toward the head, so the trails curve down.
      const y = c + sa * r + drop * (r / Math.max(1, R)) ** 2;
      const x = c + ca * r;
      const col = k === 0 ? (f <= 5 ? W : head) : k <= 2 ? head : k <= len * 0.6 ? body : tail;
      dot(x, y, col);
    }
  }
  return out();
}

// ---------------------------------------------------------------- 9-slices
/** A rounded box drawn ring by ring: ink outline, `bandW` px of the ramp (light top row, shade bottom row), inner ink line, cream face. */
function slice(size: number, r: number, ramp: Ramp, bandW: number, lip: number, face: [number, number, number]): Img {
  const W = size;
  const H = size + lip;
  const img = new Img(W, H);
  const inside = (x: number, y: number, x0: number, y0: number, w: number, h: number, rr: number): boolean => {
    const px = x + 0.5;
    const py = y + 0.5;
    if (px < x0 || py < y0 || px > x0 + w || py > y0 + h) return false;
    const cx = Math.min(Math.max(px, x0 + rr), x0 + w - rr);
    const cy = Math.min(Math.max(py, y0 + rr), y0 + h - rr);
    return (px - cx) ** 2 + (py - cy) ** 2 <= rr * rr;
  };
  const ink = tone('ink', 0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // The lip: the outline repeated lower, as a hard drop.
      if (lip > 0 && inside(x, y, 0, lip, W, H - lip, r) && !inside(x, y, 0, 0, W, H - lip, r)) img.set(x, y, ink);
      if (!inside(x, y, 0, 0, W, H - lip, r)) continue;
      const h0 = H - lip;
      if (!inside(x, y, 1, 1, W - 2, h0 - 2, r - 1)) img.set(x, y, ink);
      else if (!inside(x, y, 1 + bandW, 1 + bandW, W - 2 - 2 * bandW, h0 - 2 - 2 * bandW, Math.max(1, r - 1 - bandW))) {
        const top = y < 1 + bandW / 2 + 0.5 || x < 1 + bandW / 2;
        const bottom = y >= h0 - 1 - bandW / 2 || x >= W - 1 - bandW / 2;
        img.set(x, y, tone(ramp, top ? 3 : bottom ? 1 : 2));
      } else if (bandW > 0 && !inside(x, y, 2 + bandW, 2 + bandW, W - 4 - 2 * bandW, h0 - 4 - 2 * bandW, Math.max(1, r - 2 - bandW))) img.set(x, y, tone(ramp, 0));
      else img.set(x, y, face);
    }
  return img;
}

/** The card frame: a 3 px zone band with gold rivets in the corners. */
function cardFrame(zone: number): Img {
  const ramp = ZONE_RAMPS[zone] ?? 'red';
  const img = slice(24, 6, ramp, 3, 0, tone('ink', 3));
  // Gold rivets on the band at each corner.
  for (const [x, y] of [
    [4, 4],
    [19, 4],
    [4, 19],
    [19, 19],
  ] as const) {
    img.set(x, y, tone('gold', 3));
  }
  return img;
}

function ticket(): Img {
  const img = slice(16, 4, 'gold', 2, 0, tone('ink', 3));
  // Punched holes on both sides at the middle row.
  for (const x of [0, 1, 2, 13, 14, 15]) {
    img.data.fill(0, (8 * 16 + x) * 4, (8 * 16 + x) * 4 + 4);
  }
  for (const [x, y] of [
    [3, 7], [3, 8], [3, 9], [12, 7], [12, 8], [12, 9], [0, 7], [0, 9], [15, 7], [15, 9],
  ] as const) img.set(x, y, tone('ink', 0));
  return img;
}

// ---------------------------------------------------------------- bake
function main(): void {
  mkdirSync(DIR, { recursive: true });
  mkdirSync(REVIEW, { recursive: true });
  const sets: FrameSet[] = [
    { name: 'crown', frames: [crown(false)], holds: [1] },
    { name: 'crown-big', frames: [crown(true)], holds: [1] },
    { name: 'star', frames: [star(false)], holds: [1] },
    { name: 'star-dim', frames: [star(true)], holds: [1] },
    { name: 'tick', frames: [tick(true)], holds: [1] },
    { name: 'box', frames: [tick(false)], holds: [1] },
    { name: 'mystery', frames: [mystery()], holds: [1] },
    { name: 'peak', frames: [peak()], holds: [1] },
    { name: 'bomb', frames: [bomb()], holds: [1] },
    { name: 'flame', frames: [0, 1, 2, 3].map(flame), holds: [7, 5, 8, 5] },
    { name: 'shard', frames: [0, 1, 2].map(shard), holds: [1, 1, 1] },
  ];
  for (const [name, ramp] of Object.entries(CONFETTI)) sets.push({ name: `conf-${name}`, frames: [0, 1, 2, 1].map((f, i) => (i === 3 ? flake(ramp, 3) : flake(ramp, f))), holds: [4, 3, 3, 3] });
  for (const look of Object.keys(RIBBONS)) {
    const end = ribbonEnd(look);
    sets.push({ name: `ribbon-${look}`, frames: [end, ribbonMid(look), mirror(end)], holds: [1, 1, 1] });
  }
  for (const [name, ramp] of [['gold', 'gold'], ['red', 'red'], ['blue', 'sky']] as const) sets.push({ name: `firework-${name}`, frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((f) => firework(ramp, f)), holds: [5, 5, 3, 3, 4, 5, 6, 7, 8, 10] });
  for (let i = 0; i < ZONE_RAMPS.length; i++) sets.push({ name: `zone-${i}`, frames: [zoneMark(i, false), zoneMark(i, true)], holds: [1, 1] });
  writeGbaSheet('ui', sets, { zoneRamps: ZONE_RAMPS, zoneColours: ZONE_RAMPS.map((r) => GBA[r]) }, DIR);
  for (let z = 0; z < 8; z++) cardFrame(z).save(`${DIR}/frame-${z}.png`);
  slice(12, 4, 'gold', 1, 2, tone('gold', 2)).save(`${DIR}/button-main.png`);
  slice(12, 4, 'stone', 1, 2, tone('ink', 3)).save(`${DIR}/button-alt.png`);
  ticket().save(`${DIR}/ticket.png`);
  // Review views.
  reviewSheet(sets.filter((s) => !s.name.startsWith('zone') && !s.name.startsWith('ribbon') && !s.name.startsWith('conf')).flatMap((s) => s.frames), 8).save(`${REVIEW}/art-icons.png`);
  reviewSheet(sets.filter((s) => s.name.startsWith('zone')).flatMap((s) => s.frames), 8).save(`${REVIEW}/art-zones.png`);
  reviewSheet(sets.filter((s) => s.name.startsWith('firework')).flatMap((s) => s.frames), 3).save(`${REVIEW}/art-fireworks.png`);
  reviewSheet([...sets.filter((s) => s.name.startsWith('ribbon')).flatMap((s) => s.frames), ...sets.filter((s) => s.name.startsWith('conf')).flatMap((s) => s.frames)], 6).save(`${REVIEW}/art-ribbons.png`);
  const nine = [0, 1, 2, 3, 4, 5, 6, 7].map((z) => cardFrame(z));
  reviewSheet([...nine, slice(12, 4, 'gold', 1, 2, tone('gold', 2)), slice(12, 4, 'stone', 1, 2, tone('ink', 3)), ticket()], 8).save(`${REVIEW}/art-frames.png`);
  console.log('ui art: ok');
}

main();
