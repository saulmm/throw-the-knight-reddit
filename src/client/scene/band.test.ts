import { describe, expect, it } from 'vitest';
import { fieldForDay } from '../../shared/placements';
import { perfectAngleBand } from '../../shared/sim/aim';
import { throwField } from '../../shared/sim/vary';
import { checkThrow } from '../../shared/api';
import { bandLater, bandNow, knownBand } from './band';

describe('the gold band of a throw field (perf12)', () => {
  const field = fieldForDay('2026-11-29', []);

  it('is the same band on a structured clone, as the band worker receives it', () => {
    for (const i of [0, 1, 2]) {
      const tf = throwField(field, i);
      expect(perfectAngleBand(structuredClone(tf), 'knight')).toEqual(perfectAngleBand(tf, 'knight'));
    }
  });

  it('is kept per field object and flier once found', async () => {
    const tf = throwField(field, 1);
    expect(knownBand(tf, 'knight')).toBeUndefined();
    const b = await bandLater(tf, 'knight');
    expect(b).toEqual(perfectAngleBand(tf, 'knight'));
    expect(knownBand(tf, 'knight')).toEqual(b);
    expect(bandNow(tf, 'knight')).toEqual(b);
  });

  it('gives checkThrow the same summary when the caller passes the band', () => {
    const record = { day: field.day, flier: 'knight' as const, power: 960, angle: 420, inputs: [] };
    const plain = checkThrow([], record, field);
    const given = checkThrow([], record, field, perfectAngleBand(structuredClone(throwField(field, 0)), 'knight'));
    expect(given).toEqual(plain);
  });
});
