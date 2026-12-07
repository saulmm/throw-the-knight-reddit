/**
 * Zone music, the pure part: theme notation, the compiler, and the conductor that decides what plays when.
 * No Web Audio here (music.ts renders the notes), so the scheduling and the zone switching are unit-tested.
 *
 * Notation (themes.ts). One string per bar, tokens separated by spaces; a bar's token count sets its grid
 * (8 tokens in a 4/4 bar are 8ths, 16 are 16ths, 6 in a 3/4 bar are 8ths).
 * - lead: a scale degree (1..14, 8 is 1 an octave up), with an optional `b`/`#` and `'`/`,` octave marks;
 *   `-` holds the previous note (also over a bar line), `.` is a rest.
 * - bass: steps from the chord's root (1 or R the root, 3 the third, 5 the fifth, 8 the octave), `-`, `.`.
 * - harm: chord tones (1 root, 2 third, 3 fifth, 4 root an octave up), `C` the whole chord, `-`, `.`.
 * - drums: one character per step: k kick, s snare, h hat, o open hat, t woodblock, x kick + hat, y snare + hat.
 * - chords: one entry per bar, a scale degree; "4 5" splits the bar in halves.
 */

/** One beat in seconds: 112 bpm for every theme, so the bars of two themes line up in a cross-fade. */
export const BPM = 112;
export const BEAT = 60 / BPM;
/** Cross-fade: the old theme fades out over XFADE_OUT seconds from the bar line, the new one in over XFADE_IN. */
export const XFADE_OUT = 1.8;
export const XFADE_IN = 1.5;
/** The very first start fades in from silence over this time. */
export const FIRST_FADE = 1.2;
/** Every third pass of a theme the lead rests, so a loop breathes over minutes. */
export const REST_PASS = 3;
/** Highest bass note (MIDI); the bass folds into the octave below it. */
const BASS_TOP = 54;

export type Channel = 'lead' | 'bass' | 'harm' | 'drum' | 'spark';
export type Drum = 'kick' | 'snare' | 'hat' | 'open' | 'tick';
export type LeadWave = 'pulse' | 'pulse12' | 'square' | 'triangle';

export interface Theme {
  id: string;
  /** Beats per bar: 4, or 3 for a waltz. */
  beats: 3 | 4;
  /** MIDI note of the key's tonic in the lead's octave. Bass plays two octaves down, harm one. */
  root: number;
  /** Seven semitone offsets. */
  scale: readonly number[];
  chords: readonly string[];
  lead: readonly string[];
  bass: string;
  harm: string;
  drums: string;
  /** Drums for the last bar of the loop (a fill), optional. */
  fill?: string;
  leadWave: LeadWave;
  /** 0..0.33: delay of the off-beat steps, as a share of a step. */
  swing?: number;
  /** 0..0.5: echo feedback on the lead (music.ts), 0 for none. */
  echo?: number;
  /** A harm `C` is a held pad (slow attack) rather than a stab. */
  pad?: boolean;
  /** Channel levels, multiplied with the defaults. */
  mix?: Partial<Record<Channel, number>>;
  /** The theme's level trim (1 is the designed level), so every theme sits about as loud (docs/sound.md). */
  level?: number;
}

/** One note in theme time. `m` is a MIDI note, or for drums the drum kind. */
export interface Note {
  t: number;
  d: number;
  ch: Channel;
  m: number;
  drum?: Drum;
  v: number;
}

export interface Compiled {
  id: string;
  theme: Theme;
  barSec: number;
  bars: number;
  /** Loop length in seconds. */
  len: number;
  /** Every note of one pass, sorted by time, the spark layer included (ch 'spark'). */
  notes: readonly Note[];
}

const DRUMS: Record<string, Drum[]> = {
  k: ['kick'],
  s: ['snare'],
  h: ['hat'],
  o: ['open'],
  t: ['tick'],
  x: ['kick', 'hat'],
  y: ['snare', 'hat'],
};

/** Scale degree (1-based, any octave) to a semitone offset from the tonic. */
export function degree(scale: readonly number[], d: number): number {
  const i = d - 1;
  const n = scale.length;
  const oct = Math.floor(i / n);
  return (scale[((i % n) + n) % n] ?? 0) + 12 * oct;
}

