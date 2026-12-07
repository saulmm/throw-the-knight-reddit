/**
 * Bakes the handheld art: the style sheet now; characters and effects as
 * they are drawn. Run: npm run gba
 */
import { Img, hex } from '../image';
import { GBA } from './style';
import { label } from './tiny';
import { KNIGHT_CENTRE, gagAnims, knightAnims, type CastLook } from './knight';

/** The cast characters drawn so far. */
const CAST_BUILT: readonly CastLook[] = ['knight', 'pig', 'dragon', 'monk', 'priest', 'king', 'jester', 'wizard'];
import { EXTRA_FEET, MONK_FEET, RAISE_ANGLES, commanderExtraAnims, headPoints, monkAnims } from './monk';
import { ARM_ANGLES, LAUNCHER_CRANK, LAUNCHER_GROUND, LAUNCHER_PIVOT, LAUNCHER_TRIGGER, cupPoint, propAnims } from './props';
import { blastSheets, boomAnims, groundAnims } from './boom';
import { fxAnims } from './fx';
import { bombAnims, decorAnims, springAnims } from './bombs';
import { RIDE_SEAT, rocketAnims } from './rocket';
import { rideSheets } from './rides';
import { skySheets } from './sky';
import { DRAGON_SEAT, dragonSheets } from './dragonRide';
import { bubbleAnims, formSheets } from './forms';
import { gemAnims } from './gem';
import { LAVA_GROUND, LAVA_RIM, LAVA_WIDTHS, lavaAnims } from './lava';
import { CASTLE_GROUND, castleAnims } from './castle';
import { creatureSheets, snowballSheet, sporeCloudSheet } from './creatures';
import { VENT_GROUND, VENT_MOUTH, ventAnims } from './vent';
import { MIRROR_FACE, MIRROR_GROUND, mirrorAnims } from './mirror';
import { SPLASH_H, creatureRideSheets, splashAnims } from './creatureRides';
import { creatureRideSheetsB } from './creatureRidesB';
import { creatureRideSheetsC } from './creatureRidesC';
import { specialSheets } from './specials';
import { specialSheets5 } from './specials5';
import { creatureRideSheetsCrystal } from './creatureRidesCrystal';
import { creatureRideSheets5a, creatureSheets5a } from './creatures5a';
import { creatureRideSheets5, creatureSheets5 } from './creatures5';
import { cutFrame, loadSheet } from './look';
import { DIGIT_CHARS, digitAnims, fineDigitAnims } from './digits';
type FrameSetLike = { name: string; frames: Img[]; holds: number[] };
import { writeGbaSheet } from './sheet';
import { reviewSheet } from './draw';
import { checkGba } from './checks';

function styleSheet(): Img {
  const ramps = Object.entries(GBA);
  const sw = 12;
  const img = new Img(40 + 4 * (sw + 2) + 4 * 28, ramps.length * (sw + 3) + 6);
  img.fill(hex('#fffae6'));
  const ink = hex(GBA.ink[1]);
  ramps.forEach(([name, tones], r) => {
    const y = 3 + r * (sw + 3);
    label(img, name, 2, y + 4, ink);
    tones.forEach((t, i) => {
      const x = 40 + i * (sw + 2);
      for (let yy = 0; yy < sw; yy++) for (let xx = 0; xx < sw; xx++) img.set(x + xx, y + yy, hex(t));
      label(img, t.slice(1, 4), 40 + 4 * (sw + 2) + 2 + i * 28, y + 1, ink);
      label(img, t.slice(4), 40 + 4 * (sw + 2) + 2 + i * 28, y + 7, ink);
    });
  });
  return img;
}

const only = process.argv.slice(2);
const want = (name: string): boolean => only.length === 0 || only.includes(name);

if (want('style')) {
  styleSheet().scaled(4).save('docs/gba/style.png');
  console.log('docs/gba/style.png');
}

if (want('knight')) {
  for (const v of ['balanced', 'heavy', 'light'] as const) {
    const anims = knightAnims(v);
    writeGbaSheet(`knight-${v}`, anims, { centre: KNIGHT_CENTRE });
    const gags = gagAnims(v);
    writeGbaSheet(`gags-${v}`, gags, { centre: KNIGHT_CENTRE });
    if (v === 'balanced') {
      reviewSheet(anims.flatMap((a) => a.frames)).save('docs/gba/review-knight.png');
      reviewSheet(gags.flatMap((a) => a.frames)).save('docs/gba/review-gags.png');
    }
  }
  console.log('knight sheets');
}

