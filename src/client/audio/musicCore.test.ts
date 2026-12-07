import { describe, expect, it } from 'vitest';
import { BIOMES } from '../../shared/sim/zones';
import { BEAT, compile, Conductor, degree, leadPitch, nextBar, REST_PASS, XFADE_IN, XFADE_OUT, type Scheduled, type Theme } from './musicCore';
import { THEME_OF, THEMES, themeById } from './themes';

/** Run the conductor like music.ts does: a tick every 50 ms with 0.25 s of look-ahead. */
function run(c: Conductor, from: number, to: number, onTick?: (t: number) => void): { notes: Scheduled[]; cmds: ReturnType<Conductor['tick']>['cmds'] } {
  const notes: Scheduled[] = [];
  const cmds: ReturnType<Conductor['tick']>['cmds'] = [];
  for (let t = from; t < to; t += 0.05) {
    onTick?.(t);
    const out = c.tick(t, t + 0.25);
    notes.push(...out.notes);
    cmds.push(...out.cmds);
  }
  return { notes, cmds };
}

const tiny: Theme = {
  id: 'tiny',
  beats: 4,
  root: 72,
  scale: [0, 2, 4, 5, 7, 9, 11],
  chords: ['1', '5'],
  lead: ['1 . 3 . 5 - - .', '8 - - - 5 . 1 .'],
  bass: '1 . 5 .',
  harm: '. C . C',
  drums: 'k.h.s.h.',
  leadWave: 'pulse',
};

describe('music notation', () => {
  it('reads scale degrees, accidentals and octave marks', () => {
    const major = [0, 2, 4, 5, 7, 9, 11];
    expect(degree(major, 1)).toBe(0);
    expect(degree(major, 8)).toBe(12);
    expect(degree(major, 10)).toBe(16);
    expect(leadPitch(major, '5')).toBe(7);
    expect(leadPitch(major, '5,')).toBe(-5);
    expect(leadPitch(major, "3'")).toBe(16);
    expect(leadPitch(major, 'b3')).toBe(3);
    expect(leadPitch(major, '#4')).toBe(6);
    expect(leadPitch(major, '-')).toBeNull();
    expect(leadPitch(major, '.')).toBeNull();
  });

  it('holds a note over `-` and ends it on a rest', () => {
    const c = compile(tiny);
    const lead = c.notes.filter((n) => n.ch === 'lead');
    // Bar 1: C (8th), E (8th), G held for three 8ths; bar 2: C' held 4 8ths, G, C.
    expect(lead.map((n) => n.m)).toEqual([72, 76, 79, 84, 79, 72]);
    const step = (4 * BEAT) / 8;
    expect(lead[2]?.d).toBeCloseTo(3 * step * 0.92, 5);
    expect(lead[3]?.d).toBeCloseTo(4 * step * 0.92, 5);
  });

  it('builds the harm stab from the bar chord', () => {
    const c = compile(tiny);
    const bar2 = c.notes.filter((n) => n.ch === 'harm' && n.t >= c.barSec);
    // V of C: G B D, one octave under the lead root.
    expect([...new Set(bar2.map((n) => n.m))].sort((a, b) => a - b)).toEqual([67, 71, 74]);
  });
});

describe('themes', () => {
  it('has a theme for every biome, and every theme compiles to a clean loop', () => {
    for (const b of BIOMES) expect(themeById(THEME_OF[b.id]), b.id).not.toBeNull();
    for (const t of THEMES) {
      const c = compile(t);
      expect(c.bars, t.id).toBeGreaterThanOrEqual(8);
      expect(c.bars, t.id).toBeLessThanOrEqual(16);
      expect(t.lead.length, t.id).toBe(t.chords.length);
      expect(c.notes.length, t.id).toBeGreaterThan(0);
      for (let i = 1; i < c.notes.length; i++) expect((c.notes[i]?.t ?? 0) >= (c.notes[i - 1]?.t ?? 0)).toBe(true);
      for (const n of c.notes) {
        expect(n.t >= 0 && n.t < c.len, `${t.id} note at ${n.t}`).toBe(true);
        expect(n.d > 0, `${t.id} length`).toBe(true);
        if (n.ch === 'drum') continue;
        // Pitched notes stay between G2 and C8: nothing booms, nothing whistles.
        expect(n.m >= 43 && n.m <= 108, `${t.id} ${n.ch} ${n.m}`).toBe(true);
      }
      // Every bar of the lead has a token count that fits the bar's beats (whole steps per beat).
      for (const bar of t.lead) expect((bar.trim().split(/\s+/).length * 1000) % t.beats, `${t.id}: ${bar}`).toBe(0);
    }
  });

  it('shares one tempo: every bar is a whole number of the same beat', () => {
    for (const t of THEMES) expect(compile(t).barSec / BEAT).toBe(t.beats);
  });
});

