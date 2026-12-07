/**
 * Review sheets for the cosmetics, in docs/gba/cosmetics/ (8x unless the
 * sheet would be too large): one sheet per knight slot with every item in
 * the seated, flying, and cheer poses; the wardrobe wall of complete
 * loadouts; three flight strips; and sheets for trails, flags, catapults,
 * and commanders.
 */
import { Img, hex } from '../image';
import { GBA } from '../gba/style';
import { label } from '../gba/tiny';
import { ARMOURS } from './armour';
import { CAPES } from './capes';
import { HELMETS } from './helmets';
import { PLUMES } from './plumes';
import { composeKnightFrame, type KnightAtlases, type KnightLoadout } from './compose';
import { cut, type Atlas } from './atlas';

export const REVIEW_DIR = 'docs/gba/cosmetics';
const BG_SKY = hex(GBA.sky[2]);
const BG_GRASS = hex(GBA.grass[2]);
const PANEL = hex('#2a2840');
const INK = hex(GBA.ink[3]);

export const DEFAULT_KNIGHT: KnightLoadout = { helmet: 'helmet-tin', plume: 'plume-red', cape: 'cape-blue', armour: 'armour-silver' };

/** A grid of cells, each a list of sprites side by side on a sky-and-grass tile, with a label under it. */
export function grid(cells: readonly { name: string; sprites: readonly Img[] }[], cols: number, scale: number): Img {
  const sw = Math.max(...cells.flatMap((c) => c.sprites.map((s) => s.w)));
  const sh = Math.max(...cells.flatMap((c) => c.sprites.map((s) => s.h)));
  const per = Math.max(...cells.map((c) => c.sprites.length));
  const labelH = 8;
  const cellW = per * sw + 2;
  const cellH = sh + labelH;
  const rows = Math.ceil(cells.length / cols);
  const small = new Img(cols * cellW + 2, rows * cellH + 2);
  // Labels are drawn at 1x then the whole sheet is enlarged, so the text stays readable at 8x.
  small.fill(PANEL);
  cells.forEach((c, n) => {
    const ox = 2 + (n % cols) * cellW;
    const oy = 2 + Math.floor(n / cols) * cellH;
    c.sprites.forEach((s, k) => {
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) small.set(ox + k * sw + x, oy + y, y >= sh - 6 ? BG_GRASS : BG_SKY);
      small.blit(s, ox + k * sw + Math.floor((sw - s.w) / 2), oy + sh - s.h);
    });
    label(small, c.name.replace(/^[a-z]+-/, '').slice(0, Math.floor(cellW / 4)), ox, oy + sh + 1, INK);
  });
  return small.scaled(scale);
}

const POSES = ['loaded-0', 'fly-2', 'cheer-0'];

function knightCells(atlases: KnightAtlases, loadouts: readonly { name: string; l: KnightLoadout }[], frames = POSES): { name: string; sprites: Img[] }[] {
  return loadouts.map(({ name, l }) => ({ name, sprites: frames.map((f) => composeKnightFrame(l, f, atlases)) }));
}

