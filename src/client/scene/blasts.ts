import type * as Phaser from 'phaser';
import { laughingBomb } from './bombLaugh';
import { tierAt } from '../../shared/sim/zones';
import { slopeAt } from '../../shared/sim/terrain';
import { FLIER_RADIUS, LAUNCH, OBJECTS } from '../../shared/sim/tuning';
import { FX } from '../tuning';
import type { FieldObject } from '../../shared/sim/types';
import { ThrowRunner } from './runner';
import { UPSCALE } from '../gba/art';
import { SPRING_COIL, ROCK_RANGE, fillDisc } from './shared';
import type { GameScene } from './GameScene';
import { drawUsedRide, isRide } from './rides';
import { drawElement } from './zoneSpecials';
import { isSky } from '../../shared/sim/sky';
import { drawSky, spawnSkyBoom } from './sky';
import { drawFormPickup, isFormPickup } from './forms';
import { FALLBACK_TICKS, drawFallback, fallbackOf } from './blastFallback';

/** The day's aim bomb (Field.aim): a plain bomb with a big bomb's body. */
export function isAimBomb(gs: GameScene, o: FieldObject): boolean {
  return o.kind === 'pot' && o.x === gs.field.aim;
}

/** The sprite sheet of a field object. */
export function objectSheet(gs: GameScene, kind: FieldObject['kind']): string {
  // Zone specials (specials.ts): their own sheets, a plain stand-in until the art is in.
  const own = (name: string, stand: string): string => (gs.art.has(name) ? name : stand);
  switch (kind) {
    case 'pot':
      return 'bomb-small';
    case 'keg':
      return 'bomb-big';
    case 'giantKeg':
      return 'bomb-giant';
    case 'jackpot':
      return 'bomb-golden';
    case 'rocket':
      return 'bomb-rocket';
    case 'spring':
      return 'bomb-spring';
    case 'cannon':
      return 'ride-cannon';
    case 'firework':
      return own('bomb-firework', 'bomb-small');
    case 'hay':
      return own('bomb-hay', 'bomb-small');
    case 'bell':
      return own('bomb-bell', 'bomb-small');
    case 'ballista':
      return own('ride-ballista', 'ride-cannon');
    case 'windmill':
      return own('special-windmill', 'ride-pad');
    case 'bellTower':
      return own('special-belltower', 'ride-pad');
    // zones5a.
    case 'puffer':
      return own('bomb-puffer', 'bomb-small');
    case 'cog':
      return own('bomb-cog', 'bomb-small');
    case 'piston':
      return own('special-piston', 'ride-pad');
    case 'pudding':
      return own('bomb-pudding', 'bomb-small');
    case 'coconut':
      return own('bomb-coconut', 'bomb-small');
    case 'spoon':
      return own('special-spoon', 'ride-pad');
    case 'idol':
      return own('special-idol', 'ride-pad');
    case 'pad':
      return 'ride-pad';
    case 'cluster':
      return 'ride-cluster';
    case 'gull':
    case 'mine':
    case 'cloud':
    case 'puff':
    case 'geese':
    case 'meteor':
      return `sky-${kind}`;
    case 'formBall':
    case 'formBouncy':
    case 'formBird':
    case 'formRocket':
      return 'form-bubble';
    case 'drum':
    case 'snail':
    case 'dragon':
    case 'bog':
      throw new Error(`${kind} is not generated: the field holds bombs only`);
  }
}


