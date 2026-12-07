/**
 * Per throw index and theme (REVIEW-14 #2: traded fields within pace): casual median (m), casual zone 8 share, boost bot
 * pace p99 (real s at pace 1.3), and hero met (casual). Throw k flies vary.ts throwField(field, k) (k = 0 is throw 1).
 * Run: DAYS_FROM=2026-11-28 DAYS_N=40 TABLE_N=600 npx tsx scripts/throw-table.ts [themes,...|all] [k,...]
 */
import { BOOST_BOT, playBot, playCasual } from './bot';
import { generateField } from '../src/shared/sim/field';
import { throwField } from '../src/shared/sim/vary';
import { dailyCast } from '../src/shared/sim/fliers';
import { TIER_STARTS } from '../src/shared/sim/zones';
import { THEME_IDS, themeName, type TwistId } from '../src/shared/sim/twist';
import { createRng, nextInt } from '../src/shared/sim/rng';
const [y, m, d0] = (process.env.DAYS_FROM ?? '2026-11-28').split('-').map(Number) as [number, number, number];
const DAYS = Array.from({ length: Number(process.env.DAYS_N ?? 40) }, (_, i) => new Date(Date.UTC(y, m - 1, d0 + i)).toISOString().slice(0, 10));
const N = Number(process.env.TABLE_N ?? 600);
const want = process.argv[2] ?? 'all';
const themes: (TwistId | null)[] = want === 'all' ? [null, ...THEME_IDS] : want.split(',').map((t) => (t === 'plain' ? null : (t as TwistId)));
const ks = (process.argv[3] ?? '0,1,2,3,4').split(',').map(Number);
const q = (l: number[], p: number): number => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(p * l.length))] ?? 0;
for (const id of themes) {
  const base = new Map(DAYS.map((d) => [d, generateField(d, [], id)]));
  const cells: string[] = [];
  for (const k of ks) {
    const rng = createRng(`throw-table/${id ?? 'plain'}`);
    const casual: number[] = [];
    const pace: number[] = [];
    let hero = 0;
    const fields = new Map([...base].map(([d, f]) => [d, throwField(f, k)]));
    for (let i = 0; i < N; i++) {
      const day = DAYS[nextInt(rng, 0, DAYS.length - 1)]!;
      const f = fields.get(day)!;
      const cast = dailyCast(day);
      const rec = { day, flier: cast[nextInt(rng, 0, cast.length - 1)]!, power: nextInt(rng, 850, 1000), angle: nextInt(rng, 250, 500), inputs: [] as { tick: number; kind: 'flap' }[] };
      const cr = playCasual(rec, f);
      casual.push(cr.distance);
      if (cr.events.some((e) => e.type === 'hero')) hero++;
      pace.push(playBot(rec, f, BOOST_BOT).ticks / 120 / 1.3);
    }
    const z8 = (100 * casual.filter((x) => x >= (TIER_STARTS[7] ?? 0)).length) / N;
    cells.push(`#${k + 1} ${q(casual, 0.5).toFixed(0).padStart(4)} m ${z8.toFixed(1).padStart(4)}% ${q(pace, 0.99).toFixed(1).padStart(4)} s ${id === null ? '  - ' : ((100 * hero) / N).toFixed(0).padStart(3) + '%'}`);
  }
  console.log(`${(id === null ? 'plain' : themeName(id)).padEnd(17)} ${cells.join(' | ')}`);
}
