/**
 * Cosmetics: the catalogue and the unlock rules. Looks only: no item here
 * changes the simulation, and nothing in src/shared/sim reads this file.
 *
 * Pure and deterministic, so the server decides what a player owns and the
 * client shows the same answer:
 * - Defaults: every player owns one item per slot from the start.
 * - Buy: spend stars from the wallet (stars collected on scored and
 *   practice throws). No item costs money. Prices rose 3.5 times when the
 *   star lines moved onto the real flight paths (a throw collects about
 *   3.5 times the stars), so the buying pace stays as designed.
 * - Milestone: earned when the player's Progress reaches a threshold.
 * - Secret: a milestone the wardrobe hides behind a hint.
 * - Chest: the daily crown chest gives one random locked item, seeded by
 *   the user id and the day, so the server can repeat the draw.
 *
 * Art: assets/sprites/gba/cosmetics/ (art/cosmetics/, docs/cosmetics.md).
 */
import { createRng, nextFloat, nextInt } from './sim/rng';
import { TIER_STARTS } from './sim/zones';

export type Slot = 'helmet' | 'plume' | 'cape' | 'armour' | 'trail' | 'flag' | 'catapult' | 'commander';

export const SLOTS: readonly Slot[] = ['helmet', 'plume', 'cape', 'armour', 'trail', 'flag', 'catapult', 'commander'];

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RARITIES: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary'];

/**
 * What the server stores per player, all totals and bests, filled from the
 * throw results it verified (see recordThrow and recordDay).
 */
export type Progress = {
  /** Stars collected on all throws, ever (scored and practice). */
  starsCollected: number;
  /** Throws completed, scored and practice. */
  throws: number;
  /** Days with at least one scored throw. */
  daysPlayed: number;
  /** Longest run of consecutive played days. */
  bestStreak: number;
  /** Furthest zone index reached (0 camp to 7 the edge). */
  bestZone: number;
  /** Largest combo in one throw. */
  bestCombo: number;
  /** Metres travelled over all throws. */
  distanceTotal: number;
  /** Slams (a dive into a bomb), all throws. */
  slams: number;
  /** Rides, all throws: rockets, cannon shots, and spring-pad bounces (the stored name predates the cannon and the pad). */
  rockets: number;
  /** PERFECT launches. */
  perfects: number;
  /** Golden bombs hit. */
  goldens: number;
  /** Throws that came to rest 1 m or less short of a bomb. */
  closeStops: number;
  /** The shortest throw in metres, or null before the first throw. */
  shortestThrow: number | null;
};

/** The Progress fields a rule can test. */
export type ProgressStat = Exclude<keyof Progress, 'shortestThrow'>;

/** A threshold on Progress: `stat` at least `atLeast`, or the shortest throw at most `atMost` metres. */
export type Rule = { stat: ProgressStat; atLeast: number } | { stat: 'shortestThrow'; atMost: number };

export type Unlock =
  | { kind: 'default' }
  | { kind: 'buy' }
  | { kind: 'milestone'; rule: Rule; label: string }
  | { kind: 'secret'; rule: Rule; hint: string; label: string }
  | { kind: 'chest' };

export type Cosmetic = {
  id: string;
  slot: Slot;
  /** Two words at most. */
  name: string;
  rarity: Rarity;
  /** Stars, for `buy` items only. */
  cost?: number;
  unlock: Unlock;
};

export type Loadout = Record<Slot, string>;

export type Wallet = { stars: number };

/** Zone names change each day (zones.ts), so a milestone names the distance where the zone starts. */
const zone = (i: number): string => `${TIER_STARTS[i] ?? 0} m`;

const def = (id: string, slot: Slot, name: string): Cosmetic => ({ id, slot, name, rarity: 'common', unlock: { kind: 'default' } });
const sale = (id: string, slot: Slot, name: string, rarity: Rarity, cost: number): Cosmetic => ({ id, slot, name, rarity, cost, unlock: { kind: 'buy' } });
const mile = (id: string, slot: Slot, name: string, rarity: Rarity, stat: ProgressStat, atLeast: number, label: string): Cosmetic => ({
  id,
  slot,
  name,
  rarity,
  unlock: { kind: 'milestone', rule: { stat, atLeast }, label },
});
const chest = (id: string, slot: Slot, name: string, rarity: Rarity): Cosmetic => ({ id, slot, name, rarity, unlock: { kind: 'chest' } });
const secret = (id: string, slot: Slot, name: string, rarity: Rarity, rule: Rule, hint: string, label: string): Cosmetic => ({ id, slot, name, rarity, unlock: { kind: 'secret', rule, hint, label } });

