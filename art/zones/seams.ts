/**
 * Seam review: each tiled layer drawn across its wrap point (last 48 px of
 * one tile, first 48 px of the next), stacked, at 2x. npx tsx art/zones/seams.ts
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas } from './canvas';
import { upscale } from './compose';
import { c } from './pal';
import { camp } from './camp';
import { fields } from './fields';
import { village } from './village';
import { wood } from './wood';
import { fen } from './fen';
import { moor } from './moor';
import { coast } from './coast';
import { edge } from './edge';

const zones = [camp, fields, village, wood, fen, moor, coast, edge].map((f) => f());
const strips: Canvas[] = [];
for (const z of zones) {
  const layers = [z.sky, ...z.layers.map((l) => l.cv), z.ground.cv];
  for (const l of layers) {
    const h = Math.min(l.h, 160);
    const y0 = l.h - h;
    const s = new Canvas(96, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < 96; x++) s.set(x, y, l.get(l.w - 48 + x, y0 + y));
    strips.push(s);
  }
}
const cols = 8;
const rows = Math.ceil(strips.length / cols);
const out = new Canvas(cols * 100, rows * 164);
out.fill(c('ink', 1));
strips.forEach((s, i) => {
  out.blit(s, (i % cols) * 100, Math.floor(i / cols) * 164);
  // Mark the seam with a tick above and below.
  out.set((i % cols) * 100 + 48, Math.floor(i / cols) * 164 + 161, c('fire', 2));
});
const docs = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'gba', 'zones');
upscale(out, 2).save(join(process.argv[2] ?? docs, 'seams.png'));
