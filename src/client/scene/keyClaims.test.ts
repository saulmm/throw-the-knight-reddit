import { describe, expect, it } from 'vitest';
import { claimKey, keyClaimed } from './keyClaims';

describe('key claims', () => {
  it('marks only the claimed event: the start press is skipped, the next press is not', () => {
    const start = new Event('keydown');
    const lock = new Event('keydown');
    claimKey(start);
    expect(keyClaimed(start)).toBe(true);
    expect(keyClaimed(lock)).toBe(false);
  });
});
