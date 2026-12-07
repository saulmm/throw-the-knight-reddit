/**
 * The daily twist's look: a hand-typed 12 x 12 pixel icon and two words per
 * twist, shared by the splash, the start screen, the aim screen, and the
 * result card. Colours from the game palette, a dark ink outline, light from
 * the upper left.
 */
import { ALL_TWIST_IDS, THEME_ANCHOR, twistForDay, type TwistId } from '../shared/sim/twist';

/** The day's twist as the screens show it; in development `?twist=<id>` (or `none`) overrides today's for captures. */
export function dayTwist(day: string, today = true): TwistId | null {
  if (import.meta.env.DEV && today) {
    const p = new URLSearchParams(window.location.search).get('twist');
    if (p === 'none') return null;
    if (p !== null && (ALL_TWIST_IDS as readonly string[]).includes(p)) return p as TwistId;
  }
  return shownTwist(twistForDay(day)?.id ?? null, day);
}

/**
 * The twists' own names and rules before THEME_ANCHOR (LEGACY_TWISTS, frozen values): a legacy day never shows a theme
 * name whose rule is not true that day (advisor, 2026-11-20: the 1.06 bounce under "Bounces go much higher").
 */
const LEGACY_WORDS: Readonly<Partial<Record<TwistId, [string, string]>>> = {
  lowGravity: ['Low', 'Gravity'],
  tailwind: ['Tail', 'Wind'],
  bombRain: ['Bomb', 'Rain'],
  giantDay: ['Giant', 'Day'],
  boostDay: ['Boost', 'Day'],
  slippery: ['Slick', 'Ground'],
  bouncy: ['Super', 'Bounce'],
};
const LEGACY_RULE: Readonly<Partial<Record<TwistId, string>>> = {
  lowGravity: 'He floats longer',
  tailwind: 'Wind pushes you forward',
  bombRain: 'Extra bombs in the sky',
  giantDay: 'Only big bombs today',
  boostDay: 'Start with 3 boosts',
  slippery: 'Ice: fast slides',
  bouncy: 'Every bounce goes higher',
};

/** Whether a day keeps the legacy twists (before THEME_ANCHOR). */
function legacyDay(day: string | undefined): boolean {
  return day !== undefined && day < THEME_ANCHOR;
}

/**
 * The twist that a day's screens show, or null for none. A legacy bounce day shows none: its bounce (x1.06) is too
 * small to feel, so no chip claims it.
 */
export function shownTwist(id: TwistId | null | undefined, day: string): TwistId | null {
  if (id === null || id === undefined) return null;
  return legacyDay(day) && id === 'bouncy' ? null : id;
}

/** The twist's name on a day ("Giant Bomb Day"; a legacy day's own old name). */
export function twistName(id: TwistId, day?: string): string {
  return ((legacyDay(day) ? LEGACY_WORDS[id] : undefined) ?? TWIST_LOOK[id].words).join(' ');
}

/** The twist's rule on a day (a legacy day's own old rule). */
export function twistRule(id: TwistId, day?: string): string {
  return (legacyDay(day) ? LEGACY_RULE[id] : undefined) ?? TWIST_RULE[id];
}

/** The icons' palette by grid letter (also drawn by the hero's edge marker, scene/heroes.ts). */
export const PAL: Readonly<Record<string, string>> = {
  k: '#1b192e', // ink outline
  w: '#fffae6', // cream
  y: '#fac832', // gold
  Y: '#fff58c', // light gold
  b: '#5584e0', // blue
  B: '#99d4ff', // light blue
  g: '#afb7c7', // stone
  G: '#363247', // bomb body
  r: '#e8463c', // red
  R: '#943b1e', // dark red
  o: '#fa8a1a', // spark orange
  P: '#f5b0e4', // light gem
  p: '#cc76cc', // gem
  d: '#804394', // gem shade
};

export type TwistLook = { words: [string, string]; rows: readonly string[] };

