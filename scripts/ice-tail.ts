/**
 * Ice Day endings (REVIEW-14 #1: a 16 s ending, about 11 s sliding on the ice): casual throws (bot.ts playCasual on
 * skilled aims) on the balance days with Ice Day forced. Prints the empty tail (last kick to rest, real s at pace 1.3),
 * the share of throws whose last 5 real s hold a kick, and the share whose ground slid over in the last 5 real s holds
 * a ground object, a creature, or a bomb hanging under 7 m (in a ground hop's reach); casual zone 8. Run: DAYS_FROM=2026-11-28 DAYS_N=40 npx tsx scripts/ice-tail.ts [N] [twist]
 */
import { playCasual } from './bot';
import { dryStretches, generateField } from '../src/shared/sim/field';
import { throwField } from '../src/shared/sim/vary';
import { createState, step } from '../src/shared/sim/sim';
import { isSky } from '../src/shared/sim/sky';
import { heightAt } from '../src/shared/sim/terrain';
import { dailyCast } from '../src/shared/sim/fliers';
import { TIER_STARTS } from '../src/shared/sim/zones';
import { createRng, nextInt } from '../src/shared/sim/rng';
import type { TwistId } from '../src/shared/sim/twist';
import type { SimEventType } from '../src/shared/sim/types';
const PACE = 1.3;
const ACTS = new Set<SimEventType>(['blast', 'jackpot', 'bounce', 'lift', 'spring', 'padBounce', 'cannonFire', 'rocketEnd', 'clusterPop', 'formStart', 'creature', 'creatureToss', 'lava', 'dragonToss', 'vent', 'mirror', 'hero'] as SimEventType[]);
const [y, m, d0] = (process.env.DAYS_FROM ?? '2026-11-28').split('-').map(Number) as [number, number, number];
const DAYS = Array.from({ length: Number(process.env.DAYS_N ?? 40) }, (_, i) => new Date(Date.UTC(y, m - 1, d0 + i)).toISOString().slice(0, 10));
const N = Number(process.argv[2] ?? 1500);
const twist = (process.argv[3] ?? 'slippery') as TwistId;
// THROW_K=k: the field as throw k flies it (vary.ts throwField).
const tk = process.env.THROW_K;
const fields = new Map(DAYS.map((d) => [d, tk === undefined ? generateField(d, [], twist) : throwField(generateField(d, [], twist), Number(tk))]));
const rng = createRng('ice-tail');
const tails: number[] = [];
const last5: number[] = [];
const stops: number[] = [];
/** For stops in a dry stretch: how far into it (m), and from its last bomb behind (m). */
const into: number[] = [];
let kick5 = 0;
let obj5 = 0;
let z8 = 0;
for (let i = 0; i < N; i++) {
  const day = DAYS[nextInt(rng, 0, DAYS.length - 1)]!;
  const f = fields.get(day)!;
  const cast = dailyCast(day);
  const rec = { day, flier: cast[nextInt(rng, 0, cast.length - 1)]!, power: nextInt(rng, 850, 1000), angle: nextInt(rng, 250, 500), inputs: [] as { tick: number; kind: 'flap' }[] };
  const r = playCasual(rec, f);
  if (r.distance >= (TIER_STARTS[7] ?? 0)) z8++;
  let last = 0;
  for (const e of r.events) if (ACTS.has(e.type)) last = Math.max(last, e.tick);
  const tail = (r.ticks - last) / 120 / PACE;
  tails.push(tail);
  if (tail <= 5) kick5++;
  // Where he was 5 real s before rest: replay to that tick.
  const st = createState({ ...rec, inputs: r.events.filter((e) => e.type === 'tap').map((e) => ({ tick: e.tick, kind: 'flap' as const })) }, f);
  const at = Math.max(0, r.ticks - Math.round(5 * PACE * 120));
  let ci = 0;
  const ins = r.events.filter((e) => e.type === 'tap');
  while (!st.atRest && st.tick < at) {
    const nx = ins[ci];
    const input = nx !== undefined && nx.tick === st.tick + 1 ? 'flap' : null;
    if (input) ci++;
    step(st, { input });
  }
  const x0 = st.x;
  last5.push(r.distance - x0);
  stops.push(r.distance);
  const st0 = dryStretches(day, f.length).find(([a, b]) => r.distance >= a && r.distance <= b);
  if (st0 !== undefined) into.push(r.distance - st0[0]);
  const x1 = r.distance + 3;
  const inside = (x: number): boolean => x >= x0 && x <= x1;
  // A ground object, a creature, or a bomb hanging within a ground hop's reach (under 7 m over the ground).
  const low = (o: (typeof f.objects)[number]): boolean => o.y - heightAt(f.terrain, [], o.x) < 7;
  if (f.objects.some((o) => !isSky(o) && low(o) && inside(o.x)) || (f.creatures ?? []).some((c) => inside(c.x))) obj5++;
}
const pc0 = 0;
void pc0;
const s = [...tails].sort((a, b) => a - b);
const q = (p: number): string => (s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(1);
const pc = (k: number): string => ((100 * k) / N).toFixed(1);
console.log(`${twist}: ${N} casual throws, ${DAYS.length} days from ${DAYS[0]}`);
console.log(`  empty tail real s  median ${q(0.5)}  p90 ${q(0.9)}  p99 ${q(0.99)}  max ${q(1)}`);
const md = (l: number[]): string => ([...l].sort((a, b) => a - b)[l.length >> 1] ?? 0).toFixed(0);
const qq = (l: number[], p: number): string => ([...l].sort((a, b) => a - b)[Math.floor(p * l.length)] ?? 0).toFixed(0);
console.log(`  ground slid over in the last 5 s median ${md(last5)} m; stop median ${md(stops)} m; in a dry stretch ${pc(into.length)}%, that far in p25/p50/p75 ${qq(into, 0.25)}/${qq(into, 0.5)}/${qq(into, 0.75)} m`);
console.log(`  last 5 s: a kick ${pc(kick5)}%  a ground object or creature in the ground slid over ${pc(obj5)}%  zone 8 ${pc(z8)}%`);
