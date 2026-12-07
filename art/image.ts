import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';
import type { RGB } from './palette';

/** An RGBA image. Alpha is 0 or 255 only: pixel art has no partial alpha. */
export class Img {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
    this.data[i + 3] = 255;
  }

  opaque(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
    return (this.data[(y * this.w + x) * 4 + 3] ?? 0) > 0;
  }

  fill(c: RGB): void {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) this.set(x, y, c);
  }

  /** Draws src at (dx, dy), skipping transparent pixels. */
  blit(src: Img, dx: number, dy: number): void {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const i = (y * src.w + x) * 4;
        if ((src.data[i + 3] ?? 0) === 0) continue;
        this.set(dx + x, dy + y, [
          src.data[i] ?? 0,
          src.data[i + 1] ?? 0,
          src.data[i + 2] ?? 0,
        ]);
      }
    }
  }

  /** Nearest-neighbour enlargement by an integer factor. */
  scaled(k: number): Img {
    const out = new Img(this.w * k, this.h * k);
    for (let y = 0; y < out.h; y++) {
      for (let x = 0; x < out.w; x++) {
        const si = (Math.floor(y / k) * this.w + Math.floor(x / k)) * 4;
        const di = (y * out.w + x) * 4;
        for (let c = 0; c < 4; c++) out.data[di + c] = this.data[si + c] ?? 0;
      }
    }
    return out;
  }

  save(path: string): void {
    mkdirSync(dirname(path), { recursive: true });
    const png = new PNG({ width: this.w, height: this.h });
    png.data = Buffer.from(this.data);
    writeFileSync(path, PNG.sync.write(png));
  }

  static load(path: string): Img {
    const png = PNG.sync.read(readFileSync(path));
    const img = new Img(png.width, png.height);
    img.data.set(png.data);
    return img;
  }
}

export function hex(h: string): RGB {
  const n = Number.parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
