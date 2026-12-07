/**
 * The featuring GIF: the launch moment as a 3.7 s loop at 240 x 135
 * native (960 x 540 at x4).
 *
 * Beats, in 60 Hz ticks:
 * 1. Wind-up (34): the commander holds the hammer up, the knight sits in
 *    the bucket. The logo is already there, so the first frame makes sense
 *    alone.
 * 2. Strike (16): smear, impact with sparks; the arm swings up in three
 *    steps and the knight leaves the bucket.
 * 3. Flight (48): a high arc with a puff trail, down onto the first bomb.
 * 4. Blast kick (6 + 30): a short freeze on the hit, then the knight is
 *    kicked up and out at the top right, past the second bomb, which
 *    panics.
 * 5. Logo hold (about 84): the second bomb is relieved, the catapult is loaded again off
 *    stage, and the scene settles on the logo.
 * No flashes: the blast frames are the game's own, with no full-screen
 * white.
 */
import { Img, type RGB } from './lib';
import { logo2x } from './featuring';
import { backdrop, bomb, boomGround, castle, catapult, commander, cup, knight, put, skyThing, speedLines, trail } from './scene';

const W = 240;
const H = 135;
const GY = 112;
const PIVOT = 92;
const BOMB1 = 170;
const BOMB2 = 214;

export type Frame = { img: Img; hold: number };

function stage(): Img {
  const img = backdrop('camp', W, H, GY, { far: 60, mid: 120, ground: 40 });
  skyThing(img, 'camp/cloud-mid.png', 112, 6);
  skyThing(img, 'camp/cloud-small.png', 8, 2);
  castle(img, 'cheer', 1, 40, GY);
  return img;
}

function copy(src: Img): Img {
  const out = new Img(src.w, src.h);
  out.data.set(src.data);
  return out;
}

const quad = (a: [number, number], b: [number, number], c: [number, number], t: number): [number, number] => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
};

