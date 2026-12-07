/**
 * The fun noises (user, 2026-11-16: "more fun noises"): a comic boing, the knight's little voice, a fuse sizzle,
 * a bird chirp, a crowd "ooh", and a whoosh. They join the bank in sfx.ts (same voices, throttle, ducking and
 * limiter); the building blocks come in through `funShots(helpers)`, so this file has no runtime import of
 * sfx.ts. Triggers: src/client/scene/funSounds.ts. Table: docs/sound.md.
 */
import type { ResolvedOpts } from './sfx';

/** The part of a playing voice (sfx.ts Kit) that these sounds use. */
export interface SynthKit {
  ctx: BaseAudioContext;
  out: GainNode;
  t: number;
  p: number;
  rnd: () => number;
}
type Wave = OscillatorType | 'pulse';
/** The sfx.ts building blocks, passed in by the bank (see the file comment). */
export interface SynthHelpers {
  tone(k: SynthKit, s: { w?: Wave; at?: number; d: number; f: number; to?: number; glide?: number; g: number; a?: number; hold?: boolean; vib?: [number, number, number?]; lp?: number }): void;
  noise(k: SynthKit, s: { at?: number; d: number; g: number; ft?: BiquadFilterType; f: number; to?: number; q?: number; a?: number }): void;
  filt(k: SynthKit, type: BiquadFilterType, f: number, q?: number): BiquadFilterNode;
  env(k: SynthKit, t0: number, d: number, g: number, a: number, hold: boolean): GainNode;
  hz(f: number): number;
  N(m: number): number;
}

export const FUN_SHOT_NAMES = ['boing', 'oof', 'wheee', 'hup', 'fuse', 'chirp', 'ooh', 'whoosh', 'snicker', 'mumble'] as const;
export type FunShotName = (typeof FUN_SHOT_NAMES)[number];

/** Minimum time between two starts of the same fun noise, in seconds (the engine's per-sound throttle). */
export const FUN_GAP: Record<FunShotName, number> = {
  boing: 0.12,
  oof: 0.6,
  wheee: 1.5,
  hup: 0.3,
  fuse: 0.25,
  chirp: 0.15,
  ooh: 1.5,
  whoosh: 0.25,
  snicker: 0.8,
  mumble: 0.6,
};

type Shot = (k: SynthKit, o: ResolvedOpts) => number;

