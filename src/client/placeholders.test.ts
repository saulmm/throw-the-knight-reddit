import { describe, expect, it } from 'vitest';

/** Every client source as text (Vite's raw glob), tests excluded. */
const SOURCES = import.meta.glob(['./**/*.ts', './**/*.css', '!./**/*.test.ts'], { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

describe('client text', () => {
  it('names the real subreddit, never a placeholder, so local captures match Reddit', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20);
    expect(Object.entries(SOURCES).filter(([, t]) => /yoursub/i.test(t)).map(([p]) => p)).toEqual([]);
  });
});