/** A lead token to a semitone offset from the tonic, or null for a rest or hold. */
export function leadPitch(scale: readonly number[], tok: string): number | null {
  const m = /^([b#]?)(\d+)(['",]*)$/.exec(tok);
  if (m === null) return null;
  let p = degree(scale, Number(m[2]));
  if (m[1] === 'b') p -= 1;
  if (m[1] === '#') p += 1;
  for (const c of m[3] ?? '') p += c === ',' ? -12 : 12;
  return p;
}

/** The chord (scale degree) that sounds at a share `f` (0..1) of bar `bar`. */
function chordAt(theme: Theme, bar: number, f: number): number {
  const parts = (theme.chords[bar % theme.chords.length] ?? '1').trim().split(/\s+/);
  const i = Math.min(parts.length - 1, Math.floor(f * parts.length));
  return Number(parts[i]) || 1;
}

/** Semitone offsets of the triad on a scale degree: root, third, fifth (stacked in the scale). */
export function triad(scale: readonly number[], d: number): [number, number, number] {
  return [degree(scale, d), degree(scale, d + 2), degree(scale, d + 4)];
}

interface Tok {
  t: number;
  step: number;
  bar: number;
  f: number;
  tok: string;
}

/** Tokens of a track over all bars, with their start times; a single pattern repeats on every bar. */
function tokens(theme: Theme, bars: readonly string[] | string, count: number): Tok[] {
  const barSec = theme.beats * BEAT;
  const out: Tok[] = [];
  for (let b = 0; b < count; b++) {
    const src = typeof bars === 'string' ? bars : (bars[b] ?? '');
    const list = src.includes(' ') ? src.trim().split(/\s+/) : [...src.trim()];
    const n = list.length;
    if (n === 0) continue;
    const step = barSec / n;
    // Swing on 8ths (2 per beat) or 16ths (4 per beat): the odd steps come late.
    const perBeat = n / theme.beats;
    const sw = (theme.swing ?? 0) * (perBeat === 2 || perBeat === 4 ? 1 : 0);
    list.forEach((tok, i) => {
      const late = i % 2 === 1 ? sw * step : 0;
      out.push({ t: b * barSec + i * step + late, step, bar: b, f: i / n, tok });
    });
  }
  return out;
}

/** Pitched notes from tokens: a token starts a note, `-` extends the last one, anything else ends it. */
function pitched(toks: Tok[], ch: Channel, v: number, pitchOf: (t: Tok) => number[] | null, gate: number): Note[] {
  const out: Note[] = [];
  let open: Note[] = [];
  let openEnd = 0;
  const close = (): void => {
    for (const n of open) n.d = Math.max(0.03, (openEnd - n.t) * gate);
    open = [];
  };
  for (const tk of toks) {
    if (tk.tok === '-') {
      openEnd = tk.t + tk.step;
      continue;
    }
    close();
    const ps = tk.tok === '.' ? null : pitchOf(tk);
    if (ps === null) continue;
    // Downbeats a little louder.
    const acc = tk.f === 0 ? 1 : tk.f === 0.5 ? 0.9 : 0.8;
    open = ps.map((m) => ({ t: tk.t, d: 0, ch, m, v: v * acc }));
    openEnd = tk.t + tk.step;
    out.push(...open);
  }
  close();
  return out;
}

const cache = new Map<string, Compiled>();

/** Compile a theme to one pass of notes. Pure; the result is cached by id. */
export function compile(theme: Theme): Compiled {
  const have = cache.get(theme.id);
  if (have !== undefined && have.theme === theme) return have;
  const bars = Math.max(theme.lead.length, theme.chords.length);
  const barSec = theme.beats * BEAT;
  const { scale, root } = theme;
  const notes: Note[] = [];

  notes.push(...pitched(tokens(theme, theme.lead, bars), 'lead', 1, (tk) => {
    const p = leadPitch(scale, tk.tok);
    return p === null ? null : [root + p];
  }, 0.92));

  notes.push(...pitched(tokens(theme, theme.bass, bars), 'bass', 1, (tk) => {
    const s = tk.tok === 'R' ? 1 : Number(tk.tok);
    if (!(s >= 1)) return null;
    const c = chordAt(theme, tk.bar, tk.f);
    let p = root - 24 + degree(scale, c + s - 1);
    // One octave band for every key, G2..F#3, so the bass reads on a phone speaker and never booms.
    while (p > BASS_TOP) p -= 12;
    while (p < BASS_TOP - 11) p += 12;
    return [p];
  }, 0.85));

  notes.push(...pitched(tokens(theme, theme.harm, bars), 'harm', 1, (tk) => {
    const c = chordAt(theme, tk.bar, tk.f);
    const tri = triad(scale, c).map((x) => root - 12 + x);
    if (tk.tok === 'C') return tri;
    const i = Number(tk.tok);
    if (i === 4) return [(tri[0] ?? root) + 12];
    const one = tri[i - 1];
    return one === undefined ? null : [one];
  }, theme.pad ? 1 : 0.6));

  for (const tk of tokens(theme, theme.drums, bars)) {
    if (tk.bar === bars - 1 && theme.fill !== undefined) continue;
    for (const drum of DRUMS[tk.tok] ?? []) notes.push({ t: tk.t, d: 0.05, ch: 'drum', m: 0, drum, v: tk.f === 0 ? 1 : 0.8 });
  }
  if (theme.fill !== undefined) {
    const fillToks = tokens(theme, theme.fill, 1);
    for (const tk of fillToks)
      for (const drum of DRUMS[tk.tok] ?? []) notes.push({ t: (bars - 1) * barSec + tk.t, d: 0.05, ch: 'drum', m: 0, drum, v: 0.85 });
  }

  // The spark layer (FRENZY, the dragon ride): chord tones an octave over the tonic, up and down, 16ths (12 per 3/4 bar).
  const perBar = theme.beats * 4;
  const shape = [0, 1, 2, 3, 2, 1];
  for (let b = 0; b < bars; b++) {
    for (let i = 0; i < perBar; i++) {
      const f = i / perBar;
      const c = chordAt(theme, b, f);
      const tri = triad(scale, c);
      const k = shape[i % shape.length] ?? 0;
      let m = root + 12 + (k === 3 ? (tri[0] ?? 0) + 12 : (tri[k] ?? 0));
      // Bright, never shrill: folded under D7.
      while (m > 98) m -= 12;
      notes.push({ t: b * barSec + (i * barSec) / perBar, d: (barSec / perBar) * 0.7, ch: 'spark', m, v: i % 4 === 0 ? 1 : 0.7 });
    }
  }

  notes.sort((a, b) => a.t - b.t || a.m - b.m);
  const c: Compiled = { id: theme.id, theme, barSec, bars, len: bars * barSec, notes };
  cache.set(theme.id, c);
  return c;
}

// ---------------------------------------------------------------- conductor

/** One playing theme: its compiled loop, its start on the audio clock, and its read position. */
export interface Instance {
  key: number;
  c: Compiled;
  t0: number;
  i: number;
  pass: number;
  /** For a fading instance: no notes from this time on. */
  end: number;
}

/** A note on the audio clock, routed to an instance. */
export interface Scheduled extends Note {
  at: number;
  inst: number;
}

/** Gain moves for the renderer: an instance's level ramps from `from` to `to` over `dur` from `at`; kill stops it now. */
export type Cmd =
  | { kind: 'start'; inst: number; theme: string; at: number }
  | { kind: 'fade'; inst: number; at: number; from: number; to: number; dur: number }
  | { kind: 'kill'; inst: number };

export interface Tick {
  notes: Scheduled[];
  cmds: Cmd[];
}

/** First bar line of an instance at or after t. */
export function nextBar(inst: Pick<Instance, 't0' | 'c'>, t: number): number {
  const n = Math.ceil((t - inst.t0) / inst.c.barSec - 1e-9);
  return inst.t0 + Math.max(0, n) * inst.c.barSec;
}

/**
 * Decides what plays: the wanted theme, a switch on the current theme's next bar line with a cross-fade,
 * and the notes of every live instance up to a horizon. Call tick(now, now + lookahead) often (music.ts:
 * every 50 ms with 0.25 s of look-ahead). Each note is returned once; late notes are dropped, not bunched.
 */
export class Conductor {
  current: Instance | null = null;
  fading: Instance[] = [];
  wanted: string | null = null;
  switchAt: number | null = null;
  spark = false;
  private keys = 0;
  /** Scheduled up to here (per instance the read position also moves on, so nothing plays twice). */
  horizon = 0;

  constructor(private readonly themes: (id: string) => Compiled | null) {}

  want(id: string | null): void {
    this.wanted = id;
  }

  /** Stop everything at once (mute, hidden tab): the renderer kills the instances. The wanted theme stays. */
  stop(): Cmd[] {
    const cmds: Cmd[] = [];
    for (const f of [...this.fading, ...(this.current ? [this.current] : [])]) cmds.push({ kind: 'kill', inst: f.key });
    this.current = null;
    this.fading = [];
    this.switchAt = null;
    return cmds;
  }

  private make(id: string, t0: number): Instance | null {
    const c = this.themes(id);
    if (c === null) return null;
    return { key: ++this.keys, c, t0, i: 0, pass: 0, end: Infinity };
  }

  tick(now: number, until: number): Tick {
    const notes: Scheduled[] = [];
    const cmds: Cmd[] = [];
    // Nothing playing: start the wanted theme right away, faded in from silence.
    if (this.current === null && this.wanted !== null) {
      const inst = this.make(this.wanted, now + 0.05);
      if (inst !== null) {
        this.current = inst;
        cmds.push({ kind: 'start', inst: inst.key, theme: inst.c.id, at: inst.t0 });
        cmds.push({ kind: 'fade', inst: inst.key, at: inst.t0, from: 0, to: 1, dur: FIRST_FADE });
      }
    }
    const cur = this.current;
    if (cur !== null) {
      if (this.wanted === null) {
        // Silence wanted: fade the current theme out from now.
        cmds.push({ kind: 'fade', inst: cur.key, at: now, from: 1, to: 0, dur: XFADE_OUT });
        cur.end = now + XFADE_OUT;
        this.retire(cur, cmds);
        this.current = null;
        this.switchAt = null;
      } else if (this.wanted === cur.c.id) this.switchAt = null;
      else if (this.switchAt === null) this.switchAt = nextBar(cur, now + 0.1);
    }
    // The switch, once its bar line is inside the horizon: the old theme fades out, the new one starts on the line.
    if (this.current !== null && this.switchAt !== null && this.wanted !== null && this.switchAt < until) {
      const at = this.switchAt;
      const old = this.current;
      const inst = this.make(this.wanted, at);
      this.switchAt = null;
      if (inst !== null) {
        cmds.push({ kind: 'fade', inst: old.key, at, from: 1, to: 0, dur: XFADE_OUT });
        old.end = at + XFADE_OUT;
        this.retire(old, cmds);
        this.current = inst;
        cmds.push({ kind: 'start', inst: inst.key, theme: inst.c.id, at });
        cmds.push({ kind: 'fade', inst: inst.key, at, from: 0, to: 1, dur: XFADE_IN });
      }
    }
    for (const f of this.fading) this.collect(f, now, Math.min(until, f.end), notes);
    if (this.current !== null) this.collect(this.current, now, until, notes);
    // Fades that are over: the renderer frees their nodes.
    this.fading = this.fading.filter((f) => {
      if (f.end > now) return true;
      cmds.push({ kind: 'kill', inst: f.key });
      return false;
    });
    this.horizon = until;
    notes.sort((a, b) => a.at - b.at);
    return { notes, cmds };
  }

  /** Keep one fading instance at most: an older one is cut (a fast zone run never stacks three themes). */
  private retire(inst: Instance, cmds: Cmd[]): void {
    for (const f of this.fading) cmds.push({ kind: 'kill', inst: f.key });
    this.fading = [inst];
  }

  private collect(inst: Instance, now: number, until: number, out: Scheduled[]): void {
    const { notes, len } = inst.c;
    if (notes.length === 0) return;
    for (let guard = 0; guard < 4096; guard++) {
      const n = notes[inst.i];
      if (n === undefined) break;
      const at = inst.t0 + inst.pass * len + n.t;
      if (at >= until) break;
      inst.i++;
      if (inst.i >= notes.length) {
        inst.i = 0;
        inst.pass++;
      }
      // Late (after a stall): skip, never bunch up.
      if (at < now - 0.02) continue;
      if (n.ch === 'spark' && !this.spark) continue;
      const pass = Math.floor((at - inst.t0) / len);
      if (n.ch === 'lead' && pass % REST_PASS === REST_PASS - 1) continue;
      out.push({ ...n, at, inst: inst.key });
    }
  }
}
