/**
 * Sound for Throw the Knight: a small Web Audio engine and a bank of synthesised sounds.
 * No audio files, no dependencies, no AudioWorklet. Trigger table and measurements: docs/sound.md.
 *
 * Path: voice gain -> pan -> bus -> highpass 60 Hz -> lowpass 7.5 kHz -> compressor -> soft clipper -> volume.
 * The highpass keeps sub energy off phone speakers, the lowpass softens square-wave harmonics, and the
 * compressor plus clipper keep a pile of booms under 0.89 of full scale.
 *
 * Everything is a no-op until unlock() (call it from a user gesture) and while sound is off.
 * Sound is on by default (it starts with the first tap); the flag lives in localStorage under `moe:sound`.
 */

import { FUN_GAP, FUN_SHOT_NAMES, funShots, type FunShotName } from './funSfx';

export type LoopName =
  'hammerRise' | 'diveStart' | 'rocketRide' | 'feverLoop' | 'slideLoop';
export type ShotName =
  | 'crankTick'
  | 'angleLock'
  | 'hammerHit'
  | 'launch'
  | 'verdictPerfect'
  | 'verdictGreat'
  | 'verdictGood'
  | 'verdictLow'
  | 'flap'
  | 'diveEnd'
  | 'slam'
  | 'boom'
  | 'rocketGrab'
  | 'rocketCough'
  | 'comboBreak'
  | 'rocketBurst'
  | 'spring'
  | 'golden'
  | 'star'
  | 'glideStar'
  | 'starLine'
  | 'chargeGain'
  | 'comboWord'
  | 'feverStart'
  | 'feverEnd'
  | 'bounce'
  | 'skip'
  | 'gapTick'
  | 'almost'
  | 'stop'
  | 'flagKnock'
  | 'hundred'
  | 'zoneEnter'
  | 'rideSting'
  | 'fireworkPop'
  | 'hayFlump'
  | 'bellDing'
  | 'bellDong'
  | 'ballistaTwang'
  | 'windmillWhoosh'
  | 'jellyBoing'
  | 'coconutBonk'
  | 'spoonFlip'
  | 'idolGust'
  | 'rideLead'
  | 'newBest'
  | 'transcend'
  | 'beyond'
  | 'mythic'
  | 'legend'
  | 'legendEcho'
  | 'aww'
  | 'resultIn'
  | 'countTick'
  | 'missionDone'
  | 'crown'
  | 'uiTap'
  | 'boostEmpty'
  | 'lastThrow'
  | 'stamp'
  | 'ticketIn'
  | 'zap'
  | 'squawk'
  | 'skyWake'
  | 'cloudPoof'
  | 'heartbeat'
  | 'phew'
  | 'clutch'
  | 'bombSigh'
  | 'dragonWing'
  | 'dragonBoard'
  | 'dragonFire'
  | 'dragonFlame'
  | 'dragonRoar'
  | 'lava'
  | 'creatureNotice'
  | 'creatureLeap'
  | 'creatureCatch'
  | 'goatBonk'
  | 'cowMoo'
  | 'roosterBoing'
  | 'bearWhack'
  | 'frogShlurp'
  | 'frogFling'
  | 'ponyNeigh'
  | 'whaleSpout'
  | 'wormPop'
  | 'puffPoof'
  | 'yetiBowl'
  | 'golemPunt'
  | 'salamanderBurp'
  | 'ventBlow'
  | 'moleSneeze'
  | 'catSwat'
  | 'monkeyHoot'
  | 'mirrorChime'
  | 'turtleFlip'
  | 'beetleSproing'
  | 'pufferPuff'
  | 'cogClank'
  | 'pistonPunch'
  | 'heroBalloons'
  | 'heroGem'
  | 'heroRocket'
  | 'heroCannon'
  | 'heroBell'
  | 'heroDragon'
  | 'heroGolden'
  | 'heroMeteor'
  | 'heroLava'
  | 'heroStampede'
  | 'heroGoose'
  | 'heroStar'
  | 'heroFirework'
  | 'heroSpring'
  | 'heroCrown'
  | 'frenzyStart'
  | 'frenzyPush'
  | 'armGlint'
  | 'fullPower'
  | 'kickHint'
  | 'boostFull'
  | 'tapCall'
  | 'rivalLead';
export type SfxName = ShotName | FunShotName | LoopName;

export interface SfxOpts {
  pitch?: number; // semitones, -24..24
  gain?: number; // 0..1.5, 1 is the designed level
  pan?: number; // -1..1
  size?: number; // bomb size, 0 small .. 2 giant
  combo?: number; // combo or chain count, integer 0..64
  speed?: number; // speed or closeness, 0..1 (default 0.5)
  power?: number; // hammer power, 0..1 (hammerRise)
}
export type ResolvedOpts = Required<SfxOpts>;

export interface SfxLoop {
  set(opts: SfxOpts): void;
  stop(): void;
}

export interface Sfx {
  unlock(): void;
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
  setVolume(v: number): void;
  play(name: SfxName, opts?: SfxOpts): void;
  loop(name: LoopName, opts?: SfxOpts): SfxLoop;
  suspend(): void;
  resume(): void;
  /** The ending's tension, 0..1: the world sounds go muffled and a little quieter (DRY sounds stay clear). */
  setMuffle(k: number): void;
  /** The live context and two inputs after unlock(): `music` (straight to the volume, no limiter) and `fx` (the ducked bus). */
  audio(): SfxAudio | null;
}

export interface SfxAudio {
  ctx: BaseAudioContext;
  music: AudioNode;
  fx: AudioNode;
}

type FlagStore = Pick<Storage, 'getItem' | 'setItem'>;

export interface SfxOptions {
  context?: BaseAudioContext; // use this context (tests, OfflineAudioContext) instead of creating one
  storage?: FlagStore | null; // where the on/off flag lives; null keeps it in memory; default localStorage
  enabled?: boolean; // start state; overrides the stored flag
  throttle?: boolean; // per-sound minimum retrigger interval; default true
  raw?: boolean; // skip the compressor and clipper (measurement only)
}

export const STORAGE_KEY = 'moe:sound';
export const MAX_VOICES = 20;
// Gain staging into the limiter. DRIVE sets how hot voices hit the compressor. The browser adds automatic
// makeup gain (about 1.55x at -8 dB, ratio 16), so a quiet sound leaves at about 0.93x its designed level
// and only booms and slams get compressed.
const DRIVE = 0.6;
/** The blasts that duck every other sound, to DUCK_LEVEL for DUCK_HOLD seconds, then back over about 150 ms. */
const DUCKERS: ReadonlySet<string> = new Set([
  'boom',
  'slam',
  'rocketBurst',
  'golden',
]);
const DUCK_LEVEL = 0.4;
/**
 * The ending's own sounds skip the tension muffle (setMuffle): the heartbeat, the ticks, and the payoffs stay
 * clear while the world sounds go dull.
 */
const DRY: ReadonlySet<string> = new Set(['heartbeat', 'gapTick', 'clutch', 'bombSigh', 'almost', 'phew', 'tapCall']);
const DUCK_HOLD = 0.15;
const THRESHOLD = -8;

function clamp(
  v: number | undefined,
  lo: number,
  hi: number,
  def: number
): number {
  return v === undefined || Number.isNaN(v)
    ? def
    : Math.min(hi, Math.max(lo, v));
}

export function resolveOpts(o: SfxOpts = {}): ResolvedOpts {
  return {
    pitch: clamp(o.pitch, -24, 24, 0),
    gain: clamp(o.gain, 0, 1.5, 1),
    pan: clamp(o.pan, -1, 1, 0),
    size: clamp(o.size, 0, 2, 0),
    combo: Math.round(clamp(o.combo, 0, 64, 0)),
    speed: clamp(o.speed, 0, 1, 0.5),
    power: clamp(o.power, 0, 1, 0),
  };
}

// ---------------------------------------------------------------- building blocks

/** One playing voice: start time, output node, pitch ratio, shared resources, and its persistent sources. */
interface Kit {
  ctx: BaseAudioContext;
  out: GainNode;
  t: number;
  p: number;
  noise: AudioBuffer;
  pulse: PeriodicWave | null;
  rnd: () => number;
  srcs: AudioScheduledSourceNode[];
}
type Wave = OscillatorType | 'pulse';

const N = (m: number): number => 440 * 2 ** ((m - 69) / 12); // MIDI note to Hz
const hz = (f: number): number => Math.min(12000, Math.max(40, f));
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const PENTA = [0, 2, 4, 7, 9];
const step = (scale: number[], i: number): number =>
  (scale[i % scale.length] ?? 0) + 12 * Math.floor(i / scale.length);

/** Click-free envelope. Percussive: linear attack, exponential decay. Held: attack, hold, 30 ms linear release. */
function env(
  k: Kit,
  t0: number,
  d: number,
  g: number,
  a: number,
  hold: boolean
): GainNode {
  const n = k.ctx.createGain();
  const p = n.gain;
  const atk = Math.min(a, d * 0.5);
  p.setValueAtTime(0, t0);
  p.linearRampToValueAtTime(g, t0 + atk);
  if (hold) {
    p.setValueAtTime(g, t0 + Math.max(atk, d - 0.03));
    p.linearRampToValueAtTime(0, t0 + d);
  } else {
    p.exponentialRampToValueAtTime(Math.max(g * 0.001, 1e-4), t0 + d);
    p.linearRampToValueAtTime(0, t0 + d + 0.01);
  }
  return n;
}

function setWave(k: Kit, o: OscillatorNode, w: Wave): void {
  if (w === 'pulse' && k.pulse) o.setPeriodicWave(k.pulse);
  else o.type = w === 'pulse' ? 'square' : w;
}

interface ToneSpec {
  w?: Wave;
  at?: number;
  d: number; // length, s
  f: number; // start frequency, Hz
  to?: number | undefined; // exponential glide target, reached after `glide` s (default d)
  glide?: number;
  g: number;
  a?: number; // attack, s
  hold?: boolean;
  vib?: [number, number, number?] | undefined; // vibrato: rate Hz, depth cents, optional end depth
  lp?: number; // lowpass, Hz
}

function tone(k: Kit, s: ToneSpec): void {
  const { ctx } = k;
  const t0 = k.t + (s.at ?? 0);
  const end = t0 + s.d;
  const o = ctx.createOscillator();
  setWave(k, o, s.w ?? 'square');
  o.frequency.setValueAtTime(hz(s.f * k.p), t0);
  if (s.to !== undefined)
    o.frequency.exponentialRampToValueAtTime(
      hz(s.to * k.p),
      t0 + (s.glide ?? s.d)
    );
  if (s.vib) {
    const l = ctx.createOscillator();
    const lg = ctx.createGain();
    l.frequency.value = s.vib[0];
    lg.gain.setValueAtTime(s.vib[1], t0);
    if (s.vib[2] !== undefined) lg.gain.linearRampToValueAtTime(s.vib[2], end);
    l.connect(lg).connect(o.detune);
    l.start(t0);
    l.stop(end + 0.03);
  }
  const g = env(k, t0, s.d, s.g, s.a ?? 0.004, s.hold ?? false);
  (s.lp ? o.connect(filt(k, 'lowpass', s.lp, 0.7)) : o)
    .connect(g)
    .connect(k.out);
  o.start(t0);
  o.stop(end + 0.03);
}

/** The same line on a 25% pulse (gain gp) and a triangle (gain gt): the basic chip voice pair. */
function duo(
  k: Kit,
  s: Omit<ToneSpec, 'w' | 'g'>,
  gp: number,
  gt: number
): void {
  tone(k, { ...s, w: 'pulse', g: gp });
  tone(k, { ...s, w: 'triangle', g: gt });
}

interface NoiseSpec {
  at?: number;
  d: number;
  g: number;
  ft?: BiquadFilterType;
  f: number;
  to?: number;
  q?: number;
  a?: number;
}

/** Filtered noise from the shared buffer, read from a random offset. Default filter: bandpass. */
function noise(k: Kit, s: NoiseSpec): void {
  const t0 = k.t + (s.at ?? 0);
  const src = k.ctx.createBufferSource();
  src.buffer = k.noise;
  src.loop = true;
  const fl = filt(k, s.ft ?? 'bandpass', s.f * k.p, s.q ?? 1);
  fl.frequency.setValueAtTime(hz(s.f * k.p), t0);
  if (s.to !== undefined)
    fl.frequency.exponentialRampToValueAtTime(hz(s.to * k.p), t0 + s.d);
  src
    .connect(fl)
    .connect(env(k, t0, s.d, s.g, s.a ?? 0.002, false))
    .connect(k.out);
  src.start(t0, k.rnd() * 0.9);
  src.stop(t0 + s.d + 0.03);
}

/** MIDI notes one after another, each held for 90% of the step. */
function arp(
  k: Kit,
  notes: number[],
  dt: number,
  s: Partial<ToneSpec> & { g: number }
): void {
  notes.forEach((m, i) =>
    tone(k, {
      ...s,
      at: (s.at ?? 0) + i * dt,
      d: dt * 0.9,
      f: N(m),
      hold: true,
      a: 0.003,
    })
  );
}

/** Short random noise grains: the crackle after a blast. */
function crackle(
  k: Kit,
  at: number,
  span: number,
  count: number,
  g: number
): void {
  for (let i = 0; i < count; i++) {
    noise(k, {
      at: at + k.rnd() * span,
      d: 0.012 + k.rnd() * 0.01,
      g: g * (1 - i / (count + 1)),
      f: 1500 + k.rnd() * 2000,
      q: 3,
    });
  }
}

