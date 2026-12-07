/**
 * The daily theme (docs/themes.md), in the slot of the old daily twist: one
 * per day for everyone, from a fixed cycle of 20 that starts over
 * (THEME_CYCLE, anchored at THEME_ANCHOR). A slot whose theme is not built yet
 * is a plain day. Days before the anchor keep the old seeded twist
 * (legacyTwist), so their replays keep their kind of day. A twist is a set of
 * tuning overrides inside safe limits; it never changes the throw record.
 * The server derives it from the day, like the field.
 *
 * The field carries its twist (Field.twist). The generator applies the field
 * parts (wind, slick ground, extra or bigger bombs, stars), so the client
 * draws them from the field as usual; the simulation applies the physics
 * parts (gravity, bounce) from the field's twist.
 */
import { dailyRng, nextFloat, nextInt } from './rng';

// boostDay took doubleStars' place in the list (user, 2026-11-17: "the double stars thing is hard to understand"), so
// every other day keeps its pick.
export const TWIST_IDS = ['lowGravity', 'tailwind', 'bombRain', 'giantDay', 'boostDay', 'slippery', 'bouncy'] as const;
/** Themes with no legacy twist (batch 2, 2026-11-20): never drawn by the legacy seed, so the days before keep their pick. */
export const THEME_ONLY_IDS = ['rocketDay', 'cannonDay', 'bellDay', 'redDragon', 'goldenDay', 'meteorDay', 'lavaDay', 'stampede', 'gooseDay', 'starShower', 'fireworkNight', 'springDay', 'kingsDay'] as const;
export type TwistId = (typeof TWIST_IDS)[number] | (typeof THEME_ONLY_IDS)[number];
/** Every twist id: the legacy twists and the theme-only ones. */
export const ALL_TWIST_IDS: readonly TwistId[] = [...TWIST_IDS, ...THEME_ONLY_IDS];

export type TwistOverrides = {
  /** Multiplies gravity, in the air and along slopes. */
  gravityScale: number;
  /** Added to the day's wind (m/s): a tailwind. The field's wind already includes it. */
  windAdd: number;
  /** Multiplies the fliers' ground-bounce restitution. */
  restitutionScale: number;
  /** The whole ground is one slick patch (the field's slicks already show it). */
  slickAll: boolean;
  /** Extra hanging bombs per section, high across the sky (they are in the field's objects). */
  rainPerSection: number;
  /** Their height range over flat ground (m); null: RAIN.minY..maxY. */
  rainY: readonly [number, number] | null;
  /** Only giant bombs: plain bombs and kegs become giant kegs. bombShare: this share of the far bombs is kept (1 keeps all). */
  giantOnly: boolean;
  bombShare: number;
  /** Boost charges added at launch, within TAP.maxCharges. */
  startChargesAdd: number;
  /** A theme's ride or special in every zone of the day (Rocket, Cannon, Bell Day): one plain bomb per zone becomes it. */
  everyZone: 'rocket' | 'cannon' | 'bell' | 'firework' | 'spring' | null;
  /** Multiplies a red rocket ride's length. */
  rocketTicksScale: number;
  /** Golden Day: the field's one golden bomb gives way to the theme's golden bombs (its hero things). */
  noJackpot: boolean;
  /** Lava Day: a lava pool in every zone of the day. */
  lavaAll: boolean;
  /**
   * A theme day's rules (from THEME_ANCHOR): the hero things, Giant Bomb Day's all-giant bombs, Ice Day's long glide,
   * Moon Day's own gull. False on the days before (LEGACY_TWISTS), so their replays keep the rules they were played on.
   */
  theme: boolean;
};

export type Twist = { id: TwistId; overrides: TwistOverrides };

/** Overrides of a day without a twist: every value neutral. */
export const NO_OVERRIDES: TwistOverrides = {
  gravityScale: 1,
  windAdd: 0,
  restitutionScale: 1,
  slickAll: false,
  rainPerSection: 0,
  rainY: null,
  giantOnly: false,
  bombShare: 1,
  startChargesAdd: 0,
  everyZone: null,
  rocketTicksScale: 1,
  noJackpot: false,
  lavaAll: false,
  theme: false,
};

/**
 * Each twist's overrides; values not named stay neutral. Tuned with sim-report (twists and themes sections).
 * Themes, batch 1 (2026-11-20): strengthened until one throw shows them (Moon Day 0.7 gravity, Tail Wind +10 m/s,
 * Super Bounce 1.35x restitution: bounces keep at least 1.6x their height; Ice Day's slide in SLICK.day*).
 */
