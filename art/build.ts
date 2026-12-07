/**
 * Bakes every sprite to assets/sprites/ with a JSON atlas, and writes
 * enlarged contact sheets to docs/pixel/ for review. Run: npm run art
 */
import { check } from './checks';
import { colour, paletteSet } from './palette';
import { stabilise, writeContact, writeSheet, type Anim } from './sheet';
import { blastAnims, flashAnims } from './effects/blast';
import { knightAnims } from './sprites/knight';
import { monkAnims } from './sprites/monk';
import { catapultAnims } from './sprites/catapult';
import { potAnims } from './sprites/pot';
import { backgroundAnims } from './scenes/background';
import { screen } from './scenes/screen';
import { screenB } from './scenes/screen-b';
import { BLAST, INTERNAL } from './config';
import { writeGif } from './gif';
import { hex } from './image';

const BG = colour('sky', 2);

function bake(name: string, raw: readonly Anim[]): Anim[] {
  const t0 = Date.now();
  const anims = raw.map((a) =>
    a.effect === true ? a : { ...a, frames: stabilise(a.frames) }
  );
  writeSheet(name, anims);
  writeContact(name, anims, BG);
  console.log(
    `${name}: ${anims.map((a) => `${a.name} ${a.frames.length}`).join(', ')} (${Date.now() - t0} ms)`
  );
  failures += check(name, anims);
  return anims;
}

let failures = 0;
console.log(`palette: ${paletteSet().size} colours`);
const knight = bake('knight', knightAnims('small'));
const knightBig = bake('knight-32', knightAnims('big'));
const monk = bake('monk', monkAnims());
const catapult = bake('catapult', catapultAnims());
const pot = bake('pot', potAnims());
const blast = bake('blast', blastAnims('smoke'));
const blastInk = bake('blast-ink', blastAnims('ink'));
bake('blast-flash', flashAnims());
const background = bake('background', backgroundAnims());

const parts = {
  background,
  monk,
  catapult,
  knight,
  knightBig,
  pot,
  blast,
  blastInk,
};

// The blast at real timing, 6x, so its motion can be judged.
const gifScale = INTERNAL.devicePixelsPerPixel;
const oneA = blast.find((a) => a.name === 's1-seed7');
const oneB = blastInk.find((a) => a.name === 's1-seed7');
if (oneA === undefined || oneB === undefined)
  throw new Error('missing blast s1-seed7');
writeGif(
  'docs/pixel/blast.gif',
  oneA.frames,
  BLAST.holds,
  gifScale,
  hex('#7f7f7f')
);
writeGif(
  'docs/pixel/blast-ink.gif',
  oneB.frames,
  BLAST.holds,
  gifScale,
  colour('earth', 5)
);
console.log(
  'gifs: docs/pixel/blast.gif, docs/pixel/blast-ink.gif at 6x, real timing'
);
for (const [variant, shot] of [
  ['a', screen(parts)],
  ['b', screenB(parts)],
] as const) {
  shot.save(`docs/pixel/screen-${variant}-1x.png`);
  shot.scaled(INTERNAL.cssScale).save(`docs/pixel/screen-${variant}-2x.png`);
  shot
    .scaled(INTERNAL.devicePixelsPerPixel)
    .save(`docs/pixel/screen-${variant}-6x.png`);
}
console.log(
  `screens a and b: ${INTERNAL.w} x ${INTERNAL.h}, at 1x, 2x (CSS), and ${INTERNAL.devicePixelsPerPixel}x (device pixels)`
);
console.log(failures === 0 ? 'checks: all pass' : `checks: ${failures} failed`);