// Persistent nodes for loops. Every started source is stopped when the loop stops.
function osc(k: Kit, w: Wave, f = 440): OscillatorNode {
  const o = k.ctx.createOscillator();
  setWave(k, o, w);
  o.frequency.value = hz(f);
  o.start(k.t);
  k.srcs.push(o);
  return o;
}
function noiseSrc(k: Kit): AudioBufferSourceNode {
  const s = k.ctx.createBufferSource();
  s.buffer = k.noise;
  s.loop = true;
  s.start(k.t, k.rnd() * 0.9);
  k.srcs.push(s);
  return s;
}
function filt(
  k: Kit,
  type: BiquadFilterType,
  f: number,
  q = 1
): BiquadFilterNode {
  const n = k.ctx.createBiquadFilter();
  n.type = type;
  n.frequency.value = hz(f);
  n.Q.value = q;
  return n;
}
function amp(k: Kit, v: number): GainNode {
  const n = k.ctx.createGain();
  n.gain.value = v;
  return n;
}
/** A triangle LFO added to params: param += depth * tri(rate). */
function lfo(
  k: Kit,
  rate: number,
  depth: number,
  ...targets: AudioParam[]
): { o: OscillatorNode; g: GainNode } {
  const o = osc(k, 'triangle', 40);
  o.frequency.value = rate;
  const g = amp(k, depth);
  o.connect(g);
  for (const t of targets) g.connect(t);
  return { o, g };
}

// ---------------------------------------------------------------- bank

/** A one-shot: schedules its nodes on the kit and returns its length in seconds. */
type Shot = (k: Kit, o: ResolvedOpts) => number;
/** A loop: builds persistent nodes and returns the update for new opts at a time. */
type LoopDef = (k: Kit) => (o: ResolvedOpts, at: number) => void;
type Layer = (k: Kit) => void;
const T =
  (s: ToneSpec): Layer =>
  (k) =>
    tone(k, s);
const Z =
  (s: NoiseSpec): Layer =>
  (k) =>
    noise(k, s);
const A =
  (notes: number[], dt: number, s: Partial<ToneSpec> & { g: number }): Layer =>
  (k) =>
    arp(k, notes, dt, s);
const D =
  (s: Omit<ToneSpec, 'w' | 'g'>, gp: number, gt: number): Layer =>
  (k) =>
    duo(k, s, gp, gt);
/** A fixed one-shot made of layers. */
const S =
  (len: number, ...layers: Layer[]): Shot =>
  (k) => {
    for (const l of layers) l(k);
    return len;
  };

