import { generateField } from '../src/shared/sim/field';
import { createState, step } from '../src/shared/sim/sim';
import { slopeAt } from '../src/shared/sim/terrain';
import { createRng, nextInt } from '../src/shared/sim/rng';
const ACTS = new Set(['blast', 'jackpot', 'bounce', 'lift', 'spring', 'padBounce', 'cannonFire', 'rocketEnd', 'clusterPop', 'formStart', 'creature', 'lava', 'dragonToss']);
const rng = createRng('tail');
for (let k = 0; k < 400; k++) {
  const day = new Date(Date.UTC(2026, 10, 19 + (k % 12))).toISOString().slice(0, 10);
  const f = generateField(day);
  const rec = { day, flier: 'balanced' as const, power: nextInt(rng, 200, 1000), angle: nextInt(rng, 0, 1000), inputs: [] };
  const s = createState(rec, f);
  const tr: { t: number; v: number; x: number; g: boolean; sl: number; slick: boolean }[] = [];
  let lastAct = 0;
  while (!s.atRest) { const n = s.events.length; step(s, { input: null }); if (s.events.slice(n).some((e) => ACTS.has(e.type))) lastAct = s.tick; tr.push({ t: s.tick / 120, v: Math.hypot(s.vx, s.vy), x: s.x, g: s.grounded, sl: slopeAt(f.terrain, s.craters, s.x), slick: f.slicks.some((p) => s.x >= p.x0 && s.x <= p.x1) }); }
  const tail = (s.tick - lastAct) / 120;
  if (tail > 18) {
    const t0 = lastAct / 120;
    const rows = tr.filter((p) => p.t >= t0 && Math.round(p.t * 120) % 120 === 0).map((p) => `${(p.t - t0).toFixed(0)}s v${p.v.toFixed(1)} ${p.g ? 'g' : 'a'} sl${p.sl.toFixed(2)}${p.slick ? ' SLICK' : ''}`);
    console.log(day, JSON.stringify(rec), `tail ${tail.toFixed(1)} s`, `x ${Math.round(tr.find((p) => p.t >= t0)!.x)} -> ${Math.round(s.x)}`);
    console.log('  ' + rows.join(' | '));
    break;
  }
}
