/**
 * Zone music: a look-ahead scheduler on the audio clock that renders the Conductor's notes (musicCore.ts)
 * with Web Audio. No files, no AudioWorklet. One timer (every 50 ms, 0.25 s ahead) schedules the notes;
 * each note is two nodes (an oscillator or a noise read, and its envelope gain) on shared channel buses.
 *
 * Path: note -> channel gain -> theme gain (the cross-fade) -> mood level -> duck -> lowpass 6 kHz ->
 * Sfx music input -> the sound volume. So the music follows mute, sits under the limiter-driven effects,
 * and is never compressed by a blast. Level: about -20 dB under a boom's peak (docs/sound.md).
 *
 * The music stops every node while sound is off, while the tab is hidden, and while the context is not
 * running; it starts again with a short fade on the wanted theme.
 */
import type { Sfx } from './sfx';
import { BEAT, Conductor, type Channel, type Cmd, type Compiled, type Drum, type LeadWave, type Scheduled } from './musicCore';
import { themeById } from './themes';

/** Seconds of notes scheduled ahead of the audio clock, and the timer period in ms. */
export const LOOKAHEAD = 0.25;
export const PERIOD_MS = 50;
/** Master music level into the Sfx music input (measured in docs/sound.md). */
export const MUSIC_LEVEL = 0.1;
/** Mood levels: the aim screen and the rest are soft, flight is full. */
export const MOOD_LEVEL = { aim: 0.6, flight: 1, rest: 0.55 } as const;
export type Mood = keyof typeof MOOD_LEVEL;

/** Per channel level and the default mix. */
const MIX: Record<Channel, number> = { lead: 0.2, bass: 0.3, harm: 0.07, drum: 0.5, spark: 0.2 };
const STORAGE_KEY = 'moe:music';

export interface Music {
  /** The theme to play (a theme id, see themes.ts), or null for silence. The switch waits for the next bar. */
  play(id: string | null): void;
  /** How loud the music sits: soft on the aim screen and the rest, full in flight. */
  mood(m: Mood): void;
  /** Dip the music by `amount` (0..1) for `ms`, then back over about half a second (blasts, combo words, the end). */
  duck(amount: number, ms: number): void;
  /** The brighter layer on top (FRENZY, the dragon ride). */
  bright(on: boolean): void;
  /** Music on or off on its own (remembered under `moe:music`); sound off silences it too. */
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
  /** Stop the timer and free every node. */
  dispose(): void;
  /** For tests and the audition: run the scheduler once now. */
  pump(): void;
  /** Counters for the performance check: notes scheduled and the main-thread time spent, in ms. */
  stats(): { notes: number; ms: number; ticks: number; live: number };
}

export interface MusicOptions {
  /** setTimeout / clearTimeout stand-ins (tests). */
  timer?: { set(fn: () => void, ms: number): number; clear(id: number): void };
  /** Whether the page is hidden (tests). */
  hidden?: () => boolean;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** The compiled theme for an id (tests). */
  themes?: (id: string) => Compiled | null;
  /** A clock in place of ctx.currentTime (offline rendering, where the context clock stands still before rendering). */
  clock?: () => number;
}

/** One instance's nodes: its fade gain, channel gains, shared drum filters, and the optional echo and vibrato. */
interface Graph {
  out: GainNode;
  ch: Record<Channel, GainNode>;
  hat: BiquadFilterNode;
  snare: BiquadFilterNode;
  wave: LeadWave;
  vib: OscillatorNode | null;
  vibGain: GainNode | null;
  echo: DelayNode | null;
}

function waves(ctx: BaseAudioContext): Record<'pulse' | 'pulse12', PeriodicWave | null> {
  const make = (duty: number): PeriodicWave | null => {
    const re = new Float32Array(24);
    const im = new Float32Array(24);
    for (let i = 1; i < 24; i++) {
      re[i] = Math.sin(2 * Math.PI * i * duty) / (Math.PI * i);
      im[i] = (1 - Math.cos(2 * Math.PI * i * duty)) / (Math.PI * i);
    }
    try {
      return ctx.createPeriodicWave(re, im);
    } catch {
      return null;
    }
  };
  return { pulse: make(0.25), pulse12: make(0.125) };
}

const hzOf = (m: number): number => 440 * 2 ** ((m - 69) / 12);

