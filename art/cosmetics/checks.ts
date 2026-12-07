/**
 * Automatic checks on the baked cosmetics: every pixel in the GBA palette
 * (art/gba/style.ts), no partial alpha, and no pure black.
 */
import { hex } from '../image';
import { paletteHex } from '../gba/style';
import type { Atlas } from './atlas';

const PAL = new Set(paletteHex().map((h) => hex(h).join(',')));

/** Prints problems and returns the number of failures. */
export function checkAtlas(name: string, a: Atlas): number {
  let off = 0;
  let partial = 0;
  let black = 0;
  const d = a.img.data;
  for (let i = 0; i < d.length; i += 4) {
    const alpha = d[i + 3] ?? 0;
    if (alpha === 0) continue;
    if (alpha !== 255) partial++;
    const key = `${d[i]},${d[i + 1]},${d[i + 2]}`;
    if (!PAL.has(key)) off++;
    if (key === '0,0,0') black++;
  }
  const fails = off + partial + black;
  if (fails > 0) console.log(`  ${name}: off-palette ${off}, partial alpha ${partial}, pure black ${black}  FAIL`);
  return fails > 0 ? 1 : 0;
}

/**
 * Frames with opaque pixels on their outer edge: the art is clipped by the
 * frame box. `ground` allows the bottom row (the shadow); `topOnly` checks
 * the top row only (the commander's mallet reaches the sides in the baked art too).
 */
export function checkEdges(name: string, a: Atlas, ground = false, topOnly = false): number {
  const clipped: string[] = [];
  for (const [key, r] of Object.entries(a.json.frames)) {
    let hit = false;
    for (let x = 0; x < r.w && !hit; x++)
      for (const y of ground ? [0] : [0, r.h - 1]) if ((a.img.data[((r.y + y) * a.img.w + r.x + x) * 4 + 3] ?? 0) > 0) hit = true;
    for (let y = 0; y < r.h - (ground ? 1 : 0) && !hit && !topOnly; y++)
      for (const x of [0, r.w - 1]) if ((a.img.data[((r.y + y) * a.img.w + r.x + x) * 4 + 3] ?? 0) > 0) hit = true;
    if (hit) clipped.push(key);
  }
  if (clipped.length > 0) console.log(`  ${name}: ${clipped.length} frames touch the frame edge: ${clipped.slice(0, 8).join(', ')}${clipped.length > 8 ? ', ...' : ''}  FAIL`);
  return clipped.length > 0 ? 1 : 0;
}
