/**
 * Hand-typed pixel data for the splash: the logo letters, the bomb that
 * stands in for the "O" of "THROW", the knight's plume on its "T", and the
 * small UI icons.
 *
 * Logo design (pixel-drawing skill, section 1):
 * - What: THROW (small "the" beside it) / KNIGHT in chunky block capitals; the
 *   O of THROW is a lit bomb and a red plume sprouts from the T. Exaggerated
 *   feature: a deep red extrusion under gold faces.
 * - Mood: loud and playful, like a handheld title screen.
 * - Box: letters 7 x 9 (W 8 x 9, T and I 6 x 9), stroke 2 px; the small "the"
 *   3 x 5, stroke 1 px; extrusion 2 px; outline 1 px.
 * - Colours: gold light/base/shade for the faces, red shade/outline for the
 *   extrusion, ink for the outline, cream for "the", the plume's red ramp,
 *   fire for the spark.
 * - Read test at 1x: "Throw the Knight, with a bomb and a plume".
 */

/** '#' is face, '.' is empty. All rows of a glyph have the same length (checked in build.ts). */
export const LETTERS: Readonly<Record<string, readonly string[]>> = {
  T: ['######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
  H: ['##...##', '##...##', '##...##', '##...##', '#######', '##...##', '##...##', '##...##', '##...##'],
  W: ['##....##', '##....##', '##....##', '##....##', '##.##.##', '##.##.##', '########', '###..###', '##....##'],
  K: ['##...##', '##..##.', '##.##..', '####...', '###....', '####...', '##.##..', '##..##.', '##...##'],
  M: [
    '##....##',
    '###..###',
    '########',
    '##.##.##',
    '##.##.##',
    '##....##',
    '##....##',
    '##....##',
    '##....##',
  ],
  A: [
    '..###..',
    '.##.##.',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '##...##',
    '##...##',
    '##...##',
  ],
  R: [
    '######.',
    '##...##',
    '##...##',
    '##...##',
    '######.',
    '##.##..',
    '##..##.',
    '##...##',
    '##...##',
  ],
  G: [
    '.#####.',
    '##...##',
    '##.....',
    '##.....',
    '##..###',
    '##...##',
    '##...##',
    '##...##',
    '.######',
  ],
  I: ['######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '######'],
  N: [
    '##...##',
    '###..##',
    '####.##',
    '##.####',
    '##..###',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
  ],
  O: [
    '.#####.',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '.#####.',
  ],
  F: [
    '#######',
    '##.....',
    '##.....',
    '##.....',
    '######.',
    '##.....',
    '##.....',
    '##.....',
    '##.....',
  ],
  E: [
    '#######',
    '##.....',
    '##.....',
    '##.....',
    '######.',
    '##.....',
    '##.....',
    '##.....',
    '#######',
  ],
};

/**
 * The bomb that replaces the O of OF: a round navy body 9 x 9 with a cap and a
 * fuse that curls up and right above the letter box. Keys: K outline, s shade,
 * b base, l light, W glint, c cap, f fuse. The spark is drawn separately so it
 * can flicker.
 */
export const BOMB_O: readonly string[] = [
  '.......f.',
  '......f..',
  '....ccf..',
  '..lllbb..',
  '.lWlbbbb.',
  'lWlbbbbbs',
  'llbebbebs',
  'bbbebbebs',
  'bbbbbbbbs',
  'bbbbbbbss',
  '.bbbbbss.',
  '..sssss..',
];
/** The small "the" beside THROW: 3 x 5 capitals, stroke 1 px. */
export const SMALL: Readonly<Record<string, readonly string[]>> = {
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  E: ['###', '#..', '##.', '#..', '###'],
};

/**
 * The knight's plume on the T of THROW: a red tuft that sweeps back (left) as
 * if the letter were already flying. 5 x 3, its bottom row sits on the T's top
 * bar over the stem; the grid starts 1 px left of the T. l light, R base, r shade.
 */
export const PLUME: readonly string[] = ['lRRRr..', '.llRRr.', '...Rr..'];
export const PLUME_KEY: Readonly<Record<string, string>> = { l: '#ffa273', R: '#eb493b', r: '#b2243c' };

/** Rows of BOMB_O above the letter box (fuse and cap). */
export const BOMB_O_RISE = 3;

/** Spark frames for the bomb fuse, 5 x 5, centred on the fuse tip. y yellow, o orange, r red, W white. */
export const SPARKS: readonly (readonly string[])[] = [
  ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'],
  ['o...o', '.yWy.', '.WWW.', '.yWy.', 'o...o'],
  ['..o..', '..y..', 'oyWyo', '..y..', '..o..'],
];

/** Small UI icons, 9 px tall at most. Keys are listed in ICON_KEYS. */
export const ICONS: Readonly<Record<string, readonly string[]>> = {
  flame: [
    '...K.....',
    '..KoK....',
    '..KoK.K..',
    '.KooK.KK.',
    '.KoyoKoK.',
    'KoyyooooK',
    'KoyWyyooK',
    'KoyWWyooK',
    '.KoyyyoK.',
    '..KKKKK..',
  ],
  crown: [
    'K...K...K',
    'KK.KWK.KK',
    'KGKGGGKGK',
    'KGGGGGGGK',
    'KGrGGGrGK',
    'KgggggggK',
    'KKKKKKKKK',
  ],
  flag: [
    'KK......',
    'KwKKK...',
    'KwrRrKK.',
    'KwrRRrrK',
    'KwrrrKK.',
    'KwKKK...',
    'Kw......',
    'Kw......',
    'KK......',
  ],
  people: [
    '..KKK....',
    '.KsssK...',
    '.KsWsKKK.',
    '.KsssKssK',
    '..KKKKssK',
    '.KbbbKKK.',
    'KbBbbKbbK',
    'KbbbbKbbK',
    'KKKKKKKKK',
  ],
  catapult: [
    '..........KKK.',
    '.........KwwwK',
    '........KwKKK.',
    '.......KwK....',
    '......KwK.....',
    '.....KwK......',
    '.KKKKwwKKKKKK.',
    'KwwwwwwwwwwwwK',
    'KKKKKKKKKKKKKK',
    '.KsK......KsK.',
    '..K........K..',
  ],
};

/** Colour keys shared by the hand-typed grids, as palette hex from art/gba/style.ts. */
export const KEY: Readonly<Record<string, string>> = {
  K: '#1b192e',
  W: '#ffffff',
  o: '#fa5119',
  y: '#ffb726',
  r: '#b2243c',
  R: '#eb493b',
  G: '#fac832',
  g: '#d97d21',
  w: '#b87240',
  s: '#fac3a2',
  b: '#5584e0',
  B: '#99d4ff',
};

/** Bomb keys (the bombs' navy ramp) and fuse colours. */
export const BOMB_KEY: Readonly<Record<string, string>> = {
  s: '#d97d21',
  b: '#fac832',
  l: '#fff58c',
  W: '#ffffff',
  e: '#1b192e',
  c: '#7a7d99',
  f: '#b87240',
};

/** Spark keys. */
export const SPARK_KEY: Readonly<Record<string, string>> = {
  y: '#fff58c',
  o: '#fa5119',
  r: '#cc1f3c',
  W: '#ffffff',
};

/**
 * Speed streaks behind the flying knight, 16 x 9, three frames that stream
 * left (the knight flies right). W white head, c pale sky tail, d sky shade.
 * Read test at 1x: "air rushing past".
 */
export const WHOOSH: readonly (readonly string[])[] = [
  [
    '......dccWWWW...',
    '................',
    '..........dcWWW.',
    '................',
    '.dcccWWWWW......',
    '................',
    '........dccWWW..',
    '................',
    '...dcWWW........',
  ],
  [
    '....dccWWWW.....',
    '................',
    '........dcWWW...',
    '................',
    'dcccWWWWW.......',
    '................',
    '......dccWWW....',
    '................',
    '.dcWWW..........',
  ],
  [
    '..dccWWWW.......',
    '................',
    '......dcWWW.....',
    '................',
    'ccWWWWW.........',
    '................',
    '....dccWWW......',
    '................',
    'cWWW............',
  ],
];

export const WHOOSH_KEY: Readonly<Record<string, string>> = {
  W: '#ffffff',
  c: '#e0faff',
  d: '#afe3fa',
};
