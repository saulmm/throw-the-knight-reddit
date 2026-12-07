/**
 * The cosmetics that are whole sprites, not knight layers: trails, landing
 * flags, catapult skins, and commander outfits.
 *
 * - `trails`: one animation per trail id (`trail-sparks`, ...), 12 x 12.
 * - `flags`: one animation per flag id, 20 x 36, foot at points.foot.
 * - `catapult-<skin>`: a full launcher sheet, same frames and points as
 *   assets/sprites/gba/launcher.json.
 * - `commander-<outfit>`: a full commander sheet, same frames and points as
 *   assets/sprites/gba/monk.json.
 */
import { readFileSync } from 'node:fs';
import { Img } from '../image';
import { cut, setAtlas, type Atlas, type AtlasJson } from './atlas';
import { TRAIL_SIZE, trailSets } from './trails';
import { FLAG_FOOT, flagSets } from './flags';
import { CATAPULT_POINTS, catapultSheets } from './catapults';
import { COMMANDER_POINTS, commanderSheets } from './commanders';

export function otherAtlases(): Record<string, Atlas> {
  const out: Record<string, Atlas> = {
    trails: setAtlas('trails', trailSets(), { size: [TRAIL_SIZE, TRAIL_SIZE], centre: [TRAIL_SIZE / 2, TRAIL_SIZE / 2] }),
    flags: setAtlas('flags', flagSets(), { foot: FLAG_FOOT }),
  };
  for (const [id, sets] of Object.entries(catapultSheets())) out[id] = setAtlas(id, sets, CATAPULT_POINTS);
  for (const [id, sets] of Object.entries(commanderSheets())) out[id] = setAtlas(id, sets, COMMANDER_POINTS);
  return out;
}

/**
 * Pixels that differ between every frame of a baked sheet and the same
 * frame of a cosmetic atlas, and pixels drawn in the cosmetic's extra rows
 * on top (where the baked frame was clipped).
 */
export function diffWithBaked(baked: string, a: Atlas, dy = 0): { inside: number; above: number } {
  const img = Img.load(`assets/sprites/gba/${baked}.png`);
  const json = JSON.parse(readFileSync(`assets/sprites/gba/${baked}.json`, 'utf8')) as AtlasJson;
  const b: Atlas = { img, json };
  let diff = 0;
  let above = 0;
  for (const key of Object.keys(json.frames)) {
    const x = cut(b, key);
    const y = cut(a, key);
    // The cosmetic frame may have dy extra rows on top: compare it below them, and count anything drawn above.
    for (let yy = 0; yy < y.h; yy++)
      for (let xx = 0; xx < y.w; xx++) {
        const j = (yy * y.w + xx) * 4;
        if (yy < dy) {
          if ((y.data[j + 3] ?? 0) > 0) above++;
          continue;
        }
        const i = ((yy - dy) * x.w + xx) * 4;
        if (x.data[i] !== y.data[j] || x.data[i + 1] !== y.data[j + 1] || x.data[i + 2] !== y.data[j + 2] || x.data[i + 3] !== y.data[j + 3]) diff++;
      }
  }
  return { inside: diff, above };
}