if (want('cast')) {
  // The daily cast (src/shared/sim/fliers.ts ROSTER): each character's sheets under the knight's names, so every hook reads them.
  for (const v of CAST_BUILT) {
    const anims = knightAnims(v);
    writeGbaSheet(`knight-${v}`, anims, { centre: KNIGHT_CENTRE });
    const gags = gagAnims(v);
    writeGbaSheet(`gags-${v}`, gags, { centre: KNIGHT_CENTRE });
    reviewSheet([...anims, ...gags].flatMap((a) => a.frames)).save(`docs/gba/review-cast-${v}.png`);
  }
  console.log('cast sheets');
}

if (want('monk')) {
  const anims = monkAnims();
  writeGbaSheet('monk', anims, { feet: MONK_FEET, raiseAngles: RAISE_ANGLES, heads: headPoints(anims) });
  reviewSheet(anims.flatMap((a) => a.frames)).save('docs/gba/review-monk.png');
  const extra = commanderExtraAnims();
  writeGbaSheet('commander-extra', extra, { feet: EXTRA_FEET, heads: headPoints(extra) });
  console.log('monk sheet');
}

if (want('props')) {
  const p = propAnims();
  writeGbaSheet('launcher', p.launcher, { pivot: LAUNCHER_PIVOT, ground: LAUNCHER_GROUND, armAngles: ARM_ANGLES, cups: ARM_ANGLES.map(cupPoint), crank: LAUNCHER_CRANK, trigger: LAUNCHER_TRIGGER });
  reviewSheet([...p.launcher.flatMap((a) => a.frames)]).save('docs/gba/review-launcher.png');
  console.log('prop sheets');
}

if (want('boom')) {
  for (const look of ['fire', 'gold'] as const) {
    const anims = boomAnims(look);
    writeGbaSheet(`boom-${look}`, anims);
    if (look === 'fire') reviewSheet(anims[1]?.frames ?? [], 4).save('docs/gba/review-boom.png');
  }
  writeGbaSheet('boom-ground', groundAnims());
  // Native-size blasts, enlarged only 2x in the game (they are big; points.upscale tells GbaArt).
  for (const b of blastSheets()) writeGbaSheet(b.name, b.sets, { upscale: 2 });
  const fx = fxAnims();
  writeGbaSheet('fx', fx);
  reviewSheet(fx.flatMap((a) => a.frames), 6).save('docs/gba/review-fx.png');
  console.log('boom sheets');
}

if (want('bombs')) {
  const all: FrameSetLike[] = [];
  for (const kind of ['small', 'big', 'giant', 'golden', 'rocket', 'spring', 'magma', 'prism'] as const) {
    const anims = kind === 'spring' ? springAnims() : bombAnims(kind);
    writeGbaSheet(`bomb-${kind}`, anims);
    all.push(...anims);
  }
  const deco = decorAnims();
  writeGbaSheet('balloon', deco.balloon);
  writeGbaSheet('crater', deco.crater);
  reviewSheet([...all, ...deco.balloon, ...deco.crater].flatMap((a) => a.frames)).save('docs/gba/review-bombs.png');
  console.log('bomb sheets');
}


if (want('rides')) {
  const sheets = rideSheets();
  for (const s of sheets) writeGbaSheet(s.name, s.sets);
  reviewSheet(sheets.flatMap((s) => s.sets.flatMap((a) => a.frames)), 6).save('docs/gba/review-rides.png');
  console.log('ride sheets');
}