export const TWIST_LOOK: Readonly<Record<TwistId, TwistLook>> = {
  // A crescent moon with an up chevron: things fall slower.
  lowGravity: {
    words: ['Moon', 'Day'],
    rows: [
      '....kkkk....',
      '..kkYYYYk...',
      '.kYYYkkk....',
      '.kYYk.......',
      'kYYk....k...',
      'kYyk...kwk..',
      'kYyk..kw.wk.',
      'kYyk........',
      '.kyyk.......',
      '.kyyykkk....',
      '..kkyyyyk...',
      '....kkkk....',
    ],
  },
  // A puffing cloud face blowing wind to the right (rosy cheek, round mouth, gusts).
  tailwind: {
    words: ['Tail Wind', 'Day'],
    rows: [
      '..kk.kkk....',
      '.kwwkwwwk...',
      'kwwwwwwwwk..',
      'kwwkwwkwwk..',
      'kwwwwwwwwkBB',
      'kwrwwwkkwk..',
      'kwwwwwkkwkBB',
      '.kggwwwwk...',
      '..kkkkkk..BB',
      '......BBB...',
      '...BBBB.....',
      '............',
    ],
  },
  // Balloon Day: a red and a blue balloon on strings, tied to one bomb.
  bombRain: {
    words: ['Balloon', 'Day'],
    rows: [
      '.kkk....kkk.',
      'krwrk..kBwBk',
      'krrrk..kBBBk',
      'krrRk..kbbbk',
      '.kkk....kkk.',
      '..k......k..',
      '...k....k...',
      '....k..k....',
      '.....ko.....',
      '....kGGk....',
      '...kGwGGk...',
      '....kkkk....',
    ],
  },
  // Rocket Day: a red rocket flying up and right on a flame.
  rocketDay: {
    words: ['Rocket', 'Day'],
    rows: [
      '.........kk.',
      '........kwwk',
      '.......krrwk',
      '......krrrk.',
      '..k..krwrk..',
      '.kbkkrrrk...',
      '.kbkrrrk....',
      '..kkrrk.....',
      '..oykkbk....',
      '.oyo..kbk...',
      '.oo....k....',
      'o...........',
    ],
  },
  // Cannon Day: a black cannon on a red wheel, its spark flying.
  cannonDay: {
    words: ['Cannon', 'Day'],
    rows: [
      '.........o..',
      '.......kk.o.',
      '.....kkGGk..',
      '...kkGGGGk..',
      '.kkGGGGGkk..',
      'kGGwGGGk....',
      'kGGGGkk.....',
      '.kkkRk......',
      '..kRrRk.....',
      '.kRrYrRk....',
      '..kRrRk.....',
      '...kkk......',
    ],
  },
  // Bell Day: a gold bell on a red loop.
  bellDay: {
    words: ['Bell', 'Day'],
    rows: [
      '.....kk.....',
      '....kRRk....',
      '...kkkkkk...',
      '..kYYyyyyk..',
      '..kYyyyyyk..',
      '..kYyyyyyk..',
      '.kYyyyyyyyk.',
      '.kYyyyyyyyk.',
      'kyyyyyyyyyyk',
      'kkkkkkkkkkkk',
      '.....kk.....',
      '....kyyk....',
    ],
  },
  // Batch 3. Red Dragon Day: a red dragon's head with a gold horn, breathing fire.
  redDragon: {
    words: ['Red Dragon', 'Day'],
    rows: [
      '.yk.........',
      '.kyk........',
      '..krkkk.....',
      '.krrrrrkk...',
      'krrwkrrrrk..',
      'krrkkrrrrrk.',
      'krrrrrrrkkYo',
      '.kRrrrkk.oYo',
      '.kRRRk...oo.',
      'kRRRk.......',
      'kRRk........',
      '.kk.........',
    ],
  },
  // Golden Day: a golden bomb with a lit fuse and a glint.
  goldenDay: {
    words: ['Golden', 'Day'],
    rows: [
      '........o...',
      '.......k.o..',
      '.w...kkkk...',
      'www.kYYYYkk.',
      '.w.kYwwYyyyk',
      '..kYwYyyyyyk',
      '..kYyyyyyyyk',
      '..kyyyyyyyok',
      '..kyyyyyyook',
      '...kyyyoook.',
      '....kkkkkk..',
      '............',
    ],
  },
  // Meteor Day: a stone meteor with a fire trail behind it.
  meteorDay: {
    words: ['Meteor', 'Day'],
    rows: [
      '..........Yo',
      '.........Yo.',
      '........Yoo.',
      '.......Yor..',
      '....kkYor...',
      '...kgGkr....',
      '..kgggGk....',
      '.kgwggGGk...',
      '.kgggGGGk...',
      '.kGgGGGk....',
      '..kGGGk.....',
      '...kkk......',
    ],
  },
  // Lava Day: a lava geyser out of a pool in dark rock.
  lavaDay: {
    words: ['Lava', 'Day'],
    rows: [
      '....o.Y.o...',
      '...oYYYYo...',
      '....oYYo....',
      '.....ro.....',
      '.....ro.....',
      '.....ro.....',
      '....kRrk....',
      '...kGGGGk...',
      '.kkGGoYoGkk.',
      'kGGoYYYYoGGk',
      'kGGGooooGGGk',
      'kkkkkkkkkkkk',
    ],
  },
  // Batch 4. Stampede Day: a charging ram's face, horns down, snorting.
  stampede: {
    words: ['Stampede', 'Day'],
    rows: [
      '.kk......kk.',
      'kwgk....kgwk',
      '.kggk..kggk.',
      '..kgkkkkgk..',
      '..kwwwwwwk..',
      '.kwkwwwwkwk.',
      '.kwwwwwwwwk.',
      '..kwwwwwwk..',
      '..kwRwwRwk..',
      '...kwwwwk...',
      '....kkkk....',
      '............',
    ],
  },
  // Goose Day: a white goose flying right, wing up, orange beak and feet.
  gooseDay: {
    words: ['Goose', 'Day'],
    rows: [
      '..kk........',
      '.kwwk.......',
      '.kwwwk......',
      '..kwwwk...k.',
      '...kwwwk.kwk',
      'kk.kwwwwkwwo',
      'kwkwwwwwwwk.',
      '.kwwwwwwwk..',
      '..kgwwwgk...',
      '...kkkkk....',
      '...o..o.....',
      '............',
    ],
  },
  // Star Shower: a shooting star with its sparkling trail.
  starShower: {
    words: ['Star', 'Shower'],
    rows: [
      '........k...',
      '.......kYk..',
      '.......kYk..',
      '.....kkYYYkk',
      '....kYYYwYYk',
      '.....kkYYYkk',
      '.....y.kYk..',
      '....o..kYk..',
      '...y....k...',
      '..B.........',
      '.o..........',
      'B...........',
    ],
  },
  // Firework Night: a burst of coloured sparks over a rocket stick.
  fireworkNight: {
    words: ['Firework', 'Night'],
    rows: [
      '.P...Y...r..',
      '..P..Y..r...',
      '...P.Y.r....',
      '....wYw.....',
      'BBBBYwYrrrr.',
      '....wYw.....',
      '...r.Y.P....',
      '..r..Y..P...',
      '.r...k...P..',
      '.....k......',
      '....kRk.....',
      '....kRk.....',
    ],
  },
  // Spring Day: a coil spring with a red pad.
  springDay: {
    words: ['Spring', 'Day'],
    rows: [
      '..kkkkkkkk..',
      '.krrrrrrrrk.',
      '.kRRRRRRRRk.',
      '..kkkkkkkk..',
      '..kggggggk..',
      '...kkkkkk...',
      '..kggggggk..',
      '...kkkkkk...',
      '..kggggggk..',
      '...kkkkkk...',
      '.kGGGGGGGGk.',
      '.kkkkkkkkkk.',
    ],
  },
  // King's Day: the king's gold crown with gems.
  kingsDay: {
    words: ["King's", 'Day'],
    rows: [
      '.k...kk...k.',
      'krk.kYYk.krk',
      'kyk.kyyk.kyk',
      'kyykyyyykyyk',
      'kyyyyyyyyyyk',
      'kyyyyyyyyyyk',
      'kYYYYYYYYYYk',
      'kyrrybbyrryk',
      'kyyyyyyyyyyk',
      'kooooooooook',
      '.kkkkkkkkkk.',
      '............',
    ],
  },
  // A huge bomb beside a small one, for scale.
  giantDay: {
    words: ['Giant Bomb', 'Day'],
    rows: [
      '........o...',
      '.......k.o..',
      '.....kkkk...',
      '...kkGGGGkk.',
      '..kGwwGGGGGk',
      '..kGwGGGGGGk',
      '..kGGGGGGGGk',
      '.okGGGGGGGGk',
      '.k.kGGGGGGk.',
      'kGk.kkkkkk..',
      'kGk.........',
      '.k..........',
    ],
  },
  // A BOOST gem with a gold +1: one more boost at the start.
  boostDay: {
    words: ['Boost', 'Day'],
    rows: [
      '......k...k.',
      '.....kYk.kYk',
      '....kYYYkkYk',
      '.....kYk..Yk',
      '..kkkkk..kYk',
      '.kPPPPPk.kk.',
      'kPwPPPpdk...',
      'kpPPPPpdk...',
      '.kpPPpdk....',
      '..kpPdk.....',
      '...kdk......',
      '....k.......',
    ],
  },
  // A slab of ice with shine streaks, a glint, and speed lines over it.
  slippery: {
    words: ['Ice', 'Day'],
    rows: [
      '.........w..',
      '........wYw.',
      '.........w..',
      '.kkkkk......',
      '....kkkkk...',
      '............',
      'kkkkkkkkkkkk',
      'kwwBBBBwBBBk',
      'kBwwBBBBwwBk',
      'kBBBwwBBBBBk',
      'kbbbbbbbbbbk',
      'kkkkkkkkkkkk',
    ],
  },
  // A red spring on a stone base with an up arrow.
  bouncy: {
    words: ['Super Bounce', 'Day'],
    rows: [
      '.....k......',
      '....kwk.....',
      '...kwwwk....',
      '.....k......',
      '..kkkkkkk...',
      '.krrrrrrRk..',
      '..kkkkkkk...',
      '.krrrrrrRk..',
      '..kkkkkkk...',
      '.krrrrrrRk..',
      'kggggggggggk',
      'kkkkkkkkkkkk',
    ],
  },
};

