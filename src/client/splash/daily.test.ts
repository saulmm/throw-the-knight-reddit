import { describe, expect, it, vi } from 'vitest';
import { addDays } from '../../shared/days';
import { dailyCast } from '../../shared/sim/fliers';
import { generateField } from '../../shared/sim/field';
import { BIOMES, ZONES6_SINCE, zoneOrder } from '../../shared/sim/zones';
import { BOMB_GROUPS, OP_POSES, cycle, dailyLook, dayIndex, dayWind } from './daily';

vi.stubGlobal('window', { location: { search: '' } });

describe('splash daily look', () => {
  it('finds the same wind as the day field, every theme day of a cycle and more', () => {
    for (let i = 0; i < 45; i++) {
      const d = addDays('2026-11-15', i);
      expect(dayWind(d)).toBe(generateField(d).wind);
    }
  });

  it('never repeats a value on two days in a row', () => {
    for (const n of [4, 5, 11]) {
      for (let d = 20000; d < 20400; d++) {
        expect(cycle(d, n, 'x')).not.toBe(cycle(d - 1, n, 'x'));
        if (n > 4) expect(cycle(d, n, 'x')).not.toBe(cycle(d - 2, n, 'x'));
      }
    }
  });

  it('changes the land, the time of day, the operator, the extra, and the bucket each day', () => {
    let prev = dailyLook('2026-11-01');
    for (let i = 1; i < 45; i++) {
      const cur = dailyLook(addDays('2026-11-01', i));
      expect(cur.zone).not.toBe(prev.zone);
      expect(cur.daylight).not.toBe(prev.daylight);
      expect(cur.op).not.toBe(prev.op);
      expect(cur.extra).not.toBe(prev.extra);
      expect(`${cur.flier}|${cur.beside ?? ''}`).not.toBe(`${prev.flier}|${prev.beside ?? ''}`);
      if (cur.twist !== 'bombRain' && cur.twist !== 'giantDay' && prev.twist !== 'bombRain' && prev.twist !== 'giantDay')
        expect(cur.bombs).not.toBe(prev.bombs);
      prev = cur;
    }
  });

  it('shows every land, pose, and bomb group, and the beyond never', () => {
    const lands = new Set<string>();
    const ops = new Set<string>();
    const bombs = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const l = dailyLook(addDays('2026-11-01', i));
      lands.add(l.zone);
      ops.add(l.op);
      bombs.add(l.bombs);
    }
    expect(lands.size).toBeGreaterThanOrEqual(16);
    expect(lands.has('beyond')).toBe(false);
    expect(ops.size).toBe(OP_POSES.length);
    expect(bombs.size).toBe(BOMB_GROUPS.length);
  });

  it('seats the knight on most days and a guest of the day cast on every third', () => {
    let guests = 0;
    for (let i = 0; i < 45; i++) {
      const day = addDays('2026-11-01', i);
      const l = dailyLook(day);
      const cast = dailyCast(day);
      expect(cast).toContain(l.flier);
      if (l.beside !== null) {
        expect(cast).toContain(l.beside);
        expect(l.beside).not.toBe(l.flier);
      }
      if (l.flier !== 'knight') guests++;
    }
    expect(guests).toBe(15);
  });

  it('keeps the old seeded land before ZONES6_SINCE, except a new land, which falls back to one of the day field', () => {
    const lands = BIOMES.filter((b) => b.id !== 'beyond');
    const fresh = ['reef', 'forge', 'banquet', 'temple'];
    let kept = 0;
    for (let i = 1; i <= 60; i++) {
      const d = addDays(ZONES6_SINCE, -i);
      const old = lands[cycle(dayIndex(d), lands.length, 'splash-land')]?.id ?? '';
      const z = dailyLook(d).zone;
      if (!fresh.includes(old)) {
        expect(z).toBe(old);
        kept++;
      } else {
        expect(fresh).not.toContain(z);
        expect(zoneOrder(d).slice(1, 8)).toContain(z);
      }
    }
    expect(kept).toBeGreaterThan(40);
  });

  it('never shows one land on two days in a row across ZONES6_SINCE', () => {
    for (let i = -60; i < 40; i++) expect(dailyLook(addDays(ZONES6_SINCE, i)).zone).not.toBe(dailyLook(addDays(ZONES6_SINCE, i + 1)).zone);
  });

  it('features a land of the day field from ZONES6_SINCE, each new land on several days, never the same within three days', () => {
    const count: Record<string, number> = {};
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const d = addDays(ZONES6_SINCE, i);
      const z = dailyLook(d).zone;
      expect(zoneOrder(d).slice(1, 8)).toContain(z);
      expect(seen.slice(-2)).not.toContain(z);
      seen.push(z);
      count[z] = (count[z] ?? 0) + 1;
    }
    for (const z of ['reef', 'forge', 'temple']) expect(count[z] ?? 0).toBeGreaterThanOrEqual(3);
    // The indoor Banquet never leads the splash (user, 2026-12-07).
    expect(count['banquet'] ?? 0).toBe(0);
    expect(Object.keys(count).length).toBeGreaterThanOrEqual(12);
  });
});
