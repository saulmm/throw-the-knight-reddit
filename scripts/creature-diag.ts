/**
 * Why casual throws miss a zone's creature: for the balance report's days and casual throws, per biome, whether the
 * zone had a creature placed, and how the knight passed it (on the ground, low in the air, high in the air, or the
 * throw stopped before it). Run: npx tsx scripts/creature-diag.ts [N]
 */
import { CASUAL, playCasual } from './bot';
import { canPush } from '../src/shared/sim/index';
import { DT, MAX_INPUTS, MAX_TICKS } from '../src/shared/sim/tuning';
import { FIELD_LENGTH, generateField } from '../src/shared/sim/field';
import { createState, step } from '../src/shared/sim/sim';
import { heightAt } from '../src/shared/sim/terrain';
import { dayZones, BEYOND_TIER } from '../src/shared/sim/zones';
import { dailyCast } from '../src/shared/sim/fliers';
import { createRng, nextInt, type RngState } from '../src/shared/sim/rng';
const pick = <T>(r: RngState, l: readonly T[]): T => l[nextInt(r, 0, l.length - 1)] as T;
// DAYS_FROM=2026-11-28 DAYS_N=40 DAYS_STEP=1: the balance report's days (sim-report.ts).
const DAYS = Array.from({ length: Number(process.env.DAYS_N ?? 20) || 20 }, (_, i) => {
  const [y, m, d0] = (process.env.DAYS_FROM ?? '2026-11-12').split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d0 + i * (Number(process.env.DAYS_STEP ?? 3) || 3))).toISOString().slice(0, 10);
});
const N = Number(process.argv[2] ?? 1500);
const rng = createRng('creature-diag');
const fields = new Map(DAYS.map((d) => [d, generateField(d)]));
type Row = { reached: number; none: number; met: number; ground: number; low: number; high: number; stopped: number; hs: number[] };
const rows = new Map<string, Row>();
for (let i = 0; i < N; i++) {
  const day = pick(rng, DAYS);
  const field = fields.get(day)!;
  const rec = { day, flier: pick(rng, dailyCast(day)), power: nextInt(rng, 850, 1000), angle: nextInt(rng, 250, 500), inputs: [] as { tick: number; kind: 'flap' }[] };
  const cr = playCasual(rec, field);
  // The same casual play again, step by step: the knight's height over the ground where he crosses each creature's x.
  const st = createState(rec, field);
  const cross = new Map<number, { h: number; g: boolean }>();
  const cs = field.creatures ?? [];
  let px = st.x;
  let last = -1e9;
  const gap = Math.round(CASUAL.gap / DT);
  let taps = 0;
  while (!st.atRest) {
    let input: 'flap' | null = null;
    const t = st.tick * DT;
    if (taps < MAX_INPUTS && st.tick + 1 < MAX_TICKS && st.tick - last >= gap && canPush(st)) {
      if (t >= 0.6 && t < CASUAL.early && !st.grounded) input = 'flap';
      else if (t >= CASUAL.early && st.grounded && Math.hypot(st.vx, st.vy) < CASUAL.saveSpeed) input = 'flap';
    }
    const before = st.events.length;
    step(st, { input });
    if (input !== null && st.events.slice(before).some((e) => e.type === 'tap')) { last = st.tick; taps++; }
    cs.forEach((c, ci) => {
      if (!cross.has(ci) && px < c.x && st.x >= c.x) cross.set(ci, { h: st.y - heightAt(field.terrain, st.craters, st.x), g: st.grounded });
    });
    px = st.x;
  }
  for (const [slot, z] of dayZones(day, FIELD_LENGTH).slice(0, BEYOND_TIER).entries()) {
    if (cr.distance < z.startM + 12) continue;
    // BY_SLOT=1: one row per biome and slot of the day.
    const key = process.env.BY_SLOT === '1' ? `${z.id}@${slot}` : z.id;
    const r = rows.get(key) ?? { reached: 0, none: 0, met: 0, ground: 0, low: 0, high: 0, stopped: 0, hs: [] };
    r.reached++;
    const here = cs.map((c, ci) => ({ c, ci })).filter(({ c }) => c.x >= z.startM && c.x < z.endM);
    const met = cr.events.some((e) => (e.type === 'creature' || e.type === 'creatureRide' || e.type === 'creatureGrab') && here.some((h) => h.ci === e.creature));
    if (here.length === 0) r.none++;
    else if (met) r.met++;
    else {
      const x = cross.get(here[0]!.ci);
      if (x === undefined) r.stopped++;
      else if (x.g || x.h < 1) r.ground++;
      else if (x.h < 8) r.low++;
      else r.high++;
      if (x !== undefined) r.hs.push(Math.round(x.h));
    }
    rows.set(key, r);
  }
}
const pc = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`.padStart(4);
for (const [id, r] of [...rows].sort()) {
  const hs = r.hs.sort((a, b) => a - b);
  console.log(`${id.padEnd(8)} n ${String(r.reached).padStart(5)}  met ${pc(r.met, r.reached)}  no creature ${pc(r.none, r.reached)}  missed: on ground ${pc(r.ground, r.reached)}  low ${pc(r.low, r.reached)}  high ${pc(r.high, r.reached)}  stopped short ${pc(r.stopped, r.reached)}  miss height median ${hs[Math.floor(hs.length / 2)] ?? '-'} m`);
}
