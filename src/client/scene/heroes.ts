import * as Phaser from 'phaser';
import { FIREWORK_CRATE_H, FIREWORK_RACK, heroShape, STAMPEDE_HERD } from '../../shared/sim/sim';
import { ART_PX_PER_M } from '../../shared/sim/tuning';
import { overridesOf, type TwistId } from '../../shared/sim/twist';
import { balloonBunchArt, bellTowerArt, bigRocketArt, cannonTowerArt, crownArt, fireworkCrateArt, giantSpringArt, goldenGemArt, iceRampArt, lavaGeyserArt, shootingStarArt, type Plot } from '../heroArt';
import { HERO_LOOK, PAL, TWIST_LOOK, TWIST_RULE } from '../twistArt';
import type { SimEvent } from '../../shared/sim/types';
import { fallbackOf } from './blastFallback';
import type { GameScene } from './GameScene';
import { gaugeFit, laneAlpha, laneDepth, laneTop, stackClaimObject } from './hudStack';

/** The hero word's depth while it holds the big-word lane. */
const WORD_DEPTH = 3.46;
import { spawnFx } from './pickups';
import { MARK } from './shared';
import { bandTop, skyReachable, SkyFade, topDodgeX } from './sky';
import type { ThrowRunner } from './runner';
import { groupInt } from '../../shared/format';
import { idle } from './day';

/**
 * The theme's hero things (sim HERO, shared/sim/heroes.ts), one look per theme:
 * - Giant Bomb Day: the GIANT BOMB, the giant keg drawn at twice its size with a pulsing gold ring;
 * - Moon Day: a moon rock, a pale cratered boulder that bobs slowly in a soft glow;
 * - Super Bounce Day: a giant spring mushroom, red cap with cream spots, that squashes and springs;
 * - Ice Day: an ice ramp, a tall blue ice jump with a lip, shine lines and a glint (heroArt.ts);
 * - Tail Wind Day: a GUST, a big swirl of wind lines with leaves turning in it;
 * - batch 2 (heroArt.ts): Balloon Day's BALLOON BUNCH, Boost Day's GOLDEN GEM, Rocket Day's BIG ROCKET, Cannon Day's
 *   TOWER CANNON, Bell Day's BELL TOWER, each with its own sound (sounds.ts SceneSound.hero);
 * - batch 3: Red Dragon Day's RED DRAGON hovering (the red dragon-ride sheet; touching it starts the dragon ride,
 *   drawn by dragonRide.ts), Golden Day's GOLDEN BOMB (the golden bomb at twice its size, a gold ring), Meteor Day's
 *   METEOR (the sky meteor at three times its size, its fire trail up behind it), Lava Day's LAVA GEYSER (heroArt.ts);
 * - batch 4: Stampede Day's STAMPEDE (four creature sprites on the sim's boxes, running right in a cloud of dust; once
 *   met they run off), Goose Day's V of geese (the sky geese sheet; once met they fly on), Star Shower's SHOOTING STAR,
 *   Firework Night's FIREWORK CRATE (and its night sky: a dark blue veil over the land, stars, glowing firework
 *   bombs), Spring Day's GIANT SPRING, King's Day's ROYAL CROWN (heroArt.ts).
 * Touching one is the hero moment: its word (HERO_LOOK), a burst of its own, a short hit-stop, and its sound; the
 * giant bomb blows with the biggest blast. Spent things go (the bomb, the rock, the gust) or rest (the spring, the
 * ramp). Calm motion; no shake but the giant bomb's blast; none of it with reduced motion.
 */

type HeroState = {
  back: Phaser.GameObjects.Graphics;
  /** Batch 4's things in the air (crown, shooting star), over the player signs (signs.ts 0.52-0.62), under the knight. */
  air: Phaser.GameObjects.Graphics;
  /** Firework Night: the night veil over the land (under the things), and its stars and glows (over it); else null. */
  night: Phaser.GameObjects.Graphics | null;
  glow: Phaser.GameObjects.Graphics | null;
  front: Phaser.GameObjects.Graphics;
  bombs: Map<number, Phaser.GameObjects.Image>;
  /** The last hit of each thing this throw (scene time, ms). wordPos: the word's screen place (px). */
  hits: Map<number, number>;
  word: Phaser.GameObjects.Text | null;
  /** The theme the word was made for. */
  wordTw: TwistId | null;
  wordAt: number;
  /** This frame: the next thing ahead hidden by the top band or above the view (an index), or -1. */
  hidden: number;
  wordPos: { x: number; y: number };
};

const STATE = new WeakMap<GameScene, HeroState>();
/** The word's life (ms). */
const WORD_MS = 1300;

const WORD_COLOR: Partial<Record<TwistId, [string, string]>> = {
  giantDay: ['#ffe14d', '#7a1f12'],
  lowGravity: ['#fffae6', '#363a8a'],
  bouncy: ['#ff8fb4', '#5a1030'],
  slippery: ['#c8f0ff', '#1d4a8a'],
  tailwind: ['#f0fff0', '#1f5a3a'],
  bombRain: ['#ffb3c8', '#7a1f12'],
  boostDay: ['#fff58c', '#7a4a12'],
  rocketDay: ['#ffd27a', '#7a1f12'],
  cannonDay: ['#e6e6f0', '#1b192e'],
  bellDay: ['#ffe14d', '#4a2a1a'],
  redDragon: ['#ff8a6a', '#4a0f1e'],
  goldenDay: ['#fff58c', '#7a4a12'],
  meteorDay: ['#ffd27a', '#5a1a12'],
  lavaDay: ['#ffb726', '#4a0f1e'],
  stampede: ['#ffe6b3', '#5a2e12'],
  gooseDay: ['#fffae6', '#1d4a8a'],
  starShower: ['#fff58c', '#4a2a7a'],
  fireworkNight: ['#ff9de0', '#2a1050'],
  springDay: ['#ff8f8f', '#5a1030'],
  kingsDay: ['#fff58c', '#5a1a6a'],
};

/** Depth of batch 4's things in the air (graphics and the geese): over the player signs, under the knight. */
const AIR_DEPTH = 0.63;

/** Firework Night's veil: the land under the things darkened toward a deep blue night (alpha). */
const NIGHT = { col: 0x0c1240, alpha: 0.58 } as const;