const SHOTS: Record<ShotName, Shot> = {
  // Ratchet pawl: noise click (bandpass 2.4 kHz, 18 ms) + pulse blip 900 -> 600 Hz (25 ms). Caller sets pitch from the angle.
  crankTick: S(
    0.03,
    Z({ d: 0.018, g: 0.3, f: 2400, q: 3 }),
    T({ w: 'pulse', d: 0.025, f: 900, to: 600, g: 0.14 })
  ),
  // Clunk (triangle 240 -> 140 Hz) + click, then four falling ratchet ticks 30 ms apart. 170 ms.
  angleLock: S(
    0.17,
    T({ w: 'triangle', d: 0.06, f: 240, to: 140, g: 0.45 }),
    Z({ d: 0.025, g: 0.35, f: 2000, q: 2 }),
    ...[700, 640, 590, 550].flatMap((f, i) => [
      T({
        w: 'pulse',
        at: 0.05 + i * 0.03,
        d: 0.02,
        f,
        to: f * 0.8,
        g: 0.12 - i * 0.02,
      }),
      Z({ at: 0.05 + i * 0.03, d: 0.012, g: 0.15 - i * 0.03, f: 2600, q: 4 }),
    ])
  ),
  // Woody thwack: triangle 420 -> 150 Hz (90 ms), dull square 200 -> 100 Hz, bandpass noise knock at 1.3 kHz. 120 ms.
  hammerHit: S(
    0.12,
    T({ w: 'triangle', d: 0.09, f: 420, to: 150, g: 0.55 }),
    T({ w: 'square', d: 0.07, f: 200, to: 100, g: 0.16, lp: 1400 }),
    Z({ d: 0.04, g: 0.4, f: 1300, q: 1.5 })
  ),
  // Whoosh: bandpass noise 2.6 kHz -> 500 Hz (360 ms, soft attack) + pulse dropping 1000 -> 260 Hz. 380 ms.
  launch: S(
    0.38,
    Z({ d: 0.36, g: 0.35, f: 2000, to: 450, q: 1.4, a: 0.04 }),
    T({ w: 'pulse', d: 0.26, f: 1000, to: 260, g: 0.12, a: 0.01 })
  ),
  // Triumph: arpeggio C5 E5 G5 C6 (55 ms steps) over a triangle C4 arpeggio, then a held C chord with vibrato. 430 ms.
  verdictPerfect: S(
    0.43,
    A([72, 76, 79, 84], 0.055, { w: 'pulse', g: 0.13 }),
    A([60, 64, 67, 72], 0.055, { w: 'triangle', g: 0.18 }),
    T({
      w: 'pulse',
      at: 0.22,
      d: 0.21,
      f: N(84),
      g: 0.13,
      hold: true,
      vib: [7, 25],
    }),
    T({ w: 'triangle', at: 0.22, d: 0.21, f: N(72), g: 0.2, hold: true }),
    T({ w: 'triangle', at: 0.22, d: 0.21, f: N(79), g: 0.1, hold: true })
  ),
  // Pleased: G4 C5 E5 (60 ms steps), E5 held 140 ms. 320 ms.
  verdictGreat: S(
    0.32,
    A([67, 72, 76], 0.06, { w: 'pulse', g: 0.12 }),
    A([55, 60, 64], 0.06, { w: 'triangle', g: 0.16 }),
    T({
      w: 'pulse',
      at: 0.18,
      d: 0.14,
      f: N(76),
      g: 0.12,
      hold: true,
      vib: [7, 20],
    }),
    T({ w: 'triangle', at: 0.18, d: 0.14, f: N(64), g: 0.16, hold: true })
  ),
  // Fine: two soft notes up, E5 G5 (80 ms steps), triangle with a quiet pulse. 170 ms.
  verdictGood: S(
    0.17,
    A([76, 79], 0.08, { w: 'triangle', g: 0.2 }),
    A([76, 79], 0.08, { w: 'pulse', g: 0.06 })
  ),
  // Deflated: G4 (120 ms), then C4 bending down 1.5 semitones with slow vibrato (250 ms). 400 ms.
  verdictLow: S(
    0.4,
    D({ d: 0.12, f: N(67), hold: true, lp: 1800 }, 0.09, 0.16),
    D(
      {
        at: 0.15,
        d: 0.25,
        f: N(60),
        to: N(58.5),
        hold: true,
        lp: 1500,
        vib: [5, 30],
      },
      0.09,
      0.16
    )
  ),
  // Push burst: chirp pulse 620 -> 1300 Hz (60 ms), a soft sine kick 200 -> 110 Hz under it (the hop's weight),
  // and a lowpass air puff that opens and closes (the burst ring). 110 ms.
  flap: S(
    0.11,
    T({ w: 'pulse', d: 0.06, f: 620, to: 1300, g: 0.13 }),
    T({ w: 'sine', d: 0.07, f: 200, to: 110, g: 0.22 }),
    Z({ d: 0.09, g: 0.14, ft: 'lowpass', f: 900, to: 2200, a: 0.01 })
  ),
  // FRENZY starts (combo x10, free boosts): a rising shimmer. A fast triangle and pulse run up two octaves of A major
  // pentatonic (A5 to A7, 40 ms steps) with a fast tremolo, over a highpass noise riser 3 -> 9 kHz, landing on a held
  // high A major chord with vibrato. It sits above the x10 choir (transcend). 900 ms.
  frenzyStart: S(
    0.9,
    Z({ d: 0.5, g: 0.1, ft: 'highpass', f: 3000, to: 9000, q: 0.8, a: 0.3 }),
    A([81, 83, 85, 88, 90, 93, 95, 97, 100, 102, 105], 0.04, { w: 'triangle', g: 0.12, vib: [18, 30] }),
    A([81, 85, 88, 93, 97, 100], 0.07, { w: 'pulse', g: 0.04 }),
    ...[93, 97, 100].map((m) => T({ w: 'triangle', at: 0.45, d: 0.42, f: N(m), g: 0.08, hold: true, vib: [7, 18] })),
    T({ w: 'sine', at: 0.45, d: 0.4, f: N(105), g: 0.05, a: 0.02 })
  ),
  // A free boost in FRENZY: a quick bright chime, a sine bell with a triangle a fifth above (80 ms) and a tiny
  // highpass tick. The note climbs A major pentatonic with each push (combo = push index, wraps every 10). 140 ms.
  frenzyPush: (k, o) => {
    const m = 81 + step(PENTA, o.combo % 10);
    tone(k, { w: 'sine', d: 0.14, f: N(m), g: 0.2 });
    tone(k, { w: 'triangle', d: 0.08, f: N(m + 7), g: 0.08 });
    noise(k, { d: 0.015, g: 0.06, ft: 'highpass', f: 6000 });
    return 0.14;
  },
  // Armed (a BOOST arms him; the gold trail starts): a faint high glint after the flap's chirp, a sine E7 and a quieter
  // triangle B7 30 ms later, with a tiny highpass tick. It plays on most boosts, so it stays far under the flap. 160 ms.
  armGlint: S(
    0.16,
    T({ w: 'sine', at: 0.03, d: 0.12, f: N(100), g: 0.06 }),
    T({ w: 'triangle', at: 0.06, d: 0.09, f: N(107), g: 0.035 }),
    Z({ at: 0.03, d: 0.012, g: 0.03, ft: 'highpass', f: 7000 })
  ),
  // FULL POWER! (an armed set piece kicks at full): the BOOST paid off. A soft sine punch 150 -> 70 Hz, a pulse slide up
  // an octave G4 -> G5 (70 ms), then a held G major chord G5 B5 D6 (triangles with vibrato), a quick gold sparkle run
  // G6 B6 D7 and an airy shimmer 4 -> 8 kHz. On top of the set piece's own sound; a plain (unarmed) kick has none. 440 ms.
  fullPower: S(
    0.44,
    T({ w: 'sine', d: 0.12, f: 150, to: 70, g: 0.28 }),
    T({ w: 'pulse', d: 0.07, f: N(67), to: N(79), g: 0.09 }),
    ...[79, 83, 86].map((m) => T({ w: 'triangle', at: 0.07, d: 0.34, f: N(m), g: 0.07, hold: true, vib: [6, 15] })),
    A([91, 95, 98], 0.035, { at: 0.08, w: 'pulse', g: 0.045 }),
    Z({ at: 0.06, d: 0.32, g: 0.05, ft: 'highpass', f: 4000, to: 8000, a: 0.06 })
  ),
  // "BOOST first: next hit full power!" (an unarmed set piece, first throws): a soft two-note tip, triangle E5 then A5, a quiet
  // pulse on the second. A pointer, not a scold. 250 ms.
  kickHint: S(
    0.25,
    T({ w: 'triangle', d: 0.08, f: N(76), g: 0.12, hold: true }),
    T({ w: 'triangle', at: 0.1, d: 0.14, f: N(81), g: 0.12 }),
    T({ w: 'pulse', at: 0.1, d: 0.05, f: N(81), g: 0.03 })
  ),
  // BOOSTS FULL (a gem taken with every charge full): in place of chargeGain's rise, two soft taps on one note (B5), the
  // second quieter and duller: "nothing more fits". 160 ms.
  boostFull: S(
    0.16,
    T({ w: 'triangle', d: 0.06, f: N(83), g: 0.13 }),
    T({ w: 'triangle', at: 0.08, d: 0.07, f: N(83), g: 0.08, lp: 2200 })
  ),
  // TAP! (the ending lights the BOOST button with charges left): a clear call, A5 then E6 (pulse + triangle, 90 ms
  // apart). It skips the ending's muffle (DRY) so it cuts through the heartbeat, but stays soft. 200 ms.
  tapCall: S(
    0.2,
    D({ d: 0.07, f: N(81), hold: true }, 0.05, 0.14),
    D({ at: 0.09, d: 0.1, f: N(88) }, 0.05, 0.14)
  ),
  // "You lead!" on the end card: a small sparkle after the card's whoosh, a run C6 E6 G6 C7 (triangle + quiet pulse) and
  // a held C7 with vibrato. Smaller than crown. 500 ms.
  rivalLead: S(
    0.5,
    A([84, 88, 91, 96], 0.05, { w: 'triangle', g: 0.12 }),
    A([84, 88, 91, 96], 0.05, { w: 'pulse', g: 0.035 }),
    T({ w: 'triangle', at: 0.2, d: 0.3, f: N(96), g: 0.06, hold: true, vib: [6, 20] })
  ),
  // Heartbeat: lub (sine 66 -> 50 Hz, 90 ms) and dub (sine 58 -> 44 Hz, 80 ms) 140 ms later. 240 ms.
  heartbeat: S(
    0.24,
    T({ w: 'sine', d: 0.09, f: 66, to: 50, g: 0.5 }),
    T({ w: 'sine', at: 0.14, d: 0.08, f: 58, to: 44, g: 0.38 })
  ),
  // Phew: a soft falling whistle (triangle 1.2 kHz -> 600 Hz, 220 ms) over an airy lowpass breath. 260 ms.
  phew: S(
    0.26,
    T({ w: 'triangle', d: 0.22, f: 1200, to: 600, g: 0.14, a: 0.02 }),
    Z({ d: 0.22, g: 0.12, ft: 'lowpass', f: 1600, to: 500, a: 0.03 })
  ),
  // Clutch (he reaches a bomb at the last moment): a crowd cheer, wide bandpassed noise swelling up 1.2 -> 2.4 kHz with
  // a fast flutter, under a rising major arpeggio C5 E5 G5 C6 (pulse + triangle) and a held triangle C6 with vibrato. 900 ms.
  clutch: S(
    0.9,
    Z({ d: 0.85, g: 0.2, f: 1200, to: 2400, q: 0.6, a: 0.08 }),
    Z({ at: 0.05, d: 0.6, g: 0.1, ft: 'highpass', f: 3000, to: 5000, a: 0.05 }),
    A([72, 76, 79, 84], 0.06, { w: 'pulse', g: 0.07 }),
    A([72, 76, 79, 84], 0.06, { w: 'triangle', g: 0.12 }),
    T({ w: 'triangle', at: 0.24, d: 0.5, f: N(84), g: 0.11, hold: true, vib: [6, 25] })
  ),
  // Bomb sigh (the bomb he stopped just short of breathes out in relief): a long lowpassed exhale 1.4 kHz -> 350 Hz
  // with a soft attack, and a little falling whistle (triangle 900 -> 420 Hz) on top. 550 ms.
  bombSigh: S(
    0.55,
    Z({ d: 0.5, g: 0.2, ft: 'lowpass', f: 1400, to: 350, a: 0.06 }),
    T({ w: 'triangle', at: 0.04, d: 0.36, f: 900, to: 420, g: 0.07, a: 0.04 })
  ),
  // Lava burn: a sharp FSSSH (highpass noise 6 kHz -> 1.8 kHz, 2 ms attack, 550 ms), a lowpass sizzle under it,
  // a low triangle plop 160 -> 60 Hz, and the knight's yelp (pulse 900 Hz -> 1.6 kHz with a fast wobble) at 50 ms. 600 ms.
  lava: S(
    0.6,
    Z({ d: 0.55, g: 0.42, ft: 'highpass', f: 6000, to: 1800, q: 0.7 }),
    Z({ d: 0.45, g: 0.22, f: 2600, to: 900, q: 2 }),
    T({ w: 'triangle', d: 0.12, f: 160, to: 60, g: 0.35 }),
    T({ w: 'pulse', at: 0.05, d: 0.16, f: 900, to: 1600, glide: 0.08, g: 0.09, vib: [30, 80] }),
    T({ w: 'triangle', at: 0.05, d: 0.18, f: 900, to: 1600, glide: 0.08, g: 0.12, vib: [30, 80] })
  ),
  // Zone creatures (creatures.ts). Notice: a tiny "!" blip, two pulse notes up (E6, A6). 130 ms.
  creatureNotice: S(0.13, A([88, 93], 0.05, { w: 'pulse', g: 0.06 }), A([88, 93], 0.05, { w: 'triangle', g: 0.08 })),
  // An early creature leaps up to catch him (creatures.ts, EARLY): a springy "hup", a triangle sweep up 260 -> 780 Hz
  // over a soft breath of bandpass noise. 160 ms.
  creatureLeap: S(0.16, T({ w: 'triangle', d: 0.13, f: 260, to: 780, g: 0.22 }), Z({ d: 0.08, g: 0.08, f: 1400, q: 1.5, a: 0.005 })),
  // A catcher grabs him: a soft padded whump (lowpass noise 900 -> 300 Hz) over a triangle thump 150 -> 80 Hz. 200 ms.
  creatureCatch: S(
    0.2,
    Z({ d: 0.16, g: 0.3, ft: 'lowpass', f: 900, to: 300, a: 0.005 }),
    T({ w: 'triangle', d: 0.12, f: 150, to: 80, g: 0.3 })
  ),
  // The goat's toss: a hollow BONK (triangle 720 -> 360 Hz, 90 ms, with a click), then a bleat MEH-eh-eh
  // (sawtooth 430 Hz, lowpass 1.8 kHz, a fast 17 Hz wobble of 70 cents) from 80 ms. 520 ms.
  goatBonk: S(
    0.52,
    T({ w: 'triangle', d: 0.09, f: 720, to: 360, g: 0.32 }),
    Z({ d: 0.02, g: 0.2, f: 2500, q: 2 }),
    T({ w: 'sawtooth', at: 0.08, d: 0.42, f: 430, to: 390, g: 0.1, lp: 1800, vib: [17, 70], a: 0.02 }),
    T({ w: 'pulse', at: 0.08, d: 0.42, f: 430, to: 390, g: 0.04, lp: 1400, vib: [17, 70], a: 0.02 })
  ),
  // The cow's buck: a hoof thump (triangle 120 -> 60 Hz) and a long MOOO (sawtooth 120 -> 150 -> 105 Hz, lowpass 900 Hz,
  // slow vibrato, held), with a breathy lowpass noise layer. 800 ms.
  cowMoo: S(
    0.8,
    T({ w: 'triangle', d: 0.1, f: 120, to: 60, g: 0.3 }),
    T({ w: 'sawtooth', at: 0.04, d: 0.28, f: 118, to: 152, g: 0.17, lp: 900, a: 0.06, hold: true }),
    T({ w: 'sawtooth', at: 0.3, d: 0.48, f: 152, to: 104, g: 0.15, lp: 800, vib: [5, 25], hold: true }),
    Z({ at: 0.04, d: 0.6, g: 0.07, ft: 'lowpass', f: 700, to: 300, a: 0.1 })
  ),
  // The rooster's belly: a springy BOING (sine 170 -> 560 Hz with a 14 Hz wobble, 340 ms) and a pleased cluck
  // (pulse 900 -> 1500 Hz, 70 ms) at 280 ms. 420 ms.
  roosterBoing: S(
    0.42,
    T({ w: 'sine', d: 0.34, f: 170, to: 560, glide: 0.12, g: 0.36, vib: [14, 90, 10] }),
    T({ w: 'triangle', d: 0.3, f: 340, to: 1120, glide: 0.12, g: 0.1, vib: [14, 90, 10] }),
    T({ w: 'pulse', at: 0.28, d: 0.07, f: 900, to: 1500, g: 0.07 })
  ),
  // The bear's swat: a WHACK (bandpass noise 1.6 kHz, 6 ms attack, 120 ms, and a triangle thud 140 -> 60 Hz),
  // then a happy grumble (sawtooth 95 Hz, lowpass 700 Hz, a 9 Hz wobble). 520 ms.
  bearWhack: S(
    0.52,
    Z({ d: 0.12, g: 0.42, f: 1600, to: 900, q: 0.9, a: 0.006 }),
    T({ w: 'triangle', d: 0.14, f: 140, to: 60, g: 0.38 }),
    T({ w: 'sawtooth', at: 0.12, d: 0.36, f: 95, to: 82, g: 0.13, lp: 700, vib: [9, 60], a: 0.03 })
  ),
  // The frog's tongue: a wet SHLURP (bandpass noise sweeping 500 Hz -> 3 kHz, 180 ms, narrow) and a slurp pitch
  // (sine 300 -> 900 Hz). 220 ms.
  frogShlurp: S(
    0.22,
    Z({ d: 0.18, g: 0.32, f: 500, to: 3000, q: 4, a: 0.01 }),
    T({ w: 'sine', d: 0.16, f: 300, to: 900, g: 0.16 })
  ),
  // The frog's fling: a pop (sine 900 -> 300 Hz, 50 ms), then two croaks RIB-BIT (pulse 210 Hz and 260 Hz, lowpass
  // 1.2 kHz, a fast 30 Hz wobble). 420 ms.
  frogFling: S(
    0.42,
    T({ w: 'sine', d: 0.05, f: 900, to: 300, g: 0.3 }),
    T({ w: 'pulse', at: 0.1, d: 0.1, f: 210, to: 190, g: 0.13, lp: 1200, vib: [30, 90] }),
    T({ w: 'pulse', at: 0.24, d: 0.14, f: 260, to: 230, g: 0.13, lp: 1200, vib: [30, 90] })
  ),
  // The pony's back kick: two hoof clops (triangle 900 -> 500 Hz, 40 ms) and a whinny (triangle and pulse
  // 1.0 -> 1.35 -> 0.7 kHz with a strong 11 Hz wobble). 650 ms.
  ponyNeigh: S(
    0.65,
    T({ w: 'triangle', d: 0.04, f: 900, to: 500, g: 0.3 }),
    T({ w: 'triangle', at: 0.07, d: 0.04, f: 820, to: 460, g: 0.26 }),
    T({ w: 'triangle', at: 0.12, d: 0.2, f: 1000, to: 1350, g: 0.13, vib: [11, 110], a: 0.02 }),
    T({ w: 'triangle', at: 0.31, d: 0.32, f: 1350, to: 700, g: 0.12, vib: [11, 120, 40] }),
    T({ w: 'pulse', at: 0.12, d: 0.5, f: 1000, to: 760, g: 0.035, vib: [11, 110] })
  ),
  // The whale's spout: a rising FWOOSH (bandpass noise 400 Hz -> 2.5 kHz, slow attack, 600 ms), a deep happy hum
  // (triangle 90 -> 140 Hz), and water drops (two sine blips) as it falls. 800 ms.
  whaleSpout: S(
    0.8,
    Z({ d: 0.6, g: 0.36, f: 400, to: 2500, q: 0.9, a: 0.08 }),
    T({ w: 'triangle', d: 0.4, f: 90, to: 140, g: 0.18, a: 0.05, vib: [6, 30] }),
    T({ w: 'sine', at: 0.55, d: 0.06, f: 1400, to: 900, g: 0.12 }),
    T({ w: 'sine', at: 0.66, d: 0.06, f: 1700, to: 1100, g: 0.1 })
  ),
  // The sand worm's burst: a sandy hiss (highpass noise 3 kHz, 250 ms), a rising pop (sine 200 -> 900 Hz), and a
  // gleeful two-note TA-DA (pulse and triangle G5, C6). 600 ms.
  wormPop: S(
    0.6,
    Z({ d: 0.25, g: 0.26, ft: 'highpass', f: 3000, to: 1500 }),
    T({ w: 'sine', d: 0.12, f: 200, to: 900, g: 0.3 }),
    A([79, 84], 0.12, { w: 'pulse', at: 0.2, g: 0.06 }),
    A([79, 84], 0.12, { w: 'triangle', at: 0.2, g: 0.1 })
  ),
  // The puffball's POOF: a soft wide puff (lowpass noise 300 Hz -> 1.8 kHz -> back, slow attack) and a low round
  // whoomp (sine 140 -> 70 Hz). 450 ms.
  puffPoof: S(
    0.45,
    Z({ d: 0.4, g: 0.34, ft: 'lowpass', f: 1800, to: 400, a: 0.04 }),
    T({ w: 'sine', d: 0.2, f: 140, to: 70, g: 0.36 }),
    T({ w: 'triangle', at: 0.05, d: 0.18, f: 600, to: 1100, g: 0.06 })
  ),
  // The yeti's bowl: a crunchy snow pack (bandpass noise grains 2.5 kHz), a whoosh (noise 600 Hz -> 3 kHz), and a
  // goofy HOO-HOO (triangle 300 Hz, then 360 Hz, with vibrato). 700 ms.
  yetiBowl: S(
    0.7,
    Z({ d: 0.08, g: 0.3, f: 2500, q: 3 }),
    Z({ at: 0.06, d: 0.3, g: 0.28, f: 600, to: 3000, q: 1, a: 0.04 }),
    T({ w: 'triangle', at: 0.2, d: 0.16, f: 300, to: 280, g: 0.16, vib: [8, 40] }),
    T({ w: 'triangle', at: 0.4, d: 0.22, f: 360, to: 320, g: 0.16, vib: [8, 40] })
  ),
  // The golem's punt: a heavy stone THUD (triangle 90 -> 40 Hz and lowpass noise), a crystal chime (sine C7, E7, G7
  // arpeggio), and a low happy rumble (sawtooth 60 Hz, lowpass 400 Hz). 750 ms.
  golemPunt: S(
    0.75,
    T({ w: 'triangle', d: 0.16, f: 90, to: 40, g: 0.45 }),
    Z({ d: 0.12, g: 0.3, ft: 'lowpass', f: 900, to: 200 }),
    A([96, 100, 103], 0.06, { w: 'sine', at: 0.08, g: 0.1 }),
    T({ w: 'sawtooth', at: 0.2, d: 0.4, f: 60, to: 55, g: 0.12, lp: 400, vib: [7, 50] })
  ),
  // The lava salamander's BURP: a rubbery low croak (sawtooth 140 -> 70 Hz with a wobble), then a fireball WHOOMPH
  // (lowpass noise 1.6 kHz -> 300 Hz over a triangle thump 120 -> 50 Hz) and a little pleased chirp. 560 ms.
  salamanderBurp: S(
    0.56,
    T({ w: 'sawtooth', d: 0.18, f: 140, to: 70, g: 0.16, lp: 900, vib: [18, 30] }),
    Z({ at: 0.14, d: 0.3, g: 0.34, ft: 'lowpass', f: 1600, to: 300 }),
    T({ w: 'triangle', at: 0.14, d: 0.2, f: 120, to: 50, g: 0.4 }),
    T({ w: 'triangle', at: 0.42, d: 0.1, f: 600, to: 900, g: 0.1 })
  ),
  // The gem mole's ACHOO: two rising squeaky in-breaths (sine 600 -> 900 Hz, 650 -> 1050 Hz), the sneeze itself
  // (bandpass noise 3 kHz -> 1.2 kHz over a triangle thump 140 -> 60 Hz), then a tinkle of crystal dust. 640 ms.
  moleSneeze: S(
    0.64,
    T({ w: 'sine', d: 0.09, f: 600, to: 900, g: 0.12 }),
    T({ w: 'sine', at: 0.12, d: 0.1, f: 650, to: 1050, g: 0.14 }),
    Z({ at: 0.26, d: 0.18, g: 0.38, f: 3000, to: 1200, q: 0.8 }),
    T({ w: 'triangle', at: 0.26, d: 0.16, f: 140, to: 60, g: 0.36 }),
    A([100, 104, 107, 112], 0.04, { w: 'sine', at: 0.4, g: 0.08 })
  ),
  // The giant's cat: a rising MRROW (sawtooth 380 -> 620 -> 420 Hz, lowpass 1.6 kHz, vibrato) and a paw swat (bandpass
  // noise 2 kHz, quick). 520 ms.
  catSwat: S(
    0.52,
    T({ w: 'sawtooth', d: 0.2, f: 380, to: 620, g: 0.11, lp: 1600, vib: [7, 30], a: 0.03 }),
    T({ w: 'sawtooth', at: 0.2, d: 0.22, f: 620, to: 420, g: 0.1, lp: 1400, vib: [7, 30] }),
    Z({ at: 0.06, d: 0.07, g: 0.34, f: 2000, to: 900, q: 1 })
  ),
  // The vine monkey: a cheeky OOH-OOH-AH (triangle 520, 620, then 820 -> 600 Hz, each with a quick bend). 560 ms.
  monkeyHoot: S(
    0.56,
    T({ w: 'triangle', d: 0.1, f: 480, to: 560, g: 0.2 }),
    T({ w: 'triangle', at: 0.14, d: 0.1, f: 560, to: 660, g: 0.2 }),
    T({ w: 'triangle', at: 0.3, d: 0.22, f: 860, to: 600, g: 0.22, vib: [10, 40] }),
    T({ w: 'pulse', at: 0.3, d: 0.2, f: 860, to: 600, g: 0.04 })
  ),
  // A mirror crystal: a bright glass ping (a quick sine arpeggio up two octaves), a ringing triangle 2 kHz -> 2.6 kHz,
  // and an airy whoosh as he leaves (bandpass noise 1.5 kHz -> 4 kHz). 520 ms.
  mirrorChime: S(
    0.52,
    A([96, 103, 108, 115], 0.035, { w: 'sine', g: 0.12 }),
    T({ w: 'triangle', d: 0.4, f: 2000, to: 2600, g: 0.07 }),
    Z({ at: 0.05, d: 0.22, g: 0.16, f: 1500, to: 4000, q: 0.9 })
  ),
  // zones5a. The sea turtle's FLIP: a watery bloop (sine 220 -> 520 Hz with a wobble), a splashy swish (bandpass noise
  // 900 Hz -> 2.4 kHz), and a rising bubble trill (sine arpeggio G5 B5 D6 G6). 560 ms.
  turtleFlip: S(
    0.56,
    T({ w: 'sine', d: 0.16, f: 220, to: 520, g: 0.3, vib: [14, 30] }),
    Z({ at: 0.06, d: 0.24, g: 0.24, f: 900, to: 2400, q: 0.9, a: 0.03 }),
    A([79, 83, 86, 91], 0.05, { w: 'sine', at: 0.24, g: 0.09 })
  ),
  // The wind-up beetle's SPROING: a ratchet of three clicks (pulse 1.2 kHz), then a coiled spring boing (triangle
  // 180 -> 720 Hz with a fast vibrato) and a tin clank (square 900 Hz, highpass noise). 520 ms.
  beetleSproing: S(
    0.52,
    ...[0, 0.045, 0.09].map((at) => T({ w: 'pulse', at, d: 0.02, f: 1200, to: 900, g: 0.1 })),
    T({ w: 'triangle', at: 0.13, d: 0.32, f: 180, to: 720, g: 0.3, vib: [22, 40, 6] }),
    T({ w: 'square', at: 0.13, d: 0.05, f: 900, to: 600, g: 0.06 }),
    Z({ at: 0.13, d: 0.06, g: 0.14, ft: 'highpass', f: 3000 })
  ),
  // The pufferfish bomb puffing up before its giant blast: a rubbery inflating squeak (sine 300 -> 1100 Hz, slow
  // attack) and a wet pop (bandpass noise 1.8 kHz -> 700 Hz). 260 ms.
  pufferPuff: S(
    0.26,
    T({ w: 'sine', d: 0.18, f: 300, to: 1100, g: 0.22, a: 0.05 }),
    Z({ at: 0.16, d: 0.08, g: 0.3, f: 1800, to: 700, q: 1.4 })
  ),
  // The cog bomb: a heavy metal CLANK (square 330 Hz with its 2.4x partial on a sine, fast decay) and a ratchet
  // spin (four pulse ticks 25 ms apart, falling). 300 ms.
  cogClank: S(
    0.3,
    T({ w: 'square', d: 0.1, f: 330, to: 300, g: 0.12, lp: 2400 }),
    T({ w: 'sine', d: 0.22, f: 792, g: 0.12 }),
    ...[1500, 1350, 1200, 1050].map((f, i) => T({ w: 'pulse', at: 0.06 + i * 0.025, d: 0.015, f, g: 0.07 }))
  ),
  // The steam piston: a hiss of steam (highpass noise 3 kHz, soft attack), the ram's PUNCH (triangle 160 -> 60 Hz
  // and lowpass noise), and a brass clang (sine 520 and 1250 Hz). 480 ms.
  pistonPunch: S(
    0.48,
    Z({ d: 0.3, g: 0.2, ft: 'highpass', f: 3000, a: 0.04 }),
    T({ w: 'triangle', at: 0.06, d: 0.16, f: 160, to: 60, g: 0.45 }),
    Z({ at: 0.06, d: 0.1, g: 0.3, ft: 'lowpass', f: 1200, to: 300 }),
    T({ w: 'sine', at: 0.08, d: 0.34, f: 520, g: 0.1 }),
    T({ w: 'sine', at: 0.08, d: 0.2, f: 1250, g: 0.05 })
  ),
  // Theme hero things, batch 2 (docs/themes.md). Balloon Day's BALLOON POP!: three bright pops 90 ms apart (bandpass
  // noise 2.5 -> 1.2 kHz, each a little higher), then a rising triangle arpeggio C6 E6 G6 C7. 520 ms.
  heroBalloons: S(
    0.52,
    Z({ d: 0.05, g: 0.42, f: 2500, to: 1200, q: 1.2 }),
    Z({ at: 0.09, d: 0.05, g: 0.42, f: 2800, to: 1300, q: 1.2 }),
    Z({ at: 0.18, d: 0.06, g: 0.46, f: 3100, to: 1400, q: 1.2 }),
    A([84, 88, 91, 96], 0.05, { w: 'triangle', at: 0.24, g: 0.13 })
  ),
  // Boost Day's SUPER BOOST!: a shimmering gold chime, a pulse arpeggio C6 E6 G6 C7 E7 over a triangle one octave
  // down, and a bright ring rising 1.6 -> 2.4 kHz. 600 ms.
  heroGem: S(
    0.6,
    A([84, 88, 91, 96, 100], 0.04, { w: 'pulse', g: 0.09 }),
    A([72, 76, 79, 84], 0.04, { w: 'triangle', at: 0.02, g: 0.14 }),
    T({ w: 'triangle', at: 0.12, d: 0.45, f: 1600, to: 2400, g: 0.07 })
  ),
  // Rocket Day's ROCKET!: an ignition roar (bandpass noise 400 Hz -> 2.5 kHz, quick attack) over a rising sawtooth
  // engine 90 -> 220 Hz and a whistle 500 Hz -> 1.5 kHz. 620 ms.
  heroRocket: S(
    0.62,
    Z({ d: 0.6, g: 0.38, f: 400, to: 2500, q: 0.7, a: 0.03 }),
    T({ w: 'sawtooth', d: 0.5, f: 90, to: 220, g: 0.12, lp: 700 }),
    T({ w: 'triangle', at: 0.05, d: 0.4, f: 500, to: 1500, g: 0.08 })
  ),
  // Cannon Day's CANNON!: a deep BOOM (triangle 120 -> 40 Hz), a crack of noise 1.8 kHz -> 300 Hz, and a slow smoky
  // rumble after it (noise 600 -> 200 Hz, slow attack). 500 ms.
  heroCannon: S(
    0.5,
    T({ w: 'triangle', d: 0.38, f: 120, to: 40, g: 0.5 }),
    Z({ d: 0.35, g: 0.46, f: 1800, to: 300, q: 0.7 }),
    Z({ at: 0.1, d: 0.35, g: 0.18, f: 600, to: 200, q: 0.5, a: 0.06 })
  ),
  // Bell Day's BELL TOWER!: one big BONG, a bell's partials (sines at C5, its octave, 2.4x and a hum an octave down),
  // ringing out over a second. 1.2 s.
  heroBell: S(
    1.2,
    T({ w: 'sine', d: 1.15, f: 523, g: 0.24 }),
    T({ w: 'sine', d: 0.9, f: 1046, g: 0.11 }),
    T({ w: 'sine', d: 0.6, f: 1255, g: 0.08 }),
    T({ w: 'triangle', d: 1.15, f: 262, g: 0.13, a: 0.01 })
  ),
  // Theme hero things, batch 3. Red Dragon Day's RED DRAGON!: a growling roar (sawtooth 160 -> 70 Hz through a low-pass)
  // over a breath of fire (bandpass noise 600 Hz -> 2 kHz, slow attack), then a bright fanfare G5 C6 E6 G6. 900 ms.
  heroDragon: S(
    0.9,
    T({ w: 'sawtooth', d: 0.55, f: 160, to: 70, g: 0.22, lp: 900 }),
    Z({ at: 0.08, d: 0.55, g: 0.3, f: 600, to: 2000, q: 0.7, a: 0.08 }),
    A([79, 84, 88, 91], 0.07, { w: 'pulse', at: 0.35, g: 0.1 })
  ),
  // Golden Day's GOLDEN!: a heavy gold blast (triangle 140 -> 45 Hz, noise crack) and a shower of coin pings (pulse
  // arpeggio B6 E7 B6 E7 G7). 700 ms.
  heroGolden: S(
    0.7,
    T({ w: 'triangle', d: 0.32, f: 140, to: 45, g: 0.42 }),
    Z({ d: 0.25, g: 0.34, f: 2200, to: 500, q: 0.7 }),
    A([95, 100, 95, 100, 103], 0.06, { w: 'pulse', at: 0.12, g: 0.09 })
  ),
  // Meteor Day's METEOR!: a falling whistle (triangle 2.4 kHz -> 400 Hz), then a deep impact (triangle 110 -> 35 Hz)
  // with a rocky crunch of noise 1.5 kHz -> 200 Hz. 750 ms.
  heroMeteor: S(
    0.75,
    T({ w: 'triangle', d: 0.22, f: 2400, to: 400, g: 0.1 }),
    T({ w: 'triangle', at: 0.18, d: 0.45, f: 110, to: 35, g: 0.5 }),
    Z({ at: 0.18, d: 0.45, g: 0.42, f: 1500, to: 200, q: 0.6 })
  ),
  // Lava Day's LAVA BLAST!: a bubbling gloop (two quick sine drops 300 -> 120 Hz), then the eruption: a rushing roar
  // (bandpass noise 250 Hz -> 1.6 kHz, slow attack) over a rumble (sawtooth 50 Hz). 800 ms.
  heroLava: S(
    0.8,
    T({ w: 'sine', d: 0.08, f: 300, to: 120, g: 0.3 }),
    T({ w: 'sine', at: 0.09, d: 0.08, f: 340, to: 130, g: 0.3 }),
    Z({ at: 0.15, d: 0.6, g: 0.4, f: 250, to: 1600, q: 0.6, a: 0.06 }),
    T({ w: 'sawtooth', at: 0.15, d: 0.6, f: 50, g: 0.14, lp: 400 })
  ),
  // Theme hero things, batch 4. Stampede Day's STAMPEDE!: a thunder of hooves (eight quick triangle thumps 130 -> 55 Hz)
  // over a dusty rumble (bandpass noise 320 -> 110 Hz) and a bleat (sawtooth 420 -> 520 Hz through a low-pass). 750 ms.
  heroStampede: S(
    0.75,
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => T({ w: 'triangle', at: n * 0.065, d: 0.07, f: 130 - (n % 2) * 18, to: 55, g: 0.32 })),
    Z({ d: 0.65, g: 0.26, f: 320, to: 110, q: 0.5 }),
    T({ w: 'sawtooth', at: 0.12, d: 0.26, f: 420, to: 520, g: 0.08, lp: 1500 })
  ),
  // Goose Day's HONK HONK!: two nasal honks (sawtooth 330 -> 290 Hz and 350 -> 300 Hz through a low-pass), then a rush of
  // wings (bandpass noise 800 Hz -> 2.5 kHz, slow attack). 650 ms.
  heroGoose: S(
    0.65,
    T({ w: 'sawtooth', d: 0.14, f: 330, to: 290, g: 0.2, lp: 1200 }),
    T({ w: 'sawtooth', at: 0.19, d: 0.16, f: 350, to: 300, g: 0.2, lp: 1200 }),
    Z({ at: 0.08, d: 0.45, g: 0.2, f: 800, to: 2500, q: 0.6, a: 0.06 })
  ),
  // Star Shower's STAR SHOWER!: a twinkling rising arpeggio C6 E6 G6 C7 E7 (pulse) over a sine sweep 880 -> 1760 Hz and
  // a high shimmer of noise. 750 ms.
  heroStar: S(
    0.75,
    A([84, 88, 91, 96, 100], 0.055, { w: 'pulse', g: 0.1 }),
    T({ w: 'sine', d: 0.5, f: 880, to: 1760, g: 0.08 }),
    Z({ at: 0.05, d: 0.45, g: 0.1, f: 6000, to: 9000, q: 1 })
  ),
  // Firework Night's GRAND FINALE!: a launch whistle (triangle 600 Hz -> 2.4 kHz), a deep boom (triangle 120 -> 40 Hz,
  // noise crack) and a long crackle of high noise. 950 ms.
  heroFirework: S(
    0.95,
    T({ w: 'triangle', d: 0.3, f: 600, to: 2400, g: 0.1 }),
    T({ w: 'triangle', at: 0.3, d: 0.4, f: 120, to: 40, g: 0.45 }),
    Z({ at: 0.3, d: 0.16, g: 0.34, f: 3000, to: 800, q: 0.6 }),
    Z({ at: 0.48, d: 0.42, g: 0.16, f: 5000, to: 2500, q: 1.2 })
  ),
  // Spring Day's BOING!: a big coil spring: a sine 140 -> 620 Hz with a triangle an octave over it, and a metal tick. 600 ms.
  heroSpring: S(
    0.6,
    T({ w: 'sine', d: 0.45, f: 140, to: 620, g: 0.34 }),
    T({ w: 'triangle', at: 0.02, d: 0.4, f: 280, to: 1240, g: 0.12 }),
    Z({ d: 0.05, g: 0.2, f: 1500, to: 800, q: 0.7 })
  ),
  // King's Day's ROYAL CROWN!: a short royal fanfare C5 E5 G5 C6 (sawtooth through a low-pass, like brass), then coin
  // pings (pulse B6 E7 G7). 800 ms.
  heroCrown: S(
    0.8,
    A([72, 76, 79, 84], 0.09, { w: 'sawtooth', g: 0.11, lp: 2000 }),
    A([95, 100, 103], 0.06, { w: 'pulse', at: 0.42, g: 0.08 })
  ),
  // A lava vent blows: a deep rushing roar of fire (bandpass noise 200 -> 1.2 kHz, slow attack) over a low rumble
  // (sawtooth 55 Hz) and a rising whistle of hot air (triangle 300 -> 1.1 kHz). 700 ms.
  ventBlow: S(
    0.7,
    Z({ d: 0.6, g: 0.34, f: 200, to: 1200, q: 0.7, a: 0.05 }),
    T({ w: 'sawtooth', d: 0.5, f: 55, to: 48, g: 0.12, lp: 300 }),
    T({ w: 'triangle', at: 0.05, d: 0.5, f: 300, to: 1100, g: 0.08, a: 0.1 })
  ),
  // Cloud poof: a soft lowpass air puff 350 Hz -> 1.4 kHz -> 500 Hz with a slow attack, over a low triangle whoomp
  // 140 -> 90 Hz. 260 ms.
  // The big dragon's wing beat: a soft airy whoosh (bandpass noise 300 -> 900 Hz, slow attack) over a low triangle thump 110 -> 70 Hz. 260 ms.
  dragonWing: S(
    0.26,
    Z({ d: 0.24, g: 0.26, f: 300, to: 900, q: 0.8, a: 0.08 }),
    T({ w: 'triangle', d: 0.12, f: 110, to: 70, g: 0.14, a: 0.02 })
  ),
  // Landing on its back: a big whoosh (noise 500 -> 2 kHz), a rising sparkle (pulse and triangle arpeggio C6 to C7), and a happy chirp. 700 ms.
  dragonBoard: S(
    0.7,
    Z({ d: 0.35, g: 0.28, f: 500, to: 2000, q: 1, a: 0.06 }),
    A([72, 76, 79, 84, 88, 91, 96], 0.045, { w: 'pulse', g: 0.07 }),
    A([72, 76, 79, 84, 88, 91, 96], 0.045, { w: 'triangle', g: 0.12 }),
    T({ w: 'triangle', at: 0.36, d: 0.22, f: 420, to: 760, g: 0.16, vib: [9, 60, 10] })
  ),
  // The fire dash: a roaring breath (lowpass noise 2.4 kHz -> 600 Hz, 450 ms) over a growl (sawtooth 95 Hz with a fast wobble). 480 ms.
  dragonFire: S(
    0.48,
    Z({ d: 0.45, g: 0.38, ft: 'lowpass', f: 2400, to: 600, a: 0.03 }),
    T({ w: 'sawtooth', d: 0.4, f: 95, to: 80, g: 0.12, lp: 1400, vib: [28, 70, 20] }),
    Z({ d: 0.2, g: 0.14, f: 3500, to: 1500, q: 2 })
  ),
  // Red Dragon Day's flame, again and again through the ride: a short soft roar of breath (lowpass noise 1.8 kHz -> 700 Hz)
  // with a low crackle (bandpass noise 3 kHz, quick) and a faint growl (sawtooth 80 Hz). 380 ms; overlaps into a steady burn.
  dragonFlame: S(
    0.38,
    Z({ d: 0.36, g: 0.22, ft: 'lowpass', f: 1800, to: 700, a: 0.06 }),
    Z({ at: 0.04, d: 0.08, g: 0.08, f: 3000, to: 2200, q: 3 }),
    Z({ at: 0.19, d: 0.07, g: 0.06, f: 2600, to: 1900, q: 3 }),
    T({ w: 'sawtooth', d: 0.32, f: 80, to: 72, g: 0.05, lp: 900, a: 0.05 })
  ),
  // The happy roar at the toss: a rising then falling growl (sawtooth 140 -> 260 -> 120 Hz with vibrato) with a breathy noise layer, then two bright chirps. 900 ms.
  dragonRoar: S(
    0.9,
    T({ w: 'sawtooth', d: 0.3, f: 140, to: 260, g: 0.16, lp: 1800, vib: [16, 50], a: 0.04 }),
    T({ w: 'sawtooth', at: 0.28, d: 0.36, f: 260, to: 120, g: 0.14, lp: 1500, vib: [16, 60, 10] }),
    Z({ d: 0.6, g: 0.2, ft: 'lowpass', f: 1600, to: 400, a: 0.05 }),
    T({ w: 'pulse', at: 0.66, d: 0.08, f: 1300, to: 1700, g: 0.07 }),
    T({ w: 'pulse', at: 0.76, d: 0.1, f: 1500, to: 2100, g: 0.07 })
  ),
  cloudPoof: S(
    0.26,
    Z({ d: 0.24, g: 0.3, ft: 'lowpass', f: 350, to: 1400, a: 0.05 }),
    T({ w: 'triangle', d: 0.18, f: 140, to: 90, g: 0.18, a: 0.03 })
  ),
  // Pull-out pop: pulse 520 -> 880 Hz (50 ms) + a short puff. 70 ms.
  diveEnd: S(
    0.07,
    T({ w: 'pulse', d: 0.05, f: 520, to: 880, g: 0.12 }),
    Z({ d: 0.06, g: 0.12, f: 1200 })
  ),
  // Heavy thump: sine 170 -> 62 Hz (220 ms), triangle 340 -> 120 Hz knock, lowpass noise 1.2 kHz -> 200 Hz. 230 ms.
  slam: S(
    0.23,
    T({ w: 'sine', d: 0.22, f: 170, to: 62, g: 0.75 }),
    T({ w: 'triangle', d: 0.12, f: 340, to: 120, g: 0.3 }),
    Z({ d: 0.14, g: 0.35, ft: 'lowpass', f: 1200, to: 200 })
  ),
  // Explosion of length L = 450 + 200*size ms; size also lowers everything (to 0.76x at size 2).
  // Sine thump 160 -> 62 Hz, square crunch, lowpass noise 4.2 kHz -> 180 Hz, a bandpass roar, 5 to 11 crackle grains.
  // combo >= 1 adds a tag note: C5 plus one major-scale step per combo (top C7 at combo 15), so a chain climbs a scale.
  boom: (k, o) => {
    const L = 0.45 + 0.2 * o.size;
    const low = 2 ** (-o.size * 0.2);
    tone(k, { w: 'sine', d: L * 0.55, f: 160 * low, to: 70, g: 0.5 });
    tone(k, { w: 'square', d: 0.1, f: 130 * low, to: 65, g: 0.13, lp: 900 });
    noise(k, { d: L, g: 0.4, ft: 'lowpass', f: 4200 * low, to: 180, q: 0.9 });
    noise(k, { d: L * 0.6, g: 0.18, f: 900 * low, to: 200, q: 1.5 });
    crackle(k, 0.08, L * 0.75, 5 + Math.round(o.size * 3), 0.12);
    if (o.combo > 0) {
      const m = 72 + step(MAJOR, Math.min(o.combo - 1, 14));
      tone(k, { w: 'pulse', at: 0.03, d: 0.15, f: N(m), g: 0.13, hold: true });
      tone(k, {
        w: 'triangle',
        at: 0.03,
        d: 0.15,
        f: N(m - 12),
        g: 0.16,
        hold: true,
      });
    }
    return L;
  },
  // Sad slide whistle: triangle 880 -> 330 Hz over 450 ms with a slow wobble, a soft pulse an octave up. 500 ms.
  comboBreak: S(
    0.5,
    T({
      w: 'triangle',
      d: 0.46,
      f: 880,
      to: 330,
      glide: 0.42,
      g: 0.32,
      vib: [6, 40, 25],
    }),
    T({ w: 'pulse', d: 0.3, f: 1760, to: 660, glide: 0.28, g: 0.05 })
  ),
  // Clamp: metal clank (square 330 -> 220 Hz, 40 ms, plus a 2.6 kHz noise tick), then a rising whoosh (noise 600 -> 2400 Hz). 300 ms.
  rocketGrab: S(
    0.3,
    T({ w: 'square', d: 0.04, f: 330, to: 220, g: 0.12, lp: 2500 }),
    Z({ d: 0.03, g: 0.3, f: 2600, q: 4 }),
    T({ w: 'triangle', d: 0.06, f: 520, to: 360, g: 0.25 }),
    Z({ at: 0.05, d: 0.25, g: 0.22, f: 600, to: 2400, q: 1.2 })
  ),
  // Cough: three sputters 110 ms apart (lowpass noise 900 -> 250 Hz and a square pop 120 -> 70 Hz), the last one weakest. 380 ms.
  rocketCough: S(
    0.38,
    Z({ d: 0.07, g: 0.35, ft: 'lowpass', f: 900, to: 250 }),
    T({ w: 'square', d: 0.05, f: 120, to: 70, g: 0.1, lp: 800 }),
    Z({ at: 0.11, d: 0.07, g: 0.3, ft: 'lowpass', f: 850, to: 230 }),
    T({ w: 'square', at: 0.11, d: 0.05, f: 110, to: 65, g: 0.09, lp: 800 }),
    Z({ at: 0.24, d: 0.1, g: 0.22, ft: 'lowpass', f: 700, to: 200 }),
    T({ w: 'square', at: 0.24, d: 0.06, f: 95, to: 55, g: 0.07, lp: 800 })
  ),
  // Fizz-pop: bandpass noise 3 kHz -> 700 Hz (300 ms), pulse rising 400 -> 1500 Hz, triangle thump 180 -> 70 Hz. 320 ms.
  rocketBurst: S(
    0.32,
    Z({ d: 0.3, g: 0.35, f: 3000, to: 700, q: 1 }),
    T({ w: 'pulse', d: 0.12, f: 400, to: 1500, g: 0.12 }),
    T({ w: 'triangle', d: 0.2, f: 180, to: 70, g: 0.45 })
  ),
  // Boing: triangle 190 -> 560 Hz in 120 ms with 11 Hz vibrato fading 120 -> 10 cents, quiet pulse an octave up. 350 ms.
  spring: S(
    0.35,
    T({
      w: 'triangle',
      d: 0.34,
      f: 190,
      to: 560,
      glide: 0.12,
      g: 0.4,
      vib: [11, 120, 10],
    }),
    T({
      w: 'pulse',
      d: 0.18,
      f: 380,
      to: 1100,
      glide: 0.1,
      g: 0.06,
      vib: [11, 120, 10],
    })
  ),
  // Jackpot: sparkle arpeggio C6 E6 G6 C7 (45 ms steps) over a triangle, then seven coin pairs B5 -> E6 fading. 850 ms.
  golden: (k) => {
    arp(k, [84, 88, 91, 96], 0.045, { w: 'pulse', g: 0.08 });
    arp(k, [72, 76, 79, 84], 0.045, { w: 'triangle', g: 0.16 });
    for (let i = 0; i < 7; i++) {
      const at = 0.2 + i * 0.075 + k.rnd() * 0.03;
      const g = 0.08 * (1 - i / 9);
      tone(k, { w: 'square', at, d: 0.05, f: N(83), g, hold: true, lp: 4000 });
      tone(k, { w: 'square', at: at + 0.05, d: 0.12, f: N(88), g, lp: 4000 });
    }
    return 0.85;
  },
  // Chime: E5 plus `combo` pentatonic steps (top E7 at combo 10). Triangle bell (200 ms), quiet pulse, octave shimmer. 210 ms.
  star: (k, o) => {
    const m = 76 + step(PENTA, Math.min(o.combo, 10));
    tone(k, { w: 'triangle', d: 0.2, f: N(m), g: 0.22 });
    tone(k, { w: 'pulse', d: 0.08, f: N(m), g: 0.05 });
    if (m < 92)
      tone(k, { w: 'triangle', at: 0.025, d: 0.15, f: N(m + 12), g: 0.06 });
    return 0.21;
  },
  // Glide trail ping: a small bell (sine plus a 3x partial, 260 ms tail) on C6 plus one major-scale step per star of
  // the run (combo = index in the run, top C8 at 14), softer than the air star so a long run stays sweet. 280 ms.
  glideStar: (k, o) => {
    const m = 84 + step(MAJOR, Math.min(o.combo, 14));
    tone(k, { w: 'sine', d: 0.26, f: N(m), g: 0.2 });
    tone(k, { w: 'sine', d: 0.09, f: N(m) * 3, g: 0.035 });
    tone(k, { w: 'triangle', d: 0.05, f: N(m + 12), g: 0.05 });
    return 0.28;
  },
  // Flourish: pentatonic run G5 .. G6 (35 ms steps), then a G6/B6 trill fading out. 470 ms.
  starLine: S(
    0.47,
    A([79, 81, 83, 86, 88, 91], 0.035, { w: 'pulse', g: 0.08 }),
    A([79, 81, 83, 86, 88, 91], 0.035, { w: 'triangle', g: 0.14 }),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
      T({
        w: 'triangle',
        at: 0.21 + i * 0.03,
        d: 0.03,
        f: N(i % 2 ? 95 : 91),
        g: 0.13 * (1 - i / 9),
        hold: true,
      })
    )
  ),
  // Soft blip: E5 -> B5 (50 ms steps), triangle only. 110 ms.
  chargeGain: S(0.11, A([76, 83], 0.05, { w: 'triangle', g: 0.18 })),
  // Accent: G4 plus a major step per combo, sliding up a fifth, then the octave held with vibrato, plus a noise snap. 200 ms.
  comboWord: (k, o) => {
    const m = 67 + step(MAJOR, Math.min(o.combo, 12));
    tone(k, { w: 'pulse', d: 0.05, f: N(m), to: N(m + 7), g: 0.12 });
    tone(k, {
      w: 'pulse',
      at: 0.06,
      d: 0.14,
      f: N(m + 12),
      g: 0.11,
      hold: true,
      vib: [8, 25],
    });
    tone(k, { w: 'triangle', at: 0.06, d: 0.14, f: N(m), g: 0.16, hold: true });
    noise(k, { d: 0.03, g: 0.12, ft: 'highpass', f: 2500 });
    // The big rungs (x5, x8, x12 and up) add a high sparkle run an octave above, so they land bigger.
    if (o.combo === 5 || o.combo === 8 || o.combo >= 12) {
      arp(k, [m + 12, m + 16, m + 19, m + 24], 0.035, {
        w: 'triangle',
        at: 0.12,
        g: 0.08,
      });
      return 0.32;
    }
    return 0.2;
  },
  // Riser: lowpassed saw 180 -> 720 Hz + noise riser 500 Hz -> 3.2 kHz (320 ms), into a held C major chord (420 ms). 720 ms.
  feverStart: S(
    0.72,
    T({ w: 'sawtooth', d: 0.32, f: 180, to: 720, g: 0.14, lp: 2200, a: 0.02 }),
    Z({ d: 0.32, g: 0.14, f: 500, to: 3200, q: 2, a: 0.2 }),
    ...[72, 76, 79].map((m) =>
      T({
        w: 'pulse',
        at: 0.3,
        d: 0.42,
        f: N(m),
        g: 0.07,
        hold: true,
        vib: [6, 15],
      })
    ),
    T({ w: 'triangle', at: 0.3, d: 0.42, f: N(60), g: 0.18, hold: true })
  ),
  // Wind-down: lowpassed saw 700 -> 180 Hz (300 ms), triangle G5 -> C5. 320 ms.
  feverEnd: S(
    0.32,
    T({ w: 'sawtooth', d: 0.3, f: 700, to: 180, g: 0.12, lp: 1800 }),
    A([79, 72], 0.12, { w: 'triangle', at: 0.05, g: 0.14 })
  ),
  // Soft thud: sine 210 -> 80 Hz, triangle knock, lowpass noise. Level and length (80 -> 140 ms) grow with speed.
  bounce: (k, o) => {
    const v = 0.35 + 0.65 * o.speed;
    const d = 0.08 + 0.06 * o.speed;
    tone(k, { w: 'sine', d, f: 210, to: 80, g: 0.5 * v });
    tone(k, { w: 'triangle', d: 0.05, f: 300, to: 150, g: 0.18 * v });
    noise(k, { d: 0.07, g: 0.22 * v, ft: 'lowpass', f: 700 });
    return d;
  },
  // Light tap: triangle 480 -> 280 Hz (50 ms) + a bandpass tick. Level grows with speed. 60 ms.
  skip: (k, o) => {
    const v = 0.4 + 0.6 * o.speed;
    tone(k, { w: 'triangle', d: 0.05, f: 480, to: 280, g: 0.25 * v });
    noise(k, { d: 0.025, g: 0.15 * v, f: 1800, q: 2 });
    return 0.06;
  },
  // Held-breath tick: triangle C6 (up to F6 as speed -> 1) + a low pulse tock. The caller shortens the interval. 35 ms.
  gapTick: (k, o) => {
    const m = 84 + Math.round(o.speed * 5);
    tone(k, { w: 'triangle', d: 0.025, f: N(m), g: 0.2 });
    tone(k, { w: 'pulse', d: 0.02, f: N(m - 24), g: 0.08 });
    return 0.035;
  },
  // "So close": A4 (160 ms), then G#4 sliding down to D#4 with slow vibrato (380 ms). Pulse + triangle, lowpassed. 600 ms.
  almost: S(
    0.6,
    D({ d: 0.16, f: N(69), hold: true, lp: 2000 }, 0.09, 0.16),
    D(
      {
        at: 0.2,
        d: 0.38,
        f: N(68),
        to: N(63),
        hold: true,
        lp: 2000,
        vib: [6, 30],
      },
      0.09,
      0.16
    )
  ),
  // Thud (sine 170 -> 70 Hz) then a cartoon settle: triangle 720 -> 480 Hz wobbling at 14 Hz, wobble fading. 350 ms.
  stop: S(
    0.35,
    T({ w: 'sine', d: 0.12, f: 170, to: 70, g: 0.55 }),
    Z({ d: 0.08, g: 0.2, ft: 'lowpass', f: 500 }),
    T({
      w: 'triangle',
      at: 0.1,
      d: 0.24,
      f: 720,
      to: 480,
      g: 0.14,
      vib: [14, 80, 0],
    })
  ),
  // Wooden knock: triangle 560 -> 430 Hz, a faint square overtone, a narrow noise knock at 950 Hz. 60 ms.
  flagKnock: S(
    0.06,
    T({ w: 'triangle', d: 0.05, f: 560, to: 430, g: 0.4 }),
    T({ w: 'square', d: 0.02, f: 1120, g: 0.06, lp: 3000 }),
    Z({ d: 0.04, g: 0.3, f: 950, q: 5 })
  ),
  // Blip: C6 -> G6 (45 ms steps), pulse + triangle. 100 ms.
  hundred: S(
    0.1,
    A([84, 91], 0.045, { w: 'pulse', g: 0.09 }),
    A([84, 91], 0.045, { w: 'triangle', g: 0.12 })
  ),
  // Zone specials (zoneSpecials.ts). Firework: a fizzing whistle up (noise bandpass 2 -> 6 kHz) and three bright
  // crackles (square blips at 1.6-2.4 kHz) at 120-240 ms. 400 ms.
  fireworkPop: (k) => {
    noise(k, { d: 0.18, g: 0.18, ft: 'bandpass', f: 2000, to: 6000, q: 4 });
    tone(k, { w: 'triangle', d: 0.16, f: 900, to: 2400, g: 0.12 });
    for (const [at, f] of [[0.12, 1600], [0.17, 2400], [0.24, 2000]] as const) {
      tone(k, { w: 'square', at, d: 0.04, f, g: 0.07 });
      noise(k, { at, d: 0.05, g: 0.12, ft: 'highpass', f: 3000 });
    }
    return 0.4;
  },
  // Hay bale: a soft dull FLUMP (lowpass noise 600 -> 200 Hz, 160 ms) under a low sine thud and a rustle. 220 ms.
  hayFlump: (k) => {
    noise(k, { d: 0.16, g: 0.32, ft: 'lowpass', f: 600, to: 200 });
    tone(k, { w: 'sine', d: 0.12, f: 140, to: 70, g: 0.4 });
    noise(k, { at: 0.04, d: 0.16, g: 0.1, ft: 'bandpass', f: 3500, q: 1.5 });
    return 0.22;
  },
  // Small bell: a bright DING, two sine partials (2.76x) with a long decay, a soft strike click. 700 ms.
  bellDing: (k) => {
    tone(k, { w: 'sine', d: 0.7, f: 1320, g: 0.16 });
    tone(k, { w: 'sine', d: 0.45, f: 1320 * 2.76, g: 0.05 });
    tone(k, { w: 'triangle', d: 0.03, f: 2600, g: 0.06 });
    return 0.7;
  },
  // Big bell: a deep DONG, sine partials at 1, 2, 2.4 and 3 times 220 Hz with long, staggered decays and a slow beat. 1.4 s.
  bellDong: (k) => {
    tone(k, { w: 'sine', d: 1.4, f: 220, g: 0.3, vib: [3, 8] });
    tone(k, { w: 'sine', d: 1.1, f: 440, g: 0.14 });
    tone(k, { w: 'sine', d: 0.8, f: 528, g: 0.1 });
    tone(k, { w: 'sine', d: 0.5, f: 660, g: 0.07 });
    noise(k, { d: 0.05, g: 0.15, ft: 'bandpass', f: 1800, q: 2 });
    return 1.4;
  },
  // Ballista: a taut wooden TWANG (triangle 180 -> 90 Hz with a fast vibrato) and a rope whip (noise 4 -> 1 kHz). 300 ms.
  ballistaTwang: (k) => {
    tone(k, { w: 'triangle', d: 0.26, f: 180, to: 90, g: 0.35, vib: [28, 60, 5] });
    tone(k, { w: 'square', d: 0.05, f: 360, to: 180, g: 0.08 });
    noise(k, { d: 0.12, g: 0.2, ft: 'bandpass', f: 4000, to: 1000, q: 2 });
    return 0.3;
  },
  // Windmill: a creaky wooden turn (square 70 Hz with a wobble) and a big airy WHOOSH (noise 400 -> 1800 Hz). 450 ms.
  windmillWhoosh: (k) => {
    noise(k, { d: 0.42, g: 0.3, ft: 'bandpass', f: 400, to: 1800, q: 0.8, a: 0.08 });
    tone(k, { w: 'square', d: 0.18, f: 70, to: 95, g: 0.08, vib: [12, 80] });
    return 0.45;
  },
  // Plum pudding (the Giant's Banquet): a wobbly jelly BOING (sine 160 -> 520 Hz with a slow 9 Hz wobble) and a wet
  // squelch (lowpass noise). The caller's `pitch` raises each later bounce. 420 ms.
  jellyBoing: (k) => {
    tone(k, { w: 'sine', d: 0.38, f: 160, to: 520, g: 0.34, vib: [9, 70, 10] });
    tone(k, { w: 'triangle', d: 0.3, f: 320, to: 1040, g: 0.08, vib: [9, 70, 10] });
    noise(k, { d: 0.12, g: 0.14, ft: 'lowpass', f: 900, to: 300 });
    return 0.42;
  },
  // Coconut (the Vine Temple): a hollow wooden BONK (two square blips 620 and 410 Hz through a bandpass) and a tock. 260 ms.
  coconutBonk: (k) => {
    tone(k, { w: 'triangle', d: 0.09, f: 620, to: 560, g: 0.32 });
    tone(k, { w: 'square', at: 0.06, d: 0.08, f: 410, to: 380, g: 0.08 });
    noise(k, { d: 0.04, g: 0.18, ft: 'bandpass', f: 1400, q: 3 });
    return 0.26;
  },
  // The giant spoon: a metal clang (sine partials 880 and 2.4x), then a springy TWANG up (triangle 200 -> 700 Hz). 520 ms.
  spoonFlip: (k) => {
    tone(k, { w: 'sine', d: 0.5, f: 880, g: 0.14 });
    tone(k, { w: 'sine', d: 0.3, f: 880 * 2.4, g: 0.05 });
    tone(k, { w: 'triangle', at: 0.04, d: 0.3, f: 200, to: 700, g: 0.26, vib: [22, 40, 4] });
    return 0.52;
  },
  // The golden idol: a deep inhale (noise 300 -> 900 Hz, slow attack), then a long FWOOOSH of wind (bandpass noise
  // 900 Hz -> 3 kHz) over a low hum (triangle 110 Hz). 800 ms.
  idolGust: (k) => {
    noise(k, { d: 0.22, g: 0.12, ft: 'bandpass', f: 300, to: 900, q: 1, a: 0.12 });
    noise(k, { at: 0.2, d: 0.58, g: 0.32, ft: 'bandpass', f: 900, to: 3000, q: 0.8, a: 0.05 });
    tone(k, { w: 'triangle', at: 0.2, d: 0.5, f: 110, to: 130, g: 0.14, vib: [5, 20] });
    return 0.8;
  },
  // Ride sting, shared by every creature ride: a galloping giddy-up C5 E5 G5 C6 (55 ms steps), pulse over triangle, with
  // a soft low C3 thump on each step. 300 ms. The creature's own lead note follows (rideLead).
  rideSting: S(
    0.3,
    A([72, 76, 79, 84], 0.055, { w: 'pulse', g: 0.09 }),
    A([72, 76, 79, 84], 0.055, { w: 'triangle', g: 0.14 }),
    A([48, 48, 48, 48], 0.055, { w: 'triangle', g: 0.12, d: 0.04 })
  ),
  // The ride's lead note: one held note with vibrato, 320 ms, at 220 ms after the sting; `pitch` picks it per creature.
  rideLead: S(0.56, D({ at: 0.22, d: 0.32, f: N(79), hold: true, vib: [6, 25] }, 0.1, 0.15)),
  // Motif G4 C5 (100 ms steps), E5 held 220 ms with vibrato. `pitch` shifts it per zone. 420 ms.
  zoneEnter: S(
    0.42,
    A([67, 72], 0.1, { w: 'pulse', g: 0.1 }),
    A([67, 72], 0.1, { w: 'triangle', g: 0.16 }),
    D({ at: 0.2, d: 0.22, f: N(76), hold: true, vib: [6, 20] }, 0.1, 0.16)
  ),
  // Fanfare: G4 G4 G4 C5 | E5 G5 C6 (held). Pulse lead, triangle harmony below, triangle bass C3 G3 C4. 1.2 s.
  newBest: S(
    1.2,
    ...(
      [
        [67, 64, 0, 0.08],
        [67, 64, 0.1, 0.08],
        [67, 64, 0.2, 0.08],
        [72, 67, 0.3, 0.22],
        [76, 72, 0.55, 0.09],
        [79, 76, 0.65, 0.09],
        [84, 79, 0.75, 0.45],
      ] as const
    ).flatMap(([m, h, at, d]) => [
      T({
        w: 'pulse',
        at,
        d,
        f: N(m),
        g: 0.11,
        hold: true,
        vib: d > 0.3 ? [6, 22] : undefined,
      }),
      T({ w: 'triangle', at, d, f: N(h), g: 0.12, hold: true }),
    ]),
    ...(
      [
        [48, 0.3, 0.24],
        [55, 0.55, 0.19],
        [60, 0.75, 0.45],
      ] as const
    ).map(([m, at, d]) =>
      T({ w: 'triangle', at, d, f: N(m), g: 0.2, hold: true })
    )
  ),
  // Transcend (x10 UNREAL): a choir "aah" (D major, lowpassed saws, slow attack, vibrato) swelling under a rising
  // pulse arpeggio D5 .. D7 (45 ms steps), and an airy shimmer on top. 1.0 s.
  transcend: (k) => {
    for (const [m, g] of [[62, 0.05], [66, 0.045], [69, 0.045], [74, 0.04]] as const)
      tone(k, { w: 'sawtooth', d: 0.95, f: N(m), g, a: 0.25, hold: true, vib: [5, 14], lp: 1500 });
    tone(k, { w: 'triangle', d: 0.95, f: N(50), g: 0.16, a: 0.15, hold: true });
    arp(k, [74, 78, 81, 86, 90, 93, 98], 0.045, { w: 'pulse', g: 0.07 });
    arp(k, [74, 78, 81, 86, 90, 93, 98], 0.045, { w: 'triangle', g: 0.12 });
    noise(k, { at: 0.1, d: 0.7, g: 0.05, ft: 'highpass', f: 4000, to: 6500, a: 0.3 });
    tone(k, { w: 'triangle', at: 0.32, d: 0.6, f: N(98), g: 0.07, hold: true, vib: [7, 20] });
    return 1.0;
  },
  // Over the rim into the Beyond (celebrate.ts edgeFinale): a soft wind falls away (bandpass 2.4 kHz -> 500 Hz), then
  // a slow D lydian climb D5 E5 F#5 G#5 A5 D6 (70 ms steps, pulse over triangle) opens into a held D6/A6 fifth with a
  // slow vibrato over a low D3, and a high B6 ping echoes three times, each quieter (the edge theme's awe). 1.5 s.
  beyond: (k) => {
    noise(k, { d: 0.55, g: 0.07, f: 2400, to: 500, q: 0.9, a: 0.12 });
    const climb = [74, 76, 78, 80, 81, 86];
    arp(k, climb, 0.07, { at: 0.12, w: 'pulse', g: 0.07 });
    arp(k, climb, 0.07, { at: 0.12, w: 'triangle', g: 0.13 });
    for (const [m, g] of [[86, 0.1], [93, 0.06]] as const) tone(k, { w: 'triangle', at: 0.54, d: 0.9, f: N(m), g, a: 0.06, hold: true, vib: [4, 10, 22] });
    tone(k, { w: 'pulse', at: 0.54, d: 0.7, f: N(86), g: 0.035, hold: true, lp: 2600 });
    tone(k, { w: 'triangle', at: 0.54, d: 0.9, f: N(50), g: 0.16, a: 0.05, hold: true });
    for (let i = 0; i < 4; i++) tone(k, { w: 'triangle', at: 0.6 + i * 0.2, d: 0.14, f: N(95), g: 0.09 * 0.55 ** i });
    return 1.5;
  },
  // Mythic (x11): the choir a step higher and fuller (E major, five voices, a low E), the arpeggio E5 .. E7, then two
  // bell strikes (E6, B6) on top. 1.15 s.
  mythic: (k) => {
    for (const [m, g] of [[64, 0.05], [68, 0.045], [71, 0.045], [76, 0.04], [80, 0.03]] as const)
      tone(k, { w: 'sawtooth', d: 1.1, f: N(m), g, a: 0.2, hold: true, vib: [5, 16], lp: 1900 });
    tone(k, { w: 'triangle', d: 1.1, f: N(52), g: 0.18, a: 0.1, hold: true });
    arp(k, [76, 80, 83, 88, 92, 95, 100], 0.04, { w: 'pulse', g: 0.07 });
    arp(k, [76, 80, 83, 88, 92, 95, 100], 0.04, { w: 'triangle', g: 0.12 });
    for (const [m, at] of [[88, 0.32], [95, 0.46]] as const) {
      tone(k, { w: 'triangle', at, d: 0.6, f: N(m), g: 0.12 });
      tone(k, { w: 'pulse', at, d: 0.12, f: N(m + 12), g: 0.03 });
    }
    noise(k, { at: 0.1, d: 0.8, g: 0.05, ft: 'highpass', f: 4500, to: 7000, a: 0.3 });
    return 1.15;
  },
  // Legend (x12): a full fanfare in F, F4 F4 F4 C5 | A4 C5 F5 (held), pulse lead with a triangle third below, a brass-like
  // saw chord on the last note, triangle bass F3 C3 F3, and a sparkle run F6 .. F7 at the top. 1.4 s.
  legend: (k) => {
    const lead = [[65, 0, 0.08], [65, 0.1, 0.08], [65, 0.2, 0.08], [72, 0.3, 0.2], [69, 0.52, 0.08], [72, 0.62, 0.08], [77, 0.72, 0.62]] as const;
    for (const [m, at, d] of lead) {
      tone(k, { w: 'pulse', at, d, f: N(m), g: 0.11, hold: true, vib: d > 0.3 ? [6, 22] : undefined });
      tone(k, { w: 'triangle', at, d, f: N(m - 4), g: 0.12, hold: true });
    }
    for (const m of [65, 69, 72])
      tone(k, { w: 'sawtooth', at: 0.72, d: 0.62, f: N(m), g: 0.045, a: 0.04, hold: true, lp: 2200, vib: [5, 10] });
    for (const [m, at, d] of [[53, 0.3, 0.2], [48, 0.52, 0.18], [53, 0.72, 0.62]] as const)
      tone(k, { w: 'triangle', at, d, f: N(m), g: 0.2, hold: true });
    arp(k, [89, 93, 96, 101, 96, 101], 0.04, { w: 'triangle', at: 0.74, g: 0.08 });
    noise(k, { at: 0.72, d: 0.4, g: 0.06, ft: 'highpass', f: 5000 });
    return 1.4;
  },
  // Legend echo (each blast past x12): a short sparkle run F5 .. F6 and a held bell F6 with vibrato. 400 ms.
  legendEcho: S(
    0.4,
    A([77, 81, 84, 89], 0.04, { w: 'pulse', g: 0.06 }),
    A([77, 81, 84, 89], 0.04, { w: 'triangle', g: 0.11 }),
    T({ w: 'triangle', at: 0.16, d: 0.24, f: N(89), g: 0.1, hold: true, vib: [7, 20] })
  ),
  // Aww (the break from x10): a sighing crowd, two lowpassed saws a minor third apart gliding G4 -> D4 and E4 -> B3
  // with slow vibrato, the filter closing 1.6 kHz -> 500 Hz ("aah" to "aww"), and a soft breath. 750 ms.
  aww: (k) => {
    for (const [m, g] of [[67, 0.09], [64, 0.07]] as const) {
      const o = k.ctx.createOscillator();
      o.type = 'sawtooth';
      const t0 = k.t;
      o.frequency.setValueAtTime(hz(N(m) * k.p), t0);
      o.frequency.setValueAtTime(hz(N(m) * k.p), t0 + 0.12);
      o.frequency.exponentialRampToValueAtTime(hz(N(m - 5) * k.p), t0 + 0.7);
      const l = k.ctx.createOscillator();
      const lg = k.ctx.createGain();
      l.frequency.value = 5;
      lg.gain.value = 18;
      l.connect(lg).connect(o.detune);
      const f = filt(k, 'lowpass', 1600, 2);
      f.frequency.setValueAtTime(hz(1600 * k.p), t0);
      f.frequency.exponentialRampToValueAtTime(hz(500 * k.p), t0 + 0.7);
      o.connect(f).connect(env(k, t0, 0.75, g, 0.08, true)).connect(k.out);
      o.start(t0);
      l.start(t0);
      o.stop(t0 + 0.78);
      l.stop(t0 + 0.78);
    }
    noise(k, { d: 0.5, g: 0.04, ft: 'lowpass', f: 900, to: 400, a: 0.1 });
    return 0.75;
  },
  // Stop stamp: a soft woody thunk (triangle 300 -> 160 Hz) with a paper tap, then a quiet C6 ping. 220 ms.
  stamp: S(
    0.22,
    T({ w: 'triangle', d: 0.07, f: 300, to: 160, g: 0.3 }),
    Z({ d: 0.03, g: 0.18, f: 1800, q: 2 }),
    T({ w: 'pulse', at: 0.06, d: 0.12, f: N(84), g: 0.05, hold: true })
  ),
  // Ticket in: a short paper flick (bandpass noise 1.2 -> 3 kHz, soft attack) and a high triangle tick. 160 ms.
  // Sky bombs (docs/sound.md). Zap: a crackling bandpass noise burst 4 kHz -> 1.2 kHz, a sawtooth buzz 90 Hz with fast
  // vibrato, and a bright square sweep up 600 -> 2400 Hz (the forward kick). 420 ms.
  zap: S(
    0.42,
    Z({ d: 0.3, g: 0.4, f: 4000, to: 1200, q: 2.5 }),
    T({ w: 'sawtooth', d: 0.32, f: 90, g: 0.16, lp: 2400, vib: [38, 90, 20] }),
    T({ w: 'square', at: 0.04, d: 0.22, f: 600, to: 2400, g: 0.08, lp: 5000 }),
    Z({ at: 0.1, d: 0.3, g: 0.18, ft: 'lowpass', f: 1800, to: 300 })
  ),
  // A gull's startled squawk: two pulse yelps 1.4 kHz -> 900 Hz with a wobble, the second higher. 260 ms.
  squawk: S(
    0.26,
    T({ w: 'pulse', d: 0.1, f: 1400, to: 900, g: 0.1, vib: [24, 60] }),
    T({
      w: 'pulse',
      at: 0.12,
      d: 0.12,
      f: 1650,
      to: 1000,
      g: 0.09,
      vib: [24, 60],
    }),
    Z({ d: 0.05, g: 0.06, f: 2600, q: 3 })
  ),
  // A sky bomb wakes as he comes up near it: a short questioning blip up, triangle E5 -> B5. 140 ms.
  skyWake: S(
    0.14,
    T({ w: 'triangle', d: 0.12, f: N(76), to: N(83), g: 0.16 }),
    T({ w: 'pulse', at: 0.02, d: 0.06, f: N(88), g: 0.04 })
  ),
  ticketIn: S(
    0.16,
    Z({ d: 0.12, g: 0.12, f: 1200, to: 3000, q: 1.2, a: 0.03 }),
    T({ w: 'triangle', at: 0.05, d: 0.08, f: N(88), g: 0.07 })
  ),
  // Card whoosh: bandpass noise 400 Hz -> 1.8 kHz with a slow attack (220 ms) + a faint triangle slide up. 240 ms.
  resultIn: S(
    0.24,
    Z({ d: 0.22, g: 0.25, f: 400, to: 1800, a: 0.08 }),
    T({ w: 'triangle', d: 0.18, f: 300, to: 620, g: 0.06, a: 0.03 })
  ),
  // Digit tick: pulse G6, 18 ms. 25 ms.
  countTick: S(
    0.025,
    T({ w: 'pulse', d: 0.018, f: N(91), g: 0.07, hold: true })
  ),
  // Ding with a rise: pulse G5 -> C6 in 60 ms, then a triangle C6 bell (400 ms) with a quiet pulse C7 partial. 460 ms.
  missionDone: S(
    0.46,
    T({ w: 'pulse', d: 0.06, f: N(79), to: N(84), g: 0.1 }),
    T({ w: 'triangle', at: 0.06, d: 0.4, f: N(84), g: 0.22 }),
    T({ w: 'pulse', at: 0.06, d: 0.3, f: N(96), g: 0.04, lp: 4000 })
  ),
  // Long flourish: run C5 .. C6 (40 ms steps), C6/E6 trill, held C chord with vibrato, four high sparkles. 980 ms.
  crown: (k) => {
    const run = [72, 74, 76, 79, 81, 84];
    arp(k, run, 0.04, { w: 'pulse', g: 0.09 });
    arp(k, run, 0.04, { w: 'triangle', g: 0.14 });
    for (let i = 0; i < 6; i++)
      tone(k, {
        w: 'triangle',
        at: 0.24 + i * 0.035,
        d: 0.035,
        f: N(i % 2 ? 88 : 84),
        g: 0.13,
        hold: true,
      });
    for (const m of [76, 79, 84])
      tone(k, {
        w: 'pulse',
        at: 0.47,
        d: 0.5,
        f: N(m),
        g: 0.06,
        hold: true,
        vib: [6, 18],
      });
    tone(k, { w: 'triangle', at: 0.47, d: 0.5, f: N(60), g: 0.18, hold: true });
    for (let i = 0; i < 4; i++)
      tone(k, {
        w: 'triangle',
        at: 0.5 + i * 0.1 + k.rnd() * 0.04,
        d: 0.08,
        f: N(i % 2 ? 100 : 96),
        g: 0.05,
      });
    return 0.98;
  },
  // Soft click: triangle 900 -> 650 Hz (20 ms) + a tiny noise tick. 30 ms.
  uiTap: S(
    0.03,
    T({ w: 'triangle', d: 0.02, f: 900, to: 650, g: 0.16 }),
    Z({ d: 0.01, g: 0.08, f: 3000, q: 2 })
  ),
  // Empty BOOST (a tap with no charges): a dull, low thunk, a muted triangle 180 -> 120 Hz (40 ms) under a soft
  // low-passed noise tick. Quiet and flat, so a mashing player hears "nothing left" without a scold. 50 ms.
  boostEmpty: S(
    0.05,
    T({ w: 'triangle', d: 0.04, f: 180, to: 120, g: 0.22, lp: 900 }),
    Z({ d: 0.012, g: 0.07, f: 700, q: 1.5 })
  ),
  // Warning: B5 then E5 (100 ms and 120 ms, 60 ms apart), pulse + triangle. 290 ms.
  lastThrow: S(
    0.29,
    D({ d: 0.1, f: N(83), hold: true }, 0.11, 0.15),
    D({ at: 0.16, d: 0.12, f: N(76), hold: true }, 0.11, 0.15)
  ),
};