/**
 * Each twist's rule in a few words, shown under the chip on the aim screen. Literally true (themes, 2026-11-20): on
 * Giant Bomb Day every plain and big bomb is a giant (the special bombs keep their own look), so not "every bomb".
 */
export const TWIST_RULE: Readonly<Record<TwistId, string>> = {
  lowGravity: 'Low gravity: slow, high arcs',
  tailwind: 'A strong wind pushes you',
  bombRain: 'Many more balloon bombs',
  giantDay: 'Giant bombs everywhere',
  rocketDay: 'A rocket in every zone',
  cannonDay: 'A cannon in every zone',
  bellDay: 'A bell bomb in every zone',
  boostDay: 'Start with 3 boosts',
  slippery: 'The ground is ice',
  bouncy: 'Bounces go much higher',
  redDragon: 'Ride the red dragon',
  goldenDay: 'Five golden bombs today',
  meteorDay: 'Blazing meteors in the sky',
  lavaDay: 'Lava pools in every zone',
  stampede: 'Charging herds fling you on',
  gooseDay: 'Goose flocks fly you onward',
  starShower: 'Shooting stars fill your boosts',
  fireworkNight: 'Firework bombs light the night',
  springDay: 'A spring bomb in every zone',
  kingsDay: "Grab the king's crowns",
};

