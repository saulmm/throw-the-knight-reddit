import { describe, expect, it } from 'vitest';
import { UNUSED, UPSCALE, upscaleFor } from './art';

/**
 * Every image the game uploads as a WebGL texture, raw or enlarged, must fit
 * in MAX_TEXTURE_PX on each side: many phone GPUs allow no more, and a larger
 * upload fails with "texImage2D: width or height out of range".
 */
const MAX_TEXTURE_PX = 4096;
/** Landscape files are enlarged this many times (src/client/gba/world.ts BG_UPSCALE). */
const BG_UPSCALE = 2;

type Fs = { readFileSync(path: URL): Uint8Array; readFileSync(path: URL, enc: 'utf8'): string; readdirSync(path: URL): string[]; existsSync(path: URL): boolean };
const fs = (await import('node:fs' as string)) as Fs;
const asset = (path: string): URL => new URL(`../../../assets/${path}`, import.meta.url);

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): { w: number; h: number } {
  const b = fs.readFileSync(asset(path));
  const at = (i: number): number => (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0;
  return { w: at(16), h: at(20) };
}

const pngsIn = (dir: string, re = /\.png$/): string[] => (fs.existsSync(asset(dir)) ? fs.readdirSync(asset(dir)).filter((f) => re.test(f)).map((f) => `${dir}/${f}`) : []);

type Zones = {
  tiles: string[];
  zones: { sky: { file: string }; clouds: { file: string }[]; props: { file: string }[] }[];
};

describe('texture sizes', () => {
  // The images the client globs (import.meta.glob in src/client): each is loaded as a raw texture.
  const loaded = [
    ...pngsIn('landscape'),
    ...fs.readdirSync(asset('landscape')).flatMap((d) => (d.includes('.') ? [] : pngsIn(`landscape/${d}`))),
    ...pngsIn('sprites/gba'),
    ...pngsIn('sprites/gba/ui'),
    ...pngsIn('sprites/splash', /^bg-.*\.png$/),
  ];

  it('finds the game images', () => {
    expect(loaded.length).toBeGreaterThan(50);
  });

  it.each(loaded)('%s fits a phone GPU', (path) => {
    const { w, h } = pngSize(path);
    expect(Math.max(w, h), `${path} is ${w}x${h}`).toBeLessThanOrEqual(MAX_TEXTURE_PX);
  });

  it('enlarged landscape textures (strip tiles, skies, clouds, props) fit a phone GPU', () => {
    const z = JSON.parse(fs.readFileSync(asset('landscape/zones.json'), 'utf8')) as Zones;
    const files = new Set<string>();
    for (const t of z.tiles) files.add(t);
    for (const zone of z.zones) {
      files.add(zone.sky.file);
      for (const c of zone.clouds) files.add(c.file);
      for (const p of zone.props) files.add(p.file);
    }
    const over = [...files].map((f) => ({ f, ...pngSize(`landscape/${f}`) })).filter((s) => Math.max(s.w, s.h) * BG_UPSCALE > MAX_TEXTURE_PX);
    expect(over).toEqual([]);
  });

  it('enlarged sprite sheets fit a phone GPU', () => {
    const over: string[] = [];
    for (const path of pngsIn('sprites/gba')) {
      const name = path.slice(path.lastIndexOf('/') + 1, -4);
      if (UNUSED.has(name)) continue;
      const jsonPath = asset(`sprites/gba/${name}.json`);
      const points = fs.existsSync(jsonPath) ? (JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as { points?: Record<string, unknown> }).points : undefined;
      const k = upscaleFor(name, points ?? {});
      const { w, h } = pngSize(path);
      if (Math.max(w, h) * k > MAX_TEXTURE_PX) over.push(`${name} ${w * k}x${h * k}`);
    }
    const ui = pngSize('sprites/gba/ui/ui.png');
    if (Math.max(ui.w, ui.h) * UPSCALE > MAX_TEXTURE_PX) over.push(`ui ${ui.w * UPSCALE}x${ui.h * UPSCALE}`);
    expect(over).toEqual([]);
  });
});
