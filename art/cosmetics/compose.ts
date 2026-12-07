/**
 * The reference compositor: one knight sheet from a loadout.
 *
 * A knight frame is six sprites from four atlases, drawn in this order at
 * the same position (every frame is BOX_W x BOX_H with the body centre at
 * CENTRE):
 *   1. knight-armour  `shadow/<frame>`
 *   2. knight-cape    `<cape>/<frame>`
 *   3. knight-armour  `<armour>/body/<frame>`
 *   4. knight-helmet  `<helmet>/<frame>`, or `<helmet>@<armour>/<frame>` when
 *                     the helmet is in points.tinted
 *   5. knight-plume   `<plume>/<frame>`, moved by the helmet atlas's
 *                     points.plumeOffset[<helmet>][<frame>] = [dx, dy]
 *   6. knight-armour  `<armour>/hands/<frame>`
 * `<frame>` is `<anim>-<i>` with the same animation names, frame counts,
 * and holds as the baked knight sheets (knight-balanced.json).
 *
 * knightDrawList() is the whole rule and has no image code: the game can
 * copy it and draw the list onto a canvas once per loadout change.
 */
import { readFileSync } from 'node:fs';
import { Img } from '../image';
import { OUT, cut, type Atlas, type AtlasJson } from './atlas';
import { ANIMS, BOX_H, BOX_W, CENTRE, FRAMES } from './rig';

export type KnightLoadout = { helmet: string; plume: string; cape: string; armour: string };

export type KnightAtlasName = 'knight-armour' | 'knight-cape' | 'knight-helmet' | 'knight-plume';

export type DrawStep = { atlas: KnightAtlasName; frame: string; dx: number; dy: number };

/** The six sprites of one knight frame, back to front. Needs only the helmet atlas's points. */
export function knightDrawList(l: KnightLoadout, frame: string, helmetPoints: { tinted: readonly string[]; plumeOffset: Record<string, Record<string, readonly [number, number]>> }): DrawStep[] {
  const helmetKey = helmetPoints.tinted.includes(l.helmet) ? `${l.helmet}@${l.armour}` : l.helmet;
  const [dx, dy] = helmetPoints.plumeOffset[l.helmet]?.[frame] ?? [0, 0];
  return [
    { atlas: 'knight-armour', frame: `shadow/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-cape', frame: `${l.cape}/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-armour', frame: `${l.armour}/body/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-helmet', frame: `${helmetKey}/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-plume', frame: `${l.plume}/${frame}`, dx, dy },
    { atlas: 'knight-armour', frame: `${l.armour}/hands/${frame}`, dx: 0, dy: 0 },
  ];
}

export type KnightAtlases = Record<KnightAtlasName, Atlas>;

export function loadKnightAtlases(dir = OUT): KnightAtlases {
  const load = (name: KnightAtlasName): Atlas => ({ img: Img.load(`${dir}/${name}.png`), json: JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8')) as AtlasJson });
  return { 'knight-armour': load('knight-armour'), 'knight-cape': load('knight-cape'), 'knight-helmet': load('knight-helmet'), 'knight-plume': load('knight-plume') };
}

type HelmetPoints = Parameters<typeof knightDrawList>[2];

/** One composed frame. */
export function composeKnightFrame(l: KnightLoadout, frame: string, atlases: KnightAtlases): Img {
  const out = new Img(BOX_W, BOX_H);
  const pts = atlases['knight-helmet'].json.points as HelmetPoints;
  for (const s of knightDrawList(l, frame, pts)) out.blit(cut(atlases[s.atlas], s.frame), s.dx, s.dy);
  return out;
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

/** The full knight sheet for a loadout, in the baked knight's animation layout. */
export function composeKnight(l: KnightLoadout, atlases: KnightAtlases): FrameSet[] {
  return ANIMS.map((a) => ({ name: a.name, frames: a.poses.map((_, i) => composeKnightFrame(l, `${a.name}-${i}`, atlases)), holds: a.holds }));
}

export { BOX_H, BOX_W, CENTRE, FRAMES };