export function drawObject(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null): void {
  // Sky bombs have their own drawing (sky.ts).
  if (isSky(o)) {
    drawSky(gs, o, index, runner);
    return;
  }
  // Transformation bubbles have their own drawing (forms.ts).
  if (isFormPickup(o)) {
    drawFormPickup(gs, o, index, runner);
    return;
  }
  const g = gs.gfx;
  const c = gs.camera;
  // Bombs are icons at their true positions, at the sprite texel size whatever the zoom.
  const T = gs.worldT();
  const base = OBJECTS[o.kind];
  // The ballista stands on its wheels (its catch is its seat, SPECIALS.ballistaSeat, over the ground): drawn on the
  // ground, with no balloon, though its circle does not touch the ground.
  const onGround = gs.onGroundObject(o) || o.kind === 'ballista';
  const x = c.sx(o.x) + gs.shake.x;
  // A ground bomb stands on the ground as the throw started, in an earlier crater if there is one (sim settleOnCraters).
  const gy = (onGround ? c.sy(gs.groundUnder(o)) : c.sy(o.y - (base.shape === 'circle' ? base.r : base.hh))) + gs.shake.y;

  // Zone special elements (zoneSpecials.ts): the windmill and the bell tower have their own drawing.
  if (o.kind === 'windmill' || o.kind === 'bellTower' || o.kind === 'piston' || o.kind === 'spoon' || o.kind === 'idol') {
    let el = gs.objImages.get(index);
    if (el === undefined) {
      el = gs.add.image(0, 0, '__DEFAULT').setDepth(0.55).setVisible(false);
      gs.objImages.set(index, el);
    }
    drawElement(gs, o, index, runner, el);
    return;
  }
  const consumed = runner?.state.consumed[index] ?? false;
  const isPot = o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === 'rocket' || o.kind === 'spring' || o.kind === 'firework' || o.kind === 'hay' || o.kind === 'bell' || o.kind === 'puffer' || o.kind === 'cog' || o.kind === 'pudding' || o.kind === 'coconut' || isRide(o);
  // The day's aim bomb has a big bomb's body (sim AIM_BOMB): drawn with the big bomb's art, as large as its trigger.
  const sheet = isAimBomb(gs, o) ? 'bomb-big' : objectSheet(gs, o.kind);
  let img = gs.objImages.get(index);
  if (img === undefined) {
    img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'idle', 0)).setDepth(0.6);
    gs.objImages.set(index, img);
  }
  const hitAt = gs.springHits.get(index);
  if (o.kind === 'spring' && consumed && hitAt !== undefined) {
    // The spring that threw him: the boing, then it fades away.
    const age = (gs.time.now - hitAt) / (1000 / 60);
    const len = gs.art.length(sheet, 'boing');
    if (age < len + 18) {
      const key = gs.art.frame(sheet, 'boing', age, false);
      const bottom = onGround ? gy : c.sy(o.y) + ((gs.art.size(sheet, key).w - 4) / 2 - 1 + 2 + SPRING_COIL) * T + gs.shake.y;
      img.setVisible(true).setAlpha(age < len ? 1 : 1 - (age - len) / 18).setTexture(gs.art.texture(sheet), key).setScale(T / UPSCALE).setOrigin(0.5, 1).setPosition(x, bottom).setRotation(0);
      gs.balloons.get(index)?.setVisible(false);
      return;
    }
  }
  if (consumed && isRide(o)) {
    // A cannon holding him or firing, a pad's boing: drawn where the item stands.
    const place = (act: string, key: string): void => {
      const w = gs.art.size(act, key).w;
      const bottom = onGround ? gy : c.sy(o.y) + ((w - 4) / 2 + 1) * T + gs.shake.y;
      img.setVisible(true).setTexture(gs.art.texture(act), key).setScale(T / UPSCALE).setOrigin(0.5, 1).setPosition(x, bottom).setRotation(0);
    };
    if (drawUsedRide(gs, o, index, runner, img, place)) {
      gs.balloons.get(index)?.setVisible(false);
      return;
    }
    img.setDepth(0.6);
  }
  if (isPot && consumed) {
    img.setVisible(false);
    // A hanging bomb's balloon pops: it vanishes at native size (one pixel density), and the cut string falls.
    const bal = gs.balloons.get(index);
    if (bal !== undefined && !onGround) {
      if (!gs.popAt.has(index)) gs.popAt.set(index, gs.time.now);
      const pa = ((gs.time.now - (gs.popAt.get(index) ?? 0)) / 1000);
      bal.setVisible(pa < 0.12).setScale(T / UPSCALE).setAlpha(1 - pa / 0.12);
      if (pa < 0.7) {
        const sx = c.sx(o.x) + gs.shake.x;
        const top = bal.y;
        const drop = 0.5 * 68 * pa * pa * c.scale * 0.3;
        g.lineStyle(Math.max(1, 0.6 * T), 0x363247, 1 - pa / 0.7).lineBetween(sx, top + drop, sx + 2 * T * pa, top + drop + 6 * T);
      }
    }
    return;
  }
  // Nearby bombs rock from a blast's shockwave.
  const rock = rockOffset(gs, o.x) * T * 1.2;
  const key = bombFrame(gs, o, index, runner, sheet);
  const sz = gs.art.size(sheet, key);
  const scale = T / UPSCALE;
  // A hanging bomb's body centre sits on its position: the body is a circle of radius (w - 4) / 2 - 1 above 2 rows.
  const centreFromBottom = (sz.w - 4) / 2 - 1 + 2 + (o.kind === 'spring' ? SPRING_COIL : 0);
  const bottom = onGround ? gy : c.sy(o.y) + centreFromBottom * T + gs.shake.y;
  const isBomb = isPot || o.kind === 'jackpot';
  // A bomb on a slope tilts with the ground under it.
  const tilt = onGround ? -Math.atan(slopeAt(gs.field.terrain, gs.liveCraters(), o.x)) : 0;
  img.setVisible(true).setAlpha(consumed ? 0.5 : 1).setTexture(gs.art.texture(sheet), key).setScale(scale).setOrigin(0.5, 1).setPosition(x + rock, bottom).setRotation(tilt);
  // From the Fen on the backdrops grow dark and busy: a pale disc behind each bomb keeps it the brightest shape there.
  if (!consumed && tierAt(o.x) >= 4) {
    const cy = bottom - centreFromBottom * T;
    fillDisc(g.fillStyle(0xfffae6, 0.35), x + rock, cy, ((sz.w - 4) / 2 + 3) * T);
  }
  if (isBomb && !onGround) {
    // A hanging bomb floats under a small balloon on a string.
    let bal = gs.balloons.get(index);
    if (bal === undefined) {
      bal = gs.add.image(0, 0, gs.art.texture('balloon'), gs.art.index('balloon', 'idle', 0)).setDepth(0.55).setOrigin(0.5, 1);
      gs.balloons.set(index, bal);
    }
    const top = bottom - sz.h * scale * UPSCALE;
    const bk = gs.art.frame('balloon', 'idle', gs.time.now / (1000 / 60) + index * 13);
    const by = top - 6 * T;
    bal.setVisible(!consumed).setAlpha(1).setTexture(gs.art.texture('balloon'), bk).setScale(scale).setPosition(x + rock, by);
    if (!consumed) g.lineStyle(Math.max(1, 0.6 * T), 0x363247, 1).lineBetween(x + rock, by, x + rock, top);
  }
}


