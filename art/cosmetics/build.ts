/**
 * Bakes the cosmetics to assets/sprites/gba/cosmetics/ and the review
 * sheets to docs/gba/cosmetics/. Run: npx tsx art/cosmetics/build.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { Img } from '../image';
import { ARMOURS, bodyPart, handsPart, shadowPart } from './armour';
import { CAPES } from './capes';
import { DEFAULT_PLUME_ROOT, HELMETS } from './helmets';
import { PLUMES } from './plumes';
import { FRAMES, PAD, PAD_TOP, Rig } from './rig';
import { OUT, cut, layerAtlas, saveAtlas, type Atlas, type AtlasJson, type LayerRow } from './atlas';
import { composeKnightFrame, type KnightAtlases } from './compose';
import { checkAtlas, checkEdges } from './checks';
import { review } from './review';
import { diffWithBaked, otherAtlases } from './others';
import { COMMANDER_TOP } from './commanders';

const rigs = FRAMES.map((f) => new Rig(f.pose, f.n));

function knightAtlases(): KnightAtlases {
  const armourRows: LayerRow[] = [{ key: 'shadow', frames: rigs.map(shadowPart) }];
  for (const a of ARMOURS) {
    armourRows.push({ key: `${a.id}/body`, frames: rigs.map((r) => bodyPart(a, r)) });
    armourRows.push({ key: `${a.id}/hands`, frames: rigs.map((r) => handsPart(a, r)) });
  }
  const helmetRows: LayerRow[] = [];
  const plumeOffset: Record<string, Record<string, [number, number]>> = {};
  for (const h of HELMETS) {
    if (h.tinted) for (const a of ARMOURS) helmetRows.push({ key: `${h.id}@${a.id}`, frames: rigs.map((r) => h.draw(r, a.metal)) });
    else helmetRows.push({ key: h.id, frames: rigs.map((r) => h.draw(r, 'steel')) });
    const offsets: Record<string, [number, number]> = {};
    FRAMES.forEach((f, n) => {
      const rig = rigs[n];
      if (rig === undefined) return;
      const [dx, dy] = rig.turn(h.plumeRoot[0] - DEFAULT_PLUME_ROOT[0], h.plumeRoot[1] - DEFAULT_PLUME_ROOT[1]);
      offsets[f.key] = [Math.round(dx), Math.round(dy)];
    });
    plumeOffset[h.id] = offsets;
  }
  const tinted = HELMETS.filter((h) => h.tinted).map((h) => h.id);
  return {
    'knight-armour': layerAtlas('knight-armour', armourRows),
    'knight-cape': layerAtlas('knight-cape', CAPES.map((c) => ({ key: c.id, frames: rigs.map((r) => c.draw(r)) }))),
    'knight-helmet': layerAtlas('knight-helmet', helmetRows, { tinted, plumeOffset }),
    'knight-plume': layerAtlas('knight-plume', PLUMES.map((p) => ({ key: p.id, frames: rigs.map((r) => p.draw(r)) }))),
  };
}

/** Compares the default loadout with the baked knight-balanced sheet, frame by frame. */
function compareWithBaked(atlases: KnightAtlases): void {
  const sheet = Img.load('assets/sprites/gba/knight-balanced.png');
  const json = JSON.parse(readFileSync('assets/sprites/gba/knight-balanced.json', 'utf8')) as AtlasJson;
  const baked: Atlas = { img: sheet, json };
  let worst = 0;
  let total = 0;
  for (const f of FRAMES) {
    const a = cut(baked, f.key);
    const b = composeKnightFrame({ helmet: 'helmet-tin', plume: 'plume-red', cape: 'cape-blue', armour: 'armour-silver' }, f.key, atlases);
    let diff = 0;
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++) {
        const i = (y * a.w + x) * 4;
        const j = ((y + PAD_TOP) * b.w + x + PAD) * 4;
        for (let c = 0; c < 4; c++)
          if (a.data[i + c] !== b.data[j + c]) {
            diff++;
            break;
          }
      }
    worst = Math.max(worst, diff);
    total += diff;
  }
  console.log(`default loadout vs knight-balanced: ${total} px differ over ${FRAMES.length} frames (worst frame ${worst})`);
}

const only = process.argv.slice(2);
const atlases = knightAtlases();
for (const [name, a] of Object.entries(atlases)) saveAtlas(name, a);
compareWithBaked(atlases);
let failures = 0;
for (const [name, a] of Object.entries(atlases)) failures += checkAtlas(name, a) + checkEdges(name, a);
const others = otherAtlases();
for (const [baked, id, dy] of [
  ['launcher', 'catapult-wood', 0],
  ['monk', 'commander-red', COMMANDER_TOP],
] as const) {
  const a = others[id];
  if (a === undefined) continue;
  const d = diffWithBaked(baked, a, dy);
  console.log(`${id} vs ${baked}: ${d.inside} px differ inside the baked frame, ${d.above} px drawn above it`);
}
for (const [name, a] of Object.entries(others)) {
  saveAtlas(name, a);
  // The catapult's arm and shadow reach its frame edge by design, as in the baked launcher.
  failures += checkAtlas(name, a) + (name.startsWith('catapult-') ? 0 : checkEdges(name, a, name === 'flags' || name.startsWith('commander-'), name.startsWith('commander-')));
}
if (!only.includes('--no-review')) review(atlases, others);
const bytes = readdirSync(OUT).reduce((n, f) => n + statSync(`${OUT}/${f}`).size, 0);
console.log(`baked ${OUT}: ${(bytes / 1024).toFixed(0)} KB`);
if (failures > 0) {
  console.error(`${failures} check failures`);
  process.exitCode = 1;
}
