import { describe, expect, it } from 'vitest';
import { LOOP } from '../../shared/sim/zones';
import { lapAt, lapLabel } from './laps';

describe('lapAt', () => {
  it('counts the first journey as lap 1 and each Beyond bridge as the start of the next lap', () => {
    expect(lapAt(0)).toBe(1);
    expect(lapAt(LOOP.start - 0.1)).toBe(1);
    expect(lapAt(LOOP.start)).toBe(2);
    expect(lapAt(LOOP.start + LOOP.bridge + 10)).toBe(2);
    expect(lapAt(LOOP.start + LOOP.period - 0.1)).toBe(2);
    expect(lapAt(LOOP.start + LOOP.period)).toBe(3);
  });
  it('reuses one label string per lap', () => {
    expect(lapLabel(3)).toBe('LAP 3');
    expect(lapLabel(3)).toBe(lapLabel(3));
  });
});
