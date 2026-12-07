import { describe, expect, it } from 'vitest';
import type { ThrowSummary } from './missions';
import { CHEST_STARS, chestPool, cosmetic, defaultLoadout } from './unlocks';
import { applyThrow, buyItem, chestReady, emptyWardrobe, equip, factsOf, openChest, parseWardrobe, viewOf } from './wardrobe';

const summary = (over: Partial<ThrowSummary> = {}): ThrowSummary => ({ distance: 412.5, zone: 2, stars: 30, bestCombo: 5, slams: 2, rockets: 0, rides: 1, golden: false, perfect: true, ...over });

describe('wardrobe facts', () => {
  it('builds throw facts from a summary, passing rides', () => {
    const f = factsOf(summary());
    expect(f).toMatchObject({ distance: 412.5, zone: 2, stars: 30, bestCombo: 5, slams: 2, rockets: 0, rides: 1, golden: false, perfect: true, gapToBomb: null });
  });

  it('counts a throw: stars to the wallet, progress, and the items it unlocks', () => {
    const r = applyThrow(emptyWardrobe(), factsOf(summary()), '2026-11-14', 1);
    expect(r.state.wallet.stars).toBe(30);
    expect(r.state.progress.throws).toBe(1);
    expect(r.state.progress.rockets).toBe(1);
    expect(r.state.progress.daysPlayed).toBe(1);
    // Zone 2, a combo of 5, and a ride unlock these on the first throw.
    expect(r.unlocked).toEqual(expect.arrayContaining(['helmet-pot', 'helmet-horned', 'plume-pennant', 'plume-propeller', 'trail-sparks']));
  });

  it('counts a day once: a second scored throw on the same day, and practice, never add a day', () => {
    let s = applyThrow(emptyWardrobe(), factsOf(summary()), '2026-11-14', 1).state;
    s = applyThrow(s, factsOf(summary()), '2026-11-14', 1).state;
    s = applyThrow(s, factsOf(summary()), null).state;
    expect(s.progress.daysPlayed).toBe(1);
    expect(s.progress.throws).toBe(3);
    s = applyThrow(s, factsOf(summary()), '2026-11-15', 2).state;
    expect(s.progress.daysPlayed).toBe(2);
    expect(s.progress.bestStreak).toBe(2);
  });
});

describe('wardrobe persistence', () => {
  it('round-trips through JSON, with owned items, wallet, and loadout intact', () => {
    let s = applyThrow(emptyWardrobe(), factsOf(summary({ stars: 400 })), '2026-11-14', 1).state;
    const bought = buyItem(s, 'helmet-bucket');
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    s = equip(bought.state, { helmet: 'helmet-bucket', trail: 'trail-sparks' });
    const back = parseWardrobe(JSON.stringify(s));
    expect(back).toEqual(s);
    expect(viewOf(back).owned).toContain('helmet-bucket');
    expect(back.loadout.helmet).toBe('helmet-bucket');
  });

  it('reads missing, broken, or tampered data safely', () => {
    expect(parseWardrobe(null)).toEqual(emptyWardrobe());
    expect(parseWardrobe('{not json')).toEqual(emptyWardrobe());
    // A loadout naming items the player does not own falls back to the defaults.
    const t = parseWardrobe(JSON.stringify({ loadout: { ...defaultLoadout(), helmet: 'helmet-crown' }, bought: ['nope'] }));
    expect(t.loadout.helmet).toBe('helmet-tin');
    expect(t.bought).toEqual([]);
  });

  it('refuses a buy without the stars and an equip of an item not owned', () => {
    expect(buyItem(emptyWardrobe(), 'helmet-bucket').ok).toBe(false);
    expect(equip(emptyWardrobe(), { helmet: 'helmet-bucket' }).loadout.helmet).toBe('helmet-tin');
  });
});

describe('crown chest', () => {
  it('gives one locked item from the pool, the same for the same user and day, once per day', () => {
    const a = openChest(emptyWardrobe(), 'u1', '2026-11-14');
    const b = openChest(emptyWardrobe(), 'u1', '2026-11-14');
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.item).toBe(b.item);
    expect(a.item).not.toBeNull();
    expect(chestPool().map((c) => c.id)).toContain(a.item);
    expect(a.state.bought).toContain(a.item);
    expect(chestReady(a.state, '2026-11-14')).toBe(false);
    expect(openChest(a.state, 'u1', '2026-11-14').ok).toBe(false);
    expect(openChest(a.state, 'u1', '2026-11-15').ok).toBe(true);
  });

  it('gives stars instead when every chest item is owned', () => {
    const all = { ...emptyWardrobe(), bought: chestPool().map((c) => c.id) };
    const r = openChest(all, 'u1', '2026-11-14');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item).toBeNull();
    expect(r.stars).toBe(CHEST_STARS);
    expect(r.state.wallet.stars).toBe(CHEST_STARS);
    expect(cosmetic('helmet-tin')).toBeDefined();
  });
});
