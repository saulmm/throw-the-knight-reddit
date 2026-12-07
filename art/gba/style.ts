/**
 * The handheld style (docs/gba-art-research.md): bright, soft, rounded pixel
 * art. Our own palette, 48 colours in 12 ramps of 4 plus two extra ramps,
 * taken as it is from section 6 of the research file, and three ramps for
 * the Ember Foothills (ember, ash, basalt). Each ramp runs dark to
 * light: outline, shade, base, light. Lights lean towards yellow, darks
 * towards blue or magenta, and every value is lifted for a bright screen.
 */
export const GBA = {
  grass: ['#1d6150', '#389447', '#75c74c', '#d7f073'],
  sky: ['#4662b8', '#77aee6', '#afe3fa', '#e0faff'],
  earth: ['#662e3c', '#9e5942', '#d1945e', '#f2d08d'],
  /** Also smoke. */
  stone: ['#504b6b', '#7a7d99', '#afb7c7', '#dde5eb'],
  wood: ['#522534', '#854032', '#b87240', '#e0b365'],
  skin: ['#9e474e', '#d98271', '#fac3a2', '#ffecd1'],
  red: ['#731d48', '#b2243c', '#eb493b', '#ffa273'],
  /** Also the sea. */
  blue: ['#261a66', '#323ba6', '#5584e0', '#99d4ff'],
  purple: ['#411f59', '#804394', '#cc76cc', '#f5b0e4'],
  gold: ['#943b1e', '#d97d21', '#fac832', '#fff58c'],
  fire: ['#cc1f3c', '#fa5119', '#ffb726', '#fff9b2'],
  /** Outline darks, white, and cream. */
  ink: ['#1b192e', '#363247', '#ffffff', '#fffae6'],
  steel: ['#3f3f61', '#6f7894', '#adbdcc', '#f0f7fa'],
  leaf: ['#1b484c', '#2e735c', '#479e5d', '#74c763'],
  /** The Ember Foothills (2026-11-18): crimson dusk rock, warm ash stone, and dark basalt. */
  ember: ['#4a1636', '#7e2448', '#b8404c', '#ec7a54'],
  ash: ['#5c3a48', '#916660', '#c99a7a', '#f0d0a0'],
  basalt: ['#22162a', '#3a2436', '#563442', '#7a4a52'],
  /** The Crystal Canyon (2026-11-19): night cave blue, crystal teal, gem magenta, and cold slate rock. */
  cave: ['#081a2e', '#0f2c48', '#184463', '#24627e'],
  teal: ['#0c4f5c', '#17928f', '#36d1bd', '#a6fbe8'],
  gem: ['#5c1452', '#a02c86', '#e45cb8', '#ffb4e4'],
  slate: ['#121a34', '#1e2c4e', '#2e4370', '#4a6396'],
  /** The Sunken Reef and the Clockwork Forge (2026-11-26, zones5a): cobalt, coral, kelp; brass, verdigris, plate iron. */
  cobalt: ['#141a52', '#2252b0', '#368ede', '#5cd2f6'],
  coral: ['#741638', '#c8304c', '#ff624e', '#ffa07a'],
  kelp: ['#0c3e5a', '#136a6c', '#22947c', '#4cc28a'],
  brass: ['#5e320e', '#b0701c', '#eaae30', '#ffe070'],
  verdigris: ['#0e3a36', '#1d665a', '#30967a', '#68c89c'],
  plate: ['#181a2c', '#30354c', '#4a526e', '#707a9a'],
  /** The bombs' navy: existing ink and steel tones, no new colour. */
  bomb: ['#1b192e', '#363247', '#3f3f61', '#6f7894'],
  /** Dark iron for the giant bomb: existing ink, stone, and steel tones, no new colour. */
  iron: ['#1b192e', '#504b6b', '#6f7894', '#adbdcc'],
  /** Pale cartoon smoke, light to cream: existing stone and ink tones, no new colour. */
  smoke: ['#7a7d99', '#afb7c7', '#dde5eb', '#fffae6'],
  /** Hot smoke as it cools: existing fire and ink tones, no new colour. */
  cinder: ['#fa5119', '#ffb726', '#fff9b2', '#fffae6'],
  /** The gull's white plumage: existing steel and ink tones, no new colour. */
  plume: ['#3f3f61', '#adbdcc', '#f0f7fa', '#ffffff'],
  /** The pig's pink: existing skin and purple tones, no new colour. */
  pig: ['#9e474e', '#cc76cc', '#f5b0e4', '#ffecd1'],
  /** The storm cloud: existing ink, stone, and steel tones, no new colour. */
  storm: ['#363247', '#504b6b', '#7a7d99', '#afb7c7'],
  /** The Giant's Banquet (2026-11-25): sandstone hall wall, walnut table wood, and melted butter. */
  hall: ['#8a5236', '#c48a5a', '#e2b07a', '#f6dca8'],
  walnut: ['#2e140e', '#5a2a1a', '#7e4024', '#a85e34'],
  butter: ['#a8781e', '#f4c83a', '#ffe878', '#fffad0'],
  /** The Vine Temple (2026-11-25): deep canopy emerald, chartreuse lime, and golden temple stone. */
  jungle: ['#06261c', '#0c3a26', '#155232', '#226c3c'],
  lime: ['#3c7e3a', '#78b850', '#a6d25a', '#e2f27a'],
  tstone: ['#3a2e1a', '#7a6232', '#b0924a', '#dcc470'],
} as const satisfies Record<string, readonly [string, string, string, string]>;

export type Ramp = keyof typeof GBA;

/** Tone index in a ramp. */
export const OUTLINE = 0;
export const SHADE = 1;
export const BASE = 2;
export const LIGHT = 3;

/** Sizes on the internal grid (px), from the brief and research section 2. The internal view is about VIEW_W wide. */
export const VIEW_W = 160;
export const SIZES = {
  knight: { w: 24, h: 24 },
  monk: { w: 24, h: 32 },
  launcher: { w: 56, h: 24 },
  pot: { w: 16, h: 16 },
  keg: { w: 20, h: 20 },
  giantKeg: { w: 28, h: 28 },
  explosion: { w: 48, h: 48 },
} as const;

/** Sheets are enlarged by this factor with nearest neighbour; the game then filters linearly (sharp bilinear). */
export const UPSCALE = 6;

/** Character rules (research sections 1 to 3), applied by the passes in draw.ts and checked by eye. */
export const RULES = {
  headShare: [0.45, 0.6],
  eye: 'tall 2x3, white glint upper left, low on the head',
  outline: 'darkest tone of the fill ramp, outer edge and front-over-back edges only',
  light: 'upper left; light band on upper-left inner edges, shade band on lower-right',
  maxColoursPerSprite: 15,
  fps: [8, 12],
} as const;

export function paletteHex(): string[] {
  return Object.values(GBA).flat();
}
