// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scenes: { Events: { POST_UPDATE: 'postupdate' } } } }));
vi.mock('./hud', () => ({ pixelIcon: () => null }));
vi.mock('./replayUi.css', () => ({}));

import { easeSpeed, nextSpeed, replayLabel, replayOptions, replayWho, speedLabel } from './replayUi';

describe('the REPLAY badge', () => {
  it('names the watched player, and the player himself as You', () => {
    expect(replayLabel('sir_bounce', false)).toBe('REPLAY · u/sir_bounce');
    expect(replayLabel('sir_bounce', true)).toBe('REPLAY · You');
    expect(replayWho('you', false)).toBe('You');
  });
});

describe('the replay bar', () => {
  it('steps the speed 1x, 2x, 1x', () => {
    expect(nextSpeed(1)).toBe(2);
    expect(nextSpeed(2)).toBe(1);
    expect(speedLabel(1)).toBe('1x');
    expect(speedLabel(2)).toBe('2x');
  });

  it('shows from the hammer fall to the stop, and not at the watch card', () => {
    expect(replayOptions('fire', true)).toEqual({ bar: true, back: true, speed: true, skip: true });
    expect(replayOptions('flight', true)).toEqual({ bar: true, back: true, speed: true, skip: true });
    expect(replayOptions('landed', true)).toEqual({ bar: true, back: true, speed: false, skip: false });
    expect(replayOptions('result', true).bar).toBe(false);
    expect(replayOptions('angle', true).bar).toBe(false);
  });

  it('has no Back without a way back (a shared-throw post)', () => {
    expect(replayOptions('flight', false)).toEqual({ bar: true, back: false, speed: true, skip: true });
  });

  it('eases the speed with no step, and reaches it; at once with reduced motion', () => {
    let s = 1;
    let worst = 0;
    for (let t = 0; t < 1000; t += 16) {
      const n = easeSpeed(s, 2, 16, false);
      expect(n).toBeGreaterThanOrEqual(s);
      worst = Math.max(worst, n - s);
      s = n;
    }
    expect(s).toBe(2);
    expect(worst).toBeLessThan(0.2);
    expect(easeSpeed(1, 2, 16, true)).toBe(2);
  });
});
