/**
 * Late bombs (user, 2026-11-18: late blasts feel weaker than early ones): for boost-bot throws, every blast's
 * arrival speed, outgoing speed and angle, the forward gap to the next blast, and whether it chained (the next
 * blast came before a ground contact), grouped by throw time and by arrival speed.
 * Run: npx tsx scripts/late-bombs.ts   (LATE_N throws, default 600)
 */
import { createState, generateField, step } from '../src/shared/sim/index';
import { createRng, nextInt } from '../src/shared/sim/rng';
import { dailyCast } from '../src/shared/sim/fliers';
import { BOOST_BOT, playBot } from './bot';

const N = Number(process.env.LATE_N ?? 600) || 600;
const DAYS = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));
const rng = createRng('late-bombs');
const pick = <T>(l: readonly T[]): T => l[nextInt(rng, 0, l.length - 1)] as T;
type B = { t: number; vin: number; vout: number; ang: number; gap: number; chain: boolean };
const all: B[] = [];
const fields = new Map(DAYS.map((d) => [d, generateField(d)]));
for (let i = 0; i < N; i++) {
  const day = pick(DAYS);
  const field = fields.get(day)!;
  const base = { day, flier: pick(dailyCast(day)), power: nextInt(rng, 850, 1000), angle: nextInt(rng, 250, 500), inputs: [] as { tick: number; kind: 'flap' }[] };
  const br = playBot(base, field, BOOST_BOT);
  const rec = { ...base, inputs: br.events.filter((e) => e.type === 'tap').map((e) => ({ tick: e.tick, kind: 'flap' as const })) };
  const st = createState(rec, field);
  let cursor = 0;
  const mine: (B & { x: number; tick: number })[] = [];
  while (!st.atRest) {
    const vin = Math.hypot(st.vx, st.vy);
    const n0 = st.events.length;
    const next = rec.inputs[cursor];
    const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
    if (input !== null) cursor++;
    step(st, { input });
    for (let k = n0; k < st.events.length; k++) {
      const e = st.events[k]!;
      if (e.type === 'blast') mine.push({ t: e.tick / 120, vin, vout: Math.hypot(st.vx, st.vy), ang: (Math.atan2(st.vy, Math.abs(st.vx)) * 180) / Math.PI, gap: -1, chain: false, x: e.x, tick: e.tick });
    }
  }
  const ev = st.events;
  mine.forEach((b, j) => {
    const n = mine[j + 1];
    if (n !== undefined) b.gap = n.x - b.x;
    const ground = ev.find((e) => e.tick > b.tick && (e.type === 'groundHit' || e.type === 'rest'));
    b.chain = n !== undefined && (ground === undefined || n.tick <= ground.tick);
    all.push(b);
  });
}
const med = (l: number[]): number => { const s = [...l].sort((a, b) => a - b); return s.length ? (s[Math.floor(s.length / 2)] ?? 0) : 0; };
const row = (name: string, l: B[]): void => {
  const gaps = l.filter((b) => b.gap >= 0).map((b) => b.gap);
  console.log(`${name.padEnd(16)} n ${String(l.length).padStart(5)}  in ${med(l.map((b) => b.vin)).toFixed(0).padStart(3)}  out ${med(l.map((b) => b.vout)).toFixed(0).padStart(3)}  angle ${med(l.map((b) => b.ang)).toFixed(0).padStart(3)}°  gap ${med(gaps).toFixed(0).padStart(3)} m  chain ${((100 * l.filter((b) => b.chain).length) / Math.max(1, l.length)).toFixed(0).padStart(3)}%`);
};
console.log(`== blasts of ${N} boost-bot throws (medians) ==`);
for (const [lo, hi] of [[0, 5], [5, 10], [10, 16], [16, 1e9]] as const) row(`t ${lo}-${hi === 1e9 ? '' : hi} s`, all.filter((b) => b.t >= lo && b.t < hi));
for (const [lo, hi] of [[0, 25], [25, 50], [50, 80], [80, 1e9]] as const) row(`arrive ${lo}-${hi === 1e9 ? '' : hi}`, all.filter((b) => b.vin >= lo && b.vin < hi));