const LOOPS: Record<LoopName, LoopDef> = {
  // Riser: pulse + triangle an octave below; pitch steps by semitone G3 .. G5 with power; level and vibrato (5 -> 30 cents) grow.
  hammerRise: (k) => {
    const a = osc(k, 'pulse');
    const b = osc(k, 'triangle');
    const g = amp(k, 0);
    a.connect(g);
    b.connect(amp(k, 1.6)).connect(g);
    g.connect(k.out);
    const v = lfo(k, 9, 5, a.detune, b.detune);
    return (o, at) => {
      const m = 55 + Math.round(o.power * 24);
      a.frequency.setValueAtTime(hz(N(m) * k.p), at);
      b.frequency.setValueAtTime(hz(N(m - 12) * k.p), at);
      g.gain.setTargetAtTime(0.06 + 0.06 * o.power, at, 0.03);
      v.g.gain.setTargetAtTime(5 + 25 * o.power, at, 0.05);
    };
  },
  // Falling whistle: triangle starts at 1.7 kHz and falls toward 1500 - 700*speed Hz; bandpass wind noise opens with speed.
  diveStart: (k) => {
    const w = osc(k, 'triangle', 1700 * k.p);
    const wg = amp(k, 0);
    w.connect(wg).connect(k.out);
    lfo(k, 6, 20, w.detune);
    const f = filt(k, 'bandpass', 800, 1);
    const ng = amp(k, 0);
    noiseSrc(k).connect(f).connect(ng).connect(k.out);
    return (o, at) => {
      w.frequency.setTargetAtTime(hz((1500 - 700 * o.speed) * k.p), at, 0.25);
      wg.gain.setTargetAtTime(0.06 + 0.06 * o.speed, at, 0.05);
      f.frequency.setTargetAtTime(600 + 1400 * o.speed, at, 0.08);
      ng.gain.setTargetAtTime(0.06 + 0.16 * o.speed, at, 0.05);
    };
  },
  // Engine: two detuned saws 100 -> 280 Hz with speed through a resonant lowpass, 22 Hz tremolo buzz, faint hiss.
  rocketRide: (k) => {
    const a = osc(k, 'sawtooth', 80 * k.p);
    const b = osc(k, 'sawtooth', 80 * k.p);
    b.detune.value = 14;
    const lp = filt(k, 'lowpass', 900, 4);
    const trem = amp(k, 0.55);
    a.connect(lp);
    b.connect(lp);
    lp.connect(trem).connect(amp(k, 0.13)).connect(k.out);
    lfo(k, 22, 0.45, trem.gain);
    noiseSrc(k)
      .connect(filt(k, 'bandpass', 1800, 1))
      .connect(amp(k, 0.05))
      .connect(k.out);
    return (o, at) => {
      const f = hz((100 + 180 * o.speed) * k.p);
      a.frequency.setTargetAtTime(f, at, 0.3);
      b.frequency.setTargetAtTime(f, at, 0.3);
      lp.frequency.setTargetAtTime(700 + 1300 * o.speed, at, 0.2);
    };
  },
  // Bed: pulse C4 + G4 and triangle C3 through a lowpass, gain pumped 0..1 by a 7.5 Hz triangle. Speed opens the filter.
  feverLoop: (k) => {
    const lp = filt(k, 'lowpass', 1400, 0.7);
    osc(k, 'pulse', N(60) * k.p).connect(lp);
    osc(k, 'pulse', N(67) * k.p).connect(lp);
    osc(k, 'triangle', N(48) * k.p)
      .connect(amp(k, 2))
      .connect(lp);
    const pump = amp(k, 0.5);
    lfo(k, 7.5, 0.5, pump.gain);
    lp.connect(pump).connect(amp(k, 0.06)).connect(k.out);
    return (o, at) =>
      lp.frequency.setTargetAtTime(1000 + 1400 * o.speed, at, 0.1);
  },
  // Scrape: bandpass noise at 300 + 1500*speed Hz with a grit tremolo (15 -> 40 Hz); level 0.03 -> 0.23 with speed.
  slideLoop: (k) => {
    const f = filt(k, 'bandpass', 800, 1.2);
    const grit = amp(k, 0.6);
    const g = amp(k, 0);
    noiseSrc(k).connect(f).connect(grit).connect(g).connect(k.out);
    const t = lfo(k, 20, 0.4, grit.gain);
    return (o, at) => {
      f.frequency.setTargetAtTime(300 + 1200 * o.speed, at, 0.06);
      g.gain.setTargetAtTime(0.03 + 0.2 * o.speed, at, 0.05);
      t.o.frequency.setTargetAtTime(15 + 25 * o.speed, at, 0.1);
    };
  },
};

