import { describe, expect, it } from 'vitest';
import { dailyMissions, evaluateMissions, isPerfectLaunch, perfectAngleBand, summarizeThrow } from './missions';
import type { Mission, ThrowSummary } from './missions';
import { generateField } from './sim/field';
import { simulate } from './sim/sim';
import { LAUNCH } from './sim/tuning';
import type { SimResult, ThrowRecord } from './sim/types';

const none: ThrowSummary = { distance: 0, zone: 0, stars: 0, bestCombo: 0, slams: 0, rockets: 0, golden: false, perfect: false };
const t = (over: Partial<ThrowSummary>): ThrowSummary => ({ ...none, ...over });

describe('dailyMissions', () => {
  it('gives the same three missions for a day, of three different kinds', () => {
    for (let d = 1; d <= 28; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`;
      const a = dailyMissions(day);
      expect(a).toEqual(dailyMissions(day));
      expect(a).toHaveLength(3);
      expect(new Set(a.map((m) => m.kind)).size).toBe(3);
      for (const m of a) expect(m.label.length).toBeGreaterThan(0);
    }
  });

  it('varies between days', () => {
    const sets = new Set<string>();
    for (let d = 1; d <= 20; d++) sets.add(JSON.stringify(dailyMissions(`2026-12-${String(d).padStart(2, '0')}`)));
    expect(sets.size).toBeGreaterThan(5);
  });
});

describe('evaluateMissions', () => {
  const missions: Mission[] = [
    { kind: 'stars', target: 8, label: '' },
    { kind: 'combo', target: 5, label: '' },
    { kind: 'golden', target: 1, label: '' },
  ];

  it('adds sum kinds over the day and takes the best throw for the others', () => {
    const s = evaluateMissions(missions, [t({ stars: 5, bestCombo: 3 }), t({ stars: 4, bestCombo: 4 })]);
    expect(s.missions.map((m) => m.value)).toEqual([9, 4, 0]);
    expect(s.missions.map((m) => m.done)).toEqual([true, false, false]);
    expect(s.crown).toBe(false);
  });

  it('gives the crown when all three are done', () => {
    const s = evaluateMissions(missions, [t({ stars: 8 }), t({ bestCombo: 5, golden: true })]);
    expect(s.crown).toBe(true);
  });

  it('shows zero progress without throws', () => {
    const s = evaluateMissions(missions, []);
    expect(s.missions.every((m) => m.value === 0 && !m.done)).toBe(true);
    expect(s.crown).toBe(false);
  });

  it('evaluates zone, slams, rocket and perfect', () => {
    const ms: Mission[] = [
      { kind: 'zone', target: 4, label: '' },
      { kind: 'slams', target: 3, label: '' },
      { kind: 'rocket', target: 1, label: '' },
      { kind: 'perfect', target: 1, label: '' },
    ];
    const s = evaluateMissions(ms, [t({ zone: 4, slams: 2, rockets: 1 }), t({ zone: 2, slams: 1, perfect: true })]);
    expect(s.missions.map((m) => m.done)).toEqual([true, true, true, true]);
  });
});

describe('throw facts', () => {
  const day = '2026-11-14';
  const field = generateField(day);

  it('summarises a replay', () => {
    const record = { day, flier: 'balanced' as const, power: 900, angle: 450, inputs: [] };
    const result = simulate(record, field);
    const s = summarizeThrow(record, result, perfectAngleBand(field, 'balanced'));
    expect(s.distance).toBe(result.distance);
    // Stars and the glide's post bonus (POST_GOAL).
    expect(s.stars).toBe(result.events.reduce((n, e) => n + (e.type === 'star' ? 1 : e.type === 'postPass' ? e.stars : 0), 0));
    expect(s.zone).toBeGreaterThanOrEqual(0);
  });

  it('judges PERFECT from gold power and the gold angle band', () => {
    const band = perfectAngleBand(field, 'balanced');
    expect(band).not.toBeNull();
    if (band === null) return;
    const mid = Math.round((band.lo + band.hi) / 2);
    const base = { day, flier: 'balanced' as const, inputs: [] };
    expect(isPerfectLaunch({ ...base, power: LAUNCH.goldPowerFrom, angle: mid }, band)).toBe(true);
    expect(isPerfectLaunch({ ...base, power: LAUNCH.goldPowerFrom - 1, angle: mid }, band)).toBe(false);
    expect(isPerfectLaunch({ ...base, power: 1000, angle: band.hi + 1 }, band)).toBe(false);
  });
});

describe('golden on Golden Day', () => {
  it('a hero hit (a golden bomb) counts as the golden bomb on Golden Day, not on another day', () => {
    const result = () => ({ distance: 500, ticks: 100, events: [{ type: 'hero', tick: 50, x: 200, y: 10, tier: 0, hero: 0, combo: 1 }] }) as unknown as SimResult;
    const rec = (day: string): ThrowRecord => ({ day, flier: 'knight', power: 900, angle: 400, inputs: [] });
    expect(summarizeThrow(rec('2027-01-04'), result(), null).golden).toBe(true);
    expect(summarizeThrow(rec('2026-12-10'), result(), null).golden).toBe(false);
  });
});
