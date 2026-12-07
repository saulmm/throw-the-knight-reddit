/**
 * The journey. Difficulty and scenery are separate (docs/zone-order.md):
 *
 * - A tier is a fixed stretch of distance (TIER_STARTS). Tiers set the bomb
 *   sizes, spacing, kegs, specials, and the distance targets; they never move.
 * - A biome is a look and a terrain shape (BIOMES). Each day places one biome
 *   on each named slot (zoneOrder): the Camp first, two shuffled bands, the
 *   Edge, and then the endless Beyond.
 *
 * The generator, the simulation, the landscape, and the HUD all read this
 * file. The order is a pure function of the day: no Math.random, no Date.now.
 */
import { dailyRng, isValidDay, nextInt } from './rng';

export const BIOMES = [
  { id: 'camp', name: 'The Siege Camp' },
  { id: 'fields', name: 'The Mill Fields' },
  { id: 'village', name: 'The Village' },
  { id: 'wood', name: 'The Old Wood' },
  { id: 'fen', name: 'The Fen' },
  { id: 'moor', name: 'The Moor' },
  { id: 'coast', name: 'The Storm Coast' },
  { id: 'edge', name: 'The Edge of the World' },
  { id: 'beyond', name: 'The Beyond' },
  // Added 2026-11-16 (appended, so the older biomes keep their UI index).
  { id: 'dunes', name: 'The Dune Sea' },
  { id: 'grove', name: 'The Mushroom Grove' },
  { id: 'ridge', name: 'The Frost Ridge' },
  // Added 2026-11-18.
  { id: 'ember', name: 'The Ember Foothills' },
  // Added 2026-11-19.
  { id: 'crystal', name: 'The Crystal Canyon' },
  // Added 2026-11-26 (zones5a).
  { id: 'reef', name: 'The Sunken Reef' },
  { id: 'forge', name: 'The Clockwork Forge' },
  // Added 2026-11-25 (zones5b).
  { id: 'banquet', name: "The Giant's Banquet" },
  { id: 'temple', name: 'The Vine Temple' },
] as const;

export type BiomeId = (typeof BIOMES)[number]['id'];
/** Old name of BiomeId. */
export type ZoneId = BiomeId;

/** Start of each tier in metres. Tiers 0 to 7 are the named slots; tier 8 on is the Beyond, harder each 400 m. */
export const TIER_STARTS: readonly number[] = [0, 205, 320, 440, 650, 880, 1300, 1800, 2800, 3200, 3600, 4000, 4400];

/**
 * The endless loop past the Edge: from LOOP.start the journey repeats with a
 * period of LOOP.period metres: first a bridge of the Beyond (LOOP.bridge
 * metres of floating islands), then the day's slots 1 to 7 (the Mill Fields
 * band to the Edge) with the spans they have on the first pass. The Camp is
 * never repeated. Difficulty is separate: tiers stay by distance (tierAt).
 */
export const LOOP = { start: 2800, bridge: 605, period: 3200 } as const;
/** Where the first pass's looped slots start and end (slot 1's start to the Edge's end). */
const LOOP_FROM = 205;

/** Named slots of a day: one per tier up to the Edge, and the Beyond for every later tier. */
export const ZONE_COUNT = 9;
/** The tier where the Beyond starts. */
export const BEYOND_TIER = ZONE_COUNT - 1;

/**
 * Drama bands, calm before wild: each day puts three biomes of each band on
 * its three slots. Band A is the daylight land, band B the dusk, water, storm,
 * and frost land. `steps`: the cyclic orders of the band (bandOrders).
 */
type Band = { biomes: readonly BiomeId[]; steps: readonly number[] };

/**
 * The first day of the zones6 walk (the Sunken Reef, the Clockwork Forge, the Giant's Banquet and the Vine Temple join
 * the bands). Every day before it keeps the next12 walk (BANDS_NEXT12, 112 orders) exactly, so past days, their ghosts
 * and their records fly the same field as before (zones6.test.ts). 'YYYY-MM-DD'; move it to a later UTC midnight to
 * hold the new zones back.
 */
export const ZONES6_SINCE = '2026-11-28';

/**
 * The first day of the early creatures (EARLY in tuning.ts): the Camp's and band A's creatures stand where casual
 * throws come down low, and leap up to catch a knight passing close overhead. Every day before it keeps its release12
 * field and throws exactly (early-freeze.test.ts). 'YYYY-MM-DD'; the advisor sets it to the UTC midnight of the upload.
 */
export const EARLY_SINCE = '2026-11-29';

/**
 * The first day of the reach hero places (heroes.ts, HERO_REACH in tuning.ts): a theme's first hero things stand where
 * a normal throw meets them, low on the passive arc. Every day before it keeps its field and throws exactly
 * (reach-freeze.test.ts). 'YYYY-MM-DD'; the advisor sets it to the UTC midnight of the upload.
 */
