/**
 * The 48-colour palette of docs/gba-art-research.md section 6: 12 ramps of 4,
 * step 0 darkest (the outline of that material), step 3 lightest, plus the
 * Ember Foothills' three ramps (ember, ash, basalt) and the Crystal Canyon's
 * four (cave, teal, gem, slate), appended so older indices keep their colour.
 * Pixels store a palette index (ramp * 4 + step), so a baked layer can only
 * hold palette colours.
 */
export const RAMP_HEX = {
  grass: ['1d6150', '389447', '75c74c', 'd7f073'],
  sky: ['4662b8', '77aee6', 'afe3fa', 'e0faff'],
  earth: ['662e3c', '9e5942', 'd1945e', 'f2d08d'],
  stone: ['504b6b', '7a7d99', 'afb7c7', 'dde5eb'],
  wood: ['522534', '854032', 'b87240', 'e0b365'],
  skin: ['9e474e', 'd98271', 'fac3a2', 'ffecd1'],
  red: ['731d48', 'b2243c', 'eb493b', 'ffa273'],
  blue: ['261a66', '323ba6', '5584e0', '99d4ff'],
  purple: ['411f59', '804394', 'cc76cc', 'f5b0e4'],
  gold: ['943b1e', 'd97d21', 'fac832', 'fff58c'],
  fire: ['cc1f3c', 'fa5119', 'ffb726', 'fff9b2'],
  ink: ['1b192e', '363247', 'ffffff', 'fffae6'],
  // Added 2026-11-18 for the Ember Foothills (art/gba/style.ts has the same ramps).
  ember: ['4a1636', '7e2448', 'b8404c', 'ec7a54'],
  ash: ['5c3a48', '916660', 'c99a7a', 'f0d0a0'],
  basalt: ['22162a', '3a2436', '563442', '7a4a52'],
  // Added 2026-11-19 for the Crystal Canyon (art/gba/style.ts has the same ramps): night cave blue, crystal teal,
  // gem magenta, and cold slate rock.
  cave: ['081a2e', '0f2c48', '184463', '24627e'],
  teal: ['0c4f5c', '17928f', '36d1bd', 'a6fbe8'],
  gem: ['5c1452', 'a02c86', 'e45cb8', 'ffb4e4'],
  slate: ['121a34', '1e2c4e', '2e4370', '4a6396'],
  // Added 2026-11-26 (zones5a; art/gba/style.ts has the same ramps). The Sunken Reef: cobalt water, coral, kelp; the
  // Clockwork Forge: brass, verdigris, and riveted plate iron.
  cobalt: ['141a52', '2252b0', '368ede', '5cd2f6'],
  coral: ['741638', 'c8304c', 'ff624e', 'ffa07a'],
  kelp: ['0c3e5a', '136a6c', '22947c', '4cc28a'],
  brass: ['5e320e', 'b0701c', 'eaae30', 'ffe070'],
  verdigris: ['0e3a36', '1d665a', '30967a', '68c89c'],
  plate: ['181a2c', '30354c', '4a526e', '707a9a'],
  // Added 2026-11-25 (zones5b) for the Giant's Banquet (art/gba/style.ts has the same ramps): sandstone hall wall,
  // walnut table wood, and melted butter.
  hall: ['8a5236', 'c48a5a', 'e2b07a', 'f6dca8'],
  walnut: ['2e140e', '5a2a1a', '7e4024', 'a85e34'],
  butter: ['a8781e', 'f4c83a', 'ffe878', 'fffad0'],
  // ...and for the Vine Temple: deep canopy emerald, chartreuse lime, and golden temple stone.
  jungle: ['06261c', '0c3a26', '155232', '226c3c'],
  lime: ['3c7e3a', '78b850', 'a6d25a', 'e2f27a'],
  tstone: ['3a2e1a', '7a6232', 'b0924a', 'dcc470'],
  // ...and the Temple's ruins in the far and mid planes (coordinator, 2026-11-26: the gold stone read as the Dunes' sand):
  // mossy grey-green stone, emerald in the shade.
  mstone: ['16302a', '2f5444', '5a7e64', '8eaa86'],
} as const;

export type Ramp = keyof typeof RAMP_HEX;
export const RAMPS = Object.keys(RAMP_HEX) as Ramp[];

/** Palette index of a ramp step. */
export function c(r: Ramp, step: number): number {
  return RAMPS.indexOf(r) * 4 + Math.max(0, Math.min(3, step));
}

/** Four indices of a ramp, dark to light. */
export function ramp(r: Ramp): [number, number, number, number] {
  return [c(r, 0), c(r, 1), c(r, 2), c(r, 3)];
}

export const RGB: [number, number, number][] = RAMPS.flatMap((r) =>
  RAMP_HEX[r].map((h): [number, number, number] => {
    const n = Number.parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  })
);

export const WHITE = c('ink', 2);
export const CREAM = c('ink', 3);

/** HSV value 0..1 of a palette index. */
export function value(i: number): number {
  const p = RGB[i];
  if (p === undefined) return 0;
  return Math.max(p[0], p[1], p[2]) / 255;
}
