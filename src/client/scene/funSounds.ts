import { LAUNCH } from '../../shared/sim/tuning';
import { flockHooks } from './skyBands';
import { perchHooks } from './perch';
import type { GameScene } from './GameScene';

/**
 * The fun noises in the scene (user, 2026-11-16: "more fun noises"): a boing on bounces (pitch by speed), the
 * knight's little voice ("oof" on a hard landing, "wheee" on a big launch, "hup" on a boost), fuse sizzles as
 * he nears a bomb, bird chirps when a flock scatters, a crowd "ooh" and a whoosh on a near miss, a soft crowd
 * "aww" when a mid combo breaks, and wind that rises with speed. Every one is short and rate-limited twice:
 * by the engine's per-sound gap (funSfx.ts FUN_GAP) and by the rules here. Bus-driven: the flight code has no
 * calls into this file. Sounds: src/client/audio/funSfx.ts; table: docs/sound.md.
 */

/** Rules here, in ms: the least time between two of a kind (on top of the engine's gap). */
const EVERY = { hup: 700, oof: 1800, wheee: 4000, ooh: 4000, chirp: 1200, fuse: 300 } as const;
/** A ground contact faster than this (m/s) boings; faster than OOF_SPEED and steeper than OOF_DEG says "oof". */
const BOING_SPEED = 9;
const OOF_SPEED = 38;
const OOF_DEG = 35;
/** The boing's pitch reaches the top at this impact speed (m/s). */
const BOING_TOP = 70;
/** A fuse sizzles when he comes within this distance (m) of a live bomb, once per bomb per throw. */
const FUSE_M = 7;
const FUSED = new Set(['pot', 'keg', 'giantKeg', 'jackpot', 'cluster', 'mine']);
/** Wind: silent under WIND_FROM m/s, full at WIND_TOP; its level at full. */
const WIND_FROM = 28;
const WIND_TOP = 95;
const WIND_LEVEL = 0.09;

