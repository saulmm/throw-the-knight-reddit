import { describe, expect, it, vi } from 'vitest';
import { generateField } from '../../shared/sim/field';
import { verifyThrow } from '../../shared/sim/verify';
import { simulate } from '../../shared/sim/sim';
import { ThrowRunner } from './runner';

const DAY = '2026-11-14';

describe('ThrowRunner ground hop', () => {
  it('books a push while he slides with charges, records it, and the record verifies', () => {
    const field = generateField(DAY);
    const r = new ThrowRunner({ day: DAY, flier: 'balanced', power: 300, angle: 300, inputs: [] }, field);
    let hopped = false;
    for (let i = 0; i < 4000 && !r.done; i++) {
      r.advance(1 / 120);
      const s = r.state;
      if (!hopped && s.grounded && !s.atRest && s.charges > 0 && Math.abs(s.vx) > 1) {
        expect(r.request('flap')).toBe(true);
        hopped = true;
      }
    }
    expect(hopped).toBe(true);
    const rec = r.finalRecord;
    expect(rec.inputs.some((i) => i.kind === 'flap')).toBe(true);
    expect(verifyThrow([rec], field).ok).toBe(true);
  });
});

describe('ThrowRunner forecast', () => {
  // The look-ahead's slices end on the clock (FORECAST_SLICE_MS), so under a loaded test run the slices, the pumps
  // and with them the ticks of the test's pushes changed between runs; the result never did (checked under six clock
  // patterns). A fake clock makes the path the same in every run; a long timeout covers a loaded machine.
  it('looks ahead from the live state to the same result as replaying the record, after each push', { timeout: 120_000 }, () => {
    let t = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));
    for (const day of ['2026-11-14', '2026-11-18', '2026-11-20']) {
      const field = generateField(day);
      const r = new ThrowRunner({ day, flier: 'knight', power: 960, angle: 420, inputs: [] }, field);
      let checks = 0;
      for (let i = 0; i < 12000 && !r.done; i++) {
        r.advance(1 / 120);
        const s = r.state;
        if (i % 150 === 75 && s.charges > 0 && !s.atRest) r.request('flap');
        if (i % 150 === 100 && !s.atRest) {
          // The look-ahead runs a slice per frame (perf3) while the live throw goes on; once done it is the replay.
          const first = r.forecast();
          expect(first.events.every((e, k) => k === 0 || first.events[k - 1]!.tick <= e.tick)).toBe(true);
          while (!r.forecastDone()) {
            if (!r.state.atRest) {
              r.advance(1 / 120);
              i++;
            }
            r.pumpForecast();
          }
          const ahead = r.forecast();
          const replay = simulate(r.finalRecord, field);
          expect(ahead.distance, `${day} tick ${s.tick}`).toBe(replay.distance);
          expect(ahead.ticks).toBe(replay.ticks);
          expect(ahead.maxHeight).toBe(replay.maxHeight);
          expect(JSON.stringify(ahead.events)).toBe(JSON.stringify(replay.events));
          checks++;
        }
      }
      expect(checks, day).toBeGreaterThan(3);
    }
    clock.mockRestore();
  });

  it('gives the replay result whatever the clock does (slices of any size, pumps skipped or not)', { timeout: 120_000 }, () => {
    for (const tick of [0, 0.05, 0.5, 3, 100]) {
      let t = 0;
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += tick));
      const day = '2026-11-20';
      const field = generateField(day);
      const r = new ThrowRunner({ day, flier: 'knight', power: 960, angle: 420, inputs: [] }, field);
      for (let i = 0; i < 12000 && !r.done; i++) {
        r.advance(1 / 120);
        if (i % 150 === 75 && r.state.charges > 0 && !r.state.atRest) r.request('flap');
        if (i % 150 === 100 && !r.state.atRest) {
          r.forecast();
          for (let g = 0; !r.forecastDone() && g < 200_000; g++) {
            if (!r.state.atRest) {
              r.advance(1 / 120);
              i++;
            }
            r.pumpForecast();
          }
          expect(r.forecast().distance, `clock step ${tick}`).toBe(simulate(r.finalRecord, field).distance);
        }
      }
      clock.mockRestore();
    }
  });
});

describe('ThrowRunner re-runs', () => {
  it('gives simulate() of the record without the inputs, in slices of any size', { timeout: 120_000 }, () => {
    const field = generateField(DAY);
    const r = new ThrowRunner({ day: DAY, flier: 'knight', power: 960, angle: 420, inputs: [] }, field);
    for (let i = 0; i < 12000 && !r.done; i++) {
      r.advance(1 / 120);
      if (i % 150 === 75 && r.state.charges > 0) r.request('flap');
    }
    const rec = r.finalRecord;
    const flaps = r.boostIndices();
    expect(flaps.length).toBeGreaterThan(1);
    const run = (x: ReturnType<ThrowRunner['untapped']>, ms: number): number => {
      let n = 0;
      let d = x.pump(ms);
      for (; d === null; d = x.pump(ms)) n++;
      if (ms === 0) expect(n).toBeGreaterThan(0);
      return d;
    };
    for (const ms of [0, 1e9]) {
      expect(run(r.untapped(), ms)).toBe(simulate({ ...rec, inputs: [] }, field).distance);
      for (const i of flaps.slice(0, 2)) expect(run(r.without(i), ms)).toBe(simulate({ ...rec, inputs: rec.inputs.filter((_, k) => k !== i) }, field).distance);
    }
  });
});

describe('ThrowRunner finishNow (watch mode Skip)', () => {
  it('stops where the scored record stops, from any point of the replay, and hands out no skipped events', { timeout: 120_000 }, () => {
    const field = generateField(DAY);
    // A record with real boosts: a live throw with a push each second.
    const live = new ThrowRunner({ day: DAY, flier: 'knight', power: 960, angle: 420, inputs: [] }, field);
    for (let i = 0; i < 40000 && !live.done; i++) {
      live.advance(1 / 120);
      if (i % 120 === 119) live.request('flap');
    }
    const rec = live.finalRecord;
    expect(rec.inputs.length).toBeGreaterThan(0);
    const scored = simulate(rec, field).distance;
    expect(live.distance()).toBe(scored);
    for (const played of [0, 1, 3.5, 9]) {
      const r = new ThrowRunner({ ...rec, inputs: [] }, field, [], rec.inputs);
      r.advance(played);
      r.finishNow();
      expect(r.done).toBe(true);
      expect(r.distance()).toBe(scored);
      expect(r.finalRecord.inputs).toEqual(rec.inputs);
      expect(r.advance(1)).toEqual([]);
      expect(r.position()).toEqual({ x: r.state.x, y: r.state.y });
    }
  });
});
