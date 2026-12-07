import { describe, expect, it } from 'vitest';
import { packFrames } from './bake';

type Rect = { x: number; y: number; w: number; h: number };
const JSONS = import.meta.glob('../../../assets/sprites/gba/**/*.json', { eager: true, import: 'default' }) as Record<string, { frames?: Record<string, Rect> }>;

/** Width and height from a PNG's IHDR chunk. */
type Fs = { readFileSync(path: URL): Uint8Array; existsSync(path: URL): boolean };
const fs = (await import('node:fs' as string)) as Fs;
function pngSize(json: string): { w: number; h: number } | null {
  const url = new URL(json.replace(/\.json$/, '.png'), import.meta.url);
  if (!fs.existsSync(url)) return null;
  const b = fs.readFileSync(url);
  const at = (i: number): number => (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0;
  return { w: at(16), h: at(20) };
}

describe('packFrames', () => {
  const sheets = Object.entries(JSONS).filter(([, j]) => j.frames !== undefined);
  it('finds the sheets', () => expect(sheets.length).toBeGreaterThan(40));
  for (const [path, json] of sheets) {
    const size = pngSize(path);
    if (size === null) continue;
    it(`packs ${path.split('/').pop()} with a free pixel around every frame, never larger`, () => {
      const frames = Object.values(json.frames ?? {});
      const p = packFrames(frames, size.w, size.h, 682);
      expect(p.w * p.h).toBeLessThanOrEqual(size.w * size.h);
      const placed = [...new Map(frames.map((r) => [`${r.x},${r.y},${r.w},${r.h}`, r])).entries()].map(([k, r]) => ({ ...r, ...p.at.get(k)! }));
      for (const a of placed) {
        expect(a.x).toBeGreaterThanOrEqual(p.w === size.w && p.h === size.h ? 0 : 1);
        expect(a.x + a.w).toBeLessThanOrEqual(p.w);
        expect(a.y + a.h).toBeLessThanOrEqual(p.h);
        for (const b of placed) {
          if (a === b) continue;
          // One pixel apart at least (the authored sheets keep the same gap).
          const apart = a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y;
          expect(apart).toBe(true);
        }
      }
    });
  }
});
