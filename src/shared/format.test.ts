import { describe, expect, it } from 'vitest';
import { group1, groupInt } from './format';

describe('number formatting', () => {
  it('matches en-US toLocaleString', () => {
    for (const n of [0, 7, 999, 1000, 1204, 12345, 999999, 1234567]) expect(groupInt(n)).toBe(n.toLocaleString('en-US'));
    for (const n of [0, 0.04, 0.05, 9.95, 1204.56, 1204.6, 12345.05, 999999.96])
      expect(group1(n)).toBe(n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  });
});