export function installHeroes(gs: GameScene): void {
  const night = gs.field.twist === 'fireworkNight' && overridesOf(gs.field.twist, gs.field.day).theme;
  const st: HeroState = {
    back: gs.add.graphics().setDepth(0.18),
    air: gs.add.graphics().setDepth(AIR_DEPTH),
    night: night ? gs.add.graphics().setDepth(0.12) : null,
    glow: night ? gs.add.graphics().setDepth(0.125).setBlendMode(Phaser.BlendModes.ADD) : null,
    front: gs.add.graphics().setDepth(1.15),
    bombs: new Map(),
    hits: new Map(),
    word: null,
    wordTw: null,
    wordAt: -1e9,
    hidden: -1,
    wordPos: { x: 0, y: 0 },
  };
  STATE.set(gs, st);
  gs.bus.on('sim', (e) => {
    if (e.type !== 'hero') return;
    st.hits.set(e.hero, gs.time.now);
    onHero(gs, st, e.hero);
  });
  gs.bus.on('phaseChanged', (e) => {
    if (e.to === 'angle' || e.to === 'fire') {
      st.hits.clear();
      st.wordAt = -1e9;
    }
    // perf12: the word made in idle time at the aim, not at the hero touch in flight (a 55 to 65 ms task at 4x: the big
    // Text measured, drawn and uploaded three times, by setText, setColor and setStroke).
    const tw = gs.field.twist;
    if (e.to === 'angle' && st.word === null && tw !== undefined && (gs.field.heroes?.length ?? 0) > 0) idle(() => makeWord(gs, st, tw), 2000);
  });
}

/** The hero word of theme tw, made once with its text and colours in one draw (hidden until a touch shows it). */
function makeWord(gs: GameScene, st: HeroState, tw: TwistId): void {
  const [fill, ink] = WORD_COLOR[tw] ?? ['#ffe14d', '#7a1f12'];
  if (st.word !== null) {
    // Another day's theme in the same scene (restartDay): restyle only then.
    if (st.wordTw !== tw) st.word.setText(HERO_LOOK[tw]?.word ?? 'WOW!').setColor(fill).setStroke(ink, 11);
    st.wordTw = tw;
    return;
  }
  st.wordTw = tw;
  st.word = gs.add
    .text(0, 0, HERO_LOOK[tw]?.word ?? 'WOW!', { fontSize: `${Math.round(54 * gs.u)}px`, fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: fill, stroke: ink, strokeThickness: 11 })
    .setOrigin(0.5, 0.5)
    .setDepth(WORD_DEPTH)
    .setVisible(false);
}

/** Themes whose name has shown this page session (themeBanner). */
const themeNamed = new Set<TwistId>();

/**
 * The theme's name and rule at the first launch this session (celebrate.ts shows it on a banner, 1.1 s on, as the
 * first arc shows). Else null.
 */
export function themeBanner(gs: GameScene, e: SimEvent): { word: string; sub: string; delay: number } | null {
  const tw = gs.field.twist;
  // A legacy day (before THEME_ANCHOR) keeps its old twist rules: no theme name on it.
  if (tw === undefined || HERO_LOOK[tw] === undefined || themeNamed.has(tw) || !overridesOf(tw, gs.field.day).theme) return null;
  // At the launch only, once a session (REVIEW-11 #6: "GIANT BOMB DAY!" over the first blast): the hero's own word
  // says the rest when it acts. 1.1 s after the launch, as the first arc shows.
  if (e.type !== 'launch') return null;
  themeNamed.add(tw);
  const name = TWIST_LOOK[tw].words.join(' ').toUpperCase();
  return { word: `${name}!`, sub: TWIST_RULE[tw], delay: 1100 };
}

/** Dev capture hook: the hero moment of thing i now, with no throw running (window.__moe.heroHit). */
export function forceHeroHit(gs: GameScene, i: number): void {
  const st = STATE.get(gs);
  if (st === undefined) return;
  st.hits.set(i, gs.time.now);
  onHero(gs, st, i);
}

