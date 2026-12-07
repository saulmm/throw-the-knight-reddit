/**
 * A player's cosmetics state and the pure operations on it, shared by the
 * server (per user, in Redis), the local fake, and the guest store, so every
 * path gives the same answers. Rules and the catalogue are in unlocks.ts.
 */
import { addDays } from './days';
import type { ThrowSummary } from './missions';
import {
  buy,
  CHEST_STARS,
  chestFor,
  cosmetic,
  defaultLoadout,
  emptyProgress,
  ownedItems,
  recordDay,
  recordThrow,
  SLOTS,
  validateLoadout,
  type Loadout,
  type Progress,
  type ThrowFacts,
  type Wallet,
} from './unlocks';

/**
 * The wardrobe is off (user, 2026-11-14: "no wardrobe for now"): no entry, no unlock line, and no throw is counted
 * on the server or the device. The code stays (and the wear-step4 branch); turn this on to bring it back.
 */
export const WARDROBE_ON = false;

export type WardrobeState = {
  progress: Progress;
  wallet: Wallet;
  /** Items bought or won in a chest. */
  bought: string[];
  /** Days on which the crown chest was opened (newest last, the last 60 kept). */
  chestDays: string[];
  loadout: Loadout;
  /** The last day with a scored throw: the first scored throw of a new day counts the day. */
  lastDay: string | null;
};

/** What the client sees: the state plus the owned items, computed. */
export type WardrobeView = WardrobeState & { owned: string[] };

export function emptyWardrobe(): WardrobeState {
  return { progress: emptyProgress(), wallet: { stars: 0 }, bought: [], chestDays: [], loadout: defaultLoadout(), lastDay: null };
}

export function viewOf(s: WardrobeState): WardrobeView {
  return { ...s, owned: ownedItems(s.progress, s.bought) };
}

/** The throw facts from a verified throw summary; `gapToBomb` when the replay knows it. */
export function factsOf(summary: ThrowSummary, gapToBomb: number | null = null): ThrowFacts {
  return {
    distance: summary.distance,
    zone: summary.zone,
    stars: summary.stars,
    bestCombo: summary.bestCombo,
    slams: summary.slams,
    rockets: summary.rockets,
    ...(summary.rides !== undefined ? { rides: summary.rides } : {}),
    golden: summary.golden,
    perfect: summary.perfect,
    gapToBomb,
  };
}

/**
 * One more throw. A scored throw on a new day also counts the day, with
 * `streak` the player's current streak including that day. Stars go to the
 * wallet. Returns the new state and the items it unlocked.
 */
export function applyThrow(s: WardrobeState, facts: ThrowFacts, scoredDay: string | null, streak = 0): { state: WardrobeState; unlocked: string[] } {
  const before = new Set(ownedItems(s.progress, s.bought));
  let progress = recordThrow(s.progress, facts);
  let lastDay = s.lastDay;
  if (scoredDay !== null && scoredDay !== s.lastDay) {
    progress = recordDay(progress, Math.max(1, streak));
    lastDay = scoredDay;
  }
  const state: WardrobeState = { ...s, progress, wallet: { stars: s.wallet.stars + Math.max(0, facts.stars) }, lastDay };
  const unlocked = ownedItems(progress, state.bought).filter((id) => !before.has(id));
  return { state, unlocked };
}

export type WardrobeResult = { ok: true; state: WardrobeState } | { ok: false; reason: string };

/** Buys an item for stars. */
export function buyItem(s: WardrobeState, id: string): WardrobeResult {
  const item = cosmetic(id);
  if (item === undefined) return { ok: false, reason: `unknown item ${id}` };
  const wallet = buy(s.wallet, item, ownedItems(s.progress, s.bought));
  if (wallet === null) return { ok: false, reason: 'cannot buy' };
  return { ok: true, state: { ...s, wallet, bought: [...s.bought, id] } };
}

/** Wears a loadout; any slot that is unknown, misplaced, or not owned keeps the item worn now. */
export function equip(s: WardrobeState, loadout: Partial<Record<string, unknown>>): WardrobeState {
  const owned = ownedItems(s.progress, s.bought);
  const next: Loadout = { ...s.loadout };
  for (const slot of SLOTS) {
    const id = loadout[slot];
    if (typeof id !== 'string') continue;
    const one = { ...next, [slot]: id };
    if (validateLoadout(one, owned).ok) next[slot] = id;
  }
  return { ...s, loadout: next };
}

/** Whether the crown chest of `day` is still closed. */
export function chestReady(s: WardrobeState, day: string): boolean {
  return !s.chestDays.includes(day);
}

/**
 * Opens the crown chest of `day` (call only after the day's crown): one
 * locked item from the pool, or CHEST_STARS when all are owned. Once per day.
 */
export function openChest(s: WardrobeState, userId: string, day: string, streak = 0): { ok: true; state: WardrobeState; item: string | null; stars: number } | { ok: false; reason: string } {
  if (!chestReady(s, day)) return { ok: false, reason: 'chest already opened today' };
  const owned = ownedItems(s.progress, s.bought);
  const item = chestFor(userId, day, owned, streak);
  const oldest = addDays(day, -60);
  const chestDays = [...s.chestDays.filter((d) => d >= oldest), day];
  if (item === null) return { ok: true, item: null, stars: CHEST_STARS, state: { ...s, chestDays, wallet: { stars: s.wallet.stars + CHEST_STARS } } };
  return { ok: true, item, stars: 0, state: { ...s, chestDays, bought: [...s.bought, item] } };
}

/** Reads a stored state, tolerant of missing or older fields (new fields get their empty value). */
export function parseWardrobe(raw: string | null | undefined): WardrobeState {
  const base = emptyWardrobe();
  if (raw === null || raw === undefined || raw === '') return base;
  try {
    const v = JSON.parse(raw) as Partial<WardrobeState>;
    const s: WardrobeState = {
      progress: { ...base.progress, ...(v.progress ?? {}) },
      wallet: { stars: Math.max(0, Number(v.wallet?.stars ?? 0) || 0) },
      bought: Array.isArray(v.bought) ? v.bought.filter((x): x is string => typeof x === 'string' && cosmetic(x) !== undefined) : [],
      chestDays: Array.isArray(v.chestDays) ? v.chestDays.filter((x): x is string => typeof x === 'string') : [],
      loadout: base.loadout,
      lastDay: typeof v.lastDay === 'string' ? v.lastDay : null,
    };
    return equip(s, (v.loadout ?? {}) as Record<string, unknown>);
  } catch {
    return base;
  }
}