/** Each theme's hero thing, as the end card and the hero word name it (docs/themes.md); `thing` for "Missed the GIANT BOMB". */
export const HERO_LOOK: Readonly<Partial<Record<TwistId, { word: string; card: string; thing: string }>>> = {
  giantDay: { word: 'GIANT BOMB!', card: 'You hit the GIANT BOMB', thing: 'GIANT BOMB' },
  lowGravity: { word: 'MOON JUMP!', card: 'You hit a MOON ROCK', thing: 'MOON ROCK' },
  bouncy: { word: 'SUPER BOUNCE!', card: 'You hit the GIANT SPRING', thing: 'GIANT SPRING' },
  slippery: { word: 'ICE SLIDE!', card: 'You took the ICE RAMP', thing: 'ICE RAMP' },
  tailwind: { word: 'GUST!', card: 'You caught a GUST', thing: 'GUST' },
  bombRain: { word: 'BALLOON POP!', card: 'You popped the BALLOON BUNCH', thing: 'BALLOON BUNCH' },
  boostDay: { word: 'SUPER BOOST!', card: 'You grabbed the GOLDEN GEM', thing: 'GOLDEN GEM' },
  rocketDay: { word: 'ROCKET!', card: 'You rode the BIG ROCKET', thing: 'BIG ROCKET' },
  cannonDay: { word: 'CANNON!', card: 'The TOWER CANNON fired you', thing: 'TOWER CANNON' },
  bellDay: { word: 'BELL TOWER!', card: 'You rang the BELL TOWER', thing: 'BELL TOWER' },
  redDragon: { word: 'RED DRAGON!', card: 'You rode the RED DRAGON', thing: 'RED DRAGON' },
  goldenDay: { word: 'GOLDEN!', card: 'You hit a GOLDEN BOMB', thing: 'GOLDEN BOMB' },
  meteorDay: { word: 'METEOR!', card: 'You smashed a METEOR', thing: 'METEOR' },
  lavaDay: { word: 'LAVA BLAST!', card: 'You rode the LAVA GEYSER', thing: 'LAVA GEYSER' },
  stampede: { word: 'STAMPEDE!', card: 'The STAMPEDE flung you', thing: 'STAMPEDE' },
  gooseDay: { word: 'HONK HONK!', card: 'The GEESE flew you on', thing: 'GEESE' },
  starShower: { word: 'STAR SHOWER!', card: 'You caught a SHOOTING STAR', thing: 'SHOOTING STAR' },
  fireworkNight: { word: 'GRAND FINALE!', card: 'You lit the FIREWORK CRATE', thing: 'FIREWORK CRATE' },
  springDay: { word: 'BOING!', card: 'The GIANT SPRING launched you', thing: 'GIANT SPRING' },
  kingsDay: { word: 'ROYAL CROWN!', card: "You grabbed the KING'S CROWN", thing: "KING'S CROWN" },
};