function onHero(gs: GameScene, st: HeroState, i: number): void {
  const tw = gs.field.twist;
  const h = gs.field.heroes?.[i];
  if (tw === undefined || h === undefined) return;
  const hs = heroShape(tw);
  const top = hs === null ? h.y : hs.shape === 'circle' ? h.y + hs.r : h.y + hs.top;
  makeWord(gs, st, tw);
  st.wordAt = gs.time.now;
  // Held where it first shows on screen: the camera may swing away with him, the word stays readable.
  st.wordPos = { x: gs.camera.sx(h.x), y: gs.camera.sy(top + 4) };
  gs.fx.hold(0.09);
  const snd = gs.sfxMap.sfx;
  if (tw === 'giantDay') {
    // The biggest blast in the game: the largest fireball, a ground blast under it when it sits low, a shake.
    const ground = h.y - gs.groundH(h.x) < 4.5;
    const sheet = ground ? 'blast-ground-3' : 'blast-fire-3';
    const img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'a', 0)).setDepth(1.1);
    gs.booms.push({ img, x: h.x, y: h.y, ground, sheet, anim: 'a', size: 3, t0: gs.boomTicks, slam: true, boost: 1.35, ...fallbackOf(gs, sheet) });
    gs.fx.shake(0.55);
    gs.fx.hold(0.16);
    snd.play('slam');
    snd.play('boom', { size: 3, combo: 4 });
    spawnFx(gs, 'star-burst', h.x, h.y, { scale: 3, depth: 1.3 });
  } else if (tw === 'lowGravity') {
    snd.play('spring');
    snd.play('starLine');
    spawnFx(gs, 'star-burst', h.x, h.y, { scale: 2.5, depth: 1.3 });
  } else if (tw === 'bouncy') {
    snd.play('spring');
    setTimeout(() => snd.play('spring'), 110);
    spawnFx(gs, 'star-burst', h.x, top, { scale: 2.5, depth: 1.3 });
  } else if (tw === 'slippery') {
    snd.play('mirrorChime');
    snd.play('rocketBurst');
    spawnFx(gs, 'sparkle', h.x + 2, top, { scale: 3, depth: 1.3 });
    spawnFx(gs, 'star-burst', h.x + 3, top + 1, { scale: 2, depth: 1.3 });
  } else if (tw === 'tailwind') {
    snd.play('cloudPoof');
    snd.play('dragonWing');
    spawnFx(gs, 'star-burst', h.x, h.y, { scale: 2.5, depth: 1.3 });
  } else {
    // Batch 2: each theme's own sound (sounds.ts SceneSound.hero) and burst.
    gs.sfxMap.hero(tw, Math.max(-1, Math.min(1, (st.wordPos.x / Math.max(1, gs.scale.width)) * 2 - 1)));
    if (tw === 'bombRain') {
      spawnFx(gs, 'sparkle', h.x - 1.5, h.y + 1, { scale: 2.5, depth: 1.3 });
      spawnFx(gs, 'star-burst', h.x + 1.5, h.y + 1.5, { scale: 2, depth: 1.3 });
    } else if (tw === 'boostDay') {
      spawnFx(gs, 'sparkle', h.x, h.y, { scale: 3.5, depth: 1.3 });
      spawnFx(gs, 'star-burst', h.x, h.y, { scale: 3, depth: 1.3 });
    } else if (tw === 'rocketDay') {
      spawnFx(gs, 'star-burst', h.x - 2, h.y, { scale: 3, depth: 1.3 });
      snd.play('rocketBurst');
    } else if (tw === 'cannonDay') {
      // A cannon shot is a blast: a small shake, as at a bomb.
      gs.fx.shake(0.3);
      spawnFx(gs, 'star-burst', h.x + 3, top, { scale: 3, depth: 1.3 });
    } else if (tw === 'bellDay') {
      spawnFx(gs, 'sparkle', h.x, top - 3, { scale: 3, depth: 1.3 });
      spawnFx(gs, 'star-burst', h.x, top - 2, { scale: 2.5, depth: 1.3 });
    } else if (tw === 'redDragon') {
      // The ride's own boarding showpiece plays (dragonRide.ts): a roar and a ring of sparks on top of it.
      spawnFx(gs, 'star-burst', h.x, h.y + 1, { scale: 2.5, depth: 1.3 });
    } else if (tw === 'goldenDay' || tw === 'meteorDay') {
      // A gold blast (the jackpot's) or the biggest fireball where it hung, and a small shake as at a bomb.
      const sheet = tw === 'goldenDay' ? 'blast-gold-2' : 'blast-fire-3';
      const img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'a', 0)).setDepth(1.1);
      gs.booms.push({ img, x: h.x, y: h.y, ground: false, sheet, anim: 'a', size: tw === 'goldenDay' ? 2 : 3, t0: gs.boomTicks, slam: true, ...fallbackOf(gs, sheet) });
      gs.fx.shake(0.35);
      snd.play('boom', { size: 3, combo: 3 });
      spawnFx(gs, tw === 'goldenDay' ? 'sparkle' : 'star-burst', h.x, h.y, { scale: 3, depth: 1.3 });
      if (tw === 'goldenDay') for (let k = 0; k < 3; k++) spawnFx(gs, 'gem-burst', h.x + (k - 1) * 2, h.y + 1, { vx: (k - 1) * 6, scale: 2, depth: 1.3 });
    } else if (tw === 'lavaDay') {
      gs.fx.shake(0.25);
      spawnFx(gs, 'star-burst', h.x, top, { scale: 3, depth: 1.3 });
    } else if (tw === 'stampede') {
      // A thunder of hooves: a small shake and dust bursting up round the herd.
      gs.fx.shake(0.3);
      for (const b of STAMPEDE_HERD) spawnFx(gs, 'star-burst', h.x + b.x, h.y + b.y0 + 1.5, { scale: 2, depth: 1.3 });
    } else if (tw === 'gooseDay') {
      spawnFx(gs, 'sparkle', h.x, h.y, { scale: 2.5, depth: 1.3 });
      spawnFx(gs, 'star-burst', h.x - 1, h.y, { scale: 2, depth: 1.3 });
    } else if (tw === 'starShower') {
      spawnFx(gs, 'sparkle', h.x, h.y, { scale: 3.5, depth: 1.3 });
      spawnFx(gs, 'star-burst', h.x, h.y, { scale: 3, depth: 1.3 });
    } else if (tw === 'fireworkNight') {
      // The grand finale: the three rockets go up and burst high over the crate, one after another.
      gs.fx.shake(0.3);
      FIREWORK_RACK.forEach((r, k) => {
        const x = h.x + r.x * (hs?.hw ?? 3) * 3;
        const y = top + 8 + k * 4;
        gs.time.delayedCall(140 + k * 160, () => {
          spawnFx(gs, 'star-burst', x, y, { scale: 3.5, depth: 1.3 });
          spawnFx(gs, 'sparkle', x, y, { scale: 3, depth: 1.3 });
        });
      });
    } else if (tw === 'springDay') {
      spawnFx(gs, 'star-burst', h.x, top, { scale: 3, depth: 1.3 });
    } else if (tw === 'kingsDay') {
      // A shower of gold coins out of the crown.
      spawnFx(gs, 'sparkle', h.x, h.y, { scale: 3, depth: 1.3 });
      for (let k = 0; k < 4; k++) spawnFx(gs, 'gem-burst', h.x + (k - 1.5) * 1.5, h.y + 1, { vx: (k - 1.5) * 5, scale: 2, depth: 1.3 });
    }
  }
}

/** A heroArt plotter at screen (sx, sy), one art pixel = T screen px. */
function plotter(g: Phaser.GameObjects.Graphics, sx: number, sy: number, T: number, k = 1): Plot {
  return (x, y, w, h, col, a = 1) => {
    g.fillStyle(col, a * k).fillRect(Math.round(sx + x * T), Math.round(sy + y * T), Math.ceil(w * T), Math.ceil(h * T));
  };
}

