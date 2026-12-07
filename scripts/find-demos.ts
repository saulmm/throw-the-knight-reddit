/**
 * Finds named demo throws for review and writes src/client/demos.json:
 * the game plays one with game.html?demo=<name>. It searches days, launch
 * settings, and bot settings for throws that show a feature:
 * - fever: a combo of 6 or more (fever starts at 5); far: into the Edge; beyond: past the Edge into the Beyond;
 * - short: a slide that stops within 3 m of a bomb; best: a long, clean throw;
 * - rocket: a full rocket ride with its burst; spring: a blue spring launch; gem: a push gem picked up.
 * - cannon, pad, cluster: a throw that meets that special item (cluster: all five pops); line: a full star line.
 * - gull, mine, cloud: a throw that hits that sky bomb; lava: a throw that touches a lava lake in its first 20 s.
 * - cannonball, bouncy, bird, rocketknight: a throw that takes that transformation bubble.
 * Run: npx tsx scripts/find-demos.ts
 */
import { writeFileSync } from 'node:fs';
import { generateField, simulate, TIER_STARTS } from '../src/shared/sim/index';
import type { FlierId, SimResult, ThrowRecord } from '../src/shared/sim/index';
import { OBJECTS, FLIER_RADIUS, TRIGGER_PAD } from '../src/shared/sim/tuning';
import { BOOST_BOT, playBot } from './bot';

/** Boost-only bots (no DIVE since 2026-11-17): the demos show what a player can do now. */
const BOTS = [BOOST_BOT, { ...BOOST_BOT, flapBelow: 2 }, { ...BOOST_BOT, look: 0.8, flapBelow: 10 }, { ...BOOST_BOT, look: 1.2, flapBelow: 0 }];

type Demo = { record: ThrowRecord; note: string };
const want: Record<string, (r: SimResult, rec: ThrowRecord) => boolean> = {
  fever: (r) => Math.max(0, ...r.events.map((e) => (e.type === 'blast' || e.type === 'jackpot' ? e.combo : 0))) >= 6,
  far: (r) => r.distance >= (TIER_STARTS[7] ?? 1800),
  beyond: (r) => r.distance >= (TIER_STARTS[8] ?? 2800) + 60,
  short: (r, rec) => {
    // A ground bomb just ahead of where he stopped.
    const field = generateField(rec.day);
    const x = r.distance;
    return field.objects.some((o) => {
      const base = OBJECTS[o.kind];
      if (base.shape !== 'circle') return false;
      const gap = o.x - base.r - FLIER_RADIUS - TRIGGER_PAD - x;
      return gap > 0.2 && gap < 3 && o.y - base.r < 1.5;
    });
  },
  best: (r) => r.distance >= 1100 && r.distance < 1500,
  rocket: (r) => r.events.some((e) => e.type === 'rocketEnd' && e.burst),
  spring: (r) => r.events.some((e) => e.type === 'spring'),
  gem: (r) => r.events.some((e) => e.type === 'gem'),
  combo3: (r) => maxCombo(r) === 3,
  combo5: (r) => maxCombo(r) >= 5 && maxCombo(r) <= 6,
  combo8: (r) => maxCombo(r) >= 8 && maxCombo(r) <= 9,
  combo12: (r) => maxCombo(r) >= 12,
  line: (r) => r.events.some((e) => e.type === 'starLine'),
  cannon: (r) => r.events.some((e) => e.type === 'cannonFire'),
  pad: (r) => r.events.some((e) => e.type === 'padBounce'),
  cluster: (r) => r.events.filter((e) => e.type === 'clusterPop').length >= 5,
  gull: (r, rec) => hitsSky(r, rec, 'gull'),
  mine: (r, rec) => hitsSky(r, rec, 'mine'),
  cloud: (r, rec) => hitsSky(r, rec, 'cloud'),
  cannonball: (r) => becomes(r, 'ball'),
  bouncy: (r) => becomes(r, 'bouncy'),
  bird: (r) => becomes(r, 'bird'),
  rocketknight: (r) => becomes(r, 'rocket'),
  lava: (r) => r.events.some((e) => e.type === 'lava' && e.tick < 20 * 120),
};

/** A throw that turns into this form in its first 25 s (so the demo shows it soon). */
function becomes(r: SimResult, form: 'ball' | 'bouncy' | 'bird' | 'rocket'): boolean {
  return r.events.some((e) => e.type === 'formStart' && e.form === form && e.tick < 25 * 120);
}

const skyFields = new Map<string, ReturnType<typeof generateField>>();
/** A throw whose first sky bomb hit is of this kind, in its first 20 s (so the demo shows it soon). */
function hitsSky(r: SimResult, rec: ThrowRecord, kind: 'gull' | 'mine' | 'cloud'): boolean {
  let field = skyFields.get(rec.day);
  if (field === undefined) {
    field = generateField(rec.day);
    skyFields.set(rec.day, field);
  }
  const f = field;
  const first = r.events.find((e) => e.type === 'blast' && ['gull', 'mine', 'cloud'].includes(f.objects[e.object]?.kind ?? ''));
  return first !== undefined && first.type === 'blast' && f.objects[first.object]?.kind === kind && first.tick < 20 * 120;
}

/** The longest combo of a throw. */
function maxCombo(r: SimResult): number {
  return Math.max(0, ...r.events.map((e) => ('combo' in e ? e.combo : 0)));
}

const found = new Map<string, Demo>();
const days = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));
const fliers: FlierId[] = ['balanced', 'heavy', 'light'];
outer: for (const day of days) {
  const field = generateField(day);
  for (const flier of fliers)
    for (let angle = 300; angle <= 600; angle += 50)
      for (const power of [900, 960, 1000])
        for (const [bi, bot] of BOTS.entries()) {
          const base: ThrowRecord = { day, flier, power, angle, inputs: [] };
          const r = bi === 0 && found.has('short') ? null : playBot(base, field, bot);
          const plain = simulate(base, field);
          for (const [name, test] of Object.entries(want)) {
            if (found.has(name)) continue;
            const pick = name === 'short' ? { res: plain, rec: base } : r === null ? null : { res: r, rec: { ...base, inputs: inputsOf(r) } };
            if (pick !== null && test(pick.res, pick.rec)) found.set(name, { record: pick.rec, note: `${pick.res.distance} m` });
          }
          if (found.size === Object.keys(want).length) break outer;
        }
}

/** The inputs a bot throw used, from its events. */
function inputsOf(r: SimResult): ThrowRecord['inputs'] {
  return r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? 'flap' : e.type }));
}

const out = Object.fromEntries(found);
writeFileSync('src/client/demos.json', JSON.stringify(out, null, 1) + '\n');
console.log(Object.entries(out).map(([n, d]) => `${n}: ${d.note}`).join('\n'));
console.log(`missing: ${Object.keys(want).filter((n) => !found.has(n)).join(', ') || 'none'}`);
