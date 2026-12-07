/**
 * The loading screen's tiny sheet, inlined in src/client/game.html as a data URI so it paints with no request:
 * the logo (57 x 30) at the top left, and the knight's five fly frames (24 x 24 each) on the row under it, cut from
 * the splash atlas. Run: npx tsx scripts/loader-sheet.ts (it rewrites the data URI between the LOADER-SHEET marks).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const atlas = PNG.sync.read(readFileSync('assets/sprites/splash/atlas.png'));
const cuts: [number, number, number, number, number, number][] = [
  [298, 268, 57, 30, 0, 0],
  ...[26, 51, 76, 101, 126].map((x, i): [number, number, number, number, number, number] => [x, 330, 24, 24, i * 24, 30]),
];
const out = new PNG({ width: 120, height: 54 });
for (const [sx, sy, w, h, dx, dy] of cuts)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = ((sy + y) * atlas.width + sx + x) * 4;
      const b = ((dy + y) * out.width + dx + x) * 4;
      for (let k = 0; k < 4; k++) out.data[b + k] = atlas.data[a + k] ?? 0;
    }
const uri = `data:image/png;base64,${PNG.sync.write(out).toString('base64')}`;
const file = 'src/client/game.html';
const html = readFileSync(file, 'utf8');
const next = html.replace(/\/\* LOADER-SHEET \*\/url\([^)]*\)/, `/* LOADER-SHEET */url(${uri})`);
if (next === html && !html.includes(uri)) throw new Error('no LOADER-SHEET mark in game.html');
writeFileSync(file, next);
console.log(`loader sheet ${uri.length} bytes as a data URI`);