/** A seeded 0..1 from two integers (no Math.random: the same picture each frame). */
function hash2(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The hero things in view and the hero word. */
/**
 * The day's hero things not yet used, as boxes on screen (device px): a thing in the air its circle, a column from its
 * foot to its top. The tutorial's label keeps off them (first1: "Hit things to fly further!" lay over the Cannon tower).
 */
export function heroScreenBoxes(gs: GameScene, runner: ThrowRunner | null): { l: number; r: number; t: number; b: number }[] {
  const hs = heroShape(gs.field.twist);
  const heroes = gs.field.heroes ?? [];
  if (hs === null || heroes.length === 0) return [];
  const c = gs.camera;
  const k = ART_PX_PER_M * gs.worldT();
  const [left, right] = c.visibleX();
  const out: { l: number; r: number; t: number; b: number }[] = [];
  heroes.forEach((h, i) => {
    if (h.x < left - 12 || h.x > right + 12 || runner?.state.heroUsed[i] === true) return;
    const sx = c.sx(h.x);
    const sy = c.sy(h.y);
    if (hs.shape === 'circle') out.push({ l: sx - hs.r * k, r: sx + hs.r * k, t: sy - hs.r * k, b: sy + hs.r * k });
    else out.push({ l: sx - hs.hw * k, r: sx + hs.hw * k, t: sy - hs.top * k, b: sy });
  });
  return out;
}

export function drawHeroes(gs: GameScene, runner: ThrowRunner | null): void {
  const st = STATE.get(gs);
  if (st === undefined) return;
  st.back.clear();
  st.air.clear();
  st.front.clear();
  const tw = gs.field.twist;
  const heroes = gs.field.heroes ?? [];
  const hs = heroShape(tw);
  const shown = new Set<number>();
  /** The next thing in the air ahead that the top band hides or the view holds above: its edge marker (drawHeroMarker). */
  st.hidden = -1;
  if (tw !== undefined && hs !== null) {
    const c = gs.camera;
    const T = gs.worldT();
    const [left, right] = c.visibleX();
    const now = gs.time.now;
    const calm = gs.fx.reducedMotion;
    heroes.forEach((h, i) => {
      if (h.x < left - 12 || h.x > right + 12) return;
      const hit = st.hits.get(i);
      const used = runner?.state.heroUsed[i] === true || hit !== undefined;
      const age = hit === undefined ? Infinity : (now - hit) / 1000;
      const sx = c.sx(h.x) + gs.shake.x;
      const sy = c.sy(h.y) + gs.shake.y;
      const t = calm ? 0 : now / 1000 + i * 1.7;
      // A thing in the air never sits under the readout's band (REVIEW-11 #4: the King's Day crown hung behind the
      // distance through the whole ending): it fades out as it slides under the band, and an edge marker under the
      // band points up to it while he could reach it (drawHeroMarker).
      const v = hs.shape === 'circle' ? bandVis(gs, sy, hs.r * ART_PX_PER_M * T) : 1;
      if (v < 0.5 && !used && st.hidden < 0 && runner !== null && h.x > runner.state.x - 2) st.hidden = i;
      if (v <= 0) return;
      const P = (g: Phaser.GameObjects.Graphics, x: number, y: number): Plot => plotter(g, x, y, T, v);
      if (tw === 'giantDay') {
        if (used) return;
        shown.add(i);
        drawGiantBomb(gs, st, i, sx, sy, T, t, v);
      } else if (tw === 'lowGravity') {
        if (used && age > 0.5) return;
        drawMoonRock(st.back, sx, sy + Math.sin(t * 1.1) * 3 * T, T, hs.r, v * (used ? 1 - age / 0.5 : 1), t);
      } else if (tw === 'bouncy') {
        const squash = used && age < 0.6 ? Math.sin((age / 0.6) * Math.PI) * (1 - age / 0.6) : 0;
        drawMushroom(st.back, sx, sy, T, hs.hw, hs.top, squash, t);
      } else if (tw === 'slippery') {
        drawRamp(st.back, sx, sy, T, hs.hw, hs.top, t, gs, h.x);
      } else if (tw === 'tailwind') {
        if (used && age > 0.7) return;
        drawGust(st.front, sx, sy, T, hs.r, v * (used ? 1 - age / 0.7 : 1), t, used ? age : 0);
      } else if (tw === 'bombRain') {
        // The balloons pop one by one (90 ms apart), then the bomb fades.
        if (used && age > 0.6) return;
        balloonBunchArt(P(st.back, sx, sy), Math.round(hs.r * ART_PX_PER_M), t, used ? Math.max(0, 1 - Math.max(0, age - 0.3) / 0.3) : 1, used ? Math.min(3, Math.floor(age / 0.09) + 1) : 0);
      } else if (tw === 'boostDay') {
        if (used && age > 0.4) return;
        goldenGemArt(P(st.back, sx, sy - (used ? age * 30 * T : Math.sin(t * 1.4) * 2 * T)), Math.round(hs.r * ART_PX_PER_M * 0.8), t, used ? 1 - age / 0.4 : 1);
      } else if (tw === 'rocketDay') {
        // The rocket fires off forward and fades.
        if (used && age > 0.7) return;
        bigRocketArt(P(st.back, sx + (used ? age * age * 300 * T : 0), sy - (used ? age * 40 * T : Math.sin(t * 1.2) * 2 * T)), Math.round(hs.r * ART_PX_PER_M * 2.1), t, used ? 1 - age / 0.7 : 1, used);
      } else if (tw === 'cannonDay') {
        cannonTowerArt(plotter(st.back, sx, sy, T), Math.round(hs.hw * ART_PX_PER_M), Math.round(hs.top * ART_PX_PER_M), t, 1, used && age < 1.2 ? age / 1.2 : 0);
      } else if (tw === 'bellDay') {
        const swing = used && age < 1.6 ? Math.sin(age * 9) * (1 - age / 1.6) : Math.sin(t * 1.3) * 0.12;
        bellTowerArt(plotter(st.back, sx, sy, T), Math.round(hs.hw * ART_PX_PER_M), Math.round(hs.top * ART_PX_PER_M), t, 1, swing, used && age < 1 ? age : 0);
      } else if (tw === 'redDragon') {
        // Hovering, facing the incoming knight; once touched the ride draws it under him.
        if (used) return;
        shown.add(i);
        const sheet = gs.field.twist === 'redDragon' ? 'dragon-ride-red' : 'dragon-ride';
        drawSpriteHero(gs, st, i, sheet, 'fly', sx, sy + Math.sin(t * 1.6) * 1.5 * T, 1, 0.5, 0.5, t, v);
      } else if (tw === 'goldenDay') {
        if (used) return;
        shown.add(i);
        drawSpriteHero(gs, st, i, 'bomb-golden', 'idle', sx, sy, 2, 0.5, 0.55, t, v);
        drawRing(st.back, sx, sy, T, hs.r + 0.4, t, v);
      } else if (tw === 'meteorDay') {
        if (used) return;
        shown.add(i);
        // The rock sits on the hit circle; the trail streams up and back behind it (the sheet's rock centre is 9.5, 16.5).
        drawSpriteHero(gs, st, i, 'sky-meteor', 'idle', sx, sy, 3, 9.5 / 34, 16.5 / 26, t, v);
      } else if (tw === 'lavaDay') {
        lavaGeyserArt(plotter(st.back, sx, sy, T), Math.round(hs.hw * ART_PX_PER_M), Math.round(hs.top * ART_PX_PER_M), t, 1, used && age < 1.2 ? 1 - age / 1.2 : 0);
      } else if (tw === 'stampede') {
        // Once met the herd runs off forward and fades.
        if (used && age > 1.2) return;
        const run = used ? age * age * 14 : 0;
        const a = used ? 1 - age / 1.2 : 1;
        STAMPEDE_HERD.forEach((b, k) => {
          const key = HERD_KEY + i * 4 + k;
          shown.add(key);
          const bx = c.sx(h.x + b.x + run) + gs.shake.x;
          const by = c.sy(h.y + b.y0) + gs.shake.y;
          // The frames' last row is a strip of grass: hidden under the ones in the air, the feet row on the box's floor.
          // The leapers loop their action: the goat butts forward, the rooster flaps; the runners trot (idle).
          const img = drawSheet(gs, st, key, `creature-${b.kind}`, b.y0 > 0 ? 'act' : 'idle', bx, by, 1, 0.5, 1, t + k * 0.3, true, a);
          const fh = img.frame.height;
          const up = gs.art.upscaleOf(`creature-${b.kind}`);
          if (b.y0 > 0) img.setCrop(0, 0, img.frame.width, fh - up).setOrigin(0.5, (fh - up) / fh);
          else img.setCrop().setOrigin(0.5, (fh - up) / fh);
          // Dust kicked up behind the runners on the ground; speed lines behind the leapers.
          const u = Math.max(1, Math.round(T));
          for (let d = 0; d < 4; d++) {
            const p = (t * 1.6 + d * 0.25 + k * 0.4) % 1;
            if (b.y0 === 0) {
              const r = (5 + p * 9) * T;
              st.back.fillStyle(0xe6d2a8, 0.55 * a * (1 - p)).fillCircle(Math.round(bx - (b.hw + 0.6 + p * 3) * ART_PX_PER_M * T), Math.round(by - r * 0.6), r);
            } else {
              const ly = Math.round(by - (b.y1 - b.y0) * ART_PX_PER_M * T * (0.3 + 0.2 * d));
              st.back.fillStyle(0xffffff, 0.8 * a * (1 - p)).fillRect(Math.round(bx - (b.hw + 1 + p * 3) * ART_PX_PER_M * T), ly, Math.round(10 * T), u);
            }
          }
        });
      } else if (tw === 'gooseDay') {
        // The V flies on forward and up once met, carrying on with its wings beating.
        if (used && age > 1.2) return;
        shown.add(i);
        drawSheet(gs, st, i, 'sky-geese', used ? 'carry' : 'idle', sx + (used ? age * 40 * ART_PX_PER_M * T : 0), sy - (used ? age * 8 * ART_PX_PER_M * T : Math.sin(t * 1.8) * T), 1, 0.5, 0.5, t, true, v * (used ? 1 - age / 1.2 : 1));
      } else if (tw === 'starShower') {
        if (used && age > 0.35) return;
        shootingStarArt(P(st.air, sx, sy + Math.sin(t * 1.5) * 1.5 * T), Math.round(hs.r * ART_PX_PER_M * 0.95), t, used ? 1 - age / 0.35 : 1);
      } else if (tw === 'fireworkNight') {
        fireworkCrateArt(plotter(st.back, sx, sy, T), Math.round(hs.hw * ART_PX_PER_M), Math.round(hs.top * ART_PX_PER_M), Math.round(FIREWORK_CRATE_H * ART_PX_PER_M), FIREWORK_RACK, t, 1, used ? (age < 1.4 ? Math.max(0.01, age / 1.4) : -1) : 0);
      } else if (tw === 'springDay') {
        const squash = used && age < 0.6 ? Math.sin((age / 0.6) * Math.PI) * (1 - age / 0.6) : 0;
        giantSpringArt(plotter(st.back, sx, sy, T), Math.round(hs.hw * ART_PX_PER_M), Math.round(hs.top * ART_PX_PER_M), t, 1, squash);
      } else if (tw === 'kingsDay') {
        // The crown floats up and fades once grabbed.
        if (used && age > 0.6) return;
        crownArt(P(st.air, sx, sy - (used ? age * 30 * T : Math.sin(t * 1.4) * 2 * T)), Math.round(hs.r * ART_PX_PER_M * 0.85), t, used ? 1 - age / 0.6 : 1);
      }
    });
  }
  drawNight(gs, st);
  for (const [i, img] of st.bombs) if (!shown.has(i)) img.setVisible(false);
  drawWord(gs, st);
}

/**
 * How much of a thing in the air (centre at screen y `sy`, radius `r` px) shows under the readout's band: 1 while its
 * top is under the band, easing to 0 as its centre reaches the band (REVIEW-11 #4).
 */
function bandVis(gs: GameScene, sy: number, r: number): number {
  const band = Math.max(gs.scale.height * 0.2, gs.hudLines);
  const u = Math.max(0, Math.min(1, (sy - band) / Math.max(1, r)));
  return u * u * (3 - 2 * u);
}

const heroFade = new SkyFade();
/** The marker's icon colours (the twist icon's palette, twistArt.ts PAL) as numbers. */
const PAL_N = new Map(Object.entries(PAL).map(([k, v]) => [k, parseInt(v.slice(1), 16)]));

/**
 * The day's hero thing hidden by the top band or above the view (drawHeroes picks it): a chip under the band with an
 * up arrow, the theme's own icon (twistArt.ts) and the climb in metres, in the sky markers' style (sky.ts). Only in
 * flight while he could reach it (sky.ts skyReachable), fading in and out; none on the ground or in the ending.
 */
export function drawHeroMarker(gs: GameScene, runner: ThrowRunner | null, W: number, H: number): void {
  const g = heroFade.layer(gs);
  const st = STATE.get(gs);
  const tw = gs.field.twist;
  const cut = (): void => void heroFade.step(gs, 0, true);
  if (st === undefined || tw === undefined || runner === null || gs.phase.kind !== 'flight' || gs.firstEver) return cut();
  const i = st.hidden;
  const h = i >= 0 ? gs.field.heroes?.[i] : undefined;
  const want = h !== undefined && runner.state.heroUsed[i] !== true && skyReachable(gs, runner, h.y) ? 1 : 0;
  if (want === 1) heroFade.last = i;
  const alpha = heroFade.step(gs, want, false);
  const shown = heroFade.last >= 0 ? gs.field.heroes?.[heroFade.last] : undefined;
  if (alpha <= 0 || shown === undefined || runner.state.heroUsed[heroFade.last] === true) return;
  const T = gs.hudT();
  const y = Math.max(H * 0.2, bandTop(gs, H, 13));
  const x = topDodgeX(gs, Math.min(W - 12 * T, Math.max(W * 0.15, gs.camera.sx(shown.x))), y + 5 * T, 11 * T, 14 * T);
  if (x - 11 * T < 0 || x + 11 * T > W) return;
  gs.cardBoxes.push({ l: x - 11 * T, r: x + 11 * T, t: y - 13 * T, b: y + 19 * T });
  // The chip in the theme's word colour, an ink edge and an up arrow (as the sky and dragon markers).
  const [fill] = WORD_COLOR[tw] ?? ['#fff58c'];
  g.fillStyle(MARK.ink, 0.9).fillRoundedRect(x - 11 * T, y - 8 * T, 22 * T, 27 * T, 4 * T);
  g.fillStyle(parseInt(fill.slice(1), 16), 0.95).fillRoundedRect(x - 10 * T, y - 7 * T, 20 * T, 25 * T, 3 * T);
  g.fillStyle(MARK.ink, 0.95).fillTriangle(x, y - 13 * T, x - 4 * T, y - 8 * T, x + 4 * T, y - 8 * T);
  const rows = TWIST_LOOK[tw].rows;
  const k = 1.3 * T;
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const col = PAL_N.get(row[rx] ?? '.');
      if (col === undefined) continue;
      g.fillStyle(col, 1).fillRect(Math.round(x - 6 * k + rx * k), Math.round(y - 6 * k + ry * k), Math.ceil(k), Math.ceil(k));
    }
  });
  gs.uiDigits.draw(`${groupInt(Math.round(Math.max(0, shown.y - runner.state.y)))}m`, x, y + 13 * T, 'small', T, 1, undefined, undefined, alpha);
}