export const TWISTS: Record<TwistId, Partial<TwistOverrides>> = {
  lowGravity: { gravityScale: 0.7 },
  tailwind: { windAdd: 10 },
  // Balloon Day (batch 2): twice the legacy Bomb Rain's hanging balloon bombs in every section, hanging 6-16 m (at the
  // legacy 18-34 m they cut good arcs short: median 1014 m against 1216 m plain).
  bombRain: { rainPerSection: 2, rainY: [6, 16] },
  giantDay: { giantOnly: true, bombShare: 0.75 },
  boostDay: { startChargesAdd: 1 },
  slippery: { slickAll: true, bombShare: 0.35 },
  bouncy: { restitutionScale: 1.35 },
  // Rocket Day: a red rocket ride in every zone, hanging high (field.ts EVERY_ZONE.rocketHang), so zone 8 stays near a plain day's.
  rocketDay: { everyZone: 'rocket' },
  cannonDay: { everyZone: 'cannon' },
  bellDay: { everyZone: 'bell' },
  // Batch 3 (2026-11-21). Red Dragon and Meteor Day: their hero things only (heroes.ts); Golden Day's five golden bombs
  // are its hero things, so the one jackpot goes; Lava Day: a pool in every zone.
  redDragon: {},
  goldenDay: { noJackpot: true },
  meteorDay: {},
  lavaDay: { lavaAll: true },
  // Batch 4 (2026-11-21). Stampede, Goose, Star Shower and King's Day: their hero things only (heroes.ts; King's Day
  // also puts the king in the day's cast, fliers.ts dailyCast). Firework Night: a firework bomb in every zone (and a
  // night sky, client). Spring Day: a spring bomb in every zone.
  stampede: {},
  gooseDay: {},
  starShower: {},
  fireworkNight: { everyZone: 'firework' },
  springDay: { everyZone: 'spring' },
  kingsDay: {},
};

/**
 * The twists as they were played before THEME_ANCHOR (2026-11-12 to 2026-11-20), frozen: a deploy never changes a
 * played day, and those days' replays (shared throws, the server's checks) keep their rules.
 */
export const LEGACY_TWISTS: Record<(typeof TWIST_IDS)[number], Partial<TwistOverrides>> = {
  lowGravity: { gravityScale: 0.84 },
  tailwind: { windAdd: 6 },
  bombRain: { rainPerSection: 1 },
  giantDay: { giantOnly: true, bombShare: 0.75 },
  boostDay: { startChargesAdd: 1 },
  slippery: { slickAll: true },
  bouncy: { restitutionScale: 1.06 },
};

/** A theme's kind: what lies on the field, physics, a ride or launcher, or the sky. Neighbouring slots differ. */
export type ThemeKind = 'field' | 'physics' | 'ride' | 'sky';

/**
 * One slot of the 20-day cycle. `id` is the twist that carries the theme once it is built, else null (a plain day).
 * `since`: the first day the built theme plays in this slot. A later batch sets it to its own upload day, so the
 * slot's earlier days stay plain and a deploy never changes a played day.
 */
export type ThemeSlot = { name: string; kind: ThemeKind; id: TwistId | null; since: string };

/** The first day of the cycle: slot 0 (Giant Bomb Day), the first UTC day after the themes upload. */
export const THEME_ANCHOR = '2026-11-21';

/**
 * The first day of batch 2's themes (Balloon, Rocket, Cannon, Bell, Boost Day). Its first slot day is 2026-11-24
 * (Balloon Day): an upload on or before that day keeps THEME_ANCHOR here; a later upload sets this to its own UTC day,
 * so no played day changes.
 */
export const BATCH2_SINCE = THEME_ANCHOR;

/**
 * The first day of batch 3's themes (Golden, Red Dragon, Meteor, Lava Day), set for an upload on 2026-11-21. Its first
 * slot day is 2026-11-25 (Golden Day): an upload after 2026-11-21 sets this to the upload's UTC day, so no played day
 * changes (a slot day before it stays plain).
 */
export const BATCH3_SINCE = '2026-11-21';

/**
 * The first day of batch 4's themes (Stampede, Goose, Star Shower, Firework Night, Spring, King's Day), set for an
 * upload on 2026-11-21. Its first slot day is 2026-11-23 (Stampede Day): an upload after 2026-11-21 sets this to the
 * upload's UTC day, so no played day changes (a slot day before it stays plain).
 */
export const BATCH4_SINCE = '2026-11-21';

/**
 * The 20 themes in their day order (docs/themes.md). Batch 1: Giant Bomb, Moon, Super Bounce, Ice, Tail Wind; batch 2:
 * Balloon, Rocket, Cannon, Bell, Boost; batch 3: Golden, Red Dragon, Meteor, Lava; batch 4: Stampede, Goose, Star
 * Shower, Firework Night, Spring, King's Day.
 */
