import { INPUT_MAX } from '../../shared/sim/tuning';
import { AIM } from '../tuning';

/** Position in a back-and-forth cycle: 0 to 1 and back to 0 over one period. */
function triangle(t: number, period: number): number {
  const p = (t / period) % 1;
  return p < 0.5 ? p * 2 : 2 - p * 2;
}

/** Power bar fill from 0 to 1 at `t` seconds after the bar started. */
export function powerAt(t: number): number {
  return Math.pow(triangle(t, AIM.powerPeriod), AIM.powerEase);
}

/**
 * Time the arm spends per unit of its travel at position v (0 lowest, 1
 * highest): it lingers over the good angles (AIM.sweepSlow) and eases into
 * each turn (AIM.sweepEase), and crosses the steep lobs and flat skims fast
 * (gameplay review 1: the gold band sits in the middle of the sweep, so the
 * middle must be the slow part).
 */
function sweepDensity(v: number): number {
  const s = AIM.sweepSlow;
  const e = AIM.sweepEase;
  const mid = (v - s.centre) / s.width;
  return 1 + s.weight * Math.exp(-mid * mid) + e.weight * (Math.exp(-((v / e.width) ** 2)) + Math.exp(-(((1 - v) / e.width) ** 2)));
}

/** The sweep's position over one pass, from 0 (start) to 1 (end) in time: a table of SWEEP_STEPS + 1 positions. */
const SWEEP_STEPS = 512;
const SWEEP: number[] = (() => {
  // The time to reach each position (the integral of the density), then inverted to a position at each time.
  const n = 4096;
  const times = [0];
  for (let i = 1; i <= n; i++) times.push((times[i - 1] ?? 0) + sweepDensity((i - 0.5) / n));
  const total = times[n] ?? 1;
  const out: number[] = [];
  let k = 0;
  for (let j = 0; j <= SWEEP_STEPS; j++) {
    const want = (j / SWEEP_STEPS) * total;
    while (k < n && (times[k + 1] ?? total) < want) k++;
    const t0 = times[k] ?? 0;
    const t1 = times[k + 1] ?? total;
    out.push((k + (t1 > t0 ? (want - t0) / (t1 - t0) : 0)) / n);
  }
  return out;
})();

/** Arm position from 0 (lowest) to 1 (highest) at `t` seconds after the sweep started. Slow over the good angles. */
export function angleAt(t: number): number {
  const u = triangle(t, AIM.anglePeriod) * SWEEP_STEPS;
  const i = Math.min(SWEEP_STEPS - 1, Math.floor(u));
  const a = SWEEP[i] ?? 0;
  return a + ((SWEEP[i + 1] ?? 1) - a) * (u - i);
}

/** The integer record input for a sweep position. */
export function toInput(v: number): number {
  return Math.round(Math.min(1, Math.max(0, v)) * INPUT_MAX);
}