/** Image keys of Stampede Day's herd: HERD_KEY + 4 per thing + the animal. */
const HERD_KEY = 10000;

/** One sheet frame as a world image under key `key`: `anim` at `k` times its drawn size, origin (ox, oy), flipped, faded. */
function drawSheet(gs: GameScene, st: HeroState, key: number, sheet: string, anim: string, sx: number, sy: number, k: number, ox: number, oy: number, t: number, flip: boolean, alpha: number): Phaser.GameObjects.Image {
  let img = st.bombs.get(key);
  if (img === undefined) {
    img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, anim, 0)).setDepth(sheet === 'sky-geese' ? AIR_DEPTH : 0.205);
    st.bombs.set(key, img);
  }
  const f = gs.art.frame(sheet, anim, t * 60);
  img.setVisible(true).setTexture(gs.art.texture(sheet), f).setScale((k * gs.worldT()) / gs.art.upscaleOf(sheet)).setOrigin(ox, oy).setFlipX(flip).setAlpha(alpha).setPosition(Math.round(sx), Math.round(sy));
  return img;
}

/**
 * Firework Night's night: a deep blue veil over the sky and the land (under the things, the knight and the bombs, so
 * they shine), a few twinkling stars high in the sky, and a warm glow round each firework bomb in view.
 */
