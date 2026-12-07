import { describe, expect, it } from 'vitest';
import { LEGACY_TWISTS, NO_OVERRIDES, THEME_ANCHOR, THEME_CYCLE, THEME_IDS, TWIST_IDS, overridesOf, themeName, themeSlot, twistForDay } from './twist';

function days(n: number): string[] {
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));
}

describe('daily twist', () => {
  it('is a pure function of the day', () => {
    for (const day of days(30)) expect(twistForDay(day)).toEqual(twistForDay(day));
  });

  it('leaves about two days in seven without a twist and uses every twist before the themes', () => {
    const list = days(700).map(twistForDay).slice(0, 9);
    expect(list.filter((t) => t !== null).length).toBeGreaterThan(3);
  });

  it('kept the old twist rule on its own (the legacy days)', () => {
    const list = Array.from({ length: 700 }, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)).map(twistForDay);
    const none = list.filter((t) => t === null).length / list.length;
    expect(none).toBeGreaterThan(0.22);
    expect(none).toBeLessThan(0.35);
    for (const id of TWIST_IDS) expect(list.some((t) => t?.id === id), id).toBe(true);
  });

  it('never gives neighbouring days the same twist', () => {
    const list = days(3650).map((d) => twistForDay(d)?.id ?? null);
    for (let i = 1; i < list.length; i++) if (list[i] !== null) expect(list[i], days(3650)[i]).not.toBe(list[i - 1]);
  });
});

describe('daily theme cycle', () => {
  it('has 20 slots, and neighbouring slots (also across the wrap) differ in kind', () => {
    expect(THEME_CYCLE).toHaveLength(20);
    THEME_CYCLE.forEach((s, i) => expect(s.kind, s.name).not.toBe(THEME_CYCLE[(i + 1) % THEME_CYCLE.length]?.kind));
  });

  it('starts on the anchor with Giant Bomb Day and starts over after 20 days', () => {
    expect(THEME_ANCHOR).toBe('2026-11-21');
    expect(themeSlot('2026-11-20')).toBeNull();
    expect(themeSlot('2026-11-21')).toBe(0);
    expect(twistForDay('2026-11-21')?.id).toBe('giantDay');
    expect(twistForDay('2026-11-22')?.id).toBe('lowGravity');
    expect(twistForDay('2026-11-26')?.id).toBe('bouncy');
    expect(twistForDay('2026-11-30')?.id).toBe('slippery');
    expect(twistForDay('2026-12-04')?.id).toBe('tailwind');
    expect(twistForDay('2026-12-11')?.id).toBe('giantDay');
    expect(themeName('giantDay')).toBe('Giant Bomb Day');
  });

  it('gives a plain day on every slot whose theme is not built', () => {
    for (let i = 0; i < 40; i++) {
      const day = new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10);
      const slot = THEME_CYCLE[themeSlot(day) ?? -1];
      expect(twistForDay(day)?.id ?? null, day).toBe(slot?.id ?? null);
    }
  });

  it('builds all twenty themes of batches 1 to 4, each once in the cycle', () => {
    expect([...THEME_IDS].sort()).toEqual(['bellDay', 'bombRain', 'boostDay', 'bouncy', 'cannonDay', 'fireworkNight', 'giantDay', 'goldenDay', 'gooseDay', 'kingsDay', 'lavaDay', 'lowGravity', 'meteorDay', 'redDragon', 'rocketDay', 'slippery', 'springDay', 'stampede', 'starShower', 'tailwind']);
  });

  it('keeps the twists of the days already played', () => {
    expect(twistForDay('2026-11-14')?.id).toBe('tailwind');
    expect(twistForDay('2026-11-15')).toBeNull();
    expect(twistForDay('2026-11-16')?.id).toBe('lowGravity');
  });

  it('gives neutral overrides for no twist and full overrides for each twist', () => {
    expect(overridesOf(null)).toEqual(NO_OVERRIDES);
    for (const id of TWIST_IDS) expect(Object.keys(overridesOf(id)).sort()).toEqual(Object.keys(NO_OVERRIDES).sort());
  });

  it('freezes the rules of the days before the themes: legacy values, no theme rules; theme rules from the anchor', () => {
    for (const id of TWIST_IDS) {
      expect(overridesOf(id, '2026-11-20'), id).toEqual({ ...NO_OVERRIDES, ...LEGACY_TWISTS[id] });
      expect(overridesOf(id, '2026-11-20').theme, id).toBe(false);
      expect(overridesOf(id, THEME_ANCHOR).theme, id).toBe(true);
    }
    expect(overridesOf('lowGravity', '2026-11-16').gravityScale).toBe(0.84);
  });
});
