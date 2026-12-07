import { describe, expect, it } from 'vitest';
import {
  createSfx,
  LOOP_NAMES,
  resolveOpts,
  SFX_NAMES,
  STORAGE_KEY,
  type SfxName,
  type SfxOpts,
} from './sfx';

// Every name in the SfxName union. A missing or extra key here is a type error.
const ALL: Record<SfxName, true> = {
  clutch: true,
  bombSigh: true,
  crankTick: true,
  boostEmpty: true,
  frenzyStart: true,
  frenzyPush: true,
  transcend: true,
  beyond: true,
  mythic: true,
  legend: true,
  legendEcho: true,
  aww: true,
  angleLock: true,
  hammerRise: true,
  hammerHit: true,
  launch: true,
  verdictPerfect: true,
  verdictGreat: true,
  verdictGood: true,
  verdictLow: true,
  flap: true,
  diveStart: true,
  diveEnd: true,
  slam: true,
  boom: true,
  rocketRide: true,
  rocketGrab: true,
  rocketCough: true,
  comboBreak: true,
  rocketBurst: true,
  spring: true,
  golden: true,
  star: true,
  glideStar: true,
  starLine: true,
  chargeGain: true,
  comboWord: true,
  stamp: true,
  ticketIn: true,
  zap: true,
  squawk: true,
  skyWake: true,
  cloudPoof: true,
  heartbeat: true,
  phew: true,
  dragonWing: true,
  dragonBoard: true,
  dragonFire: true,
  dragonFlame: true,
  dragonRoar: true,
  lava: true,
  creatureNotice: true,
  creatureLeap: true,
  creatureCatch: true,
  goatBonk: true,
  cowMoo: true,
  roosterBoing: true,
  bearWhack: true,
  frogShlurp: true,
  frogFling: true,
  ponyNeigh: true,
  whaleSpout: true,
  wormPop: true,
  puffPoof: true,
  yetiBowl: true,
  golemPunt: true,
  salamanderBurp: true,
  ventBlow: true,
  moleSneeze: true,
  mirrorChime: true,
  turtleFlip: true,
  beetleSproing: true,
  pufferPuff: true,
  cogClank: true,
  pistonPunch: true,
  heroBalloons: true,
  heroGem: true,
  heroRocket: true,
  heroCannon: true,
  heroBell: true,
  heroDragon: true,
  heroGolden: true,
  heroMeteor: true,
  heroLava: true,
  heroStampede: true,
  heroGoose: true,
  heroStar: true,
  heroFirework: true,
  heroSpring: true,
  heroCrown: true,
  feverStart: true,
  feverLoop: true,
  feverEnd: true,
  bounce: true,
  skip: true,
  slideLoop: true,
  gapTick: true,
  almost: true,
  stop: true,
  flagKnock: true,
  hundred: true,
  zoneEnter: true,
  rideSting: true,
  fireworkPop: true,
  hayFlump: true,
  bellDing: true,
  bellDong: true,
  ballistaTwang: true,
  windmillWhoosh: true,
  jellyBoing: true,
  coconutBonk: true,
  spoonFlip: true,
  idolGust: true,
  catSwat: true,
  monkeyHoot: true,
  rideLead: true,
  newBest: true,
  resultIn: true,
  countTick: true,
  missionDone: true,
  crown: true,
  uiTap: true,
  lastThrow: true,
  // The fun noises (funSfx.ts).
  boing: true,
  oof: true,
  wheee: true,
  hup: true,
  fuse: true,
  chirp: true,
  ooh: true,
  whoosh: true,
  snicker: true,
  mumble: true,
  armGlint: true,
  fullPower: true,
  kickHint: true,
  boostFull: true,
  tapCall: true,
  rivalLead: true,
};

/** Records every value written to every AudioParam, and fails on values Web Audio would reject. */
const log: { name: string; v: number; t: number; kind: string }[] = [];

class FakeParam {
  value = 0;
  constructor(readonly name: string) {}
  private rec(kind: string, v: number, t: number): this {
    log.push({ name: this.name, v, t, kind });
    this.value = v;
    return this;
  }
  setValueAtTime(v: number, t: number) {
    return this.rec('set', v, t);
  }
  linearRampToValueAtTime(v: number, t: number) {
    return this.rec('lin', v, t);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    return this.rec('exp', v, t);
  }
  setTargetAtTime(v: number, t: number) {
    return this.rec('target', v, t);
  }
  cancelScheduledValues() {
    return this;
  }
}