export function createMusic(sfx: Sfx, options: MusicOptions = {}): Music {
  const timer = options.timer ?? {
    set: (fn: () => void, ms: number) => window.setTimeout(fn, ms),
    clear: (id: number) => window.clearTimeout(id),
  };
  const hidden = options.hidden ?? (() => typeof document !== 'undefined' && document.hidden);
  const storage = options.storage !== undefined ? options.storage : safeStorage();
  const conductor = new Conductor(options.themes ?? themeById);
  let on = readFlag();
  let mood: Mood = 'aim';
  let ctx: BaseAudioContext | null = null;
  let master: GainNode | null = null;
  let duckG: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let pw: Record<'pulse' | 'pulse12', PeriodicWave | null> = { pulse: null, pulse12: null };
  let running = false;
  let timerId = 0;
  let disposed = false;
  const graphs = new Map<number, Graph>();
  /** Started sources and their end, so a stop can cut them and the graph can be freed. */
  let live: { src: AudioScheduledSourceNode; end: number; inst: number }[] = [];
  const stat = { notes: 0, ms: 0, ticks: 0 };
  const nowT = (): number => options.clock?.() ?? ctx?.currentTime ?? 0;

  function readFlag(): boolean {
    try {
      return storage?.getItem(STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  }

  /** Build the shared path once the Sfx context exists. */
  function attach(): boolean {
    const a = sfx.audio();
    if (a === null) return false;
    if (ctx === a.ctx) return true;
    ctx = a.ctx;
    master = ctx.createGain();
    master.gain.value = 0;
    duckG = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6000;
    lp.Q.value = 0.5;
    master.connect(duckG).connect(lp).connect(a.music);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate / 2), ctx.sampleRate);
    const d = noise.getChannelData(0);
    let s = 777;
    for (let i = 0; i < d.length; i++) d[i] = (s = (s * 1664525 + 1013904223) >>> 0) / 2147483648 - 1;
    pw = waves(ctx);
    return true;
  }

  function graph(inst: number, theme: string, at: number): Graph | null {
    if (!ctx || !master) return null;
    const c = themeOf(theme);
    if (c === null) return null;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, at);
    const trim = ctx.createGain();
    trim.gain.value = c.theme.level ?? 1;
    out.connect(trim).connect(master);
    const ch = {} as Record<Channel, GainNode>;
    for (const k of Object.keys(MIX) as Channel[]) {
      const g = ctx.createGain();
      g.gain.value = MIX[k] * (c.theme.mix?.[k] ?? 1) * (k === 'spark' ? (conductor.spark ? 1 : 0) : 1);
      g.connect(out);
      ch[k] = g;
    }
    const hat = ctx.createBiquadFilter();
    hat.type = 'highpass';
    hat.frequency.value = 7000;
    hat.connect(ch.drum);
    const snare = ctx.createBiquadFilter();
    snare.type = 'bandpass';
    snare.frequency.value = 1900;
    snare.Q.value = 0.8;
    snare.connect(ch.drum);
    let echo: DelayNode | null = null;
    const fb = c.theme.echo ?? 0;
    if (fb > 0) {
      // A dotted-8th echo on the lead and the harm: one delay with feedback through a lowpass.
      echo = ctx.createDelay(1);
      echo.delayTime.value = BEAT * 0.75;
      const back = ctx.createGain();
      back.gain.value = fb;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 2400;
      ch.lead.connect(echo);
      ch.harm.connect(echo);
      echo.connect(tone).connect(back).connect(echo);
      const wet = ctx.createGain();
      wet.gain.value = 0.55;
      tone.connect(wet).connect(out);
    }
    let vib: OscillatorNode | null = null;
    let vibGain: GainNode | null = null;
    if (c.theme.leadWave === 'triangle' || c.theme.echo !== undefined) {
      // One vibrato for the whole lead channel: every lead oscillator's detune listens to it.
      vib = ctx.createOscillator();
      vib.frequency.value = 5.5;
      vibGain = ctx.createGain();
      vibGain.gain.value = 9;
      vib.connect(vibGain);
      vib.start(at);
    }
    const gr: Graph = { out, ch, hat, snare, wave: c.theme.leadWave, vib, vibGain, echo };
    graphs.set(inst, gr);
    return gr;
  }

  function themeOf(id: string): Compiled | null {
    return (options.themes ?? themeById)(id);
  }

  function setWave(o: OscillatorNode, w: LeadWave | 'triangle'): void {
    if ((w === 'pulse' || w === 'pulse12') && pw[w]) o.setPeriodicWave(pw[w]);
    else o.type = w === 'pulse' || w === 'pulse12' ? 'square' : w;
  }

  /** One note: two nodes. */
  function render(n: Scheduled): void {
    if (!ctx || !noise) return;
    const g = graphs.get(n.inst);
    if (g === undefined) return;
    const t = n.at;
    const env = ctx.createGain();
    const p = env.gain;
    let src: AudioScheduledSourceNode;
    let end: number;
    if (n.ch === 'drum') {
      const kind: Drum = n.drum ?? 'hat';
      if (kind === 'kick' || kind === 'tick') {
        const o = ctx.createOscillator();
        if (kind === 'kick') {
          o.type = 'triangle';
          o.frequency.setValueAtTime(170, t);
          o.frequency.exponentialRampToValueAtTime(60, t + 0.09);
          end = t + 0.12;
          p.setValueAtTime(0.9 * n.v, t);
        } else {
          o.type = 'square';
          o.frequency.setValueAtTime(1250, t);
          o.frequency.exponentialRampToValueAtTime(900, t + 0.025);
          end = t + 0.04;
          p.setValueAtTime(0.18 * n.v, t);
        }
        p.exponentialRampToValueAtTime(0.001, end);
        o.connect(env).connect(g.ch.drum);
        src = o;
      } else {
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        const len = kind === 'snare' ? 0.11 : kind === 'open' ? 0.16 : 0.035;
        const lvl = kind === 'snare' ? 0.5 : kind === 'open' ? 0.18 : 0.22;
        end = t + len;
        p.setValueAtTime(lvl * n.v, t);
        p.exponentialRampToValueAtTime(0.001, end);
        s.connect(env).connect(kind === 'snare' ? g.snare : g.hat);
        // Each hit reads the buffer from its own place, so two hats never sound the same.
        s.start(t, ((t * 7.31) % 1) * 0.4);
        s.stop(end + 0.02);
        live.push({ src: s, end: end + 0.02, inst: n.inst });
        stat.notes++;
        return;
      }
    } else {
      const o = ctx.createOscillator();
      const wave: LeadWave = n.ch === 'lead' ? g.wave : n.ch === 'bass' ? 'triangle' : n.ch === 'spark' ? 'pulse' : 'pulse12';
      setWave(o, wave);
      o.frequency.setValueAtTime(hzOf(n.m), t);
      const vg = n.ch === 'lead' ? g.vibGain : null;
      if (vg) {
        // The shared vibrato lets go of each note when it ends, so finished oscillators can be freed.
        vg.connect(o.detune);
        o.onended = () => vg.disconnect(o.detune);
      }
      const d = n.d;
      end = t + d + 0.06;
      const peak = n.v;
      if (n.ch === 'harm' && d > 0.6) {
        // A pad: slow swell, held, slow release.
        p.setValueAtTime(0, t);
        p.linearRampToValueAtTime(peak * 0.8, t + Math.min(0.35, d * 0.4));
        p.setValueAtTime(peak * 0.8, t + d - 0.05);
        p.linearRampToValueAtTime(0, t + d + 0.06);
      } else if (n.ch === 'spark' || (n.ch === 'harm' && d < 0.6)) {
        // A pluck: fast attack, quick decay.
        p.setValueAtTime(0, t);
        p.linearRampToValueAtTime(peak, t + 0.004);
        p.exponentialRampToValueAtTime(peak * 0.02, t + d + 0.05);
        p.linearRampToValueAtTime(0, t + d + 0.06);
      } else {
        // Lead and bass: attack, a small decay to the sustain, and a short release.
        p.setValueAtTime(0, t);
        p.linearRampToValueAtTime(peak, t + 0.006);
        p.setTargetAtTime(peak * 0.7, t + 0.01, 0.08);
        p.setValueAtTime(peak * 0.7, t + d);
        p.linearRampToValueAtTime(0, t + d + 0.05);
      }
      o.connect(env).connect(g.ch[n.ch]);
      src = o;
    }
    src.start(t);
    src.stop(end + 0.02);
    live.push({ src, end: end + 0.02, inst: n.inst });
    stat.notes++;
  }

  function free(inst: number): void {
    const g = graphs.get(inst);
    if (g === undefined) return;
    graphs.delete(inst);
    const now = nowT();
    for (const l of live) if (l.inst === inst) safeStop(l.src, now);
    live = live.filter((l) => l.inst !== inst);
    if (g.vib) safeStop(g.vib, now);
    try {
      g.out.disconnect();
      g.echo?.disconnect();
    } catch {
      // Already disconnected.
    }
  }

  function apply(cmd: Cmd): void {
    if (!ctx) return;
    if (cmd.kind === 'start') graph(cmd.inst, cmd.theme, cmd.at);
    else if (cmd.kind === 'kill') free(cmd.inst);
    else {
      const g = graphs.get(cmd.inst);
      if (g === undefined) return;
      const p = g.out.gain;
      p.cancelScheduledValues(cmd.at);
      p.setValueAtTime(cmd.from, cmd.at);
      p.linearRampToValueAtTime(cmd.to, cmd.at + cmd.dur);
    }
  }

  /** Everything off at once: every source stopped, every graph freed. */
  function halt(): void {
    for (const c of conductor.stop()) apply(c);
    const now = nowT();
    for (const l of live) safeStop(l.src, now);
    live = [];
    for (const k of [...graphs.keys()]) free(k);
    if (master && ctx) {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(0, now);
    }
    running = false;
  }

  function level(): number {
    return MUSIC_LEVEL * MOOD_LEVEL[mood];
  }

  function tick(): void {
    const t0 = performance.now();
    stat.ticks++;
    const ok = on && sfx.isEnabled() && !hidden() && attach() && ctx !== null && (options.clock !== undefined || ctx.state === 'running');
    if (!ok) {
      if (running) halt();
      stat.ms += performance.now() - t0;
      return;
    }
    if (!running && ctx && master) {
      running = true;
      master.gain.cancelScheduledValues(nowT());
      master.gain.setValueAtTime(level(), nowT());
    }
    const now = nowT();
    const out = conductor.tick(now, now + LOOKAHEAD);
    for (const c of out.cmds) apply(c);
    for (const n of out.notes) render(n);
    if (live.length > 0) live = live.filter((l) => l.end > now);
    stat.ms += performance.now() - t0;
  }

  function loop(): void {
    if (disposed) return;
    tick();
    // While nothing can play, the timer runs slower.
    timerId = timer.set(loop, running ? PERIOD_MS : PERIOD_MS * 4);
  }
  timerId = timer.set(loop, PERIOD_MS);

  return {
    play(id) {
      conductor.want(id);
    },
    mood(m) {
      if (m === mood) return;
      mood = m;
      if (ctx && master && running) master.gain.setTargetAtTime(level(), nowT(), 0.4);
    },
    duck(amount, ms) {
      if (!ctx || !duckG || !running) return;
      const a = Math.max(0, Math.min(1, amount));
      const now = nowT();
      const p = duckG.gain;
      p.cancelScheduledValues(now);
      p.setTargetAtTime(1 - a, now, 0.03);
      p.setTargetAtTime(1, now + Math.max(0, ms) / 1000, 0.18);
    },
    bright(b) {
      if (conductor.spark === b) return;
      conductor.spark = b;
      if (!ctx) return;
      for (const [, g] of graphs) g.ch.spark.gain.setTargetAtTime(b ? MIX.spark : 0, nowT(), b ? 0.15 : 0.3);
    },
    setEnabled(v) {
      on = v;
      try {
        storage?.setItem(STORAGE_KEY, v ? '1' : '0');
      } catch {
        // Private mode: keep it in memory.
      }
      if (!v && running) halt();
    },
    isEnabled: () => on,
    dispose() {
      disposed = true;
      timer.clear(timerId);
      halt();
    },
    pump: tick,
    stats: () => ({ ...stat, live: live.length }),
  };
}

function safeStop(s: AudioScheduledSourceNode, t: number): void {
  try {
    s.stop(t);
  } catch {
    // Not started or already stopped.
  }
}

function safeStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Render a theme offline (the measurement script): the scheduler runs over the whole span on a stand-in
 * clock, onto the given context, into `dest`. Returns the music handle (for stats).
 */
export function renderTheme(ctx: BaseAudioContext, dest: AudioNode, id: string, seconds: number, opts: { spark?: boolean; mood?: Mood } = {}): Music {
  let t = 0;
  const sfxLike = { audio: () => ({ ctx, music: dest, fx: dest }), isEnabled: () => true } as unknown as Sfx;
  const m = createMusic(sfxLike, { timer: { set: () => 0, clear: () => {} }, hidden: () => false, storage: null, clock: () => t });
  m.play(id);
  m.mood(opts.mood ?? 'flight');
  m.pump();
  if (opts.spark === true) m.bright(true);
  for (t = 0; t < seconds; t += PERIOD_MS / 1000) m.pump();
  return m;
}