export function review(atlases: KnightAtlases, others: Record<string, Atlas> = {}): void {
  const d = DEFAULT_KNIGHT;
  grid(knightCells(atlases, HELMETS.map((h) => ({ name: h.id, l: { ...d, helmet: h.id } }))), 3, 8).save(`${REVIEW_DIR}/helmets.png`);
  grid(knightCells(atlases, PLUMES.map((p) => ({ name: p.id, l: { ...d, plume: p.id } }))), 3, 8).save(`${REVIEW_DIR}/plumes.png`);
  grid(knightCells(atlases, CAPES.map((c) => ({ name: c.id, l: { ...d, cape: c.id } }))), 3, 8).save(`${REVIEW_DIR}/capes.png`);
  grid(knightCells(atlases, ARMOURS.map((a) => ({ name: a.id, l: { ...d, armour: a.id } }))), 3, 8).save(`${REVIEW_DIR}/armour.png`);
  grid(knightCells(atlases, WARDROBE.map((w) => ({ name: w.name, l: w.l }))), 4, 8).save(`${REVIEW_DIR}/wardrobe.png`);
  STRIPS.forEach((s, i) => {
    grid(knightCells(atlases, [{ name: s.name, l: s.l }], ['fly-0', 'fly-1', 'fly-2', 'fly-3', 'fly-4']), 1, 8).save(`${REVIEW_DIR}/flight-${i + 1}.png`);
  });
  grid(knightCells(atlases, STRIPS.map((s) => ({ name: s.name, l: s.l })), ['loaded-3', 'launch-0', 'bonk-1', 'bonk-3', 'dizzy-0', 'land-face-0', 'land-belly-0', 'land-back-0', 'ride-1', 'clamp-0', 'squish-1']), 1, 6).save(`${REVIEW_DIR}/poses.png`);
  for (const name of ['trails', 'flags']) {
    const a = others[name];
    if (a !== undefined) reviewSets(name, a);
  }
  const cats = Object.entries(others).filter(([n]) => n.startsWith('catapult-'));
  grid(
    cats.map(([name, a]) => ({ name, sprites: [launcherAt(a, 0, 3), launcherAt(a, 2, 8)] })),
    2,
    4,
  ).save(`${REVIEW_DIR}/catapults.png`);
  const coms = Object.entries(others).filter(([n]) => n.startsWith('commander-'));
  grid(
    coms.map(([name, a]) => ({ name, sprites: ['idle-0', 'crank-1', 'raise-4', 'strike-2', 'celebrate-0', 'facepalm-0'].map((f) => cut(a, f)) })),
    2,
    6,
  ).save(`${REVIEW_DIR}/commanders.png`);
}

/** The launcher as the game draws it: base, arm, and the bucket's front lip. */
function launcherAt(a: Atlas, crank: number, arm: number): Img {
  const base = cut(a, `base-${crank}`);
  base.blit(cut(a, `arm-${arm}`), 0, 0);
  base.blit(cut(a, `front-${arm}`), 0, 0);
  return base;
}

/** One row per animation of a whole-sprite atlas. */
function reviewSets(name: string, a: Atlas): void {
  const cells = Object.entries(a.json.anims).map(([anim, v]) => ({ name: anim, sprites: v.frames.map((f) => cut(a, f)) }));
  const big = Math.max(...Object.values(a.json.frames).map((r) => Math.max(r.w, r.h)));
  grid(cells, 1, big > 40 ? 4 : 8).save(`${REVIEW_DIR}/${name}.png`);
}

const K = (helmet: string, plume: string, cape: string, armour: string): KnightLoadout => ({ helmet: `helmet-${helmet}`, plume: `plume-${plume}`, cape: `cape-${cape}`, armour: `armour-${armour}` });

/** Twelve complete funny loadouts for the wardrobe wall. */
export const WARDROBE: readonly { name: string; l: KnightLoadout }[] = [
  { name: 'dinner time', l: K('pot', 'carrot', 'checks', 'silver') },
  { name: 'his majesty', l: K('crown', 'red', 'royal', 'gold') },
  { name: 'seaside', l: K('fishbowl', 'fish', 'towel', 'mint') },
  { name: 'recycled', l: K('box', 'pennant', 'kite', 'leftovers') },
  { name: 'party fool', l: K('jester', 'propeller', 'candy', 'rose') },
  { name: 'night raid', l: K('horned', 'candle', 'bat', 'coal') },
  { name: 'gardener', l: K('beehive', 'daisy', 'leaf', 'mint') },
  { name: 'inventor', l: K('colander', 'propeller', 'bunting', 'silver') },
  { name: 'lunch lady', l: K('bucket', 'quill', 'checks', 'rose') },
  { name: 'hero', l: K('winged', 'quill', 'royal', 'silver') },
  { name: 'fishmonger', l: K('pot', 'fish', 'towel', 'coal') },
  { name: 'bad king', l: K('crown', 'carrot', 'bat', 'leftovers') },
];

/** Mixed loadouts for the flight strips: tall hats, wide hats, long capes. */
export const STRIPS: readonly { name: string; l: KnightLoadout }[] = [
  { name: 'beehive candle kite coal', l: K('beehive', 'candle', 'kite', 'coal') },
  { name: 'horned propeller bat gold', l: K('horned', 'propeller', 'bat', 'gold') },
  { name: 'jester fish bunting mint', l: K('jester', 'fish', 'bunting', 'mint') },
];
