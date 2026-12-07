/**
 * Hero reach per theme (REACH_SINCE): for each theme forced on DAYS_N days from DAYS_FROM, casual throws (the
 * skilled band, scripts/bot.ts playCasual) on the field each throw flies (vary.ts throwField, throw THROW_K or a
 * random one of 1-5): the share that meets a hero thing, that meets one in the first 3 s, the first hero's height over
 * the ground and the first met tick; plus the passive (no tap) share. Run: npx tsx scripts/reach-check.ts [theme,...]
 */
import { generateField, simulate } from '../src/shared/sim/index';
import { createRng, nextInt } from '../src/shared/sim/rng';
import { dailyCast } from '../src/shared/sim/fliers';
import { heightAt } from '../src/shared/sim/terrain';
import { throwField } from '../src/shared/sim/vary';
import { THEME_IDS, themeName, type TwistId } from '../src/shared/sim/twist';
import { TICKS_PER_SECOND } from '../src/shared/sim/tuning';
import { TIER_STARTS } from '../src/shared/sim/zones';
import { HERO_REACH, HERO_REACH2 } from '../src/shared/sim/tuning';
import { playCasual } from './bot';

// REACH_SET='{"low":3}': try other HERO_REACH values.
if (process.env.REACH_SET !== undefined) Object.assign(HERO_REACH, JSON.parse(process.env.REACH_SET));
// REACH2_SET='{"themes":["bouncy"],"kick":{"bouncy":0.6}}': try other HERO_REACH2 values.
if (process.env.REACH2_SET !== undefined) Object.assign(HERO_REACH2, JSON.parse(process.env.REACH2_SET));

const from = process.env.DAYS_FROM ?? '2026-12-09';
const nDays = Number(process.env.DAYS_N ?? 20);
const n = Number(process.env.N ?? 400);
const tk = process.env.THROW_K;
const [y, m, d0] = from.split('-').map(Number) as [number, number, number];
const days = Array.from({ length: nDays }, (_, i) => new Date(Date.UTC(y, m - 1, d0 + i)).toISOString().slice(0, 10));
const only = process.argv[2]?.split(',');
const q = (l: number[], p: number): number => (l.length === 0 ? NaN : [...l].sort((a, b) => a - b)[Math.floor(l.length * p)]!);
const med = (l: number[]): number => (l.length === 0 ? NaN : [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]!);
for (const id of THEME_IDS.filter((t) => only === undefined || only.includes(t)) as TwistId[]) {
  const rng = createRng(`reach-check/${id}`);
  const t0 = performance.now();
  const base = new Map(days.map((d) => [d, generateField(d, [], id)]));
  const genMs = (performance.now() - t0) / days.length;
  let met = 0;
  let met3 = 0;
  let pmet = 0;
  let per = 0;
  const dist: number[] = [];
  const pdist: number[] = [];
  const firstH: number[] = [];
  const firstX: number[] = [];
  const firstTick: number[] = [];
  for (let i = 0; i < n; i++) {
    const day = days[nextInt(rng, 0, days.length - 1)]!;
    const k = tk === undefined ? nextInt(rng, 0, 4) : Number(tk);
    const f = throwField(base.get(day)!, k);
    const rec = { day, flier: dailyCast(day)[nextInt(rng, 0, 2)]!, power: nextInt(rng, 850, 1000), angle: nextInt(rng, 250, 500), inputs: [] };
    const r = playCasual(rec, f);
    dist.push(r.distance);
    per += r.events.filter((e) => e.type === 'hero').length;
    const h = r.events.find((e) => e.type === 'hero');
    if (h !== undefined) {
      met++;
      if (h.tick <= 3 * TICKS_PER_SECOND) met3++;
      firstTick.push(h.tick / TICKS_PER_SECOND);
    }
    const ps = simulate(rec, f);
    pdist.push(ps.distance);
    if (ps.events.some((e) => e.type === 'hero')) pmet++;
    const h0 = f.heroes?.[0];
    if (h0 !== undefined && i < days.length) {
      firstH.push(h0.y - heightAt(f.terrain, [], h0.x));
      firstX.push(h0.x);
    }
  }
  const all = [...base.values()].flatMap((f) => (f.heroes ?? []).map((h) => h.y - heightAt(f.terrain, [], h.x)));
  console.log(`${themeName(id).padEnd(18)} met ${((100 * met) / n).toFixed(1).padStart(5)}%  in 3 s ${((100 * met3) / n).toFixed(1).padStart(5)}%  passive ${((100 * pmet) / n).toFixed(1).padStart(5)}%  first met ${med(firstTick).toFixed(1)} s  hero1 x ${med(firstX).toFixed(0)} up ${med(firstH).toFixed(1)} m  all up p50/max ${med(all).toFixed(1)}/${Math.max(...all).toFixed(1)}  per throw ${(per / n).toFixed(2)}  casual p25/median/p75 ${q(dist, 0.25).toFixed(0)}/${med(dist).toFixed(0)}/${q(dist, 0.75).toFixed(0)} m mean ${(dist.reduce((a, b) => a + b, 0) / n).toFixed(0)}  zone 4/6/8 ${[3, 5, 7].map((z) => ((100 * dist.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / n).toFixed(0)).join('/')}%  passive median ${med(pdist).toFixed(0)} m mean ${(pdist.reduce((a, b) => a + b, 0) / n).toFixed(0)}  field ${genMs.toFixed(0)} ms`);
}