/** The icon on a canvas at `cell` CSS pixels per art pixel (drawn at the device pixel ratio). */
export function twistIcon(id: TwistId, cell: number, cls = ''): HTMLCanvasElement {
  const rows = TWIST_LOOK[id].rows;
  const cv = document.createElement('canvas');
  if (cls !== '') cv.className = cls;
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const px = cell * dpr;
  cv.width = 12 * px;
  cv.height = 12 * px;
  cv.style.width = `${12 * cell}px`;
  cv.style.height = `${12 * cell}px`;
  cv.style.imageRendering = 'pixelated';
  const ctx = cv.getContext('2d');
  if (ctx === null) return cv;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const col = PAL[ch];
    if (col === undefined) return;
    ctx.fillStyle = col;
    ctx.fillRect(x * px, y * px, px, px);
  }));
  return cv;
}

/**
 * The twist's chip: the icon and its two words, for any DOM screen. With `rule`, its rule sits under the words in
 * smaller type, always (user, 2026-11-17: "the double stars thing is hard to understand").
 */
export function twistChip(id: TwistId, cell: number, cls = 'twist-chip', rule = false, day?: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  const words = document.createElement('span');
  words.className = 'twist-words';
  words.textContent = twistName(id, day);
  if (rule) {
    const line = document.createElement('span');
    line.className = 'twist-chip-rule';
    line.textContent = twistRule(id, day);
    const text = document.createElement('span');
    text.className = 'twist-text';
    text.append(words, line);
    d.append(twistIcon(id, cell, 'twist-icon'), text);
  } else d.append(twistIcon(id, cell, 'twist-icon'), words);
  d.setAttribute('aria-label', `Today's theme: ${twistName(id, day)}${rule ? `. ${twistRule(id, day)}` : ''}`);
  return d;
}