const CATALOGUE: readonly Cosmetic[] = [
  // Helmets.
  def('helmet-tin', 'helmet', 'Tin Lid'),
  sale('helmet-bucket', 'helmet', 'Mop Bucket', 'common', 210),
  mile('helmet-pot', 'helmet', 'Soup Pot', 'common', 'bestZone', 1, `Reach ${zone(1)}`),
  sale('helmet-colander', 'helmet', 'Colander', 'rare', 1050),
  mile('helmet-horned', 'helmet', 'Big Horns', 'rare', 'bestCombo', 5, 'Make a combo of 5'),
  sale('helmet-jester', 'helmet', 'Jester Cap', 'rare', 1200),
  mile('helmet-fishbowl', 'helmet', 'Fishbowl', 'epic', 'bestZone', 4, `Reach ${zone(4)}`),
  mile('helmet-crown', 'helmet', 'Huge Crown', 'legendary', 'bestStreak', 30, 'Play 30 days in a row'),
  sale('helmet-box', 'helmet', 'Box Knight', 'common', 280),
  sale('helmet-beehive', 'helmet', 'Beehive', 'epic', 5250),
  mile('helmet-winged', 'helmet', 'Wing Helm', 'epic', 'distanceTotal', 500_000, 'Travel 500 km in total'),
  // Plumes.
  def('plume-red', 'plume', 'Red Plume'),
  chest('plume-quill', 'plume', 'Big Quill', 'common'),
  mile('plume-daisy', 'plume', 'Daisy', 'common', 'bestStreak', 3, 'Play 3 days in a row'),
  sale('plume-carrot', 'plume', 'Carrot', 'common', 320),
  mile('plume-pennant', 'plume', 'Tiny Flag', 'rare', 'bestZone', 2, `Reach ${zone(2)}`),
  mile('plume-propeller', 'plume', 'Propeller', 'epic', 'rockets', 1, 'Ride a rocket, cannon or pad'),
  secret('plume-candle', 'plume', 'Candle', 'rare', { stat: 'bestCombo', atLeast: 10 }, 'Keep the fire burning.', 'Make a combo of 10'),
  sale('plume-fish', 'plume', 'Fish', 'epic', 5250),
  // Capes.
  def('cape-blue', 'cape', 'Blue Cape'),
  sale('cape-candy', 'cape', 'Candy Stripe', 'common', 240),
  sale('cape-royal', 'cape', 'Very Royal', 'rare', 1400),
  mile('cape-towel', 'cape', 'Beach Towel', 'common', 'perfects', 2, 'Make 2 PERFECT launches'),
  sale('cape-checks', 'cape', 'Tablecloth', 'common', 280),
  mile('cape-kite', 'cape', 'Kite Tail', 'rare', 'bestZone', 3, `Reach ${zone(3)}`),
  secret('cape-bat', 'cape', 'Bat Wings', 'epic', { stat: 'distanceTotal', atLeast: 66_666 }, 'A spooky number of metres.', 'Travel 66,666 m in total'),
  chest('cape-leaf', 'cape', 'Big Leaf', 'rare'),
  mile('cape-bunting', 'cape', 'Bunting', 'rare', 'bestStreak', 7, 'Play 7 days in a row'),
  // Armour colour sets.
  def('armour-silver', 'armour', 'Silver'),
  mile('armour-gold', 'armour', 'Pure Gold', 'legendary', 'goldens', 1, 'Hit the golden bomb'),
  sale('armour-rose', 'armour', 'Rose', 'rare', 1400),
  sale('armour-mint', 'armour', 'Mint', 'rare', 1400),
  mile('armour-coal', 'armour', 'Coal', 'epic', 'slams', 200, 'Slam 200 bombs'),
  sale('armour-leftovers', 'armour', 'Leftovers', 'common', 140),
  // Trails.
  def('trail-dash', 'trail', 'Speed Dashes'),
  mile('trail-sparks', 'trail', 'Sparks', 'common', 'bestCombo', 3, 'Make a combo of 3'),
  sale('trail-bubbles', 'trail', 'Bubbles', 'common', 240),
  sale('trail-notes', 'trail', 'Kazoo Solo', 'rare', 1200),
  sale('trail-leaves', 'trail', 'Leaves', 'common', 280),
  mile('trail-hearts', 'trail', 'Hearts', 'rare', 'daysPlayed', 10, 'Play on 10 days'),
  mile('trail-soot', 'trail', 'Soot Puffs', 'common', 'slams', 10, 'Slam 10 bombs'),
  mile('trail-rainbow', 'trail', 'Rainbow', 'legendary', 'bestCombo', 8, 'Make a combo of 8'),
  chest('trail-feathers', 'trail', 'Feathers', 'rare'),
  // Landing flags.
  def('flag-red', 'flag', 'Red Pennant'),
  mile('flag-checker', 'flag', 'Finish Line', 'rare', 'bestZone', 5, `Reach ${zone(5)}`),
  secret('flag-white', 'flag', 'I Surrender', 'common', { stat: 'shortestThrow', atMost: 15 }, 'Sometimes less is more.', 'Make a throw of 15 m or less'),
  mile('flag-sock', 'flag', 'Lucky Sock', 'rare', 'closeStops', 1, 'Stop within 1 m of a bomb'),
  sale('flag-carp', 'flag', 'Wind Carp', 'rare', 1200),
  mile('flag-gold', 'flag', 'Gold Banner', 'legendary', 'bestZone', 7, `Reach ${zone(7)}`),
  // Catapult skins.
  def('catapult-wood', 'catapult', 'Plain Wood'),
  sale('catapult-stripes', 'catapult', 'Circus Paint', 'epic', 4200),
  mile('catapult-royal', 'catapult', 'Royal Blue', 'epic', 'bestZone', 6, `Reach ${zone(6)}`),
  secret('catapult-wreck', 'catapult', 'Total Wreck', 'common', { stat: 'throws', atLeast: 500 }, 'Every catapult has its limits.', 'Throw 500 times'),
  sale('catapult-spoon', 'catapult', 'Giant Spoon', 'legendary', 17500),
  // Commander outfits.
  def('commander-red', 'commander', 'Old Red'),
  sale('commander-blue', 'commander', 'Dress Blues', 'rare', 1400),
  mile('commander-night', 'commander', 'Bedtime', 'rare', 'bestStreak', 14, 'Play 14 days in a row'),
  sale('commander-chef', 'commander', 'Head Chef', 'epic', 6300),
  secret('commander-bandage', 'commander', 'Rough Day', 'common', { stat: 'throws', atLeast: 100 }, 'He has launched you a hundred times.', 'Throw 100 times'),
  chest('commander-tache', 'commander', 'Spare Tache', 'epic'),
];

