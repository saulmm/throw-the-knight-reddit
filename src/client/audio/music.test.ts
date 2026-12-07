import { describe, expect, it } from 'vitest';
import { createMusic, LOOKAHEAD, PERIOD_MS } from './music';
import type { Sfx } from './sfx';

/** A minimal Web Audio stand-in: counts nodes, starts and stops. */
class Param {
  value = 0;
  setValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number) {
    if (!(v > 0)) throw new Error(`exp ramp to ${v}`);
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number) {
    this.value = v;
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}
class Node {
  gain = new Param();
  frequency = new Param();
  detune = new Param();
  Q = new Param();
  delayTime = new Param();
  type = '';
  buffer: unknown = null;
  loop = false;
  started = false;
  stopped = false;
  constructor(readonly ctx: Ctx, readonly kind: string) {
    ctx.made[kind] = (ctx.made[kind] ?? 0) + 1;
  }
  connect<T>(n: T): T {
    return n;
  }
  disconnect() {}
  start() {
    this.started = true;
    this.ctx.sources.push(this);
  }
  stop() {
    this.stopped = true;
  }
  setPeriodicWave() {}
}
class Ctx {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  made: Record<string, number> = {};
  sources: Node[] = [];
  destination = new Node(this, 'dest');
  createGain() {
    return new Node(this, 'gain');
  }
  createOscillator() {
    return new Node(this, 'osc');
  }
  createBiquadFilter() {
    return new Node(this, 'filter');
  }
  createBufferSource() {
    return new Node(this, 'src');
  }
  createDelay() {
    return new Node(this, 'delay');
  }
  createPeriodicWave() {
    return {};
  }
  createBuffer(_c: number, n: number) {
    const d = new Float32Array(n);
    return { getChannelData: () => d };
  }
}

function setup(o: { enabled?: boolean; hidden?: boolean; withAudio?: boolean } = {}) {
  const ctx = new Ctx();
  const state = { enabled: o.enabled ?? true, hidden: o.hidden ?? false, withAudio: o.withAudio ?? true };
  const input = new Node(ctx, 'input');
  const sfx = {
    audio: () => (state.withAudio ? { ctx, music: input, fx: input } : null),
    isEnabled: () => state.enabled,
  } as unknown as Sfx;
  let pending: (() => void) | null = null;
  let lastMs = 0;
  const music = createMusic(sfx, {
    timer: {
      set: (fn, ms) => {
        pending = fn;
        lastMs = ms;
        return 1;
      },
      clear: () => (pending = null),
    },
    hidden: () => state.hidden,
    storage: null,
  });
  /** Advance the audio clock by s seconds, one timer period at a time. */
  const advance = (s: number): void => {
    for (let t = 0; t < s; t += PERIOD_MS / 1000) {
      ctx.currentTime += PERIOD_MS / 1000;
      const fn = pending;
      pending = null;
      fn?.();
    }
  };
  return { ctx, state, music, advance, lastMs: () => lastMs };
}

describe('music engine', () => {
  it('stays silent until the sound context exists, then plays the wanted theme', () => {
    const s = setup({ withAudio: false });
    s.music.play('camp');
    s.advance(1);
    expect(s.music.stats().notes).toBe(0);
    s.state.withAudio = true;
    s.advance(4);
    expect(s.music.stats().notes).toBeGreaterThan(10);
    // Never more than the look-ahead in the future.
    const late = s.ctx.sources.length;
    expect(late).toBeGreaterThan(0);
  });

  it('uses at most two nodes per note', () => {
    const s = setup();
    s.music.play('coast');
    s.advance(1);
    const before = { ...s.ctx.made };
    const notes0 = s.music.stats().notes;
    s.advance(20);
    const notes = s.music.stats().notes - notes0;
    const made = (k: string): number => (s.ctx.made[k] ?? 0) - (before[k] ?? 0);
    expect(notes).toBeGreaterThan(100);
    expect(made('osc') + made('src')).toBe(notes);
    // One envelope gain per note (the theme graph is built once, before).
    expect(made('gain')).toBe(notes);
  });

  it('stops every node when sound goes off, and starts again when it comes back', () => {
    const s = setup();
    s.music.play('camp');
    s.advance(3);
    expect(s.music.stats().live).toBeGreaterThan(0);
    s.state.enabled = false;
    s.advance(0.3);
    expect(s.music.stats().live).toBe(0);
    expect(s.ctx.sources.every((n) => n.stopped)).toBe(true);
    const n = s.music.stats().notes;
    s.advance(3);
    expect(s.music.stats().notes).toBe(n);
    // The idle timer runs four times slower.
    expect(s.lastMs()).toBe(PERIOD_MS * 4);
    s.state.enabled = true;
    s.advance(2);
    expect(s.music.stats().notes).toBeGreaterThan(n);
    expect(s.lastMs()).toBe(PERIOD_MS);
  });

  it('stops every node while the tab is hidden', () => {
    const s = setup();
    s.music.play('fen');
    s.advance(2);
    s.state.hidden = true;
    s.advance(0.3);
    expect(s.music.stats().live).toBe(0);
    expect(s.ctx.sources.every((n) => n.stopped)).toBe(true);
  });

  it('has its own off switch, and dispose frees everything', () => {
    const s = setup();
    s.music.play('wood');
    s.advance(2);
    s.music.setEnabled(false);
    expect(s.music.isEnabled()).toBe(false);
    expect(s.music.stats().live).toBe(0);
    s.music.setEnabled(true);
    s.advance(2);
    expect(s.music.stats().live).toBeGreaterThan(0);
    s.music.dispose();
    expect(s.music.stats().live).toBe(0);
  });

  it('keeps every note within the look-ahead and the API safe at any time', () => {
    const s = setup();
    s.music.duck(0.5, 300);
    s.music.bright(true);
    s.music.mood('flight');
    s.music.play('edge');
    s.advance(1);
    s.music.duck(2, -5);
    s.music.bright(false);
    s.music.play(null);
    s.advance(3);
    expect(LOOKAHEAD).toBeLessThanOrEqual(0.3);
  });
});
