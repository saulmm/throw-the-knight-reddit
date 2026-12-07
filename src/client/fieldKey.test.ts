import { describe, expect, it } from 'vitest';
import { fieldForDay } from '../shared/placements';
import { fieldKey } from './fieldKey';

describe('the field built in a worker', () => {
  it('crosses by structured clone unchanged, so a throw on it plays the same', () => {
    const f = fieldForDay('2026-11-19', []);
    expect(structuredClone(f)).toEqual(f);
  });

  it('has the key the field cache uses', () => {
    expect(fieldKey('2026-11-19', [])).toBe('2026-11-19|');
    expect(fieldKey('2026-11-19', [{ id: 'a', kind: 'bomb', x: 300 }, { id: 'b', kind: 'balloon', x: 410, y: 12 }])).toBe('2026-11-19|a:bomb:300:,b:balloon:410:12');
  });
});