const BY_ID = new Map(CATALOGUE.map((c) => [c.id, c]));

/** Every cosmetic, in wardrobe order (slot by slot). */
export function catalogue(): readonly Cosmetic[] {
  return CATALOGUE;
}

export function cosmetic(id: string): Cosmetic | undefined {
  return BY_ID.get(id);
}

/** The look every player starts with: the baked knight, catapult, flag, and commander. */
export function defaultLoadout(): Loadout {
  const pick = (slot: Slot): string => CATALOGUE.find((c) => c.slot === slot && c.unlock.kind === 'default')?.id ?? '';
  return { helmet: pick('helmet'), plume: pick('plume'), cape: pick('cape'), armour: pick('armour'), trail: pick('trail'), flag: pick('flag'), catapult: pick('catapult'), commander: pick('commander') };
}

export function emptyProgress(): Progress {
  return { starsCollected: 0, throws: 0, daysPlayed: 0, bestStreak: 0, bestZone: 0, bestCombo: 0, distanceTotal: 0, slams: 0, rockets: 0, perfects: 0, goldens: 0, closeStops: 0, shortestThrow: null };
}

/** What one verified throw adds to Progress (scored or practice). */
export type ThrowFacts = {
  distance: number;
  zone: number;
  stars: number;
  bestCombo: number;
  slams: number;
  rockets: number;
  /** Rides (rockets, cannon shots, pad bounces), from the throw summary; absent on older summaries, where rockets count. */
  rides?: number;
  golden: boolean;
  perfect: boolean;
  /** Metres from where the knight came to rest to the next bomb ahead, or null when none is ahead. */
  gapToBomb: number | null;
};

/** The closest stop to a bomb that counts for the Lucky Sock, in metres. */
export const CLOSE_STOP_M = 1;

/** Progress after one more throw. Pure: returns a new record. */
export function recordThrow(p: Progress, t: ThrowFacts): Progress {
  return {
    ...p,
    starsCollected: p.starsCollected + Math.max(0, t.stars),
    throws: p.throws + 1,
    bestZone: Math.max(p.bestZone, t.zone),
    bestCombo: Math.max(p.bestCombo, t.bestCombo),
    distanceTotal: p.distanceTotal + Math.max(0, t.distance),
    slams: p.slams + t.slams,
    rockets: p.rockets + (t.rides ?? t.rockets),
    perfects: p.perfects + (t.perfect ? 1 : 0),
    goldens: p.goldens + (t.golden ? 1 : 0),
    closeStops: p.closeStops + (t.gapToBomb !== null && t.gapToBomb >= 0 && t.gapToBomb <= CLOSE_STOP_M ? 1 : 0),
    shortestThrow: p.shortestThrow === null ? t.distance : Math.min(p.shortestThrow, t.distance),
  };
}

/** Progress after the first scored throw of a day; `streak` is the current streak including that day. */
export function recordDay(p: Progress, streak: number): Progress {
  return { ...p, daysPlayed: p.daysPlayed + 1, bestStreak: Math.max(p.bestStreak, streak) };
}