/** A cartoon explosion at a pot: ink for ink pots, fire for kegs; bigger with the combo. */
/** A cartoon explosion at a bomb: fire, or gold for the golden bomb; bigger for big and giant bombs and with the combo. */
export function spawnBoom(gs: GameScene, object: number, combo: number, slam = false, armed = false): void {
  const o = gs.field.objects[object];
  if (o === undefined) return;
  if (isSky(o)) {
    spawnSkyBoom(gs, object, slam, gs.runner());
    return;
  }
  // A bigger bomb is a bigger drawing, never a scaled one: small, big, and giant map to the native sizes 0 to 2;
  // a slam blows one size bigger (up to the 208 px size 3). The combo does not change the size.
  void combo;
  const size = Math.min(3, (o.kind === 'giantKeg' ? 2 : o.kind === 'keg' || o.kind === 'jackpot' || isAimBomb(gs, o) ? 1 : 0) + (slam ? 1 : 0));
  const ground = gs.onGroundObject(o);
  // A bomb on the ground blows with the flat-bottomed ground blast (a dirt fan, clods), drawn on the surface;
  // a hanging bomb with the round air blast. The golden bomb keeps its gold air blast either way.
  const look = o.kind === 'jackpot' ? 'gold' : ground ? 'ground' : 'fire';
  const sheet = `blast-${look}-${slam && look === 'ground' ? 3 : size}`;
  const anim = 'a';
  // Under the knight (1.2): he is never hidden by his own blast; above the bombs and the rocket bomb.
  const img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'a', 0)).setDepth(1.1);
  // A zone special bomb's own look leads (specialFx.ts): the fireball under it is only its first pop.
  const minor = MINOR[o.kind];
  if (minor !== undefined) tintMinor(img, o.kind);
  // An armed blast (a BOOST before it, sim ARMED) is drawn larger: the tap visibly pays.
  const boost = armed ? FX.armedBoomScale : undefined;
  gs.booms.push({ img, x: o.x, y: o.y, ground, sheet, anim, size, t0: gs.boomTicks, slam, ...(minor !== undefined ? { minor } : {}), ...(boost !== undefined ? { boost } : {}), ...fallbackOf(gs, sheet) });
  gs.rocks.push({ x: o.x, t0: gs.time.now });
}


/**
 * A bomb's face by what the knight does: asleep while he is far, waking as he
 * comes within 30 m, looking up while he flies over, panicking while he dives
 * at it, relieved after a near miss, and the golden bomb's smug shine now and
 * then. Sheets without a reaction fall back to the idle loop.
 */