/** The fun noises (funSfx.ts), built on the same blocks. */
const FUN = funShots({ tone, noise, filt, env, hz, N });
const shotOf = (n: ShotName | FunShotName): Shot => (n in FUN ? FUN[n as FunShotName] : SHOTS[n as ShotName]);

export const LOOP_NAMES = Object.keys(LOOPS) as LoopName[];
export const SFX_NAMES: readonly SfxName[] = [
  ...(Object.keys(SHOTS) as ShotName[]),
  ...FUN_SHOT_NAMES,
  ...LOOP_NAMES,
];
export const isLoop = (n: SfxName): n is LoopName => n in LOOPS;

/** Minimum time between two starts of the same sound, in seconds; default 30 ms. */
const GAP: Partial<Record<SfxName, number>> = {
  crankTick: 0.025,
  countTick: 0.02,
  star: 0.03,
  glideStar: 0.03,
  boom: 0.03,
  gapTick: 0.05,
  uiTap: 0.05,
  boostEmpty: 0.25,
  armGlint: 0.15,
  fullPower: 0.4,
  kickHint: 0.5,
  boostFull: 0.15,
  tapCall: 0.3,
  rivalLead: 0.5,
  newBest: 0.5,
  crown: 0.5,
  transcend: 0.5,
  beyond: 0.5,
  mythic: 0.5,
  legend: 0.5,
  aww: 0.5,
  verdictPerfect: 0.3,
  verdictGreat: 0.3,
  verdictGood: 0.3,
  verdictLow: 0.3,
};