function drawNight(gs: GameScene, st: HeroState): void {
  const n = st.night;
  const g = st.glow;
  if (n === null || g === null) return;
  n.clear();
  g.clear();
  const W = gs.scale.width;
  const H = gs.scale.height;
  n.fillStyle(NIGHT.col, NIGHT.alpha).fillRect(0, 0, W, H);
  const c = gs.camera;
  const T = gs.worldT();
  const t = gs.fx.reducedMotion ? 0 : gs.time.now / 1000;
  const [left, right] = c.visibleX();
  // Stars: fixed on the screen, only well above the ground line under them.
  const u = Math.max(1, Math.round(T * 0.75));
  for (let k = 0; k < 28; k++) {
    const x = Math.round(hash2(k, 11) * W);
    const y = Math.round(hash2(k, 12) * H * 0.7);
    const wx = left + ((right - left) * x) / Math.max(1, W);
    if (y > c.sy(gs.groundH(wx) + 30)) continue;
    if ((k + Math.floor(t * 1.5 + hash2(k, 13) * 4)) % 5 === 0) continue;
    g.fillStyle(k % 4 === 0 ? 0xfff58c : 0xe6f0ff, 0.85).fillRect(x, y, u, u);
    if (k % 6 === 0) g.fillRect(x - u, y, 3 * u, u).fillRect(x, y - u, u, 3 * u);
  }
  // The firework bombs glow warm, pulsing.
  for (const o of gs.field.objects) {
    if (o.kind !== 'firework' || o.x < left - 6 || o.x > right + 6) continue;
    const r = (4 + Math.sin(t * 3 + o.x) * 0.4) * ART_PX_PER_M * T;
    const sx = c.sx(o.x);
    const sy = c.sy(o.y);
    g.fillStyle(0xfa8a1a, 0.18).fillCircle(sx, sy, r);
    g.fillStyle(0xfff58c, 0.2).fillCircle(sx, sy, r * 0.5);
  }
}

/** A hero thing drawn from a sheet: `anim` at `k` times its drawn size, origin (ox, oy) of the frame at (sx, sy). */
function drawSpriteHero(gs: GameScene, st: HeroState, i: number, sheet: string, anim: string, sx: number, sy: number, k: number, ox: number, oy: number, t: number, alpha = 1): void {
  let img = st.bombs.get(i);
  if (img === undefined) {
    img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, anim, 0)).setDepth(0.205);
    st.bombs.set(i, img);
  }
  const key = gs.art.frame(sheet, anim, t * 60);
  img.setVisible(true).setTexture(gs.art.texture(sheet), key).setScale((k * gs.worldT()) / gs.art.upscaleOf(sheet)).setOrigin(ox, oy).setAlpha(alpha).setPosition(Math.round(sx), Math.round(sy));
}