export function bombFrame(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null, sheet: string): string {
  const tick = gs.time.now / (1000 / 60) + index * 7;
  const has = (anim: string): boolean => gs.art.sheet(sheet).anims[anim] !== undefined;
  const play = (anim: string, from?: number): string =>
    has(anim) ? (from === undefined ? gs.art.frame(sheet, anim, tick) : gs.art.frame(sheet, anim, (gs.time.now - from) / (1000 / 60), false)) : gs.art.frame(sheet, 'idle', tick);
  const idle = (): string => (sheet === 'bomb-golden' && (gs.time.now / 1000 + index) % 2.2 < 0.6 && has('shine') ? gs.art.frame(sheet, 'shine', ((gs.time.now / 1000 + index) % 2.2) * 60, false) : gs.art.frame(sheet, 'idle', tick));
  // The near miss (finale.ts payoff B): the bomb he stopped just short of is relieved, face to face with him.
  const ph = gs.phase;
  // Then it laughs at him (bombLaugh.ts), looping behind the end card; with reduced motion, without the bounce.
  if (ph.kind === 'landed' && gs.shortGap >= 0 && index === gs.almostBomb && ph.t < 0.45 && has('relieved')) return play('relieved', gs.time.now - ph.t * 1000);
  if (laughingBomb(gs) === index) return play(gs.fx.reducedMotion && has('laughStill') ? 'laughStill' : 'laugh');
  if (runner === null || gs.phase.kind !== 'flight') return o.x - LAUNCH.x > 120 ? play('sleep') : idle();
  const s = runner.state;
  const d = o.x - s.x;
  const r = OBJECTS[o.kind].shape === 'circle' ? (OBJECTS[o.kind] as { r: number }).r : 1;
  // A near miss: he passed within 2 m of its edge without touching it.
  if (d < 0 && d > -3 && !gs.relievedAt.has(index) && Math.hypot(d, s.y - o.y) < r + FLIER_RADIUS + 2) gs.relievedAt.set(index, gs.time.now);
  const rel = gs.relievedAt.get(index);
  if (rel !== undefined && gs.time.now - rel < 700) return play('relieved', rel);
  if (d < -30 || d > 40) return play('sleep');
  if (d > 0 && d < 20 && s.diving) return play('panic');
  // The "almost!" creep: on the ground, slow, and close, the bomb panics.
  if (d > 0 && d < 8 && s.grounded && Math.abs(s.vx) < 8) return play('panic');
  if (Math.abs(d) < 6 && s.y > o.y + 3) return play('look');
  if (d > 0 && d < 30) {
    if (!gs.wokeAt.has(index)) gs.wokeAt.set(index, gs.time.now);
    const w = gs.wokeAt.get(index) ?? gs.time.now;
    if (has('wake') && gs.time.now - w < (gs.art.length(sheet, 'wake') * 1000) / 60) return play('wake', w);
  }
  return idle();
}

/** The screen y of a spring's base (its sprite's bottom edge), as drawObject places it. */
export function springBase(gs: GameScene, o: FieldObject): number {
  const c = gs.camera;
  const T = gs.worldT();
  if (gs.onGroundObject(o)) return c.sy(gs.groundUnder(o)) + gs.shake.y;
  const w = gs.art.size('bomb-spring', gs.art.index('bomb-spring', 'idle', 0)).w;
  return c.sy(o.y) + ((w - 4) / 2 - 1 + 2 + SPRING_COIL) * T + gs.shake.y;
}


/** The rocket bursting under him at the end of a ride: a mid-size air blast where he is, and a shake. */
export function spawnBurst(gs: GameScene, x: number, y: number): void {
  const sheet = 'blast-fire-1';
  const img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'a', 0)).setDepth(1.1);
  gs.booms.push({ img, x, y, ground: false, sheet, anim: 'a', size: 1, t0: gs.boomTicks, slam: false, ...fallbackOf(gs, sheet) });
  gs.fx.shake(0.5);
}


/** The shockwave rocks bombs within ROCK_RANGE metres: a decaying sideways wobble, in metres. */
export function rockOffset(gs: GameScene, x: number): number {
  let off = 0;
  for (const r of gs.rocks) {
    const d = Math.abs(x - r.x);
    const t = (gs.time.now - r.t0) / 1000;
    if (d < 1 || d > ROCK_RANGE || t > 0.8) continue;
    off += Math.sin(t * 38) * Math.exp(-t * 5) * (1 - d / ROCK_RANGE) * 3;
  }
  return off;
}


