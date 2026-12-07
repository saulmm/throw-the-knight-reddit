/**
 * Atlas writers for the cosmetics. Same JSON shape as art/gba/sheet.ts
 * ({ image, frames, anims, points }) so the game's sheet loader reads them.
 *
 * Knight layer atlases hold one row per layer key, each row with every
 * knight frame in the order of rig.ts FRAMES. Frame names are
 * `<layerKey>/<anim>-<i>`. The animations are the same for every row and
 * are listed once in points.knightAnims ({ count, holds }); `anims` is empty.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Img } from '../image';
import { ANIMS, BOX_H, BOX_W, CENTRE, FRAMES } from './rig';
import { savePng8 } from './png8';

export const OUT = 'assets/sprites/gba/cosmetics';
const GAP = 1;

export type Rect = { x: number; y: number; w: number; h: number };
export type AtlasJson = {
  image: string;
  frames: Record<string, Rect>;
  anims: Record<string, { frames: string[]; holds: number[] }>;
  points: Record<string, unknown>;
};
export type Atlas = { img: Img; json: AtlasJson };

export type LayerRow = { key: string; frames: readonly Img[] };

/** Builds one knight layer atlas in memory. */
export function layerAtlas(name: string, rows: readonly LayerRow[], points: Record<string, unknown> = {}): Atlas {
  const w = FRAMES.length * (BOX_W + GAP) + GAP;
  const h = rows.length * (BOX_H + GAP) + GAP;
  const img = new Img(w, h);
  const frames: Record<string, Rect> = {};
  const anims: AtlasJson['anims'] = {};
  rows.forEach((row, r) => {
    if (row.frames.length !== FRAMES.length) throw new Error(`${name}/${row.key}: ${row.frames.length} frames, expected ${FRAMES.length}`);
    const y = GAP + r * (BOX_H + GAP);
    FRAMES.forEach((f, n) => {
      const x = GAP + n * (BOX_W + GAP);
      const im = row.frames[n];
      if (im === undefined) return;
      img.blit(im, x, y);
      frames[`${row.key}/${f.key}`] = { x, y, w: BOX_W, h: BOX_H };
    });
  });
  // The animations are the same for every row, so they are listed once: frame `<key>/<anim>-<i>` for i below count.
  const knightAnims = Object.fromEntries(ANIMS.map((a) => [a.name, { count: a.poses.length, holds: a.holds }]));
  return { img, json: { image: `${name}.png`, frames, anims, points: { box: [BOX_W, BOX_H], centre: CENTRE, knightAnims, keys: rows.map((r) => r.key), ...points } } };
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

/** Packs whole-sprite sheets (trails, flags, catapults, commanders): one row per animation, rows grouped by prefix. */
export function setAtlas(name: string, sets: readonly FrameSet[], points: Record<string, unknown> = {}): Atlas {
  const w = Math.max(...sets.map((s) => s.frames.reduce((a, f) => a + f.w + GAP, GAP)));
  const h = sets.reduce((a, s) => a + Math.max(...s.frames.map((f) => f.h)) + GAP, GAP);
  const img = new Img(w, h);
  const frames: Record<string, Rect> = {};
  const anims: AtlasJson['anims'] = {};
  let y = GAP;
  for (const s of sets) {
    if (s.holds.length !== s.frames.length) throw new Error(`${name}/${s.name}: ${s.holds.length} holds for ${s.frames.length} frames`);
    let x = GAP;
    const keys: string[] = [];
    s.frames.forEach((f, i) => {
      img.blit(f, x, y);
      const key = `${s.name}-${i}`;
      frames[key] = { x, y, w: f.w, h: f.h };
      keys.push(key);
      x += f.w + GAP;
    });
    anims[s.name] = { frames: keys, holds: s.holds };
    y += Math.max(...s.frames.map((f) => f.h)) + GAP;
  }
  return { img, json: { image: `${name}.png`, frames, anims, points } };
}

export function saveAtlas(name: string, a: Atlas, dir = OUT): void {
  mkdirSync(dir, { recursive: true });
  savePng8(a.img, `${dir}/${name}.png`);
  writeFileSync(`${dir}/${name}.json`, JSON.stringify(a.json) + '\n');
}

/** Cuts one frame out of an atlas. */
export function cut(a: Atlas, frame: string): Img {
  const r = a.json.frames[frame];
  if (r === undefined) throw new Error(`no frame ${frame} in ${a.json.image}`);
  const out = new Img(r.w, r.h);
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const i = ((r.y + y) * a.img.w + r.x + x) * 4;
      if ((a.img.data[i + 3] ?? 0) === 0) continue;
      out.set(x, y, [a.img.data[i] ?? 0, a.img.data[i + 1] ?? 0, a.img.data[i + 2] ?? 0]);
    }
  return out;
}