// ---------------------------------------------------------------- engine

function defaultStorage(): FlagStore | null {
  try {
    return (globalThis as { localStorage?: FlagStore }).localStorage ?? null;
  } catch {
    return null;
  }
}

function makeContext(): AudioContext | null {
  const g = globalThis as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const C = g.AudioContext ?? g.webkitAudioContext;
  if (!C) return null;
  try {
    return new C({ latencyHint: 'interactive' });
  } catch {
    try {
      return new C();
    } catch {
      return null;
    }
  }
}

/** Soft clipper curve: linear to 0.6, then a tanh knee that never passes 0.89. */
function clipCurve(): Float32Array<ArrayBuffer> {
  const c = new Float32Array(1025);
  for (let i = 0; i < c.length; i++) {
    const x = i / 512 - 1;
    const ax = Math.abs(x);
    c[i] =
      Math.sign(x) *
      (ax < 0.6 ? ax : 0.6 + 0.35 * Math.tanh((ax - 0.6) / 0.35));
  }
  return c;
}

/** 25% duty pulse, the thin handheld square. */
function pulseWave(ctx: BaseAudioContext): PeriodicWave | null {
  const re = new Float32Array(32);
  const im = new Float32Array(32);
  for (let i = 1; i < 32; i++) {
    re[i] = Math.sin(2 * Math.PI * i * 0.25) / (Math.PI * i);
    im[i] = (1 - Math.cos(2 * Math.PI * i * 0.25)) / (Math.PI * i);
  }
  try {
    return ctx.createPeriodicWave(re, im);
  } catch {
    return null;
  }
}

