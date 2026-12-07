/**
 * The journey panorama for the banners: from the castle camp to the Edge of
 * the World in one strip, built from the game's own baked journey strips
 * (assets/landscape/strip-*.png).
 *
 * The real journey is thousands of pixels long, so the panorama is a row of
 * windows. Each window is centred on one drawn zone join of the strips, so
 * the strips' own transition pieces carry each change of zone, and two
 * neighbouring windows meet inside the same zone. Each layer is sampled at
 * its own join position (its parallax), so all layers change zone on the
 * same column. Nothing is stretched: every pixel is a strip pixel.
 *
 * The skies are the zone sky pictures; where two skies meet, an ordered
 * 4x4 dither crosses from one to the other over a band of columns. That is
 * a pixel-art technique on the palette, not a blur.
 */
import { readFileSync } from 'node:fs';
import { Img, hex, pixel } from './lib';
import { ZONES, zoneLayers } from './scene';

type StripInfo = { file: string; parallax: number; originPx: number; widthPx: number; heightPx: number; baseline: number; topEdge?: number };
const STRIPS = (JSON.parse(readFileSync('assets/landscape/zones.json', 'utf8')) as { strips: Record<'far' | 'mid' | 'ground', StripInfo> }).strips;
const PXM = 8;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export type Panorama = {
  img: Img;
  /** Ground row. */
  gy: number;
  /** Column where each zone starts, in panorama space (index = zone). */
  starts: number[];
};

/**
 * Builds a w x h panorama with the walking line on row gy.
 * `widths` gives the width of each window; window 0 starts in the camp at
 * `campFrom` metres, windows 1..7 are centred on the joins, the last
 * window shows the end of the Edge.
 */
export function panorama(w: number, h: number, gy: number, opts: { split?: number[]; band?: number } = {}): Panorama {
  const ground = Img.load(`assets/landscape/${STRIPS.ground.file}`);
  const gInfo = STRIPS.ground;
  const n = ZONES.length;
  const joinsAt = opts.split ?? ZONES.slice(1).map((_, i) => Math.round(((i + 1) * w) / n));
  const band = opts.band ?? 28;
  /** Per-zone offsets into the far and mid tiles, picked by eye so each window shows a landmark, not a flat mass. */
  const OFF: Record<string, [number, number]> = { camp: [0, 0], fields: [211, 157], village: [422, 314], wood: [633, 620], fen: [844, 628], moor: [1055, 785], coast: [1266, 942], edge: [1477, 1099] };
  const layers = ZONES.map((z) => zoneLayers(z, gy, { far: OFF[z.id]?.[0] ?? 0, mid: OFF[z.id]?.[1] ?? 0, ground: 0 }));
  const out = new Img(w, h);
  for (let x = 0; x < w; x++) {
    let k = 0;
    let best = Infinity;
    joinsAt.forEach((jx, i) => {
      const d = Math.abs(x - jx);
      if (d < best) {
        best = d;
        k = i;
      }
    });
    const jx = joinsAt[k] ?? 0;
    const startM = ZONES[k + 1]?.startM ?? 0;
    const t = (x - jx + band / 2) / band;
    const u = Math.round(startM * PXM + gInfo.originPx + (x - jx));
    for (let y = 0; y < h; y++) {
      const v = y - (gy - gInfo.topEdge!);
      const g = v >= 0 && v < gInfo.heightPx ? pixel(ground, u, v) : null;
      if (g !== null) {
        out.set(x, y, g);
        continue;
      }
      if (v >= gInfo.heightPx) {
        out.set(x, y, pixel(ground, u, gInfo.heightPx - 1) ?? hex('#9e5942'));
        continue;
      }
      let zi: number;
      if (t <= 0) zi = k;
      else if (t >= 1) zi = k + 1;
      else zi = (BAYER[(y % 4) * 4 + (x % 4)] ?? 0) / 16 < t ? k + 1 : k;
      const L = layers[zi];
      if (L === undefined) continue;
      out.set(x, y, L.mid(x, y) ?? L.far(x, y) ?? L.sky(x, y) ?? hex('#77aee6'));
    }
  }
  return { img: out, gy, starts: [0, ...joinsAt] };
}