/** A gold dotted ring of radius rM metres that breathes and turns, one art pixel thick. */
function drawRing(g: Phaser.GameObjects.Graphics, sx: number, sy: number, T: number, rM: number, t: number, alpha = 1): void {
  const r = (rM + 0.25 * Math.sin(t * 3)) * ART_PX_PER_M * T;
  const n = 36;
  const u = Math.max(1, Math.round(T));
  for (let k = 0; k < n; k++) {
    if ((k + Math.floor(t * 6)) % 4 === 0) continue;
    const a = (k / n) * Math.PI * 2;
    g.fillStyle(k % 2 === 0 ? 0xfff58c : 0xfac832, 0.85 * alpha).fillRect(Math.round(sx + Math.cos(a) * r - u), Math.round(sy + Math.sin(a) * r - u), 2 * u, 2 * u);
  }
}

/** The giant keg sprite at twice its drawn size, with a gold ring that pulses behind it. */
function drawGiantBomb(gs: GameScene, st: HeroState, i: number, sx: number, sy: number, T: number, t: number, alpha = 1): void {
  const sheet = 'bomb-giant';
  let img = st.bombs.get(i);
  if (img === undefined) {
    img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'idle', 0)).setDepth(0.205);
    st.bombs.set(i, img);
  }
  const key = gs.art.frame(sheet, 'idle', t * 60);
  const scale = (2 * T) / gs.art.upscaleOf(sheet);
  img.setVisible(true).setTexture(gs.art.texture(sheet), key).setScale(scale).setOrigin(0.5, 0.5).setAlpha(alpha).setPosition(Math.round(sx), Math.round(sy));
  // The ring: a gold dotted circle that breathes, one art pixel thick, out from the body.
  const r = (3.9 + 0.25 * Math.sin(t * 3)) * ART_PX_PER_M * T;
  const n = 40;
  const u = Math.max(1, Math.round(T));
  for (let k = 0; k < n; k++) {
    if ((k + Math.floor(t * 6)) % 4 === 0) continue;
    const a = (k / n) * Math.PI * 2;
    st.back.fillStyle(k % 2 === 0 ? 0xfff58c : 0xfac832, 0.85 * alpha).fillRect(Math.round(sx + Math.cos(a) * r - u), Math.round(sy + Math.sin(a) * r - u), 2 * u, 2 * u);
  }
}

/** A pale cratered moon rock with a soft glow and a lit upper left. */
function drawMoonRock(g: Phaser.GameObjects.Graphics, sx: number, sy: number, T: number, rM: number, alpha: number, t: number): void {
  const R = Math.round(rM * ART_PX_PER_M * 0.92);
  const u = T;
  // Glow: two soft rings.
  g.fillStyle(0xfff9d6, 0.12 * alpha).fillCircle(sx, sy, (R + 6 + Math.sin(t * 2) * 1.5) * u);
  g.fillStyle(0xfff9d6, 0.16 * alpha).fillCircle(sx, sy, (R + 3) * u);
  const craters = [
    [-0.35, -0.2, 0.22],
    [0.3, 0.25, 0.28],
    [0.15, -0.45, 0.14],
    [-0.2, 0.45, 0.16],
  ];
  for (let py = -R; py <= R; py++)
    for (let px = -R; px <= R; px++) {
      const d2 = px * px + py * py;
      if (d2 > R * R) continue;
      const edge = d2 > (R - 1.2) * (R - 1.2);
      const lit = (px + py) / R; // negative toward the upper left
      let col = edge ? 0x4a4560 : lit < -0.55 ? 0xfffae6 : lit < 0.1 ? 0xd9d4c8 : lit < 0.6 ? 0xafa9b8 : 0x847e98;
      for (const [cx, cy, cr] of craters) {
        const dx = px / R - (cx ?? 0);
        const dy = py / R - (cy ?? 0);
        const q = Math.sqrt(dx * dx + dy * dy);
        if (q < (cr ?? 0)) col = dy + dx < 0 ? 0x847e98 : q > (cr ?? 0) * 0.7 ? 0xece6da : 0xafa9b8;
      }
      g.fillStyle(col, alpha).fillRect(Math.round(sx + px * u), Math.round(sy + py * u), Math.ceil(u), Math.ceil(u));
    }
}

/** A giant spring mushroom: a cream stem with a coil band and a big red cap with cream spots; squash 0..1 on a hit. */
function drawMushroom(g: Phaser.GameObjects.Graphics, sx: number, gy: number, T: number, hwM: number, topM: number, squash: number, t: number): void {
  const u = T;
  const W = Math.round(hwM * ART_PX_PER_M);
  const H = Math.round(topM * ART_PX_PER_M * (1 - 0.25 * squash) + Math.sin(t * 2.2) * 0.6);
  // The cap: a dome no taller than its half width, on a tall stem (the giant spring stands 12 m).
  const capH = Math.round(Math.min(H * 0.45, W * 1.1));
  const stemW = Math.round(W * 0.38);
  const px = (x: number, y: number, w: number, h: number, col: number): void => {
    g.fillStyle(col, 1).fillRect(Math.round(sx + x * u), Math.round(gy - (y + h) * u), Math.ceil(w * u), Math.ceil(h * u));
  };
  // Stem with a springy coil band (outline, cream, shade on the right).
  const stemTop = H - capH + 2;
  px(-stemW - 1, 0, 2 * stemW + 2, stemTop, 0x4a2a3a);
  px(-stemW, 0, 2 * stemW, stemTop - 1, 0xfff1d6);
  px(Math.round(stemW * 0.4), 0, Math.round(stemW * 0.6), stemTop - 1, 0xe6c8a8);
  for (let y = 3; y < stemTop - 2; y += 4) px(-stemW, y, 2 * stemW, 1, 0xc89a8a);
  // Cap: a half ellipse, outlined, red with a lit upper left and cream spots.
  const cy = H - capH;
  for (let y = 0; y <= capH; y++) {
    const f = y / capH;
    const half = Math.round(W * Math.sqrt(Math.max(0, 1 - f * f)) * (1 + 0.15 * squash));
    if (half <= 0) continue;
    px(-half - 1, cy + y, 2 * half + 2, 1, 0x4a1020);
    px(-half, cy + y, 2 * half, 1, f > 0.75 ? 0xff7a7a : 0xe8463c);
    px(Math.round(half * 0.35), cy + y, Math.round(half * 0.65), 1, f > 0.75 ? 0xe8463c : 0xb02a30);
    if (y === 0) px(-half, cy, 2 * half, 1, 0x943b1e);
  }
  const spots: [number, number, number][] = [
    [-0.5, 0.35, 0.16],
    [0.1, 0.65, 0.14],
    [0.55, 0.3, 0.12],
    [-0.15, 0.2, 0.1],
  ];
  for (const [fx, fy, fr] of spots) {
    const r = Math.max(1, Math.round(W * fr));
    const x0 = Math.round(W * fx);
    const y0 = cy + Math.round(capH * fy);
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.round(Math.sqrt(r * r - dy * dy));
      px(x0 - w, y0 + dy, 2 * w + 1, 1, 0xfffae6);
    }
  }
}