/** A running loop, with scheduled set and stop for one-shot previews. */
interface LiveLoop extends SfxLoop {
  setAt(o: SfxOpts, t: number): void;
  stopAt(t: number): void;
  t: number;
}
const NOOP_LOOP: SfxLoop = { set: () => {}, stop: () => {} };

export function createSfx(options: SfxOptions = {}): Sfx {
  const storage =
    options.storage !== undefined ? options.storage : defaultStorage();
  const throttle = options.throttle ?? true;
  let enabled = options.enabled ?? readFlag();
  let volume = 0.8;
  let ctx: BaseAudioContext | null = null;
  let live: AudioContext | null = null;
  let bus: GainNode | null = null;
  /** Every voice but the blasts goes through this gain, which dips under a blast (a 150 ms sidechain duck). */
  let duck: GainNode | null = null;
  let vol: GainNode | null = null;
  /** The music's input (music.ts): straight into the volume, so it follows mute and skips the limiter. */
  let musicIn: GainNode | null = null;
  /** The tension muffle on the world path: duck -> muffleLp -> muffleGain -> bus. */
  let muffleLp: BiquadFilterNode | null = null;
  let muffleGain: GainNode | null = null;
  let muffleNow = 0;
  let noiseBuf: AudioBuffer | null = null;
  let pulse: PeriodicWave | null = null;
  let seed = 1;
  const voices: { g: GainNode; end: number }[] = [];
  const last = new Map<SfxName, number>();
  const loops = new Set<LiveLoop>();

  function readFlag(): boolean {
    try {
      // On unless the player turned it off (player feedback, 2026-11-16).
      return storage?.getItem(STORAGE_KEY) !== '0';
    } catch {
      return false;
    }
  }

  function build(c: BaseAudioContext): void {
    bus = c.createGain();
    duck = c.createGain();
    muffleLp = c.createBiquadFilter();
    muffleLp.type = 'lowpass';
    muffleLp.frequency.value = 18000;
    muffleLp.Q.value = 0.5;
    muffleGain = c.createGain();
    duck.connect(muffleLp).connect(muffleGain).connect(bus);
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 60;
    hp.Q.value = 0.7;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7500;
    lp.Q.value = 0.5;
    vol = c.createGain();
    vol.gain.value = enabled ? volume : 0;
    bus.connect(hp).connect(lp);
    if (options.raw) lp.connect(vol);
    else {
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = THRESHOLD;
      comp.knee.value = 4;
      comp.ratio.value = 16;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      const clip = c.createWaveShaper();
      clip.curve = clipCurve();
      bus.gain.value = DRIVE;
      lp.connect(comp).connect(clip).connect(vol);
    }
    vol.connect(c.destination);
    musicIn = c.createGain();
    musicIn.connect(vol);
    // One second of white noise from a fixed LCG, shared by every noise voice.
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 22222;
    for (let i = 0; i < d.length; i++)
      d[i] = (s = (s * 1664525 + 1013904223) >>> 0) / 2147483648 - 1;
    pulse = pulseWave(c);
  }

  /** Start a voice: throttle, steal the oldest one-shot when full, make the gain and pan nodes. */
  function voice(name: SfxName, o: ResolvedOpts, track: boolean): Kit | null {
    if (!ctx || !bus || !noiseBuf || !enabled) return null;
    const now = ctx.currentTime;
    if (throttle) {
      const prev = last.get(name);
      if (prev !== undefined && now - prev < (GAP[name] ?? FUN_GAP[name as FunShotName] ?? 0.03)) return null;
      last.set(name, now);
    }
    for (let i = voices.length - 1; i >= 0; i--)
      if ((voices[i]?.end ?? 0) < now) voices.splice(i, 1);
    if (track && voices.length >= MAX_VOICES) {
      const old = voices.shift();
      old?.g.gain.cancelScheduledValues(now);
      old?.g.gain.setTargetAtTime(0, now, 0.008);
    }
    const g = ctx.createGain();
    g.gain.value = o.gain;
    // Blasts go straight to the bus and duck the rest for 150 ms, so a boom always reads in a busy second.
    const dest = DUCKERS.has(name) || DRY.has(name) || !duck ? bus : duck;
    if (DUCKERS.has(name) && duck) {
      duck.gain.cancelScheduledValues(now);
      duck.gain.setTargetAtTime(DUCK_LEVEL, now, 0.008);
      duck.gain.setTargetAtTime(1, now + DUCK_HOLD, 0.05);
    }
    if (o.pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      g.connect(p).connect(dest);
    } else g.connect(dest);
    let r = (seed = (seed * 48271) % 2147483647);
    const rnd = (): number => (r = (r * 16807) % 2147483647) / 2147483647;
    return {
      ctx,
      out: g,
      t: now + 0.005,
      p: 2 ** (o.pitch / 12),
      noise: noiseBuf,
      pulse,
      rnd,
      srcs: [],
    };
  }

  function startLoop(name: LoopName, opts: SfxOpts): LiveLoop | null {
    let cur = resolveOpts(opts);
    const k = voice(name, cur, false);
    if (!k) return null;
    const out = k.out;
    out.gain.setValueAtTime(0, k.t);
    out.gain.linearRampToValueAtTime(cur.gain, k.t + 0.03);
    const set = LOOPS[name](k);
    set(cur, k.t);
    let done = false;
    const stopAt = (at: number): void => {
      if (done) return;
      done = true;
      loops.delete(h);
      out.gain.cancelScheduledValues(at);
      out.gain.setTargetAtTime(0, at, 0.02);
      for (const s of k.srcs) s.stop(at + 0.15);
    };
    const h: LiveLoop = {
      set: (o) => {
        if (done || !ctx) return;
        cur = resolveOpts({ ...cur, ...o });
        set(cur, ctx.currentTime);
        out.gain.setTargetAtTime(cur.gain, ctx.currentTime, 0.03);
      },
      stop: () => stopAt(ctx?.currentTime ?? 0),
      setAt: (o, t) => set(resolveOpts({ ...cur, ...o }), t),
      stopAt,
      t: k.t,
    };
    loops.add(h);
    return h;
  }

  function unlock(): void {
    if (!ctx) {
      ctx = options.context ?? makeContext();
      if (!ctx) return;
      if (!options.context) live = ctx as AudioContext;
      build(ctx);
    }
    if (live && live.state !== 'running' && enabled) {
      live.resume().catch(() => {});
      // iOS: a silent one-sample buffer started inside the gesture opens the output.
      const b = live.createBufferSource();
      b.buffer = live.createBuffer(1, 1, live.sampleRate);
      b.connect(live.destination);
      b.start();
    }
  }

  return {
    unlock,
    setEnabled(on) {
      enabled = on;
      try {
        storage?.setItem(STORAGE_KEY, on ? '1' : '0');
      } catch {
        // Private mode or a full store: keep the flag in memory.
      }
      if (!on) for (const l of [...loops]) l.stop();
      if (ctx && vol)
        vol.gain.setTargetAtTime(on ? volume : 0, ctx.currentTime, 0.02);
      if (on) unlock();
    },
    isEnabled: () => enabled,
    setVolume(v) {
      volume = clamp(v, 0, 1, 0.8);
      if (ctx && vol && enabled)
        vol.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
    },
    play(name, opts) {
      const o = resolveOpts(opts);
      if (isLoop(name)) {
        // A loop played as a one-shot: a 0.8 s sweep of speed and power from 0 to 1.
        const h = startLoop(name, o);
        for (let i = 1; h && i <= 16; i++)
          h.setAt({ speed: i / 16, power: i / 16 }, h.t + i * 0.05);
        h?.stopAt(h.t + 0.9);
        return;
      }
      const k = voice(name, o, true);
      if (k) voices.push({ g: k.out, end: k.t + shotOf(name)(k, o) + 0.05 });
    },
    loop: (name, opts = {}) => startLoop(name, opts) ?? NOOP_LOOP,
    suspend() {
      if (live?.state === 'running') live.suspend().catch(() => {});
    },
    resume() {
      if (live && enabled && live.state !== 'running')
        live.resume().catch(() => {});
    },
    audio: () => (ctx && musicIn && duck ? { ctx, music: musicIn, fx: duck } : null),
    setMuffle(k) {
      const m = clamp(k, 0, 1, 0);
      if (!ctx || !muffleLp || !muffleGain || Math.abs(m - muffleNow) < 0.01) return;
      muffleNow = m;
      // 18 kHz (open) down to 1.2 kHz, on a log curve; the level down to 0.6.
      muffleLp.frequency.setTargetAtTime(18000 * (1200 / 18000) ** m, ctx.currentTime, 0.05);
      muffleGain.gain.setTargetAtTime(1 - 0.4 * m, ctx.currentTime, 0.05);
    },
  };
}