if (want('rides') || want('creature-rides')) {
  // The creature rides (goat, cow, rooster carrying the knight), enlarged 4x like the creature sheets.
  const sheets = creatureRideSheets();
  for (const s of sheets) writeGbaSheet(s.name, s.sets, { ...s.points, upscale: 4 });
  // The water burst where the whale leaves the water and lands; its bottom row is the ground line.
  const splash = splashAnims();
  writeGbaSheet('fx-splash', splash, { base: SPLASH_H - 1, upscale: 4 });
  reviewSheet(splash.flatMap((a) => a.frames), 8).save('docs/gba/review-fx-splash.png');
  // The contact sheet: every frame 4x on sky and grass; the second row of each sheet with the knight's ride pose at `seats`.
  const knight = loadSheet('knight-balanced');
  const rider = cutFrame(knight, 'ride-0');
  const k = 4;
  const cells = sheets.map((s) => s.sets.flatMap((a) => a.frames.map((f, i) => ({ f, seat: (s.points.seats as Record<string, [number, number][]>)[a.name]?.[i] ?? [0, 0] }))));
  const cw = Math.max(...cells.flat().map((c) => c.f.w)) * k + 8;
  const ch = Math.max(...cells.flat().map((c) => c.f.h)) * k + 8;
  const cols = Math.max(...cells.map((r) => r.length));
  const out = new Img(cw * cols, ch * cells.length * 2);
  const put = (src: Img, ox: number, oy: number): void => {
    for (let yy = 0; yy < src.h * k; yy++)
      for (let xx = 0; xx < src.w * k; xx++) {
        const j = (Math.floor(yy / k) * src.w + Math.floor(xx / k)) * 4;
        if ((src.data[j + 3] ?? 0) > 0) out.set(ox + xx, oy + yy, [src.data[j] ?? 0, src.data[j + 1] ?? 0, src.data[j + 2] ?? 0]);
      }
  };
  cells.forEach((r, row) =>
    [0, 1].forEach((withRider) =>
      r.forEach((c, x) => {
        const y0 = (row * 2 + withRider) * ch;
        const feet = (sheets[row]?.points.feet as number) ?? c.f.h - 1;
        for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) out.set(x * cw + xx, y0 + yy, hex(yy >= 4 + feet * k ? GBA.grass[2] : GBA.sky[2]));
        put(c.f, x * cw + 4, y0 + 4);
        if (withRider === 1) put(rider, x * cw + 4 + (c.seat[0] - 12) * k, y0 + 4 + (c.seat[1] - 13) * k);
      })
    )
  );
  out.save('docs/gba/review-creature-rides.png');
  console.log('creature ride sheets, docs/gba/review-creature-rides.png');
}

if (want('rides') || want('creature-rides') || want('creature-rides-b')) {
  // The second set of creature rides (worm, puffball, yeti, golem, the Ember salamander, and the Crystal Canyon's mole), enlarged 4x like the first.
  const sheets = [...creatureRideSheetsB(), ...creatureRideSheetsC(), ...creatureRideSheetsCrystal(), ...creatureRideSheets5a(), ...creatureRideSheets5()];
  for (const s of sheets) writeGbaSheet(s.name, s.sets, { ...s.points, upscale: 4 });
  // The contact sheet: two rows per sheet, every frame 4x on sky and grass; the second row with the knight's ride pose at `seats`.
  const rider = cutFrame(loadSheet('knight-balanced'), 'ride-0');
  const k = 4;
  const top = 14 * k;
  const cells = sheets.map((s) => s.sets.flatMap((a) => a.frames.map((f, i) => ({ f, seat: (s.points.seats as Record<string, [number, number][]>)[a.name]?.[i] ?? [0, 0] }))));
  const cw = Math.max(...cells.flat().map((c) => c.f.w)) * k + 8;
  const ch = Math.max(...cells.flat().map((c) => c.f.h)) * k + 8 + top;
  const cols = Math.max(...cells.map((r) => r.length));
  const out = new Img(cw * cols, ch * cells.length * 2);
  const put = (src: Img, ox: number, oy: number, x0: number, y0: number): void => {
    for (let yy = 0; yy < src.h * k; yy++)
      for (let xx = 0; xx < src.w * k; xx++) {
        const px = ox + xx;
        const py = oy + yy;
        if (px < x0 || py < y0 || px >= x0 + cw || py >= y0 + ch) continue;
        const j = (Math.floor(yy / k) * src.w + Math.floor(xx / k)) * 4;
        if ((src.data[j + 3] ?? 0) > 0) out.set(px, py, [src.data[j] ?? 0, src.data[j + 1] ?? 0, src.data[j + 2] ?? 0]);
      }
  };
  cells.forEach((r, row) =>
    [0, 1].forEach((withRider) =>
      r.forEach((c, x) => {
        const x0 = x * cw;
        const y0 = (row * 2 + withRider) * ch;
        const feet = (sheets[row]?.points.feet as number) ?? c.f.h - 1;
        for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) out.set(x0 + xx, y0 + yy, hex(yy >= top + 4 + feet * k ? GBA.grass[2] : xx < 2 ? GBA.sky[1] : GBA.sky[2]));
        put(c.f, x0 + 4, y0 + top + 4, x0, y0);
        if (withRider === 1) put(rider, x0 + 4 + (c.seat[0] - 12) * k, y0 + top + 4 + (c.seat[1] - 13) * k, x0, y0);
      })
    )
  );
  out.save('docs/gba/review-creature-rides-b.png');
  console.log('creature ride sheets B, docs/gba/review-creature-rides-b.png');
}