class FakeNode {
  constructor(params: string[] = []) {
    for (const p of params)
      (this as unknown as Record<string, FakeParam>)[p] = new FakeParam(p);
  }
  connect<T>(n: T): T {
    return n;
  }
  start(t = 0, o = 0) {
    log.push({ name: 'start', v: o, t, kind: 'start' });
  }
  stop(t = 0) {
    log.push({ name: 'stop', v: 0, t, kind: 'stop' });
  }
  setPeriodicWave() {}
}

class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  destination = new FakeNode();
  createGain() {
    return new FakeNode(['gain']);
  }
  createOscillator() {
    return new FakeNode(['frequency', 'detune']);
  }
  createBiquadFilter() {
    return new FakeNode(['frequency', 'Q']);
  }
  createBufferSource() {
    return new FakeNode(['playbackRate']);
  }
  createStereoPanner() {
    return new FakeNode(['pan']);
  }
  createWaveShaper() {
    return new FakeNode();
  }
  createDynamicsCompressor() {
    return new FakeNode(['threshold', 'knee', 'ratio', 'attack', 'release']);
  }
  createPeriodicWave() {
    return {};
  }
  createBuffer(_c: number, n: number) {
    const d = new Float32Array(n);
    return { getChannelData: () => d };
  }
}

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