/** The ice ramp (heroArt.ts), at the camera's scale on the ground under it. */
function drawRamp(g: Phaser.GameObjects.Graphics, sx: number, gy: number, T: number, hwM: number, topM: number, t: number, gs: GameScene, x0: number): void {
  const plot: Plot = (x, y, w, h, col, a = 1) => {
    g.fillStyle(col, a).fillRect(Math.round(sx + x * T), Math.round(gy + y * T), Math.ceil(w * T), Math.ceil(h * T));
  };
  // The ground under each column, below the anchor: the ramp stands on a slope with no gap.
  const g0 = gs.groundH(x0);
  const foot = (x: number): number => (g0 - gs.groundH(x0 + x / ART_PX_PER_M)) * ART_PX_PER_M + 2;
  iceRampArt(plot, Math.round(hwM * ART_PX_PER_M), Math.round(topM * ART_PX_PER_M), gs.fx.reducedMotion ? 0 : Math.max(0.01, t), 1, foot);
}

/** A GUST: a pale blue swirl with three turning rings of wind dashes and leaves; on a hit it unwinds forward and fades. */
function drawGust(g: Phaser.GameObjects.Graphics, sx: number, sy: number, T: number, rM: number, alpha: number, t: number, age: number): void {
  const u = Math.max(1, Math.round(T));
  const R = rM * ART_PX_PER_M * T;
  const push = age * 40 * T * 8;
  // The body: a soft blue haze, so the swirl reads on a pale sky.
  g.fillStyle(0x99d4ff, 0.22 * alpha).fillEllipse(sx + push, sy, R * 2.5 * (1 + age), R * 1.6 * (1 + age));
  g.fillStyle(0xe6f8ff, 0.25 * alpha).fillEllipse(sx + push, sy, R * 1.4 * (1 + age), R * 0.9 * (1 + age));
  for (let ring = 0; ring < 3; ring++) {
    const rr = R * (0.45 + ring * 0.25) * (1 + age);
    const spin = t * (1.6 - ring * 0.3) * (ring % 2 === 0 ? 1 : 1.2);
    const n = 9 + ring * 4;
    for (let k = 0; k < n; k++) {
      if (k % 3 === 2) continue;
      const a = spin + (k / n) * Math.PI * 2;
      const x = sx + push + Math.cos(a) * rr * 1.25;
      const y = sy + Math.sin(a) * rr * 0.8;
      // A dash with a blue underside: white over blue reads on any sky.
      g.fillStyle(0x3f6fc8, 0.85 * alpha).fillRect(Math.round(x), Math.round(y + u), 4 * u, u);
      g.fillStyle(0xffffff, alpha).fillRect(Math.round(x), Math.round(y), 4 * u, u);
    }
  }
  // Leaves turning in it: green and gold flecks.
  for (let k = 0; k < 7; k++) {
    const a = t * 2.1 + k * 0.9;
    const rr = R * (0.35 + 0.55 * hash2(k, 3));
    const x = sx + push + Math.cos(a) * rr * 1.2;
    const y = sy + Math.sin(a) * rr * 0.75;
    g.fillStyle(k % 2 === 0 ? 0x6abe30 : 0xfac832, alpha).fillRect(Math.round(x), Math.round(y), 2 * u, 2 * u);
    g.fillStyle(0x2f6a1e, alpha).fillRect(Math.round(x + u), Math.round(y + 2 * u), u, u);
  }
  // A forward arrow of wind at the centre, so the push direction reads.
  const ax = Math.round(sx + push);
  const ay = Math.round(sy);
  g.fillStyle(0x3f6fc8, alpha).fillRect(ax - 7 * u, ay + u, 12 * u, u);
  g.fillStyle(0xffffff, alpha).fillRect(ax - 7 * u, ay, 12 * u, u);
  for (let k = 1; k <= 3; k++) {
    g.fillStyle(0xffffff, alpha).fillRect(ax + (5 - k) * u, ay - k * u, u, u);
    g.fillRect(ax + (5 - k) * u, ay + k * u, u, u);
  }
}

/** The hero word over the thing: a small pop in, a hold, a rise and fade; static with reduced motion. */
function drawWord(gs: GameScene, st: HeroState): void {
  const w = st.word;
  if (w === null) return;
  const age = gs.time.now - st.wordAt;
  if (age > WORD_MS) {
    w.setVisible(false);
    return;
  }
  const calm = gs.fx.reducedMotion;
  const k = age / WORD_MS;
  const pop = calm ? 1 : age < 140 ? 0.85 + 0.25 * (age / 140) : age < 240 ? 1.1 - 0.1 * ((age - 140) / 100) : 1;
  // Long words fit the screen with a margin.
  let fit = Math.min(1, (gs.scale.width * 0.9) / Math.max(1, w.width));
  // A big word: one at a time in the lane under the readout (hudStack.ts; REVIEW-11 #6: STAMPEDE! under SUPER!), the
  // newest wins.
  const halfH = (w.height * fit * pop) / 2;
  const cx = gs.scale.width / 2;
  const y = laneTop(gs, 2 * halfH, w.width * fit * pop, cx) + halfH;
  // Centred, it narrows to clear the altitude gauge at the left edge.
  fit *= gaugeFit(gs, w, y - halfH, y + halfH, w.width * fit * pop);
  const lane = laneAlpha(gs, 'hero', st.wordAt);
  w.setVisible(lane > 0).setDepth(laneDepth(WORD_DEPTH, lane)).setScale(pop * fit).setAlpha(lane * (k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25)).setPosition(Math.round(cx), Math.round(y));
  if (lane > 0) stackClaimObject(gs, w);
}