export const REACH_SINCE = '2026-12-09';

/**
 * The first day of the second reach batch (HERO_REACH2 in tuning.ts): Super Bounce, Spring, Cannon, Meteor, Star
 * Shower, Firework, Goose, Red Dragon and Boost Day stand their first hero things where a normal throw meets them. Every
 * day before it, and every other theme on any day, keeps its field and throws exactly (reach-freeze.test.ts).
 */
export const REACH2_SINCE = '2026-12-10';

/** The next12 bands (before ZONES6_SINCE): 4 and 7 biomes. */
const BANDS_NEXT12: readonly Band[] = [
  { biomes: ['fields', 'village', 'wood', 'dunes'], steps: [1, 3] },
  { biomes: ['fen', 'moor', 'coast', 'grove', 'ridge', 'ember', 'crystal'], steps: [1, 2] },
];

const BANDS: readonly Band[] = [
  { biomes: ['fields', 'village', 'wood', 'dunes', 'temple'], steps: [1, 2] },
  { biomes: ['fen', 'moor', 'coast', 'grove', 'ridge', 'ember', 'crystal', 'reef', 'forge', 'banquet'], steps: [1, 3] },
];

/** Index of a biome in BIOMES (the icon and colour index of the UI). */
export function biomeIndex(id: BiomeId): number {
  return BIOMES.findIndex((b) => b.id === id);
}

export function biomeName(id: BiomeId): string {
  return BIOMES[biomeIndex(id)]?.name ?? id;
}

/**
 * A band's orders of three slots: for each step r and each start j, the
 * biomes j, j + r, j + 2r (modulo the band's size). Each step puts every biome
 * once on every slot, so over the list each biome shows equally often on each
 * slot. Neighbours in the list (and the last and the first) never share their
 * first biome.
 */
function bandOrders(band: { biomes: readonly BiomeId[]; steps: readonly number[] }): BiomeId[][] {
  const n = band.biomes.length;
  return band.steps.flatMap((r) => band.biomes.map((_, j) => [0, 1, 2].map((k): BiomeId => band.biomes[(j + k * r) % n] ?? 'fields')));
}

/** Band B's shift per run of lcm orders (allOrders). */
const WALK_SHIFT = 3;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * The daily orders in walk order: order i takes band A's order i mod |A| and
 * band B's order (i + 3q) mod |B|, with q = floor(i / lcm(|A|, |B|)) (10 and
 * 20). Each run of lcm orders meets the pairs whose indices agree modulo the
 * gcd (10); q shifts band B by three per run (3 is coprime with 10, so the ten
 * runs meet every residue), so the walk meets every pair once: 200 orders. A shift
 * of one would give the last and the first order the same band B order, and
 * two days in a row the same first biome. Each is baked once (art/zones).
 */
export function allOrders(bands: readonly Band[] = BANDS): BiomeId[][] {
  const [a, b] = bands.map(bandOrders);
  if (a === undefined || b === undefined) throw new Error('two bands expected');
  const lcm = (a.length * b.length) / gcd(a.length, b.length);
  return Array.from({ length: a.length * b.length }, (_, i): BiomeId[] => ['camp', ...(a[i % a.length] ?? []), ...(b[(i + WALK_SHIFT * Math.floor(i / lcm)) % b.length] ?? []), 'edge', 'beyond']);
}