describe('sfx', () => {
  it('is a safe no-op without an AudioContext', () => {
    expect(() => createSfx().play('boom')).not.toThrow();
    const s = createSfx({ storage: null });
    expect(s.isEnabled()).toBe(true);
    s.unlock();
    s.setEnabled(true);
    s.setVolume(2);
    for (const n of SFX_NAMES) s.play(n, { size: 2, combo: 9 });
    const l = s.loop('slideLoop', { speed: 1 });
    l.set({ speed: 0 });
    l.stop();
    s.suspend();
    s.resume();
    s.setEnabled(false);
    expect(s.isEnabled()).toBe(false);
  });

  it('does nothing before unlock and while disabled', () => {
    log.length = 0;
    const ctx = new FakeContext();
    const s = createSfx({
      context: ctx as unknown as BaseAudioContext,
      storage: null,
      enabled: true,
    });
    s.play('boom');
    expect(log.length).toBe(0);
    s.unlock();
    s.setEnabled(false);
    log.length = 0;
    s.play('boom');
    s.loop('feverLoop').stop();
    expect(log.filter((e) => e.kind === 'start').length).toBe(0);
  });

  it('has a sound for every name in the union', () => {
    expect([...SFX_NAMES].sort()).toEqual(Object.keys(ALL).sort());
    expect(new Set(SFX_NAMES).size).toBe(SFX_NAMES.length);
    expect([...LOOP_NAMES].sort()).toEqual([
      'diveStart',
      'feverLoop',
      'hammerRise',
      'rocketRide',
      'slideLoop',
    ]);
  });

  it('clamps extreme opts', () => {
    const hi = resolveOpts({
      pitch: 1e9,
      gain: 99,
      pan: 7,
      size: 50,
      combo: 1e6,
      speed: Infinity,
      power: 3,
    });
    expect(hi).toEqual({
      pitch: 24,
      gain: 1.5,
      pan: 1,
      size: 2,
      combo: 64,
      speed: 1,
      power: 1,
    });
    const lo = resolveOpts({
      pitch: -1e9,
      gain: -1,
      pan: -7,
      size: -5,
      combo: -3,
      speed: -Infinity,
      power: -1,
    });
    expect(lo).toEqual({
      pitch: -24,
      gain: 0,
      pan: -1,
      size: 0,
      combo: 0,
      speed: 0,
      power: 0,
    });
    const nan = resolveOpts({
      pitch: NaN,
      gain: NaN,
      pan: NaN,
      size: NaN,
      combo: NaN,
      speed: NaN,
      power: NaN,
    });
    expect(nan).toEqual(resolveOpts());
  });

  it('keeps every scheduled value in range for extreme opts', () => {
    const extremes: SfxOpts[] = [
      {},
      {
        pitch: 1e9,
        gain: 1e9,
        pan: 1e9,
        size: 1e9,
        combo: 1e9,
        speed: 1e9,
        power: 1e9,
      },
      {
        pitch: -1e9,
        gain: -1e9,
        pan: -1e9,
        size: -1e9,
        combo: -1e9,
        speed: -1e9,
        power: -1e9,
      },
      {
        pitch: NaN,
        gain: NaN,
        pan: NaN,
        size: NaN,
        combo: NaN,
        speed: NaN,
        power: NaN,
      },
    ];
    const ctx = new FakeContext();
    const s = createSfx({
      context: ctx as unknown as BaseAudioContext,
      storage: null,
      enabled: true,
      throttle: false,
    });
    s.unlock();
    for (const o of extremes) {
      log.length = 0;
      for (const n of SFX_NAMES) s.play(n, o);
      for (const n of LOOP_NAMES) {
        const l = s.loop(n, o);
        l.set(o);
        l.stop();
      }
      expect(log.length).toBeGreaterThan(100);
      for (const e of log) {
        expect(Number.isFinite(e.v), `${e.name} ${e.kind} ${e.v}`).toBe(true);
        expect(Number.isFinite(e.t) && e.t >= 0, `${e.name} at ${e.t}`).toBe(
          true
        );
        if (e.kind === 'exp') expect(e.v).toBeGreaterThan(0);
        if (e.name === 'frequency' && e.kind !== 'target')
          expect(e.v).toBeGreaterThanOrEqual(40);
        if (e.name === 'frequency') expect(e.v).toBeLessThanOrEqual(12000);
        // Gain params also carry vibrato depth in cents (at most 120), so the bound here is loose.
        if (e.name === 'gain')
          expect(e.v >= 0 && e.v <= 120, `gain ${e.v}`).toBe(true);
        if (e.name === 'gain' && e.kind === 'exp')
          expect(e.v).toBeLessThanOrEqual(1.5);
        if (e.name === 'pan') expect(Math.abs(e.v)).toBeLessThanOrEqual(1);
      }
      // No sound runs longer than 1.6 s, except the loops, which stop when told.
      const stops = log.filter((x) => x.kind === 'stop').map((x) => x.t);
      expect(Math.max(...stops)).toBeLessThan(1.6);
    }
  });

  it('caps the voice count by stealing the oldest', () => {
    const ctx = new FakeContext();
    const s = createSfx({
      context: ctx as unknown as BaseAudioContext,
      storage: null,
      enabled: true,
      throttle: false,
    });
    s.unlock();
    log.length = 0;
    for (let i = 0; i < 40; i++) s.play('boom');
    // A stolen voice fades its gain to 0 with setTargetAtTime.
    expect(
      log.filter((e) => e.kind === 'target' && e.name === 'gain' && e.v === 0)
        .length
    ).toBe(20);
  });

  it('throttles fast retriggers of one sound', () => {
    const ctx = new FakeContext();
    const s = createSfx({
      context: ctx as unknown as BaseAudioContext,
      storage: null,
      enabled: true,
    });
    s.unlock();
    log.length = 0;
    s.play('uiTap');
    const one = log.length;
    s.play('uiTap');
    expect(log.length).toBe(one);
    ctx.currentTime = 0.2;
    s.play('uiTap');
    expect(log.length).toBe(one * 2);
  });

  it('remembers the enabled flag in storage', () => {
    const store = memoryStore();
    const a = createSfx({ storage: store });
    expect(a.isEnabled()).toBe(true); // on by default
    a.setEnabled(true);
    expect(store.getItem(STORAGE_KEY)).toBe('1');
    expect(createSfx({ storage: store }).isEnabled()).toBe(true);
    a.setEnabled(false);
    expect(store.getItem(STORAGE_KEY)).toBe('0');
    expect(createSfx({ storage: store }).isEnabled()).toBe(false);
  });

  it('survives a storage that throws', () => {
    const bad = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const s = createSfx({ storage: bad });
    expect(s.isEnabled()).toBe(false);
    s.setEnabled(true);
    expect(s.isEnabled()).toBe(true);
  });
});
