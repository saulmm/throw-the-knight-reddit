/**
 * An indexed (8-bit palette) PNG writer. Pixel art with a fixed palette
 * needs one byte per pixel instead of four, so the baked cosmetics stay
 * small. Index 0 is transparent. Browsers and pngjs read these files.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';
import type { Img } from '../image';

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf: Uint8Array): number {
  let c = -1;
  for (const b of buf) c = (CRC[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Encodes an image with fewer than 256 opaque colours as an indexed PNG. */
export function encodePng8(img: Img): Buffer {
  const index = new Map<number, number>();
  const pal: number[] = [0];
  const rows = Buffer.alloc((img.w + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    rows[y * (img.w + 1)] = 0;
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      let v = 0;
      if ((img.data[i + 3] ?? 0) > 0) {
        const c = ((img.data[i] ?? 0) << 16) | ((img.data[i + 1] ?? 0) << 8) | (img.data[i + 2] ?? 0);
        let k = index.get(c);
        if (k === undefined) {
          k = pal.length;
          if (k > 255) throw new Error('more than 255 colours');
          index.set(c, k);
          pal.push(c);
        }
        v = k;
      }
      rows[y * (img.w + 1) + 1 + x] = v;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0);
  ihdr.writeUInt32BE(img.h, 4);
  ihdr.set([8, 3, 0, 0, 0], 8);
  const plte = Buffer.alloc(pal.length * 3);
  pal.forEach((c, k) => plte.set([(c >> 16) & 255, (c >> 8) & 255, c & 255], k * 3));
  const trns = Buffer.from([0]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    chunk('tRNS', trns),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

export function savePng8(img: Img, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePng8(img));
}
