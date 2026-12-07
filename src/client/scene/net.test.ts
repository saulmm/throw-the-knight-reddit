import { describe, expect, it } from 'vitest';
import { dayNumber } from '../../shared/days';
import { dayNo } from './net';
import type { GameScene } from './GameScene';

const scene = (init: { day: string; dayNumber: number } | null): GameScene => ({ net: { start: init === null ? null : { init } } }) as unknown as GameScene;

describe('dayNo', () => {
  it('reads the server number for its own day, so every screen shows the post title\'s number', () => {
    expect(dayNo(scene({ day: '2026-11-15', dayNumber: 2 }), '2026-11-15')).toBe(2);
    expect(dayNo(scene({ day: '2026-11-15', dayNumber: 9 }), '2026-11-15')).toBe(9);
  });

  it('falls back to the shared rule for another day or before init answers', () => {
    expect(dayNo(scene(null), '2026-11-15')).toBe(dayNumber('2026-11-15'));
    expect(dayNo(scene({ day: '2026-11-14', dayNumber: 1 }), '2026-11-15')).toBe(dayNumber('2026-11-15'));
    expect(dayNumber('2026-11-14')).toBe(1);
    expect(dayNumber('2026-11-15')).toBe(2);
  });
});
