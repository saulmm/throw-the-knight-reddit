import { describe, expect, it } from 'vitest';
import { FIELD_LENGTH } from './field';
import { BEYOND_TIER, LOOP, TIER_STARTS, ZONE_COUNT, allOrders, biomeAt, dayZones, loopAt, orderKey, tierAt, zoneIndexAt, zoneListIndex, zoneOrder } from './zones';

// From ZONES6_SINCE: the days before it keep the next12 walk (src/server/test/zones6-freeze.test.ts).
const days = Array.from({ length: 240 }, (_, i) => new Date(Date.UTC(2026, 10, 28 + i)).toISOString().slice(0, 10));

describe('tiers', () => {
  it('cover the field in order from 0 m', () => {
    expect(TIER_STARTS[0]).toBe(0);
    for (let i = 1; i < TIER_STARTS.length; i++) expect(TIER_STARTS[i]!).toBeGreaterThan(TIER_STARTS[i - 1]!);
    expect(TIER_STARTS[TIER_STARTS.length - 1]!).toBeLessThan(FIELD_LENGTH);
  });

  it('give the tier of a distance', () => {
    expect(tierAt(-5)).toBe(0);
    TIER_STARTS.forEach((m, i) => {
      expect(tierAt(m)).toBe(i);
      if (i > 0) expect(tierAt(m - 0.01)).toBe(i - 1);
    });
    // Past the Edge: the Beyond bridge, then the slots again (LOOP).
    expect(zoneIndexAt(LOOP.start + 10)).toBe(BEYOND_TIER);
    expect(zoneIndexAt(LOOP.start + LOOP.bridge + 10)).toBe(1);
    expect(zoneIndexAt(LOOP.start + LOOP.period + 10)).toBe(BEYOND_TIER);
    expect(zoneIndexAt(LOOP.start + LOOP.period - 10)).toBe(BEYOND_TIER - 1);
  });
});

describe('zone order', () => {
  it('keeps the Camp first, the Edge and the Beyond last, and calm bands before wild ones', () => {
    for (const d of days) {
      const o = zoneOrder(d);
      expect(o).toHaveLength(ZONE_COUNT);
      expect(o[0]).toBe('camp');
      expect(o[7]).toBe('edge');
      expect(o[8]).toBe('beyond');
      expect(new Set(o.slice(1, 4)).size).toBe(3);
      expect(new Set(o.slice(4, 7)).size).toBe(3);
      for (const id of o.slice(1, 4)) expect(['fields', 'village', 'wood', 'dunes', 'temple']).toContain(id);
      for (const id of o.slice(4, 7)) expect(['fen', 'moor', 'coast', 'grove', 'ridge', 'ember', 'crystal', 'reef', 'forge', 'banquet']).toContain(id);
    }
  });

  it('is the same for the same day and shows every order over time', () => {
    expect(zoneOrder('2026-12-01')).toEqual(zoneOrder('2026-12-01'));
    const seen = new Set(days.map((d) => orderKey(zoneOrder(d))));
    expect(seen.size).toBe(allOrders().length);
    expect(allOrders()).toHaveLength(200);
    expect(new Set(allOrders().map(orderKey)).size).toBe(200);
  });

  it('shows each biome of a band equally often on each of its slots', () => {
    const count = new Map<string, number>();
    for (const o of allOrders()) o.forEach((id, slot) => count.set(`${id}@${slot}`, (count.get(`${id}@${slot}`) ?? 0) + 1));
    // Band A: 5 biomes, each on each slot in 40 of the 200 orders; band B: 10 biomes, 20 each.
    for (const id of ['fields', 'village', 'wood', 'dunes', 'temple']) for (const slot of [1, 2, 3]) expect(count.get(`${id}@${slot}`)).toBe(40);
    for (const id of ['fen', 'moor', 'coast', 'grove', 'ridge', 'ember', 'crystal', 'reef', 'forge', 'banquet']) for (const slot of [4, 5, 6]) expect(count.get(`${id}@${slot}`)).toBe(20);
  });

  it('changes the first biome of both bands every day', () => {
    for (let i = 1; i < days.length; i++) {
      const a = zoneOrder(days[i - 1]!);
      const b = zoneOrder(days[i]!);
      expect(b[1]).not.toBe(a[1]);
      expect(b[4]).not.toBe(a[4]);
    }
  });

  it('places the biomes on the tiers, then loops: a Beyond bridge and the day\'s slots 1 to 7 again, to the field end', () => {
    const day = '2026-12-01';
    const z = dayZones(day, FIELD_LENGTH);
    const order = zoneOrder(day);
    expect(z[3]?.startM).toBe(440);
    expect(z[8]).toMatchObject({ id: 'beyond', startM: LOOP.start, endM: LOOP.start + LOOP.bridge });
    expect(z[9]?.id).toBe(order[1]);
    expect(z[15]?.id).toBe('edge');
    expect(z[16]?.startM).toBe(LOOP.start + LOOP.period);
    expect(z[z.length - 1]?.endM).toBe(FIELD_LENGTH);
    for (let i = 1; i < z.length; i++) expect(z[i]?.startM).toBe(z[i - 1]?.endM);
    // zoneListIndex agrees with the list everywhere.
    for (let m = 0; m < FIELD_LENGTH; m += 37) {
      const i = zoneListIndex(m);
      expect(m >= (z[i]?.startM ?? -1) && m < (z[i]?.endM ?? -1), `${m} m in zone ${i}`).toBe(true);
      expect(biomeAt(order, m)).toBe(z[i]?.id);
    }
    expect(loopAt(100)).toBe(0);
    expect(loopAt(LOOP.start + LOOP.bridge + 1)).toBe(1);
    expect(loopAt(LOOP.start + LOOP.period + LOOP.bridge + 1)).toBe(2);
  });
});