describe('conductor', () => {
  const themes = (id: string) => (id === 'tiny' ? compile(tiny) : themeById(id));

  it('schedules every note exactly once, with no gaps, over many passes', () => {
    const c = new Conductor(themes);
    c.want('tiny');
    const passes = 7;
    const len = compile(tiny).len;
    const { notes } = run(c, 0, 0.05 + passes * len - 0.3);
    const keys = notes.map((n) => `${n.inst}/${n.ch}/${n.m}/${n.at.toFixed(5)}/${n.drum ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
    // Expected: every non-spark note per pass, leads missing on each rest pass.
    const one = compile(tiny).notes.filter((n) => n.ch !== 'spark');
    const perPass = one.length;
    const leads = one.filter((n) => n.ch === 'lead').length;
    const t0 = 0.05;
    const end = 0.05 + passes * len - 0.3 + 0.25;
    let want = 0;
    for (let p = 0; p < passes; p++)
      for (const n of one) {
        const at = t0 + p * len + n.t;
        if (at >= end) continue;
        if (n.ch === 'lead' && p % REST_PASS === REST_PASS - 1) continue;
        want++;
      }
    expect(notes.length).toBe(want);
    expect(perPass).toBeGreaterThan(leads);
    // Notes come in time order inside each tick, and never before the tick that asked for them.
    for (const n of notes) expect(n.at).toBeGreaterThanOrEqual(t0 - 1e-9);
  });

  it('switches zone on the next bar line with a cross-fade', () => {
    const c = new Conductor(themes);
    c.want('camp');
    const first = run(c, 0, 1.0);
    const camp = c.current;
    expect(camp?.c.id).toBe('camp');
    const later = run(c, 1.0, 12, (t) => {
      if (Math.abs(t - 1.0) < 1e-6) c.want('fields');
    });
    const switchCmds = later.cmds;
    const start = switchCmds.find((x) => x.kind === 'start');
    expect(start?.kind === 'start' && start.theme).toBe('fields');
    const at = start?.kind === 'start' ? start.at : NaN;
    // On camp's bar line: t0 + n * bar, the first one after 1.0 + 0.1.
    const bar = compile(THEMES[0] as Theme).barSec;
    expect(at).toBeCloseTo(nextBar({ t0: camp?.t0 ?? 0, c: compile(THEMES[0] as Theme) }, 1.1), 6);
    expect(((at - (camp?.t0 ?? 0)) / bar) % 1).toBeCloseTo(0, 6);
    const fadeOut = switchCmds.find((x) => x.kind === 'fade' && x.to === 0);
    const fadeIn = switchCmds.find((x) => x.kind === 'fade' && x.to === 1);
    expect(fadeOut).toMatchObject({ at, dur: XFADE_OUT, inst: camp?.key });
    expect(fadeIn).toMatchObject({ at, dur: XFADE_IN });
    // Camp's notes stop when its fade is over; the fields notes start on the line.
    const all = [...first.notes, ...later.notes];
    const campLate = all.filter((n) => n.inst === camp?.key && n.at >= at + XFADE_OUT);
    expect(campLate.length).toBe(0);
    const fields = all.filter((n) => n.inst !== camp?.key);
    expect(Math.min(...fields.map((n) => n.at))).toBeGreaterThanOrEqual(at - 1e-9);
    // The faded camp instance is freed after its fade.
    expect(switchCmds.some((x) => x.kind === 'kill' && x.inst === camp?.key)).toBe(true);
  });

  it('keeps two themes at most when zones fly past, and ends on the last one wanted', () => {
    const c = new Conductor(themes);
    c.want('camp');
    const ids = ['fields', 'village', 'wood', 'fen', 'moor', 'coast'];
    let maxLive = 0;
    run(c, 0, 20, (t) => {
      const i = Math.floor(t / 0.7);
      if (i < ids.length) c.want(ids[i] ?? null);
      maxLive = Math.max(maxLive, (c.current ? 1 : 0) + c.fading.length);
    });
    expect(maxLive).toBeLessThanOrEqual(2);
    expect(c.current?.c.id).toBe('coast');
  });

  it('does not switch when the wanted theme comes back before the bar line', () => {
    const c = new Conductor(themes);
    c.want('camp');
    run(c, 0, 0.5);
    const key = c.current?.key;
    c.want('fields');
    c.tick(0.5, 0.52); // the horizon does not reach the bar line yet
    c.want('camp');
    const { cmds } = run(c, 0.55, 6);
    expect(cmds.filter((x) => x.kind === 'start').length).toBe(0);
    expect(c.current?.key).toBe(key);
  });

  it('drops late notes after a stall instead of bunching them up', () => {
    const c = new Conductor(themes);
    c.want('tiny');
    c.tick(0, 0.25);
    const out = c.tick(10, 10.25);
    for (const n of out.notes) expect(n.at).toBeGreaterThanOrEqual(10 - 0.02);
  });

  it('adds the spark layer only while it is on', () => {
    const c = new Conductor(themes);
    c.want('tiny');
    const off = run(c, 0, 2).notes;
    expect(off.some((n) => n.ch === 'spark')).toBe(false);
    c.spark = true;
    const on = run(c, 2, 4).notes;
    expect(on.filter((n) => n.ch === 'spark').length).toBeGreaterThan(10);
  });

  it('stops everything at once and starts fresh after', () => {
    const c = new Conductor(themes);
    c.want('camp');
    run(c, 0, 3);
    const cmds = c.stop();
    expect(cmds.every((x) => x.kind === 'kill')).toBe(true);
    expect(c.current).toBeNull();
    const again = c.tick(5, 5.25);
    expect(again.cmds.some((x) => x.kind === 'start')).toBe(true);
    expect(c.current?.c.id).toBe('camp');
  });

  it('fades out on silence', () => {
    const c = new Conductor(themes);
    c.want('camp');
    run(c, 0, 1);
    c.want(null);
    const out = c.tick(1, 1.25);
    expect(out.cmds.some((x) => x.kind === 'fade' && x.to === 0)).toBe(true);
    expect(c.current).toBeNull();
    const { notes } = run(c, 1.05, 5);
    expect(notes.every((n) => n.at < 1 + XFADE_OUT)).toBe(true);
  });
});
