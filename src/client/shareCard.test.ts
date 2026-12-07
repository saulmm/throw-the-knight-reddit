import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../shared/sim/types';
import { postLinkOf, shareBars, shareCard, sharePath, type ShareSummary } from './shareCard';

const ev = (type: string, extra: Record<string, unknown> = {}): SimEvent => ({ type, tick: 0, x: 0, y: 0, tier: 0, ...extra }) as unknown as SimEvent;
const blast = ev('blast', { object: 0, combo: 1, slam: false });

const base: ShareSummary = {
  dayN: 11,
  theme: { id: 'bombRain', name: 'Balloon Day' },
  practice: false,
  distance: 1247.6,
  events: [ev('launch'), blast, blast, ev('dragonBoard', { combo: 2 }), blast, ev('hero', { hero: 0, combo: 3 }), ev('lava', { lava: 0 }), ev('groundHit')],
  combo: 8,
  dayDistances: [310, 640, 980, 455, 1247.6],
  throwsPerDay: 5,
  subreddit: 'ThrowTheKnight',
};

describe('shareCard', () => {
  it('writes the daily card from the throw summary', () => {
    expect(shareCard(base)).toBe(
      ['Throw the Knight · Day 11 · Balloon Day 🎈', '🏰💣💣🐉💣🎈🌋 1,247 m  🔥x8', 'Best of 5: ▃▅▆▄█', 'Can you beat 1,247 m?', 'r/ThrowTheKnight'].join('\n')
    );
  });

  it('links the day\'s post when the client knows it', () => {
    const t = shareCard({ ...base, postLink: 'https://redd.it/1abc23' });
    expect(t.split('\n').slice(-2)).toEqual(['Can you beat 1,247 m?', 'https://redd.it/1abc23']);
    expect(postLinkOf('t3_1abc23')).toBe('https://redd.it/1abc23');
    expect(postLinkOf('1abc23')).toBe('https://redd.it/1abc23');
    expect(postLinkOf(undefined)).toBeUndefined();
    expect(postLinkOf('t3_bad/id')).toBeUndefined();
  });

  it('dares with the day\'s best on the result card and later end cards', () => {
    expect(shareCard({ ...base, dayBest: true }).split('\n')[3]).toBe('My best today: 1,247 m. Can you beat it?');
  });

  it('is deterministic and short', () => {
    const many = { ...base, events: Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? ev('rocketStart', { object: 0, combo: 1 }) : blast)) };
    for (const s of [base, many]) {
      const t = shareCard(s);
      expect(shareCard(s)).toBe(t);
      expect(t.split('\n').length).toBeLessThanOrEqual(5);
      expect(t.length).toBeLessThan(280);
    }
  });

  it('marks practice, a plain day, a small combo and throws not thrown yet', () => {
    const t = shareCard({ ...base, theme: null, practice: true, combo: 3, events: [blast, ev('hero', { hero: 0, combo: 1 })], dayDistances: [500, 250] });
    expect(t).toBe(['Throw the Knight · Day 11 · practice', '🏰💣⭐ 1,247 m  💥x3', 'Best of 5: █▅···', 'Can you beat 1,247 m?', 'r/ThrowTheKnight'].join('\n'));
  });

  it('groups long runs and cuts a long path in the middle', () => {
    expect(sharePath([blast, blast, blast, blast, blast], '⭐')).toBe('💣×5');
    const long = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? blast : ev('spring', { object: 0, combo: 1 })));
    expect(sharePath(long, '⭐')).toBe('💣🌀💣🌀…🌀💣🌀💣🌀');
  });

  it('draws no bars before the first scored throw', () => {
    expect(shareBars([], 5)).toBe('·····');
  });
});