if (want('rides') || want('creature-rides') || want('creature-rides-b')) {
  // The worm and the whale on three grounds (grass, sand, dark soil), sunk 3 rows into the terrain as the game draws them,
  // every frame 4x with the knight's ride pose at `seats`.
  const pick = [...creatureRideSheets(), ...creatureRideSheetsB()].filter((s) => s.name === 'ride-worm' || s.name === 'ride-whale');
  const rider = cutFrame(loadSheet('knight-balanced'), 'ride-0');
  const k = 4;
  const grounds = [GBA.grass[2], GBA.earth[3], GBA.earth[0]];
  const cells = pick.map((s) => s.sets.flatMap((a) => a.frames.map((f, i) => ({ f, seat: (s.points.seats as Record<string, [number, number][]>)[a.name]?.[i] ?? [0, 0], feet: s.points.feet as number }))));
  const top = 14 * k;
  const cw = Math.max(...cells.flat().map((c) => c.f.w)) * k + 8;
  const ch = Math.max(...cells.flat().map((c) => c.feet)) * k + top + 8 * k;
  const cols = Math.max(...cells.map((r) => r.length));
  const out = new Img(cw * cols, ch * cells.length * grounds.length);
  cells.forEach((r, row) =>
    grounds.forEach((g, gi) =>
      r.forEach((c, x) => {
        const x0 = x * cw;
        const y0 = (row * grounds.length + gi) * ch;
        const gy = y0 + top + (c.feet + 1) * k;
        for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) out.set(x0 + xx, y0 + yy, hex(y0 + yy >= gy ? g : xx < 2 ? GBA.sky[1] : GBA.sky[2]));
        const put = (src: Img, ox: number, oy: number, clipY: number): void => {
          for (let yy = 0; yy < src.h * k; yy++)
            for (let xx = 0; xx < src.w * k; xx++) {
              const px2 = ox + xx;
              const py = oy + yy;
              if (px2 < x0 || px2 >= x0 + cw || py < y0 || py >= clipY) continue;
              const j = (Math.floor(yy / k) * src.w + Math.floor(xx / k)) * 4;
              if ((src.data[j + 3] ?? 0) > 0) out.set(px2, py, [src.data[j] ?? 0, src.data[j + 1] ?? 0, src.data[j + 2] ?? 0]);
            }
        };
        put(c.f, x0 + 4, y0 + top, gy);
        put(rider, x0 + 4 + (c.seat[0] - 12) * k, y0 + top + (c.seat[1] - 13) * k, y0 + ch);
      })
    )
  );
  out.save('docs/gba/review-rides-ground.png');
  console.log('docs/gba/review-rides-ground.png');
}

if (want('specials')) {
  // The zone specials of batch 1: themed bombs, the ballista, the windmill, the bell tower.
  const sheets = [...specialSheets(), ...specialSheets5()];
  for (const s of sheets) writeGbaSheet(s.name, s.sets, s.points);
  // The contact sheet: one row per sheet, scale references first, every frame 4x on sky over grass, feet on the grass line.
  // Scale references first in each row: bomb-small, bomb-big, the cow, and the knight.
  const refs = [cutFrame(loadSheet('bomb-small'), 'idle-0'), cutFrame(loadSheet('bomb-big'), 'idle-0'), cutFrame(loadSheet('creature-cow'), 'idle-0'), cutFrame(loadSheet('knight-balanced'), 'cheer-0')];
  const k = 4;
  const rows = sheets.map((s) => [...refs, ...s.sets.flatMap((a) => a.frames)]);
  const cw = (f: Img): number => f.w * k + 8;
  const rh = rows.map((r) => Math.max(...r.map((f) => f.h)) * k + 16);
  const out = new Img(Math.max(...rows.map((r) => r.reduce((a, f) => a + cw(f), 0))), rh.reduce((a, b) => a + b, 0));
  let y0 = 0;
  rows.forEach((r, i) => {
    const hh = rh[i] ?? 0;
    let x0 = 0;
    for (const f of r) {
      for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < cw(f); xx++) out.set(x0 + xx, y0 + yy, hex(yy >= hh - 8 - k ? GBA.grass[2] : xx < 2 ? GBA.sky[1] : GBA.sky[2]));
      const oy = y0 + hh - 8 - f.h * k;
      for (let yy = 0; yy < f.h * k; yy++)
        for (let xx = 0; xx < f.w * k; xx++) {
          const j = (Math.floor(yy / k) * f.w + Math.floor(xx / k)) * 4;
          if ((f.data[j + 3] ?? 0) > 0) out.set(x0 + 4 + xx, oy + yy, [f.data[j] ?? 0, f.data[j + 1] ?? 0, f.data[j + 2] ?? 0]);
        }
      x0 += cw(f);
    }
    y0 += hh;
  });
  out.save('docs/gba/review-specials.png');
  console.log('special sheets, docs/gba/review-specials.png');
}