export function featuringFrames(): Frame[] {
  const base = stage();
  const logo = logo2x();
  const logoAt: [number, number] = [W - logo.w - 6, 4];
  const frames: Frame[] = [];
  type Cast = {
    monk: [string, number];
    arm: number;
    seated?: number;
    knightAt?: [number, number, string, number];
    bomb1?: [string, number] | null;
    blast?: number;
    bomb2: [string, number];
    trailPts?: [number, number][];
    speed?: boolean;
  };
  const shot = (c: Cast, hold: number): void => {
    const img = copy(base);
    if (c.blast !== undefined) boomGround(img, 'ground2', c.blast, BOMB1, GY);
    if (c.bomb1 !== null && c.bomb1 !== undefined) bomb(img, 'small', c.bomb1[0], c.bomb1[1], BOMB1, GY);
    bomb(img, 'small', c.bomb2[0], c.bomb2[1], BOMB2, GY);
    commander(img, c.monk[0], c.monk[1], PIVOT - 46, GY);
    catapult(img, PIVOT, GY, c.arm, false);
    if (c.seated !== undefined) {
      const [cx, cy] = cup(PIVOT, GY, c.arm);
      knight(img, 'loaded', c.seated, cx, cy - 3);
      catapult(img, PIVOT, GY, c.arm, true);
    }
    // The logo sits behind the flight, so the knight crosses in front of it.
    put(img, logo, logoAt[0], logoAt[1]);
    if (c.trailPts !== undefined && c.trailPts.length > 12) trail(img, c.trailPts.slice(0, -9), 10);
    if (c.knightAt !== undefined) {
      const [x, y, anim, i] = c.knightAt;
      if (c.speed === true) speedLines(img, Math.round(x) + 2, Math.round(y));
      knight(img, anim, i, x, y);
    }
    frames.push({ img, hold });
  };

  // 1. Wind-up: hammer up, knight seated, a blink in the middle.
  shot({ monk: ['raise', 4], arm: 0, seated: 0, bomb1: ['idle', 0], bomb2: ['idle', 0] }, 20);
  shot({ monk: ['raise', 4], arm: 0, seated: 1, bomb1: ['idle', 1], bomb2: ['idle', 1] }, 14);
  // 2. Strike: smear, then the impact; the arm swings in steps.
  shot({ monk: ['strike', 0], arm: 0, seated: 0, bomb1: ['idle', 2], bomb2: ['idle', 2] }, 4);
  shot({ monk: ['strike', 2], arm: 3, seated: 0, bomb1: ['idle', 2], bomb2: ['idle', 2] }, 4);
  // From here the knight is free; his path is sampled per tick for the trail.
  const [c0x, c0y] = cup(PIVOT, GY, 8);
  const start: [number, number] = [c0x, c0y - 3];
  const hit: [number, number] = [BOMB1, GY - 18];
  const peak: [number, number] = [(start[0] + hit[0]) / 2 - 10, -4];
  const path: [number, number][] = [];
  const FLIGHT = 48;
  for (let t = 0; t <= FLIGHT; t++) path.push(quad(start, peak, hit, t / FLIGHT));
  shot({ monk: ['strike', 3], arm: 6, knightAt: [...(path[2] ?? start), 'launch', 0], bomb1: ['look', 0], bomb2: ['idle', 3] }, 4);
  shot({ monk: ['strike', 3], arm: 8, knightAt: [...(path[5] ?? start), 'launch', 0], trailPts: path.slice(0, 6), bomb1: ['look', 0], bomb2: ['look', 0] }, 4);
  // 3. Flight: every 4 ticks.
  for (let t = 9; t <= FLIGHT; t += 4) {
    const p = path[t] ?? hit;
    const anim = t < 20 ? 'launch' : 'fly';
    const fi = Math.floor(t / 8) % 5;
    const b1: [string, number] = t > 30 ? ['panic', Math.floor(t / 4) % 4] : ['look', 1];
    shot({ monk: ['celebrate', Math.floor(t / 12) % 2], arm: 8, knightAt: [p[0], p[1], anim, anim === 'launch' ? 0 : fi], trailPts: path.slice(0, t + 1), bomb1: b1, bomb2: ['look', 1], speed: t > 12 }, 4);
  }
  // 4. The hit: a short freeze on the first blast frames, then the kick.
  shot({ monk: ['celebrate', 0], arm: 8, knightAt: [hit[0], hit[1], 'bonk', 0], trailPts: path, bomb1: null, blast: 1, bomb2: ['panic', 0] }, 6);
  const out: [number, number][] = [];
  const KICK = 30;
  const exit: [number, number] = [W + 30, -30];
  for (let t = 0; t <= KICK; t++) out.push(quad(hit, [hit[0] + 30, hit[1] - 50], exit, t / KICK));
  for (let t = 3, b = 2; t <= KICK; t += 3, b++) {
    const p = out[t] ?? exit;
    shot({ monk: ['celebrate', b % 2], arm: 8, knightAt: [p[0], p[1], 'boost', b % 2], trailPts: out.slice(0, t + 1), bomb1: null, blast: Math.min(b, 11), bomb2: ['panic', b % 4], speed: true }, 3);
  }
  // 5. Smoke clears; the second bomb is relieved; hold on the logo.
  for (let r = 0; r < 3; r++) shot({ monk: ['celebrate', r % 2], arm: 8, bomb1: null, bomb2: ['relieved', r] }, 8);
  shot({ monk: ['idle', 0], arm: 0, seated: 0, bomb1: ['idle', 0], bomb2: ['relieved', 2] }, 40);
  shot({ monk: ['idle', 1], arm: 0, seated: 0, bomb1: ['idle', 1], bomb2: ['idle', 0] }, 20);
  return frames;
}

export function totalTicks(fr: readonly Frame[]): number {
  return fr.reduce((s, f) => s + f.hold, 0);
}

export type { RGB };