export const THEME_CYCLE: readonly ThemeSlot[] = [
  { name: 'Giant Bomb Day', kind: 'field', id: 'giantDay', since: THEME_ANCHOR },
  { name: 'Moon Day', kind: 'physics', id: 'lowGravity', since: THEME_ANCHOR },
  { name: 'Stampede Day', kind: 'ride', id: 'stampede', since: BATCH4_SINCE },
  { name: 'Balloon Day', kind: 'sky', id: 'bombRain', since: BATCH2_SINCE },
  { name: 'Golden Day', kind: 'field', id: 'goldenDay', since: BATCH3_SINCE },
  { name: 'Super Bounce Day', kind: 'physics', id: 'bouncy', since: THEME_ANCHOR },
  { name: 'Red Dragon Day', kind: 'ride', id: 'redDragon', since: BATCH3_SINCE },
  { name: 'Goose Day', kind: 'sky', id: 'gooseDay', since: BATCH4_SINCE },
  { name: 'Rocket Day', kind: 'field', id: 'rocketDay', since: BATCH2_SINCE },
  { name: 'Ice Day', kind: 'physics', id: 'slippery', since: THEME_ANCHOR },
  { name: 'Cannon Day', kind: 'ride', id: 'cannonDay', since: BATCH2_SINCE },
  { name: 'Star Shower', kind: 'sky', id: 'starShower', since: BATCH4_SINCE },
  { name: 'Firework Night', kind: 'field', id: 'fireworkNight', since: BATCH4_SINCE },
  { name: 'Tail Wind Day', kind: 'physics', id: 'tailwind', since: THEME_ANCHOR },
  { name: 'Spring Day', kind: 'ride', id: 'springDay', since: BATCH4_SINCE },
  { name: 'Meteor Day', kind: 'sky', id: 'meteorDay', since: BATCH3_SINCE },
  { name: 'Bell Day', kind: 'field', id: 'bellDay', since: BATCH2_SINCE },
  { name: 'Boost Day', kind: 'physics', id: 'boostDay', since: BATCH2_SINCE },
  // Lava (field) and King's Day (ride) swapped against the first draft: with Lava last, two field days met at the wrap.
  { name: 'Lava Day', kind: 'field', id: 'lavaDay', since: BATCH3_SINCE },
  { name: "King's Day", kind: 'ride', id: 'kingsDay', since: BATCH4_SINCE },
];

/** The built themes: the twist ids that a cycle slot carries. */
export const THEME_IDS: readonly TwistId[] = THEME_CYCLE.flatMap((s) => (s.id === null ? [] : [s.id]));

/** A built theme's name ("Giant Bomb Day"). */
export function themeName(id: TwistId): string {
  return THEME_CYCLE.find((s) => s.id === id)?.name ?? id;
}

/** The cycle slot of a day on or after the anchor (0 to 19), or null before it. */
export function themeSlot(day: string): number | null {
  const d = epochDay(day) - epochDay(THEME_ANCHOR);
  if (d < 0) return null;
  return d % THEME_CYCLE.length;
}

/** Share of days without a twist. */
export const NO_TWIST_SHARE = 2 / 7;

/**
 * The overrides of a twist id on a day, or the neutral ones for none. A day before THEME_ANCHOR gets the frozen
 * LEGACY_TWISTS; a theme day (or no day given: sim-report, tests) the theme rules.
 */
export function overridesOf(id: TwistId | null | undefined, day?: string): TwistOverrides {
  if (id === null || id === undefined) return NO_OVERRIDES;
  // A theme-only id never played before the anchor: its values are the theme's on any day.
  if (day !== undefined && day < THEME_ANCHOR && id in LEGACY_TWISTS) return { ...NO_OVERRIDES, ...LEGACY_TWISTS[id as keyof typeof LEGACY_TWISTS] };
  return { ...NO_OVERRIDES, ...TWISTS[id], theme: true };
}

/** The seed's own pick for a day, before the rule against repeats. */
function seedPick(day: string): TwistId | null {
  const rng = dailyRng(day, 'twist');
  if (nextFloat(rng) < NO_TWIST_SHARE) return null;
  return TWIST_IDS[nextInt(rng, 0, TWIST_IDS.length - 1)] ?? 'lowGravity';
}

const MS_PER_DAY = 86_400_000;

/** Whole days since 1970-01-01 of a YYYY-MM-DD day (Date.UTC reads no clock). */
function epochDay(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / MS_PER_DAY);
}

function dayAt(n: number): string {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * The day's twist (its theme), or null on a plain day. Pure: a function of the day only.
 * From THEME_ANCHOR on: the cycle slot's theme, when it is built and its `since` has come. Before: legacyTwist.
 */
export function twistForDay(day: string): Twist | null {
  const slot = themeSlot(day);
  if (slot === null) return legacyTwist(day);
  const s = THEME_CYCLE[slot];
  return s === undefined || s.id === null || day < s.since ? null : { id: s.id, overrides: overridesOf(s.id, day) };
}

/**
 * The seeded twist of a day before the themes (2026-11-12 to 2026-11-20): about two days in seven have none.
 * Neighbouring days never share a twist: an even day keeps the seed's pick; an odd day keeps it
 * unless it equals a neighbour's pick, and then draws again from the twists that neither neighbour has.
 */
function legacyTwist(day: string): Twist | null {
  let id = seedPick(day);
  const n = epochDay(day);
  if (id !== null && n % 2 !== 0) {
    const before = seedPick(dayAt(n - 1));
    const after = seedPick(dayAt(n + 1));
    if (id === before || id === after) {
      const rest = TWIST_IDS.filter((t) => t !== before && t !== after);
      id = rest[nextInt(dailyRng(day, 'twist/again'), 0, rest.length - 1)] ?? id;
    }
  }
  return id === null ? null : { id, overrides: overridesOf(id, day) };
}