if (want('sky')) {
  const sheets = skySheets();
  for (const s of sheets) writeGbaSheet(s.name, s.sets);
  for (const s of sheets) reviewSheet(s.sets.flatMap((a) => a.frames), 8).save(`docs/gba/review-${s.name}.png`);
  console.log('sky sheets');
}

if (want('dragon')) {
  const sheets = dragonSheets();
  const red = dragonSheets(true);
  for (const s of [...sheets, ...red]) writeGbaSheet(s.name, s.sets, s.name.startsWith('dragon-ride') ? { seat: DRAGON_SEAT } : {});
  reviewSheet(sheets.flatMap((s) => s.sets.flatMap((a) => a.frames)), 6).save('docs/gba/review-dragon.png');
  reviewSheet(red.flatMap((s) => s.sets.flatMap((a) => a.frames)), 6).save('docs/gba/review-dragon-red.png');
  console.log('dragon sheets');
}

if (want('forms')) {
  const sheets = formSheets();
  for (const s of sheets) writeGbaSheet(s.name, s.sets, { centre: s.centre });
  writeGbaSheet('form-bubble', bubbleAnims());
  reviewSheet([...sheets.flatMap((s) => s.sets.flatMap((a) => a.frames)), ...bubbleAnims().flatMap((a) => a.frames)], 8).save('docs/gba/review-forms.png');
  console.log('form sheets');
}

if (want('rocket')) {
  const anims = rocketAnims();
  writeGbaSheet('rocket-ride', anims, { seat: RIDE_SEAT });
  reviewSheet(anims.flatMap((a) => a.frames), 6).save('docs/gba/review-rocket.png');
  console.log('rocket sheet');
}

if (want('gem')) {
  const anims = gemAnims();
  writeGbaSheet('gem', anims);
  reviewSheet(anims.flatMap((a) => a.frames), 8).save('docs/gba/review-gem.png');
  console.log('gem sheet');
}

if (want('lava')) {
  const anims = lavaAnims();
  // `widths` keeps its first value (the sheet check freezes points); `poolWidths` lists every width drawn.
  // Enlarged 4x, not 6x: at 6x the sheet passes the 4096 px a phone GPU allows.
  writeGbaSheet('lava', anims, { ground: LAVA_GROUND, rim: LAVA_RIM, widths: LAVA_WIDTHS.slice(0, 8), poolWidths: LAVA_WIDTHS, upscale: 4 });
  const pick = (n: string): FrameSetLike | undefined => anims.find((a) => a.name === n);
  reviewSheet([...(pick('stone-32')?.frames ?? []), ...(pick('frost-24')?.frames.slice(0, 2) ?? []), ...(pick('stone-48')?.frames.slice(3, 4) ?? [])], 6).save('docs/gba/review-lava.png');
  reviewSheet(pick('splash')?.frames ?? [], 6).save('docs/gba/review-lava-splash.png');
  console.log('lava sheet');
}

if (want('vent')) {
  // The Ember Foothills' lava vent (sim VENT), enlarged 4x like the lava sheet.
  const anims = ventAnims();
  writeGbaSheet('vent', anims, { ground: VENT_GROUND, mouth: VENT_MOUTH, upscale: 4 });
  reviewSheet(anims.flatMap((a) => a.frames), 8).save('docs/gba/review-vent.png');
  console.log('vent sheet, docs/gba/review-vent.png');
}

