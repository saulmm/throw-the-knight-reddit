import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import gifenc from 'gifenc';
import { Img } from './image';
import type { RGB } from './palette';

/**
 * Writes frames as an animated GIF at an integer scale, on a background
 * colour, with each frame held for its ticks of a 60 Hz clock. GIF delays
 * are in hundredths of a second, so short holds are rounded (2 ticks = 30 ms).
 */
export function writeGif(
  path: string,
  frames: readonly Img[],
  holds: readonly number[],
  scale: number,
  background: RGB | Img
): void {
  const first = frames[0];
  if (first === undefined) throw new Error('no frames for gif');
  const w = first.w * scale;
  const h = first.h * scale;
  const palette: number[][] = [];
  const index = new Map<number, number>();
  const idOf = (r: number, g: number, b: number): number => {
    const k = (r << 16) | (g << 8) | b;
    let i = index.get(k);
    if (i === undefined) {
      i = palette.length;
      if (i >= 256) throw new Error('gif needs more than 256 colours');
      palette.push([r, g, b]);
      index.set(k, i);
    }
    return i;
  };
  const enc = gifenc.GIFEncoder();
  frames.forEach((f, fi) => {
    const px = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sx = Math.floor(x / scale);
        const sy = Math.floor(y / scale);
        const i = (sy * f.w + sx) * 4;
        let c: RGB;
        if ((f.data[i + 3] ?? 0) > 0)
          c = [f.data[i] ?? 0, f.data[i + 1] ?? 0, f.data[i + 2] ?? 0];
        else if (!(background instanceof Img)) c = background;
        else {
          const bi = (sy * background.w + sx) * 4;
          c = [
            background.data[bi] ?? 0,
            background.data[bi + 1] ?? 0,
            background.data[bi + 2] ?? 0,
          ];
        }
        px[y * w + x] = idOf(c[0], c[1], c[2]);
      }
    }
    enc.writeFrame(px, w, h, {
      palette: palette.map((p) => [...p]),
      delay: Math.round(((holds[fi] ?? 5) * 1000) / 60),
    });
  });
  enc.finish();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, enc.bytes());
}
