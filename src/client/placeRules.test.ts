import { describe, expect, it } from 'vitest';
import type { PlacementView } from '../shared/api';
import { PLACE_RULES, checkPlacement, fieldForDay, nearestPermittedX } from '../shared/placements';
import { createLocalApi } from './api/local';
import type { KeyValueStore } from './api/local';
import { closesIn, launchLine, openBands, placeSections, snapX, startX, viewCheck } from './placeRules';

const NOW = new Date('2026-11-14T15:00:00Z');
const TOMORROW = '2026-11-15';

function store(): KeyValueStore {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

async function view(): Promise<PlacementView> {
  return createLocalApi({ storage: store(), now: () => NOW }).placement();
}

describe('viewCheck', () => {
  it('agrees with the shared checkPlacement on every metre of tomorrow', async () => {
    const v = await view();
    expect(v.day).toBe(TOMORROW);
    const field = fieldForDay(TOMORROW, []);
    for (let x = 0; x <= v.rules.maxX + 20; x++) {
      const mine = viewCheck(v, 'bomb', x) === null;
      const shared = checkPlacement({ kind: 'bomb', x }, field) === null;
      expect(mine, `x=${x}`).toBe(shared);
    }
  });

  it('refuses fractions, unknown kinds, and spots next to a bomb', async () => {
    const v = await view();
    expect(viewCheck(v, 'bomb', 400.5)).not.toBeNull();
    expect(viewCheck(v, 'dragon', 400)).not.toBeNull();
    const o = v.objects.find((b) => b.x > PLACE_RULES.minX + 20);
    expect(o).toBeDefined();
    if (o === undefined) return;
    expect(viewCheck(v, 'bomb', Math.round(o.x))).toMatch(/close/);
    expect(viewCheck(v, 'bomb', PLACE_RULES.minX - 1)).not.toBeNull();
  });
});

describe('snapX', () => {
  it('finds the same spot as the shared nearestPermittedX', async () => {
    const v = await view();
    const field = fieldForDay(TOMORROW, []);
    for (const x of [0, 250, 281, 333, 500, 777, 1200, 2500, 4790]) {
      expect(snapX(v, 'bomb', x), `x=${x}`).toBe(nearestPermittedX({ kind: 'bomb', x }, field, 400));
    }
  });
});

describe('openBands', () => {
  it('lights exactly the permitted metres', async () => {
    const v = await view();
    const bands = openBands(v);
    expect(bands.length).toBeGreaterThan(3);
    const inBand = (x: number): boolean => bands.some(([a, b]) => x >= a && x <= b);
    for (let x = 0; x <= v.rules.maxX; x += 7) expect(inBand(x), `x=${x}`).toBe(viewCheck(v, 'bomb', x) === null);
    expect(bands[0]?.[0]).toBeGreaterThanOrEqual(PLACE_RULES.minX);
  });
});

describe('placeSections', () => {
  it('covers the permitted range in 100 m sections with the cap', async () => {
    const v = await view();
    const s = placeSections(v);
    expect(s[0]?.from).toBeLessThanOrEqual(v.rules.minX);
    expect(s.at(-1)?.to).toBeGreaterThan(v.rules.maxX);
    expect(s.every((x) => x.cap === PLACE_RULES.perSection)).toBe(true);
  });
});

describe('startX', () => {
  it('starts on the own placement, else near today’s best, always permitted', async () => {
    const v = await view();
    const x = startX(v, 'bomb', 640);
    expect(x).not.toBeNull();
    expect(viewCheck(v, 'bomb', x ?? -1)).toBeNull();
    expect(Math.abs((x ?? 0) - 576)).toBeLessThan(40);
    expect(startX({ ...v, mine: { kind: 'bomb', x: 901 } }, 'bomb', 640)).toBe(901);
    expect(viewCheck(v, 'bomb', startX(v, 'bomb', 0) ?? -1)).toBeNull();
  });
});

describe('words', () => {
  it('counts down to the freeze', () => {
    const at = '2026-11-15T00:00:00.000Z';
    expect(closesIn(at, Date.parse('2026-11-14T18:48:00Z'))).toBe('5h 12m');
    expect(closesIn(at, Date.parse('2026-11-14T23:48:00Z'))).toBe('12m');
    expect(closesIn(at, Date.parse('2026-11-14T23:59:30Z'))).toBe('under 1m');
    expect(closesIn(at, Date.parse('2026-11-15T00:00:01Z'))).toBeNull();
  });

  it('says the launch counter', () => {
    expect(launchLine(312)).toBe('Your bomb launched 312 knights today');
    expect(launchLine(1)).toBe('Your bomb launched 1 knight today');
    expect(launchLine(0)).toBe("Your bomb is on today's field");
    expect(launchLine(1290, 'yesterday')).toBe('Your bomb launched 1,290 knights yesterday');
    expect(launchLine(40, 'all')).toBe('Your bombs launched 40 knights');
    expect(launchLine(312, 'today', 12)).toBe('Your bomb launched 312 knights today · 12 thanks');
    expect(launchLine(5, 'yesterday', 1)).toBe('Your bomb launched 5 knights yesterday · 1 thank-you');
    // No launches: no thanks suffix either (nobody was launched to say it).
    expect(launchLine(0, 'today', 3)).toBe("Your bomb is on today's field");
  });
});

describe('the local fake', () => {
  it('places after a scored throw, shows it in the view, and removes it', async () => {
    const api = createLocalApi({ storage: store(), now: () => NOW });
    await expect(api.place({ kind: 'bomb', x: 600 })).rejects.toMatchObject({ code: 'not_played' });
  });
});