/**
 * A special bomb's fireball under its own look (specialFx.ts): its fade in explosion-clock ticks (60 Hz), full to the
 * first tick and gone at the second. The firework keeps it about 300 ms, the hay about 250 ms, the bell 150 ms.
 */
const MINOR: Partial<Record<FieldObject['kind'], readonly [number, number]>> = { firework: [12, 20], hay: [8, 16], bell: [2, 9], puffer: [14, 24], cog: [10, 20], pudding: [8, 16], coconut: [6, 12] };
/** Phaser's tint modes (Phaser.TintModes): screen and hard light. */
const TINT_SCREEN = 4;
const TINT_HARD_LIGHT = 6;

/**
 * The special fireballs' own colours: the firework's runs from white-gold at the top to magenta at the bottom (hard
 * light keeps the shading), the hay's is screened pale and dusty.
 */
function tintMinor(img: Phaser.GameObjects.Image, kind: FieldObject['kind']): void {
  if (kind === 'firework') img.setTint(0xfff0a0, 0xfff0a0, 0xc83cc0, 0xc83cc0).setTintMode(TINT_HARD_LIGHT);
  else if (kind === 'hay') img.setTint(0xc8b490).setTintMode(TINT_SCREEN);
  // zones5a: the pufferfish's fireball goes sea-foam at its base; the cog's runs from hot gold to deep brass (hard light
  // keeps it saturated on a pale sky: screened, it read washed out at +150 ms).
  else if (kind === 'puffer') img.setTint(0xfff0c0, 0xfff0c0, 0x5cd2f6, 0x5cd2f6).setTintMode(TINT_HARD_LIGHT);
  else if (kind === 'cog') img.setTint(0xffe070, 0xffe070, 0xb0701c, 0xb0701c).setTintMode(TINT_HARD_LIGHT);
  else if (kind === 'pudding') img.setTint(0xfff2d8, 0xfff2d8, 0x7e4024, 0x7e4024).setTintMode(TINT_HARD_LIGHT);
  else if (kind === 'coconut') img.setTint(0xe0b365).setTintMode(TINT_SCREEN);
}

export function drawBooms(gs: GameScene): void {
  const c = gs.camera;
  gs.booms = gs.booms.filter((b) => {
    const age = gs.boomTicks - b.t0;
    // A minor fireball (under a special bomb's own look) plays its first frames and fades out (MINOR).
    const minorA = b.minor !== undefined ? Math.max(0, Math.min(1, 1 - (age - b.minor[0]) / (b.minor[1] - b.minor[0]))) : 1;
    if (b.minor !== undefined && minorA <= 0) {
      b.img.destroy();
      b.gfx?.destroy();
      return false;
    }
    if (b.gfx !== undefined) {
      b.gfx.setAlpha(minorA);
      if (age >= FALLBACK_TICKS) {
        b.img.destroy();
        b.gfx.destroy();
        return false;
      }
      b.img.setVisible(false);
      drawFallback(gs, b.gfx, b, age);
      return true;
    }
    // Native blasts play their two rows (a, then b) in turn; the old sheets one named animation.
    const two = b.sheet.startsWith('blast-');
    const lenA = gs.art.length(b.sheet, two ? 'a' : b.anim);
    const total = two ? lenA + gs.art.length(b.sheet, 'b') : lenA;
    if (age >= total) {
      b.img.destroy();
      return false;
    }
    const key = two ? (age < lenA ? gs.art.frame(b.sheet, 'a', age, false) : gs.art.frame(b.sheet, 'b', age - lenA, false)) : gs.art.frame(b.sheet, b.anim, age, false);
    // In the world at the bomb's place, one scale with everything. A ground blast sits on the ground: its base on
    // the surface and squat for the first frames; an air blast is round around the bomb.
    // One pixel density: drawn at the world texel, like the knight.
    const scale = (gs.worldT() / gs.art.upscaleOf(b.sheet)) * (b.boost ?? 1);
    // The ground blast's frames end at the surface: origin on its bottom row. An air blast on the ground (gold) sits lower.
    const flat = b.sheet.startsWith('blast-ground');
    b.img
      .setTexture(gs.art.texture(b.sheet), key)
      .setOrigin(0.5, flat ? 1 : b.ground ? 0.7 : 0.5)
      .setScale(scale)
      .setAlpha(minorA)
      .setPosition(c.sx(b.x) + gs.shake.x, c.sy(b.ground ? gs.groundH(b.x) : b.y) + gs.shake.y);
    return true;
  });
  gs.rocks = gs.rocks.filter((r) => gs.time.now - r.t0 < 1000);
}