if (want('mirror')) {
  // The Crystal Canyon's mirror crystal (sim MIRROR), enlarged 4x like the vent.
  const anims = mirrorAnims();
  writeGbaSheet('mirror', anims, { ground: MIRROR_GROUND, face: MIRROR_FACE, upscale: 4 });
  reviewSheet(anims.flatMap((a) => a.frames), 8).save('docs/gba/review-mirror.png');
  console.log('mirror sheet, docs/gba/review-mirror.png');
}

if (want('creatures')) {
  const sheets = [...creatureSheets(), ...creatureSheets5a(), ...creatureSheets5()];
  for (const s of sheets) {
    // Enlarged 4x, not 6x: eleven creature sheets at 6x would cost about 58 MB of texture memory.
    writeGbaSheet(s.name, s.sets, { ...s.points, upscale: 4 });
    reviewSheet(s.sets.flatMap((a) => a.frames), 8).save(`docs/gba/review-${s.name}.png`);
  }
  {
    const sb = snowballSheet();
    writeGbaSheet(sb.name, sb.sets, { ...sb.points, upscale: 4 });
    reviewSheet(sb.sets.flatMap((x) => x.frames), 8).save('docs/gba/review-creature-snowball.png');
  }
  {
    const sc = sporeCloudSheet();
    writeGbaSheet(sc.name, sc.sets, { ...sc.points, upscale: 4 });
    reviewSheet(sc.sets.flatMap((x) => x.frames), 8).save('docs/gba/review-creature-sporecloud.png');
  }
  // The contact sheet: every creature idle, noticing, at its action, and recovering, 4x on the game's sky and grass.
  const pick = (s: (typeof sheets)[number], anim: string, i: number): Img | undefined => s.sets.find((a) => a.name === anim)?.frames[i];
  const rows = sheets.map((s) => [pick(s, 'idle', 0), pick(s, 'notice', 1), pick(s, 'grab', 0) ?? pick(s, 'act', 0), pick(s, 'act', 1), pick(s, 'act', 2), pick(s, 'recover', 0)].filter((f): f is Img => f !== undefined));
  const k = 4;
  const cw = Math.max(...rows.flat().map((f) => f.w)) * k + 8;
  const ch = Math.max(...rows.flat().map((f) => f.h)) * k + 8;
  const sheetImg = new Img(cw * 6, ch * rows.length);
  rows.forEach((r, y) =>
    r.forEach((f, x) => {
      for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) sheetImg.set(x * cw + xx, y * ch + yy, hex(yy > ch - 8 - k ? GBA.grass[2] : GBA.sky[2]));
      const ox = x * cw + Math.floor((cw - f.w * k) / 2);
      const oy = y * ch + ch - 4 - f.h * k;
      for (let yy = 0; yy < f.h * k; yy++)
        for (let xx = 0; xx < f.w * k; xx++) {
          const j = (Math.floor(yy / k) * f.w + Math.floor(xx / k)) * 4;
          if ((f.data[j + 3] ?? 0) > 0) sheetImg.set(ox + xx, oy + yy, [f.data[j] ?? 0, f.data[j + 1] ?? 0, f.data[j + 2] ?? 0]);
        }
    })
  );
  sheetImg.save('docs/gba/creatures-contact.png');
  console.log('creature sheets, docs/gba/creatures-contact.png');
}

if (want('castle')) {
  const anims = castleAnims();
  writeGbaSheet('castle', anims, { ground: CASTLE_GROUND });
  reviewSheet(anims.flatMap((a) => a.frames), 4).save('docs/gba/review-castle.png');
  console.log('castle sheet');
}

if (want('digits')) {
  const anims = digitAnims();
  writeGbaSheet('digits', anims, { chars: DIGIT_CHARS });
  // The fine numerals: drawn at half the HUD texel, so they are enlarged 3x (6 / 2) for the same crispness.
  const fine = fineDigitAnims();
  writeGbaSheet('digits-fine', fine, { chars: DIGIT_CHARS, outline: 2, upscale: 3 });
  reviewSheet(fine.flatMap((a) => a.frames), 6).save('docs/gba/review-digits-fine.png');
  reviewSheet(anims.flatMap((a) => a.frames), 8).save('docs/gba/review-digits.png');
  console.log('digit sheet');
}

// The automatic checks: palette, colour count, and compatibility with the sheets the game reads.
{
  const errors = checkGba();
  for (const e of errors) console.error(e);
  console.log(errors.length === 0 ? 'gba checks: ok' : `gba checks: ${errors.length} failures`);
  if (errors.length > 0) process.exitCode = 1;
}