/** Days since 1970-01-01 for 'YYYY-MM-DD', by integer arithmetic (days from civil). */
function dayNumber(day: string): number {
  let y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The walk's step: one order per day moves both bands to their next order, so 200 days show every order. */
const STRIDE = 1;
const ALL: readonly (readonly BiomeId[])[] = allOrders();
const WALK_OFFSET = nextInt(dailyRng('2026-01-01', 'zone-walk'), 0, ALL.length - 1);
/** The next12 walk, for the days before ZONES6_SINCE: its own orders and its own seeded offset, as next12 drew them. */
const ALL_NEXT12: readonly (readonly BiomeId[])[] = allOrders(BANDS_NEXT12);
const WALK_OFFSET_NEXT12 = nextInt(dailyRng('2026-01-01', 'zone-walk'), 0, ALL_NEXT12.length - 1);

/** Every order a day can have (the next12 walk's and the zones6 walk's), each once: the orders art/zones bakes. */
export function bakedOrders(): BiomeId[][] {
  const seen = new Set<string>();
  return [...allOrders(BANDS_NEXT12), ...allOrders()].filter((o) => !seen.has(orderKey(o)) && seen.add(orderKey(o)) !== undefined);
}

/**
 * The day's biome per slot (ZONE_COUNT entries): Camp, band A, band B, Edge,
 * Beyond. The days walk all 200 orders; two days in a row never share the
 * first biome of either band. A seeded offset sets where the walk starts.
 */
export function zoneOrder(day: string): readonly BiomeId[] {
  if (!isValidDay(day)) throw new Error(`invalid day: ${JSON.stringify(day)}`);
  const old = day < ZONES6_SINCE;
  const all = old ? ALL_NEXT12 : ALL;
  const i = ((((old ? WALK_OFFSET_NEXT12 : WALK_OFFSET) + dayNumber(day) * STRIDE) % all.length) + all.length) % all.length;
  const o = all[i];
  if (o === undefined) throw new Error('zone order out of range');
  return o;
}

/** The key of an order in assets/landscape/zones.json: the shuffled middle biomes joined by commas. */
export function orderKey(order: readonly BiomeId[]): string {
  return order.slice(1, BEYOND_TIER - 1).join(',');
}

export type DayZone = { id: BiomeId; name: string; startM: number; endM: number };

const zoneMemo = new Map<string, readonly DayZone[]>();

/**
 * The day's zones in journey order, with their spans, up to `fieldLength`:
 * the Camp and slots 1 to 7, then for each loop the Beyond bridge and slots
 * 1 to 7 again (LOOP). The last zone ends at `fieldLength`. Index i of the
 * list is zoneListIndex for any x inside its span.
 */
export function dayZones(day: string, fieldLength: number): readonly DayZone[] {
  const key = `${day}/${fieldLength}`;
  const have = zoneMemo.get(key);
  if (have !== undefined) return have;
  if (zoneMemo.size > 32) zoneMemo.clear();
  const order = zoneOrder(day);
  const out: DayZone[] = order.slice(0, BEYOND_TIER).map((id, i) => ({ id, name: biomeName(id), startM: TIER_STARTS[i] ?? 0, endM: TIER_STARTS[i + 1] ?? LOOP.start }));
  for (let base = LOOP.start; base < fieldLength; base += LOOP.period) {
    out.push({ id: 'beyond', name: biomeName('beyond'), startM: base, endM: base + LOOP.bridge });
    for (let i = 1; i < BEYOND_TIER; i++) {
      const id = order[i] ?? 'fields';
      const shift = base + LOOP.bridge - LOOP_FROM;
      out.push({ id, name: biomeName(id), startM: (TIER_STARTS[i] ?? 0) + shift, endM: (TIER_STARTS[i + 1] ?? LOOP.start) + shift });
    }
  }
  const kept = out.filter((z) => z.startM < fieldLength);
  const last = kept[kept.length - 1];
  if (last !== undefined) kept[kept.length - 1] = { ...last, endM: fieldLength };
  zoneMemo.set(key, kept);
  return kept;
}

/** Tier (difficulty index) at distance x in metres. Negative x is tier 0. */
export function tierAt(x: number): number {
  let t = 0;
  for (let i = 1; i < TIER_STARTS.length; i++) if (x >= (TIER_STARTS[i] ?? Infinity)) t = i;
  return t;
}

/** Named slot of a tier: tiers past the Edge are all the Beyond. */
export function zoneOfTier(tier: number): number {
  return Math.max(0, Math.min(BEYOND_TIER, tier));
}

/** Named slot at distance x: on the first pass by tier; past LOOP.start the Beyond bridge, then slots 1 to 7 again. */
export function zoneIndexAt(x: number): number {
  if (x < LOOP.start) return zoneOfTier(tierAt(x));
  const r = loopOffset(x);
  return r < LOOP.bridge ? BEYOND_TIER : zoneOfTier(tierAt(LOOP_FROM + r - LOOP.bridge));
}

/** Metres into the current loop (0 to LOOP.period) for x past LOOP.start. */
function loopOffset(x: number): number {
  return (((x - LOOP.start) % LOOP.period) + LOOP.period) % LOOP.period;
}

/** The loop number at x: 0 on the first pass (up to the Edge's end and the first bridge), then 1, 2, ... for each repeat of the slots. */
export function loopAt(x: number): number {
  if (x < LOOP.start + LOOP.bridge) return 0;
  return Math.floor((x - LOOP.start - LOOP.bridge) / LOOP.period) + 1;
}

/** The index in dayZones(day, ...) of the zone at x. */
export function zoneListIndex(x: number): number {
  if (x < LOOP.start) return zoneOfTier(tierAt(x));
  const n = Math.floor((x - LOOP.start) / LOOP.period);
  const r = loopOffset(x);
  // Each period holds the bridge and slots 1 to 7: eight zones.
  return BEYOND_TIER + n * (BEYOND_TIER) + (r < LOOP.bridge ? 0 : zoneIndexAt(x));
}

/** The day's biome at distance x. */
export function biomeAt(order: readonly BiomeId[], x: number): BiomeId {
  return order[zoneIndexAt(x)] ?? 'camp';
}

/** The day's name of a named slot (or of a tier past the Edge: the Beyond). */
export function zoneName(day: string, zone: number): string {
  return biomeName(zoneOrder(day)[zoneOfTier(zone)] ?? 'camp');
}