export function meetsRule(p: Progress, r: Rule): boolean {
  if (r.stat === 'shortestThrow') return p.shortestThrow !== null && p.shortestThrow <= r.atMost;
  return p[r.stat] >= r.atLeast;
}

/** The milestone and secret items a progress record has earned, plus the defaults, in catalogue order. */
export function evaluateUnlocks(p: Progress): string[] {
  return CATALOGUE.filter((c) => c.unlock.kind === 'default' || ((c.unlock.kind === 'milestone' || c.unlock.kind === 'secret') && meetsRule(p, c.unlock.rule))).map((c) => c.id);
}

/** Everything a player owns: defaults, earned milestones, and the items stored as bought or won in a chest. */
export function ownedItems(p: Progress, boughtOrWon: readonly string[]): string[] {
  const set = new Set([...evaluateUnlocks(p), ...boughtOrWon.filter((id) => BY_ID.has(id))]);
  return CATALOGUE.filter((c) => set.has(c.id)).map((c) => c.id);
}

/** True when the item is for sale, not owned yet, and the wallet holds enough stars. */
export function canBuy(wallet: Wallet, item: Cosmetic, owned: readonly string[] = []): boolean {
  return item.unlock.kind === 'buy' && item.cost !== undefined && !owned.includes(item.id) && wallet.stars >= item.cost;
}

/** The wallet after buying, or null when canBuy is false. */
export function buy(wallet: Wallet, item: Cosmetic, owned: readonly string[] = []): Wallet | null {
  if (!canBuy(wallet, item, owned) || item.cost === undefined) return null;
  return { stars: wallet.stars - item.cost };
}

/** Items above this price are long goals and never come out of the chest. */
export const CHEST_MAX_COST = 1000;

/** Items the crown chest can give: the chest-only ones and the ones for sale up to CHEST_MAX_COST. */
export function chestPool(): readonly Cosmetic[] {
  return CATALOGUE.filter((c) => c.unlock.kind === 'chest' || (c.unlock.kind === 'buy' && (c.cost ?? 0) <= CHEST_MAX_COST));
}

/**
 * Chest weights by rarity for a streak: a longer streak (capped at 30 days)
 * moves weight from common to the rarer items.
 */
export function chestWeights(streak: number): Record<Rarity, number> {
  const k = Math.max(0, Math.min(30, Math.floor(streak))) / 30;
  return { common: 60 - 35 * k, rare: 28 + 10 * k, epic: 10 + 17 * k, legendary: 2 + 8 * k };
}

/**
 * The daily crown chest: one locked item from the chest pool, or null when
 * the player owns them all (the server gives CHEST_STARS instead). The
 * rarity is drawn first with chestWeights(streak), over the rarities that
 * still have locked items, then the item within it. The seed is the user
 * id and the day, so the same call always gives the same item; the server
 * must call it with the items owned before the chest opens, once per day.
 */
export function chestFor(userId: string, day: string, owned: readonly string[], streak = 0): string | null {
  const have = new Set(owned);
  const locked = chestPool().filter((c) => !have.has(c.id));
  if (locked.length === 0) return null;
  const rng = createRng(`chest/${userId}/${day}`);
  const weights = chestWeights(streak);
  const open = RARITIES.filter((r) => locked.some((c) => c.rarity === r));
  const total = open.reduce((a, r) => a + weights[r], 0);
  let roll = nextFloat(rng) * total;
  let rarity = open[open.length - 1] ?? 'common';
  for (const r of open) {
    roll -= weights[r];
    if (roll < 0) {
      rarity = r;
      break;
    }
  }
  const pool = locked.filter((c) => c.rarity === rarity);
  return pool[nextInt(rng, 0, pool.length - 1)]?.id ?? null;
}

/** Stars the chest gives instead when the pool is all owned. */
export const CHEST_STARS = 150;

export type LoadoutCheck = { ok: true } | { ok: false; errors: string[] };

/** Checks a loadout: one known item per slot, in the right slot, owned. */
export function validateLoadout(loadout: Partial<Record<string, unknown>>, owned: readonly string[]): LoadoutCheck {
  const have = new Set(owned);
  const errors: string[] = [];
  for (const slot of SLOTS) {
    const id = loadout[slot];
    if (typeof id !== 'string') {
      errors.push(`${slot}: missing`);
      continue;
    }
    const item = BY_ID.get(id);
    if (item === undefined) errors.push(`${slot}: unknown item ${id}`);
    else if (item.slot !== slot) errors.push(`${slot}: ${id} belongs to ${item.slot}`);
    else if (!have.has(id)) errors.push(`${slot}: ${id} is not owned`);
  }
  for (const key of Object.keys(loadout)) if (!(SLOTS as readonly string[]).includes(key)) errors.push(`${key}: not a slot`);
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