export function installFunSounds(gs: GameScene): void {
  const sfx = gs.sfxMap.sfx;
  const last = { hup: -1e9, oof: -1e9, wheee: -1e9, ooh: -1e9, chirp: -1e9, fuse: -1e9 };
  const ready = (k: keyof typeof last): boolean => {
    const now = gs.time.now;
    if (now - last[k] < EVERY[k]) return false;
    last[k] = now;
    return true;
  };
  const panOf = (x: number): number => Math.max(-1, Math.min(1, (gs.camera.sx(x) / gs.scale.width) * 2 - 1));
  const later = (ms: number, fn: () => void): void => void setTimeout(fn, ms);
  /** Bombs already sizzled this throw, and the first object index not yet behind him. */
  const fused = new Set<number>();
  let cursor = 0;
  let wind: Wind | null = null;

  gs.bus.on('phaseChanged', (e) => {
    if (e.to === 'angle' || e.to === 'fire') {
      fused.clear();
      cursor = 0;
    }
    if (e.to === 'flight') {
      // A big launch (the gold power zone): "wheee!" as he leaves the bucket.
      const p = gs.phase;
      if (p.kind === 'flight' && p.power >= LAUNCH.goldPowerFrom && ready('wheee')) later(260, () => sfx.play('wheee'));
    }
    if (e.to !== 'flight') {
      wind?.stop();
      wind = null;
    }
  });

  gs.bus.on('landed', (e) => {
    if (e.speed < BOING_SPEED) return;
    const k = Math.min(1, (e.speed - BOING_SPEED) / (BOING_TOP - BOING_SPEED));
    sfx.play('boing', { speed: k, gain: 0.55 + 0.45 * k });
    if (e.speed > OOF_SPEED && e.angle > OOF_DEG && ready('oof')) later(70, () => sfx.play('oof', { pitch: Math.round((Math.random() - 0.5) * 3) }));
  });

  gs.bus.on('sim', (e) => {
    switch (e.type) {
      case 'tap':
        // A boost: "hup!" now and then (not on every push: a FRENZY of free pushes would chatter).
        if (ready('hup')) sfx.play('hup', { gain: 0.8, pitch: Math.round((Math.random() - 0.5) * 4) });
        break;
      case 'nearMiss':
        // So close: a whoosh past the bomb, and the crowd's "ooh".
        sfx.play('whoosh', { speed: Math.min(1, speedOf(gs) / WIND_TOP), pan: panOf(e.x) });
        if (ready('ooh')) later(120, () => sfx.play('ooh', { gain: 0.8 }));
        break;
      // Creature rides (creatureRides.ts): a boing on the mount, the ride's own action sound, a whee on the toss.
      case 'creatureRide':
        sfx.play('boing', { speed: 0.3, pan: panOf(e.x) });
        if (ready('hup')) later(90, () => sfx.play('hup', { pitch: 2 }));
        break;
      case 'creatureAct':
        if (e.kind === 'rooster') sfx.play('chirp', { pan: panOf(e.x) });
        else sfx.play('boing', { speed: e.kind === 'cow' ? 0.1 : 0.5, pan: panOf(e.x) });
        break;
      case 'creatureToss':
      case 'dragonToss':
      case 'cannonFire':
        if (ready('wheee')) later(180, () => sfx.play('wheee', { pitch: 2 }));
        break;
      default:
        break;
    }
  });

  gs.bus.on('comboBroken', (e) => {
    // A mid combo (x5 to x9) breaks: the slide whistle (celebrate.ts) and a small crowd "aww" after it. From x10
    // the big "aww" plays already (mythic.ts).
    if (e.combo >= 5 && e.combo < 10) later(260, () => sfx.play('aww', { gain: 0.5 }));
  });

  // A flock scatters as he passes (skyBands.ts): a few chirps.
  flockHooks.scatter = (x) => {
    if (!ready('chirp')) return;
    const pan = panOf(x);
    sfx.play('chirp', { pan, gain: 0.8 });
    later(90, () => sfx.play('chirp', { pan, pitch: 3, gain: 0.6 }));
    later(210, () => sfx.play('chirp', { pan, pitch: -2, gain: 0.5 }));
  };

  // A robin takes off from a 100 m post as he passes (perch.ts): two quick chirps.
  perchHooks.flee = (x) => {
    if (!ready('chirp')) return;
    const pan = panOf(x);
    sfx.play('chirp', { pan, pitch: 4, gain: 0.7 });
    later(70, () => sfx.play('chirp', { pan, pitch: 6, gain: 0.5 }));
  };

  gs.events.on('update', () => {
    const p = gs.phase;
    if (p.kind !== 'flight') return;
    const st = p.runner.state;
    // Wind by speed, in the air and on fast slides.
    const sp = Math.hypot(st.vx, st.vy);
    const k = Math.max(0, Math.min(1, (sp - WIND_FROM) / (WIND_TOP - WIND_FROM)));
    if (k > 0 && wind === null && sfx.isEnabled()) wind = startWind(gs);
    wind?.set(k);
    // Fuse sizzles: the live bombs within FUSE_M of him (objects are sorted by x).
    const objs = gs.field.objects;
    while (cursor < objs.length && (objs[cursor]?.x ?? Infinity) < st.x - FUSE_M) cursor++;
    for (let i = cursor; i < objs.length; i++) {
      const o = objs[i];
      if (o === undefined || o.x > st.x + FUSE_M) break;
      if (fused.has(i) || st.consumed[i] || !FUSED.has(o.kind)) continue;
      if (Math.hypot(o.x - st.x, o.y - st.y) > FUSE_M) continue;
      fused.add(i);
      if (ready('fuse')) sfx.play('fuse', { pan: panOf(o.x), gain: 0.7 });
    }
  });
}

function speedOf(gs: GameScene): number {
  const p = gs.phase;
  return p.kind === 'flight' ? Math.hypot(p.runner.state.vx, p.runner.state.vy) : 0;
}

interface Wind {
  set(k: number): void;
  stop(): void;
}

/** Wind: one looping noise read through a bandpass into a gain on the effects bus (3 nodes for the whole flight). */
/** The wind's looping noise, per audio context. */
const windNoise = new WeakMap<BaseAudioContext, AudioBuffer>();

function startWind(gs: GameScene): Wind | null {
  const a = gs.sfxMap.sfx.audio();
  if (a === null) return null;
  const { ctx } = a;
  // The noise is made once per audio context (filling it was 4 ms of the launch frame at 6x; perf5).
  let buf = windNoise.get(ctx);
  if (buf === undefined) {
    buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate / 2), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 4242;
    for (let i = 0; i < d.length; i++) d[i] = (s = (s * 1664525 + 1013904223) >>> 0) / 2147483648 - 1;
    windNoise.set(ctx, buf);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.value = 500;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(bp).connect(g).connect(a.fx);
  src.start();
  let done = false;
  let lastK = -1;
  return {
    set(k) {
      if (done || Math.abs(k - lastK) < 0.02) return;
      lastK = k;
      // Sound off: silent (the node is stopped when the flight ends).
      const on = gs.sfxMap.sfx.isEnabled();
      g.gain.setTargetAtTime(on ? WIND_LEVEL * k * k : 0, ctx.currentTime, 0.12);
      bp.frequency.setTargetAtTime(450 + 1500 * k, ctx.currentTime, 0.15);
    },
    stop() {
      if (done) return;
      done = true;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      try {
        src.stop(ctx.currentTime + 0.4);
      } catch {
        // Already stopped.
      }
    },
  };
}