export function funShots(h: SynthHelpers): Record<FunShotName, Shot> {
  const { tone, noise, filt, env, hz, N } = h;

  /**
   * A tiny voice: one sawtooth through two parallel formant bandpasses (vowel F1 and F2), into one envelope.
   * `f` and `to` glide the pitch; `v1`/`v2` move the formants over the length (a vowel change).
   */
  function voice(k: SynthKit, s: { at?: number; d: number; f: number; to: number; v1: [number, number]; v2: [number, number]; g: number; vib?: number }): void {
    const t0 = k.t + (s.at ?? 0);
    const end = t0 + s.d;
    const o = k.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz(s.f * k.p), t0);
    o.frequency.exponentialRampToValueAtTime(hz(s.to * k.p), end);
    if (s.vib !== undefined) {
      const l = k.ctx.createOscillator();
      const lg = k.ctx.createGain();
      l.frequency.value = 7;
      lg.gain.value = s.vib;
      l.connect(lg).connect(o.detune);
      l.start(t0);
      l.stop(end + 0.03);
    }
    const g = env(k, t0, s.d, s.g, 0.012, true);
    for (const [i, [a, b]] of [s.v1, s.v2].entries()) {
      const f = filt(k, 'bandpass', a, i === 0 ? 5 : 7);
      f.frequency.setValueAtTime(hz(a), t0);
      f.frequency.linearRampToValueAtTime(hz(b), end);
      o.connect(f).connect(g);
    }
    g.connect(k.out);
    o.start(t0);
    o.stop(end + 0.03);
  }

  return {
    // Comic boing: triangle 120 -> 330 Hz (the speed raises both, up to 260 -> 720 Hz) with a wobble
    // (17 Hz, 120 -> 10 cents), a quiet pulse an octave up. 200 to 330 ms, longer at speed.
    boing: (k, o) => {
      const base = 120 + 140 * o.speed;
      const d = 0.2 + 0.13 * o.speed;
      tone(k, { w: 'triangle', d, f: base, to: base * 2.75, glide: 0.07, g: 0.22, vib: [17, 120, 10] });
      tone(k, { w: 'pulse', d: d * 0.6, f: base * 2, to: base * 5.5, glide: 0.06, g: 0.04, vib: [17, 100, 10] });
      return d;
    },
    // "Oof": a little voice 440 -> 250 Hz on "o" to "u" (F1 560 -> 380 Hz, F2 980 -> 760 Hz), then a breathy "f". 220 ms.
    oof: (k) => {
      voice(k, { d: 0.15, f: 440, to: 250, v1: [560, 380], v2: [980, 760], g: 0.5 });
      noise(k, { at: 0.12, d: 0.1, g: 0.05, ft: 'bandpass', f: 2200, q: 0.8, a: 0.02 });
      return 0.22;
    },
    // "Wheee": a rising voice 520 -> 1050 Hz, "w" into "ee" (F2 700 -> 2600 Hz in the first part), vibrato. 480 ms.
    wheee: (k) => {
      voice(k, { d: 0.08, f: 520, to: 600, v1: [320, 330], v2: [700, 2300], g: 0.5 });
      voice(k, { at: 0.07, d: 0.41, f: 600, to: 1050, v1: [330, 300], v2: [2300, 2700], g: 0.5, vib: 30 });
      return 0.48;
    },
    // "Hup": a breath (highpass noise, 30 ms), a short voice 380 -> 470 Hz on "u" (F1 380, F2 900 Hz). 110 ms.
    hup: (k) => {
      noise(k, { d: 0.035, g: 0.06, ft: 'highpass', f: 1500 });
      voice(k, { at: 0.025, d: 0.08, f: 380, to: 470, v1: [400, 360], v2: [950, 850], g: 0.3 });
      return 0.11;
    },
    // Fuse sizzle: a highpass hiss with sparks (six short bandpass grains, 3 to 6 kHz). 320 ms.
    fuse: (k) => {
      noise(k, { d: 0.3, g: 0.1, ft: 'highpass', f: 3800, a: 0.03 });
      for (let i = 0; i < 6; i++)
        noise(k, { at: 0.02 + k.rnd() * 0.26, d: 0.012 + k.rnd() * 0.01, g: 0.16, f: 3000 + k.rnd() * 3000, q: 4 });
      return 0.32;
    },
    // Snicker: a bomb laughing at him, four quick nasal "heh"s stepping down 560 -> 470 Hz (F1 500, F2 1700 Hz), 85 ms
    // apart, with a breathy edge. Pitched per bomb size by the caller (giant low, small high). 360 ms.
    snicker: (k) => {
      for (let i = 0; i < 4; i++) {
        voice(k, { at: i * 0.085, d: 0.055, f: 560 - i * 30, to: 520 - i * 30, v1: [500, 460], v2: [1700, 1550], g: 0.42 - i * 0.05 });
        noise(k, { at: i * 0.085, d: 0.03, g: 0.03, ft: 'bandpass', f: 2600, q: 1.2 });
      }
      return 0.36;
    },
    // The commander's remark: a low text-blip mumble, three short voice syllables "hm-HM-hm" on 210 -> 260 -> 200 Hz,
    // the vowel moving "a" -> "o" -> "e" (the bigger knight: lower than the flier's voice). Quiet. 300 ms.
    mumble: (k) => {
      voice(k, { d: 0.07, f: 210, to: 230, v1: [700, 650], v2: [1200, 1100], g: 0.28 });
      voice(k, { at: 0.1, d: 0.09, f: 250, to: 270, v1: [500, 450], v2: [900, 850], g: 0.32 });
      voice(k, { at: 0.22, d: 0.08, f: 220, to: 195, v1: [450, 420], v2: [1900, 1750], g: 0.24 });
      return 0.3;
    },
    // Bird chirp: two quick triangle sweeps up 2.3 -> 3.3 kHz (45 ms, 75 ms apart), the second a little higher. 130 ms.
    chirp: (k) => {
      const lift = 1 + k.rnd() * 0.12;
      tone(k, { w: 'triangle', d: 0.045, f: 2300 * lift, to: 3300 * lift, g: 0.12 });
      tone(k, { w: 'triangle', at: 0.075, d: 0.05, f: 2500 * lift, to: 3600 * lift, g: 0.1 });
      return 0.13;
    },
    // Crowd "ooh": three lowpassed saws (D4, F4, A4) rising a whole step, then sinking, each with a little random
    // detune and onset, the filter on "oo" (600 -> 900 -> 600 Hz), and a soft murmur. 600 ms.
    ooh: (k) => {
      for (const [m, g] of [[62, 0.07], [65, 0.06], [69, 0.05]] as const) {
        const o = k.ctx.createOscillator();
        o.type = 'sawtooth';
        const t0 = k.t + k.rnd() * 0.03;
        o.frequency.setValueAtTime(hz(N(m) * k.p), t0);
        o.frequency.exponentialRampToValueAtTime(hz(N(m + 2) * k.p), t0 + 0.25);
        o.frequency.exponentialRampToValueAtTime(hz(N(m - 1) * k.p), t0 + 0.58);
        o.detune.value = (k.rnd() - 0.5) * 30;
        const f = filt(k, 'lowpass', 700, 3);
        f.frequency.setValueAtTime(hz(600 * k.p), t0);
        f.frequency.linearRampToValueAtTime(hz(900 * k.p), t0 + 0.3);
        f.frequency.linearRampToValueAtTime(hz(600 * k.p), t0 + 0.58);
        o.connect(f).connect(env(k, t0, 0.58, g, 0.1, true)).connect(k.out);
        o.start(t0);
        o.stop(t0 + 0.62);
      }
      noise(k, { d: 0.45, g: 0.035, ft: 'lowpass', f: 800, a: 0.1 });
      return 0.62;
    },
    // Whoosh: bandpass noise sweeping 500 -> 2400 Hz and back, louder and faster with speed. 220 to 360 ms.
    whoosh: (k, o) => {
      const d = 0.36 - 0.14 * o.speed;
      const g = 0.13 + 0.14 * o.speed;
      noise(k, { d: d * 0.45, g, f: 500, to: 2400, q: 1.4, a: d * 0.35 });
      noise(k, { at: d * 0.4, d: d * 0.6, g: g * 0.8, f: 2400, to: 600, q: 1.4, a: 0.005 });
      return d;
    },
  };
}
