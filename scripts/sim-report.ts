/**
 * Prints distance, duration, event, skill, and tap statistics for random
 * throws, for tuning. Run: npm run sim-report
 * Sections: name them to print only those (uniform, skilled, zones, feel,
 * control, cast, sky, dragon, first-drop, aim, active-aim, aim-cast, endings, quiet, quiet-far, craters, variety, twists, themes, rides, rare, stars, missions, creatures, balance, styles, ground-end, later). CONTROL_N=2000 runs the control (bot) section on more
 * throws: 200 is quick but swings the zone reach by a few percent.
 */
import { createState, FIELD_LENGTH, generateField, simulate, step, tierAt, TIER_STARTS, BEYOND_TIER, zoneIndexAt } from '../src/shared/sim/index';
import { dayZones, loopAt } from '../src/shared/sim/zones';
const dayZonesFor = (day: string) => dayZones(day, FIELD_LENGTH);
import { BOOST_BOT, BOTS, playBot, playCasual, playLazy, playRandomTaps, playWhenSlow, RANDOM_TAP } from './bot';
import type {
  Field,
  FlierId,
  SimEventType,
  SimResult,
  ThrowRecord,
} from '../src/shared/sim/index';
import { createRng, nextInt, type RngState } from '../src/shared/sim/rng';
import { heightAt, type Crater } from '../src/shared/sim/terrain';
import { overridesOf } from '../src/shared/sim/twist';
import { throwField } from '../src/shared/sim/vary';
import { MISSION_TABLE, dailyMissions, evaluateMissions, missionLabel, perfectAngleBand, summarizeThrow, type MissionKind, type ThrowSummary } from '../src/shared/missions';
import { THEME_IDS, TWIST_IDS, themeName, twistForDay, type TwistId } from '../src/shared/sim/twist';
import { ROSTER, dailyCast, TRAIT } from '../src/shared/sim/fliers';
import { isSky } from '../src/shared/sim/sky';
import {
  FLIER_RADIUS,
  GROUND,
  INPUT_MAX,
  LAUNCH,
  MAX_INPUTS,
  MAX_TICKS,
  TICKS_PER_SECOND,
  OBJECTS,
} from '../src/shared/sim/tuning';
import { HERO_REACH, HERO_REACH2 } from '../src/shared/sim/tuning';

// REACH_SET='{"kick":{"kingsDay":0.4}}': try other HERO_REACH values (scripts/reach-check.ts has the same hook).
if (process.env.REACH_SET !== undefined) Object.assign(HERO_REACH, JSON.parse(process.env.REACH_SET));
// REACH2_SET='{"themes":["bouncy"],"kick":{"bouncy":0.6}}': try other HERO_REACH2 values.
if (process.env.REACH2_SET !== undefined) Object.assign(HERO_REACH2, JSON.parse(process.env.REACH2_SET));

/**
 * 20 days: with fewer, one day's layout dominates the per-flier numbers. DAYS_FROM=2026-11-28 DAYS_N=40 DAYS_STEP=1 picks
 * another sample (zones6: the same 40 days on two branches).
 */
const DAYS = Array.from({ length: Number(process.env.DAYS_N ?? 20) || 20 }, (_, i) => {
  const [y, m, d0] = (process.env.DAYS_FROM ?? '2026-11-12').split('-').map(Number) as [number, number, number];
  const d = new Date(Date.UTC(y, m - 1, d0 + i * (Number(process.env.DAYS_STEP ?? 3) || 3)));
  return d.toISOString().slice(0, 10);
});
const THROWS_PER_DAY = 500;
/** Scored throws per player per day (five since 2026-11-15): the missions section plays this many. */
const SCORED_PER_DAY = 5;
const TAP_SEARCH_THROWS = Number(process.env.CONTROL_N ?? 200) || 200;
/** Every flier a player can fly: the roster. Random records pick from the day's cast (fliers.ts dailyCast), as players do. */
const FLIERS: readonly FlierId[] = ROSTER;
const EVENT_TYPES: readonly SimEventType[] = [
  'launch',
  'tap',
  'bounce',
  'lift',
  'blast',
  'slow',
  'stop',
  'jackpot',
  'nearMiss',
  'groundHit',
  'rest',
];
const OBJECT_EVENTS: ReadonlySet<SimEventType> = new Set([
  'bounce',
  'lift',
  'blast',
  'slow',
  'stop',
  'jackpot',
]);

type Profile = {
  name: string;
  power: [number, number];
  angle: [number, number];
};

const UNIFORM: Profile = {
  name: 'uniform (power and angle 0-1000)',
  power: [0, 1000],
  angle: [0, 1000],
};
const SKILLED: Profile = {
  name: 'skilled (power 850-1000, angle 250-500)',
  power: [850, 1000],
  angle: [250, 500],
};

function pick<T>(rng: RngState, list: readonly T[]): T {
  const v = list[nextInt(rng, 0, list.length - 1)];
  if (v === undefined) throw new Error('pick from an empty list');
  return v;
}

function quantile(sorted: readonly number[], q: number): number {
  const v = sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  if (v === undefined) throw new Error('quantile of an empty list');
  return v;
}

function summary(list: readonly number[], digits = 1): string {
  const s = list.slice().sort((a, b) => a - b);
  const f = (v: number) => v.toFixed(digits);
  return `min ${f(quantile(s, 0))}  median ${f(quantile(s, 0.5))}  p90 ${f(quantile(s, 0.9))}  p99 ${f(quantile(s, 0.99))}  max ${f(quantile(s, 1))}`;
}

function pearson(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? 0) - mx;
    const dy = (ys[i] ?? 0) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxy / Math.sqrt(sxx * syy);
}

function emptyField(day: string): Field {
  return { day, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [] };
}

/** Best distance per flier on an empty, windless field at full power: the reference for launch quality. */
function flierMax(day: string): Map<FlierId, number> {
  const out = new Map<FlierId, number>();
  for (const flier of FLIERS) {
    let best = 0;
    for (let angle = 0; angle <= INPUT_MAX; angle += 5) {
      best = Math.max(
        best,
        simulate(
          { day, flier, power: INPUT_MAX, angle, inputs: [] },
          emptyField(day)
        ).distance
      );
    }
    out.set(flier, best);
  }
  return out;
}

/** Last tick before the first ground contact: the useful window for a flap. */
function airWindow(result: SimResult): number {
  const first = result.events.find(
    (e) => e.type === 'groundHit' || e.type === 'rest'
  );
  return Math.max(1, (first?.tick ?? 2) - 1);
}

function randomRecord(
  rng: RngState,
  day: string,
  profile: Profile
): ThrowRecord {
  return {
    day,
    flier: pick(rng, dailyCast(day)),
    power: nextInt(rng, profile.power[0], profile.power[1]),
    angle: nextInt(rng, profile.angle[0], profile.angle[1]),
    inputs: [],
  };
}

function report(profile: Profile, maxByFlier: Map<FlierId, number>): void {
  const rng = createRng(`sim-report/${profile.name}`);
  const distances: number[] = [];
  const seconds: number[] = [];
  const firstGround: number[] = [];
  const quality: number[] = [];
  const objectsMet: number[] = [];
  const byFlier = new Map<FlierId, number[]>(FLIERS.map((f) => [f, []]));
  const counts = new Map<SimEventType, number>(EVENT_TYPES.map((t) => [t, 0]));
  let combo3 = 0;
  let boosts = 0;
  let timedOut = 0;
  let total = 0;

  for (const day of DAYS) {
    const field = generateField(day);
    for (let i = 0; i < THROWS_PER_DAY; i++) {
      const base = randomRecord(rng, day, profile);
      const plain = simulate(base, field);
      // Half the throws tap, at a random tick before the first ground contact, as a casual player would.
      const record =
        nextInt(rng, 0, 1) === 1
          ? { ...base, inputs: [{ tick: nextInt(rng, 1, airWindow(plain)), kind: 'flap' as const }] }
          : base;
      const r = record === base ? plain : simulate(record, field);
      distances.push(r.distance);
      seconds.push(r.ticks / TICKS_PER_SECOND);
      if (r.ticks >= MAX_TICKS) timedOut++;
      byFlier.get(record.flier)?.push(r.distance);
      const ref = maxByFlier.get(record.flier) ?? 1;
      quality.push(simulate({ ...base, day }, emptyField(day)).distance / ref);
      const g = r.events.find((e) => e.type === 'groundHit');
      if (g !== undefined) firstGround.push(g.x);
      let maxCombo = 0;
      let met = 0;
      for (const e of r.events) {
        counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
        if (OBJECT_EVENTS.has(e.type)) met++;
        if (e.type === 'blast' || e.type === 'bounce' || e.type === 'lift' || e.type === 'jackpot') {
          maxCombo = Math.max(maxCombo, e.combo);
          boosts++;
        }
      }
      objectsMet.push(met);
      if (maxCombo >= 3) combo3++;
      total++;
    }
  }

  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  console.log(
    `\n== ${profile.name}: ${total} throws on ${DAYS.length} days ==`
  );
  console.log(`distance (m)       ${summary(distances)}`);
  for (const [flier, list] of byFlier)
    console.log(`  ${flier.padEnd(16)} ${summary(list)}  (n=${list.length})`);
  console.log(
    `duration (s)       ${summary(seconds)}  timed out ${((100 * timedOut) / total).toFixed(2)}%`
  );
  console.log(`first ground x (m) ${summary(firstGround)}`);
  console.log(
    `objects met per throw: mean ${mean(objectsMet).toFixed(2)}  (bounce, lift, blast, slow, stop, jackpot)`
  );
  console.log('mean events per throw:');
  for (const [type, n] of counts)
    console.log(`  ${type.padEnd(10)} ${(n / total).toFixed(3)}`);
  console.log(
    `combo: throws with a combo of 3 or more boosts ${((100 * combo3) / total).toFixed(1)}%  mean boosts per throw ${(boosts / total).toFixed(2)}`
  );
  console.log(
    `skill: correlation of launch quality with distance r = ${pearson(quality, distances).toFixed(3)}` +
      '  (quality = empty-field distance of the same power and angle / flier max)'
  );
}

/**
 * The journey: the share of skilled throws that reach each zone, and the
 * mean flier speed while in it. Steps each throw to sample the speed.
 */
function zoneReport(): void {
  const rng = createRng('sim-report/zones');
  const n = 3000;
  const reached = new Array<number>(TIER_STARTS.length).fill(0);
  const speedSum = new Array<number>(TIER_STARTS.length).fill(0);
  const speedTicks = new Array<number>(TIER_STARTS.length).fill(0);
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const base = randomRecord(rng, day, SKILLED);
    const plain = simulate(base, field);
    const record = nextInt(rng, 0, 1) === 1 ? { ...base, inputs: [{ tick: nextInt(rng, 1, airWindow(plain)), kind: 'flap' as const }] } : base;
    const s = createState(record, field);
    let far = 0;
    while (!s.atRest) {
      const next = record.inputs[0];
      step(s, { input: next !== undefined && next.tick === s.tick + 1 ? next.kind : null });
      const t = tierAt(s.x);
      far = Math.max(far, t);
      speedSum[t] = (speedSum[t] ?? 0) + Math.sqrt(s.vx * s.vx + s.vy * s.vy);
      speedTicks[t] = (speedTicks[t] ?? 0) + 1;
    }
    for (let z = 0; z <= far; z++) reached[z] = (reached[z] ?? 0) + 1;
  }
  console.log(`\n== zones: ${n} skilled throws ==`);
  TIER_STARTS.forEach((startM, i) => {
    const share = (100 * (reached[i] ?? 0)) / n;
    const speed = (speedSum[i] ?? 0) / Math.max(1, speedTicks[i] ?? 0);
    const name = i < BEYOND_TIER ? `zone ${i + 1}` : `Beyond ${i - BEYOND_TIER + 1}`;
    console.log(`  ${String(i + 1).padStart(2)} ${name.padEnd(24)} from ${String(startM).padStart(5)} m  reached ${share.toFixed(1).padStart(5)}%  mean speed ${speed.toFixed(1)} m/s`);
  });
}

/**
 * Flight feel on skilled throws: airtime per hop (each stretch in the air),
 * bounces per throw, the share of speed kept by shallow and steep
 * landings (impact under or over about 20 degrees to the surface), and the
 * top speed reached.
 */
function feelReport(): void {
  const rng = createRng('sim-report/feel');
  const n = 1500;
  const hops: number[] = [];
  const bounces: number[] = [];
  const keptShallow: number[] = [];
  const keptSteep: number[] = [];
  let top = 0;
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const s = createState(randomRecord(rng, day, SKILLED), field);
    let air = 0;
    let count = 0;
    while (!s.atRest) {
      const wasAir = !s.grounded;
      const before = { vx: s.vx, vy: s.vy };
      const n0 = s.events.length;
      step(s, { input: null });
      top = Math.max(top, Math.sqrt(s.vx * s.vx + s.vy * s.vy));
      if (wasAir) air++;
      const boosted = s.events.slice(n0).some((e) => e.type === 'blast' || e.type === 'jackpot');
      // A ground contact: from the air, falling, and now stuck or rising, with no bomb this step.
      const contact = wasAir && before.vy < 0 && (s.grounded || s.vy > 0) && !boosted;
      if (contact) {
        const steep = Math.abs(before.vy) > 0.364 * Math.abs(before.vx);
        (steep ? keptSteep : keptShallow).push(Math.sqrt(s.vx * s.vx + s.vy * s.vy) / Math.max(1e-6, Math.sqrt(before.vx * before.vx + before.vy * before.vy)));
        if (!s.grounded) count++;
        if (air > 2) hops.push(air / 120);
        air = 0;
      }
    }
    bounces.push(count);
  }
  const mean = (l: number[]): string => (l.length === 0 ? '-' : (l.reduce((a, b) => a + b, 0) / l.length).toFixed(2));
  console.log(`\n== feel: ${n} skilled throws ==`);
  console.log(`airtime per hop (s)  mean ${mean(hops)}  median ${quantile([...hops].sort((a, b) => a - b), 0.5).toFixed(2)}`);
  console.log(`bounces per throw    mean ${mean(bounces)}`);
  console.log(`speed kept           shallow ${mean(keptShallow)} (n=${keptShallow.length})  steep ${mean(keptSteep)} (n=${keptSteep.length})`);
  console.log(`top speed (m/s)      ${top.toFixed(1)}`);
}

/** Passive throws against the bot and against the best of several bots on the same skilled throws. */
function controlReport(): void {
  const rng = createRng('sim-report/control');
  const passive: number[] = [];
  const bot: number[] = [];
  const best: number[] = [];
  const flaps: number[] = [];
  const slams: number[] = [];
  const stars: number[] = [];
  const pStars: number[] = [];
  const pLines: number[] = [];
  const lines: number[] = [];
  const secs: number[] = [];
  const groundShare: number[] = [];
  const stretches: number[] = [];
  const finals: number[] = [];
  let backwards = 0;
  let combo3 = 0;
  let fever = 0;
  let lavaBot = 0;
  let lavaPassive = 0;
  let frenzy = 0;
  const frenzyMetres: number[] = [];
  const frenzyTaps: number[] = [];
  const inputCounts: number[] = [];
  const noDives: number[] = [];
  let diveWins = 0;
  const first0 = BOTS[0];
  if (first0 === undefined) throw new Error('no bots');
  for (let i = 0; i < TAP_SEARCH_THROWS; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const base = randomRecord(rng, day, SKILLED);
    const plainRun = simulate(base, field);
    passive.push(plainRun.distance);
    pStars.push(plainRun.events.filter((e) => e.type === 'star').length);
    pLines.push(plainRun.events.filter((e) => e.type === 'starLine').length);
    const results = BOTS.map((b) => playBot(base, field, b));
    const first = results[0];
    if (first === undefined) throw new Error('no bots');
    bot.push(first.distance);
    flaps.push(first.events.filter((e) => e.type === 'tap').length);
    slams.push(first.events.filter((e) => e.type === 'blast' && e.slam).length);
    stars.push(first.events.filter((e) => e.type === 'star').length);
    lines.push(first.events.filter((e) => e.type === 'starLine').length);
    best.push(Math.max(...results.map((r) => r.distance)));
    // DIVE pays (gameplay review 1, item 4): the same bot without ground dives, on the same launch.
    const noDive = playBot(base, field, { ...first0, diveReach: 0 }).distance;
    noDives.push(noDive);
    if (first.distance > noDive) diveWins++;
    // Pace and endings of the bot throw: replayed tick by tick.
    const rec = { ...base, inputs: first.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
    const st = createState(rec, field);
    let cursor = 0;
    let ground = 0;
    let maxX = st.x;
    let back = false;
    // Ground slides: each stretch on the ground, from the landing to the take-off or rest (metres).
    let slideFrom = -1;
    while (!st.atRest) {
      const next = rec.inputs[cursor];
      const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
      if (input !== null) cursor++;
      const x0 = st.x;
      step(st, { input });
      if (st.grounded) ground++;
      if (st.grounded && slideFrom < 0) slideFrom = x0;
      else if (slideFrom >= 0 && (!st.grounded || st.atRest)) {
        stretches.push(st.x - slideFrom);
        if (st.atRest) finals.push(st.x - slideFrom);
        slideFrom = -1;
      }
      maxX = Math.max(maxX, st.x);
      if (maxX - st.x > 3) back = true;
    }
    if (back) backwards++;
    // Real seconds: one presentation pace, air and ground (FLIGHT_PACE 1.3; R9-A).
    secs.push(st.tick / 120 / 1.3);
    groundShare.push(ground / Math.max(1, st.tick));
    const comboMax = Math.max(0, ...first.events.map((e) => ('combo' in e ? e.combo : 0)));
    if (comboMax >= 3) combo3++;
    if (first.events.some((e) => e.type === 'feverStart')) fever++;
    // FRENZY: how often, the metres flown in it, and its free pushes.
    let fx = -1;
    let fm = 0;
    for (const e of first.events) {
      if (e.type === 'frenzyStart') fx = e.x;
      else if (e.type === 'frenzyEnd' && fx >= 0) {
        fm += e.x - fx;
        fx = -1;
      }
    }
    if (first.events.some((e) => e.type === 'frenzyStart')) {
      frenzy++;
      frenzyMetres.push(fm);
      frenzyTaps.push(first.events.filter((e) => e.type === 'tap' && e.frenzy === true).length);
    }
    inputCounts.push(rec.inputs.length);
    if (first.events.some((e) => e.type === 'lava')) lavaBot++;
    if (plainRun.events.some((e) => e.type === 'lava')) lavaPassive++;
  }
  const med = (l: number[]): string => quantile([...l].sort((a, b) => a - b), 0.5).toFixed(1);
  const mean = (l: number[]): string => (l.reduce((a, b) => a + b, 0) / l.length).toFixed(2);
  const pct = (n: number): string => ((100 * n) / TAP_SEARCH_THROWS).toFixed(1);
  console.log(`\n== control: ${TAP_SEARCH_THROWS} skilled throws ==`);
  console.log(`median distance  passive ${med(passive)}  bot ${med(bot)}  best of ${BOTS.length} bots ${med(best)}`);
  console.log(`bot dive pays    the bot beats itself without ground dives in ${pct(diveWins)}% of paired throws (target 65%); no-dive median ${med(noDives)}`);
  console.log(`bot per throw    flaps ${mean(flaps)}  slams ${mean(slams)}  stars ${mean(stars)}  full lines ${mean(lines)}`);
  console.log(`passive throw    stars ${mean(pStars)}  full lines ${mean(pLines)}`);
  const q = (l: number[], p: number): string => quantile([...l].sort((a, b) => a - b), p).toFixed(1);
  console.log(`bot pace         median ${med(secs)} s real (pace 1.3), p90 ${q(secs, 0.9)} s, p99 ${q(secs, 0.99)} s, longest ${Math.max(...secs).toFixed(1)} s, over 25 s ${pct(secs.filter((x) => x > 25).length)}%, ground share median ${(Number(med(groundShare)) * 100).toFixed(0)}%`);
  console.log(`bot endings      x decreasing over 3 m in ${pct(backwards)}% of throws`);
  console.log(`bot slides (m)   per landing median ${med(stretches)} p90 ${q(stretches, 0.9)} (n=${stretches.length}, ${(stretches.length / TAP_SEARCH_THROWS).toFixed(1)} per throw)  final slide median ${med(finals)} p10 ${q(finals, 0.1)} p90 ${q(finals, 0.9)}`);
  console.log(`bot combos       combo 3+ in ${pct(combo3)}%  fever in ${pct(fever)}%`);
  console.log(`bot FRENZY       in ${pct(frenzy)}% of throws; metres flown in it median ${frenzyMetres.length > 0 ? med(frenzyMetres) : '-'}, max ${Math.max(0, ...frenzyMetres).toFixed(0)}; free pushes median ${frenzyTaps.length > 0 ? med(frenzyTaps) : '-'}, max ${Math.max(0, ...frenzyTaps)}; inputs per throw max ${Math.max(...inputCounts)} (limit ${MAX_INPUTS})`);
  console.log(`lava lakes       a burn in ${pct(lavaBot)}% of bot throws, ${pct(lavaPassive)}% of passive throws`);
  const reach = (z: number): string => ((100 * bot.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / bot.length).toFixed(1);
  console.log(`bot reaches      zone 4 ${reach(3)}%  zone 6 ${reach(5)}%  zone 8 ${reach(7)}%  Beyond ${reach(8)}%  field end ${((100 * bot.filter((d) => d >= FIELD_LENGTH - 1).length) / bot.length).toFixed(1)}%`);
}

/**
 * The first drop of a throw: whether a bomb blasts before the first ground
 * contact after the launch, and whether one blasts within FIRST_DROP_AFTER
 * seconds after that contact. Replays the record tick by tick.
 */
const FIRST_DROP_AFTER = 1.5;
function firstDrop(record: ThrowRecord, field: Field): { before: boolean; after: boolean } {
  const s = createState(record, field);
  let cursor = 0;
  let contact = -1;
  while (!s.atRest) {
    const next = record.inputs[cursor];
    const input = next !== undefined && next.tick === s.tick + 1 ? next.kind : null;
    if (input !== null) cursor++;
    const wasAir = !s.grounded;
    const n0 = s.events.length;
    step(s, { input });
    const blast = s.events.slice(n0).some((e) => e.type === 'blast' || e.type === 'jackpot');
    if (contact < 0) {
      if (blast) return { before: true, after: false };
      if (wasAir && s.y <= heightAt(field.terrain, s.craters, s.x) + FLIER_RADIUS + 1e-9) contact = s.tick;
    } else {
      if (blast) return { before: false, after: true };
      if (s.tick - contact > FIRST_DROP_AFTER * TICKS_PER_SECOND) break;
    }
  }
  return { before: false, after: false };
}

/** First-drop shares for random throws (uniform aim, half tap once), skilled throws with no flight input, and the bot. */
function firstDropReport(): void {
  const rng = createRng('sim-report/first-drop');
  const n = 3000;
  const rows: [string, (day: string, field: Field) => ThrowRecord][] = [
    ['random', (day, field) => {
      const base = randomRecord(rng, day, UNIFORM);
      return nextInt(rng, 0, 1) === 1 ? { ...base, inputs: [{ tick: nextInt(rng, 1, airWindow(simulate(base, field))), kind: 'flap' as const }] } : base;
    }],
    ['skilled', (day) => randomRecord(rng, day, SKILLED)],
    ['bot', (day, field) => {
      const base = randomRecord(rng, day, SKILLED);
      const bot = BOTS[0];
      if (bot === undefined) throw new Error('no bots');
      const r = playBot(base, field, bot);
      return { ...base, inputs: r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
    }],
  ];
  console.log(`\n== first drop: ${n} throws per profile ==`);
  for (const [name, make] of rows) {
    let before = 0;
    let after = 0;
    const count = name === 'bot' ? n / 5 : n;
    for (let i = 0; i < count; i++) {
      const day = pick(rng, DAYS);
      const field = generateField(day);
      const r = firstDrop(make(day, field), field);
      if (r.before) before++;
      if (r.after) after++;
    }
    const pct = (k: number): string => ((100 * k) / count).toFixed(1).padStart(5);
    console.log(`  ${name.padEnd(8)} blast before first contact ${pct(before)}%  blast within ${FIRST_DROP_AFTER} s after it ${pct(after)}%  either ${pct(before + after)}%  (n=${count})`);
  }
}

/** Sections to print: all by default, or those named on the command line. */
const only = process.argv.slice(2);
const want = (name: string): boolean => only.length === 0 || only.includes(name);
/** The client's launch verdict (GameScene): gold power and the gold angle band make PERFECT. */
type Grade = 'LOW' | 'GOOD' | 'GREAT' | 'PERFECT';
const GRADES: readonly Grade[] = ['LOW', 'GOOD', 'GREAT', 'PERFECT'];
function grade(record: ThrowRecord, band: { lo: number; hi: number } | null): Grade {
  const goldPower = record.power >= LAUNCH.goldPowerFrom;
  const goldAngle = band !== null && record.angle >= band.lo && record.angle <= band.hi;
  return goldPower && goldAngle ? 'PERFECT' : goldPower || goldAngle ? 'GREAT' : record.power >= 600 ? 'GOOD' : 'LOW';
}

/**
 * Does the aim matter? Passive throws (no flight input) with uniform power
 * and angle, graded like the client's verdict: the median per grade, and the
 * correlation of the grade (LOW 0 .. PERFECT 3) with the distance.
 */
function aimReport(): void {
  const rng = createRng('sim-report/aim');
  const n = 6000;
  const bands = new Map<string, { lo: number; hi: number } | null>();
  const by = new Map<Grade, number[]>(GRADES.map((g) => [g, []]));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const rec = randomRecord(rng, day, UNIFORM);
    const key = `${day}/${rec.flier}`;
    if (!bands.has(key)) bands.set(key, perfectAngleBand(field, rec.flier));
    const g = grade(rec, bands.get(key) ?? null);
    const d = simulate(rec, field).distance;
    by.get(g)?.push(d);
    xs.push(GRADES.indexOf(g));
    ys.push(d);
  }
  const med = (l: number[]): number => (l.length === 0 ? 0 : quantile([...l].sort((a, b) => a - b), 0.5));
  const low = med(by.get('LOW') ?? []);
  const top = med([...(by.get('GREAT') ?? []), ...(by.get('PERFECT') ?? [])]);
  console.log(`\n== aim: ${n} passive throws, uniform power and angle, graded like the launch verdict ==`);
  console.log(`median by grade    ${GRADES.map((g) => `${g} ${med(by.get(g) ?? []).toFixed(0)} (n=${by.get(g)?.length ?? 0})`).join('  ')}`);
  console.log(`GREAT or PERFECT median / LOW median ${(top / Math.max(1, low)).toFixed(2)}  correlation of grade with distance r = ${pearson(xs, ys).toFixed(3)}`);
}

/**
 * Does the aim matter in active play? The same graded launches (uniform power
 * and angle) flown by the first bot: the median per grade, and GREAT or
 * PERFECT against LOW (review 3, defect 5: luck beat skill).
 */
function activeAimReport(): void {
  const rng = createRng('sim-report/active-aim');
  const n = Number(process.env.ACTIVE_AIM_N ?? 1500) || 1500;
  // The player's bot: BOOST only, as DIVE left the game.
  const b = BOOST_BOT;
  const bands = new Map<string, { lo: number; hi: number } | null>();
  const by = new Map<Grade, number[]>(GRADES.map((g) => [g, []]));
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const rec = randomRecord(rng, day, UNIFORM);
    const key = `${day}/${rec.flier}`;
    if (!bands.has(key)) bands.set(key, perfectAngleBand(field, rec.flier));
    by.get(grade(rec, bands.get(key) ?? null))?.push(playBot(rec, field, b).distance);
  }
  const med = (l: number[]): number => (l.length === 0 ? 0 : quantile([...l].sort((a, c) => a - c), 0.5));
  const low = med(by.get('LOW') ?? []);
  const top = med([...(by.get('GREAT') ?? []), ...(by.get('PERFECT') ?? [])]);
  console.log(`\n== active aim: ${n} boost bot throws, uniform power and angle, graded like the launch verdict ==`);
  console.log(`median by grade    ${GRADES.map((g) => `${g} ${med(by.get(g) ?? []).toFixed(0)} (n=${by.get(g)?.length ?? 0})`).join('  ')}`);
  console.log(`GREAT or PERFECT median / LOW median ${(top / Math.max(1, low)).toFixed(2)}  (target 1.4 or more)`);
}

/**
 * Does the aim matter for every flier of the cast (review 4, defect 1)? For
 * each roster flier: AIM_CAST_N passive and AIM_CAST_BOT bot throws with
 * uniform power and angle, graded like the launch verdict. Per row: the
 * median per grade, GREAT or PERFECT against LOW (target 1.4 or more), and
 * the correlation of the grade with the distance (target 0.3 or more).
 * AIM_CAST_ONLY=knight,pig limits the rows.
 */
function aimCastReport(): void {
  const n = Number(process.env.AIM_CAST_N ?? 1500) || 1500;
  const nb = Number(process.env.AIM_CAST_BOT ?? 500) || 500;
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  const fields = new Map(DAYS.map((d) => [d, generateField(d)]));
  const med = (l: number[]): number => (l.length === 0 ? 0 : quantile([...l].sort((a, c) => a - c), 0.5));
  console.log(`\n== aim per flier: ${n} passive and ${nb} bot throws each, uniform power and angle ==`);
  const misses: string[] = [];
  const only = (process.env.AIM_CAST_ONLY ?? '').split(',').filter((x) => x !== '');
  for (const flier of ROSTER.filter((r) => only.length === 0 || only.includes(r))) {
    const bands = new Map<string, { lo: number; hi: number } | null>();
    for (const [mode, count] of [['passive', n], ['bot', nb]] as const) {
      const rng = createRng(`sim-report/aim-cast/${mode}`);
      const by = new Map<Grade, number[]>(GRADES.map((g) => [g, []]));
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i < count; i++) {
        const day = pick(rng, DAYS);
        const field = fields.get(day);
        if (field === undefined) throw new Error('no field');
        const rec: ThrowRecord = { ...randomRecord(rng, day, UNIFORM), flier };
        if (!bands.has(day)) bands.set(day, perfectAngleBand(field, flier));
        const g = grade(rec, bands.get(day) ?? null);
        const d = mode === 'bot' ? playBot(rec, field, b).distance : simulate(rec, field).distance;
        by.get(g)?.push(d);
        xs.push(GRADES.indexOf(g));
        ys.push(d);
      }
      const ratio = med([...(by.get('GREAT') ?? []), ...(by.get('PERFECT') ?? [])]) / Math.max(1, med(by.get('LOW') ?? []));
      const r = pearson(xs, ys);
      if (ratio < 1.4 || r < 0.3) misses.push(`${flier} ${mode}`);
      console.log(`  ${flier.padEnd(7)} ${mode.padEnd(7)} ${GRADES.map((g) => `${g} ${med(by.get(g) ?? []).toFixed(0).padStart(4)}`).join('  ')}  top/LOW ${ratio.toFixed(2)}  r ${r.toFixed(3)}`);
    }
  }
  console.log(`  below target (top/LOW 1.4, r 0.3): ${misses.length === 0 ? 'none' : misses.join(', ')}`);
}

/**
 * Slow endings (review 4, defect 7): uniform passive throws, the seconds from
 * the last time he slid slower than GROUND.lonelySpeed to rest, split by
 * whether a bomb near the ground lies within GROUND.lonelyLook metres ahead
 * of the rest point (the "almost" case) or not (target: rest within about 1 s).
 */
function endingsReport(): void {
  const rng = createRng('sim-report/endings');
  const n = Number(process.env.ENDINGS_N ?? 3000) || 3000;
  const near: number[] = [];
  const alone: number[] = [];
  const slides: number[] = [];
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const st = createState(randomRecord(rng, day, UNIFORM), field);
    let from = -1;
    let landX = st.x;
    let was = false;
    while (!st.atRest) {
      step(st, { input: null });
      if (st.grounded && !was) landX = st.x;
      was = st.grounded;
      const sp = Math.sqrt(st.vx * st.vx + st.vy * st.vy);
      if (!st.grounded || sp >= GROUND.lonelySpeed) from = -1;
      else if (from < 0) from = st.tick;
    }
    slides.push(st.x - landX);
    if (from < 0) continue;
    const t = (st.tick - from) / TICKS_PER_SECOND;
    const bomb = field.objects.some((o, k) => !st.consumed[k] && !isSky(o) && o.x > st.x && o.x <= st.x + GROUND.lonelyLook && o.y - heightAt(field.terrain, st.craters, o.x) <= GROUND.lonelyClear + 2);
    (bomb ? near : alone).push(t);
  }
  console.log(`\n== slow endings: ${n} uniform passive throws, seconds below ${GROUND.lonelySpeed} m/s on the ground before rest ==`);
  console.log(`  no bomb within ${GROUND.lonelyLook} m  ${summary(alone, 2)}  (n=${alone.length})`);
  console.log(`  a bomb within reach   ${summary(near, 2)}  (n=${near.length})`);
  console.log(`  final slide (m), from the last landing to rest  ${summary(slides, 2)}  under 1.5 m ${((100 * slides.filter((d) => d < 1.5).length) / Math.max(1, slides.length)).toFixed(1)}%`);
}

/**
 * Quiet time (review 3, defect 6): the share of a bot throw's moving time,
 * per zone, in which nothing has acted for QUIET_S seconds of sim time (no
 * blast, spring, rocket, cannon, pad, cluster pop, star, or gem). Zones past
 * the Edge are grouped per loop. Target under 25% in every zone.
 */
const QUIET_S = 2.5;

/**
 * Quiet time where few bot throws go (the Edge, the Beyond, the loops):
 * passive flights dropped into each zone mid-flight (about 15 m up at 55 m/s
 * forward, 15 m/s up), QUIET_FAR_N per zone, with the same quiet rule.
 */
function quietFarReport(): void {
  const rng = createRng('sim-report/quiet-far');
  const n = Number(process.env.QUIET_FAR_N ?? 150) || 150;
  const ACT = new Set<SimEventType>(['blast', 'spring', 'rocketStart', 'rocketEnd', 'cannonFire', 'padBounce', 'clusterPop', 'jackpot', 'star', 'gem']);
  console.log(`\n== quiet time far: ${n} passive mid-flight drops per zone, share of moving time with nothing acting for ${QUIET_S} s ==`);
  const zones = dayZonesFor(DAYS[0] ?? '2026-11-12').filter((z) => z.startM >= 650 && z.startM < 13000);
  for (const z of zones) {
    let quiet = 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const day = pick(rng, DAYS);
      const field = generateField(day);
      const st = createState({ day, flier: pick(rng, dailyCast(day)), power: 900, angle: 400, inputs: [] }, field);
      st.x = z.startM + (nextInt(rng, 0, 1000) / 1000) * (z.endM - z.startM) * 0.6;
      st.y = heightAt(field.terrain, [], st.x) + 15;
      st.vx = 55;
      st.vy = 15;
      let last = st.tick;
      while (!st.atRest && st.tick < 30 * TICKS_PER_SECOND) {
        const n0 = st.events.length;
        step(st, { input: null });
        if (st.events.slice(n0).some((e) => ACT.has(e.type))) last = st.tick;
        if (st.grounded && Math.abs(st.vx) < 15) continue;
        total++;
        if ((st.tick - last) / TICKS_PER_SECOND > QUIET_S) quiet++;
      }
    }
    const tag = loopAt(z.startM) === 0 ? 'first pass' : `loop ${loopAt(z.startM)}`;
    console.log(`  ${z.name.padEnd(24)} ${tag.padEnd(10)} from ${String(z.startM).padStart(5)} m  quiet ${((100 * quiet) / Math.max(1, total)).toFixed(0).padStart(3)}%`);
  }
}
function quietReport(): void {
  const rng = createRng('sim-report/quiet');
  const n = Number(process.env.QUIET_N ?? 600) || 600;
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  const quiet = new Map<string, number>();
  const total = new Map<string, number>();
  const ACT = new Set<SimEventType>(['blast', 'spring', 'rocketStart', 'rocketEnd', 'cannonFire', 'padBounce', 'clusterPop', 'jackpot', 'star', 'gem']);
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const base = randomRecord(rng, day, SKILLED);
    const r = playBot(base, field, b);
    const rec: ThrowRecord = { ...base, inputs: r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
    const st = createState(rec, field);
    let cursor = 0;
    let last = 0;
    while (!st.atRest) {
      const next = rec.inputs[cursor];
      const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
      if (input !== null) cursor++;
      const n0 = st.events.length;
      step(st, { input });
      if (st.events.slice(n0).some((e) => ACT.has(e.type))) last = st.tick;
      // The last slow creep to rest is the ending's suspense, not dull flight.
      if (st.grounded && Math.abs(st.vx) < 15) continue;
      const loop = loopAt(st.x);
      const key = loop === 0 ? `zone ${zoneIndexAt(st.x) + 1}` : `loop ${loop}`;
      total.set(key, (total.get(key) ?? 0) + 1);
      if ((st.tick - last) / TICKS_PER_SECOND > QUIET_S) quiet.set(key, (quiet.get(key) ?? 0) + 1);
    }
  }
  console.log(`\n== quiet time: ${n} skilled bot throws, share of moving time with nothing acting for ${QUIET_S} s ==`);
  const keys = [...total.keys()].sort((a, c) => (a.startsWith('zone') === c.startsWith('zone') ? Number(a.split(' ')[1]) - Number(c.split(' ')[1]) : a.startsWith('zone') ? -1 : 1));
  for (const k of keys) console.log(`  ${k.padEnd(8)} quiet ${((100 * (quiet.get(k) ?? 0)) / Math.max(1, total.get(k) ?? 0)).toFixed(0).padStart(3)}%  (${((total.get(k) ?? 0) / TICKS_PER_SECOND / n).toFixed(1)} s per throw)`);
}

/** Second throws on the craters of a first throw: none may run to the time cap (review 2, defect 1). */
function craterReport(): void {
  const rng = createRng('sim-report/craters');
  const n = 1000;
  let capped = 0;
  const secs: number[] = [];
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const first = simulate(randomRecord(rng, day, SKILLED), field);
    const r = simulate(randomRecord(rng, day, UNIFORM), field, first.craters);
    if (r.ticks >= MAX_TICKS) capped++;
    secs.push(r.ticks / TICKS_PER_SECOND);
  }
  console.log(`\n== craters: ${n} second throws on a first throw's craters ==`);
  console.log(`duration (s)       ${summary(secs)}  timed out ${((100 * capped) / n).toFixed(2)}%`);
}

/** The thing an event met, as a key (`kind:index`), or null for an event that met nothing. */
function metKey(e: SimResult['events'][number], field: Field): string | null {
  if (e.type === 'nearMiss') return null;
  if ('object' in e) return `o:${e.object}:${field.objects[e.object]?.kind ?? '?'}`;
  if ('creature' in e) return `c:${e.creature}:${field.creatures?.[e.creature]?.kind ?? '?'}`;
  if ('hero' in e) return `h:${e.hero}`;
  if ('lava' in e) return `l:${e.lava}`;
  if ('vent' in e) return `v:${e.vent}`;
  if ('mirror' in e) return `m:${e.mirror}`;
  if (e.type === 'dragonBoard') return 'dragon';
  return null;
}

/**
 * REVIEW-9 and REVIEW-11: "every throw of a day is the same". Per day, one first-time player throws the day's five
 * scored throws (uniform aim, no taps), each on the craters of the ones before (as verifyThrow replays them). Counts
 * the distinct things met in the first VARIETY_S seconds across the five, and how often a throw's first thing met is
 * one an earlier throw of the day met first. Throw k flies on throwField(field, k) (vary.ts); VARY_OFF=1 keeps every
 * throw on the generated field, for the numbers before that rule. VARIETY_N players per day (10).
 */
const VARIETY_S = 5;
/** Plain bombs and sky bombs: not set pieces. */
const PLAIN: ReadonlySet<string> = new Set(['pot', 'keg', 'giantKeg', 'jackpot', 'gull', 'mine', 'cloud', 'puff', 'geese', 'meteor']);
function varietyReport(): void {
  const players = Number(process.env.VARIETY_N ?? 10) || 10;
  const rng = createRng('sim-report/variety');
  const distinct: number[] = [];
  const total: number[] = [];
  const kinds: number[] = [];
  const dist: number[] = [];
  let repeatFirst = 0;
  let firsts = 0;
  for (const day of DAYS) {
    const field = generateField(day);
    for (let p = 0; p < players; p++) {
      let craters: Crater[] = [];
      const seen = new Set<string>();
      const pieces = new Set<string>();
      const firstSeen = new Set<string>();
      let met = 0;
      for (let k = 0; k < SCORED_PER_DAY; k++) {
        const thrown = process.env.VARY_OFF === '1' ? field : throwField(field, k);
        const r = simulate(randomRecord(rng, day, UNIFORM), thrown, craters);
        craters = r.craters;
        dist.push(r.distance);
        let first: string | null = null;
        for (const e of r.events) {
          if (e.tick > VARIETY_S * TICKS_PER_SECOND) break;
          const key = metKey(e, thrown);
          if (key === null) continue;
          first ??= key;
          seen.add(key);
          met++;
          const kind = key.split(':')[2] ?? key.split(':')[0] ?? key;
          if (!PLAIN.has(kind)) pieces.add(key.startsWith('o:') || key.startsWith('c:') ? kind : (key.split(':')[0] ?? key));
        }
        if (first !== null) {
          firsts++;
          if (firstSeen.has(first)) repeatFirst++;
          firstSeen.add(first);
        }
      }
      distinct.push(seen.size);
      kinds.push(pieces.size);
      total.push(met);
    }
  }
  console.log(`\n== variety: ${players} first-time players per day, ${SCORED_PER_DAY} scored throws each, first ${VARIETY_S} s ==`);
  console.log(`distinct things met across the five   ${summary(distinct)}`);
  console.log(`set-piece kinds met across the five    ${summary(kinds)}  mean ${(kinds.reduce((a, b) => a + b, 0) / kinds.length).toFixed(2)}`);
  console.log(`meetings across the five              ${summary(total)}`);
  console.log(`first thing met repeats an earlier    ${((100 * repeatFirst) / Math.max(1, firsts)).toFixed(1)}% of throws that met one (n=${firsts})`);
  console.log(`distance (m)                          ${summary(dist)}`);
}

/**
 * REVIEW-12 #7: two throws of a day stopped at the same post. Per day (30 days) and bot (casual, boost), SPOT_N players
 * throw the five scored throws (skilled aim), throw k on throwField(field, k) (VARY_OFF=1: all on the generated field).
 * Prints the share of throw pairs of one player's day whose stop points are within SPOT_M m, the distinct things met
 * across the five, the median distance and the zone reach. The bots do not see craters (bot.ts).
 */
const SPOT_M = 30;
const SPOT_DAYS = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));
function sameSpotReport(): void {
  const players = Number(process.env.SPOT_N ?? 4) || 4;
  const off = process.env.VARY_OFF === '1';
  console.log(`\n== same-spot stops: ${SPOT_DAYS.length} days, ${players} players per day, ${SCORED_PER_DAY} scored throws, skilled aim${off ? ' (VARY_OFF)' : ''} ==`);
  const bots: [string, (r: ThrowRecord, f: Field) => SimResult][] = [
    ['casual', (r, f) => playCasual(r, f)],
    ['boost', (r, f) => playBot(r, f, BOOST_BOT)],
  ];
  for (const [name, play] of bots) {
    const rng = createRng(`sim-report/spot/${name}`);
    let pairs = 0;
    let close = 0;
    let farPairs = 0;
    let farClose = 0;
    const distinct: number[] = [];
    const dist: number[] = [];
    let z4 = 0;
    let z6 = 0;
    let z8 = 0;
    for (const day of SPOT_DAYS) {
      const field = generateField(day);
      for (let p = 0; p < players; p++) {
        const stops: number[] = [];
        const seen = new Set<string>();
        for (let k = 0; k < SCORED_PER_DAY; k++) {
          const thrown = off ? field : throwField(field, k);
          const r = play(randomRecord(rng, day, SKILLED), thrown);
          stops.push(r.distance);
          dist.push(r.distance);
          const z = zoneIndexAt(r.distance);
          if (z >= 3) z4++;
          if (z >= 5) z6++;
          if (z >= 7) z8++;
          for (const e of r.events) {
            const key = metKey(e, thrown);
            if (key !== null) seen.add(key);
          }
        }
        distinct.push(seen.size);
        for (let a = 0; a < stops.length; a++)
          for (let b = a + 1; b < stops.length; b++) {
            const near = Math.abs((stops[a] ?? 0) - (stops[b] ?? 0)) <= SPOT_M;
            pairs++;
            if (near) close++;
            if (Math.min(stops[a] ?? 0, stops[b] ?? 0) >= 700) {
              farPairs++;
              if (near) farClose++;
            }
          }
      }
    }
    const n = dist.length;
    console.log(`${name.padEnd(7)} pairs within ${SPOT_M} m ${((100 * close) / pairs).toFixed(1)}% (both past 700 m: ${((100 * farClose) / Math.max(1, farPairs)).toFixed(1)}% of ${farPairs})  distinct met ${summary(distinct, 0)}`);
    console.log(`        distance ${summary(dist, 0)}  zone 4 ${((100 * z4) / n).toFixed(1)}%  zone 6 ${((100 * z6) / n).toFixed(1)}%  zone 8 ${((100 * z8) / n).toFixed(1)}%`);
  }
}

/**
 * One row per daily twist, each on the report's DAYS with that twist forced
 * (and a row with none), so the rows compare the same fields: passive, bot,
 * and random-throw medians, the bot's zone reach and field end, the skilled
 * first drop, and bot throws at the time cap. TWIST_N throws per row (400).
 */
function twistReport(): void {
  const n = Number(process.env.TWIST_N ?? 400) || 400;
  const ids: (TwistId | null)[] = [null, ...TWIST_IDS];
  console.log(`\n== twists: ${n} throws per row, the report's days with each twist forced ==`);
  for (const id of ids) {
    const rng = createRng('sim-report/twists');
    const fields = new Map(DAYS.map((d) => [d, generateField(d, [], id)]));
    const passive: number[] = [];
    const random: number[] = [];
    const bot: number[] = [];
    let drop = 0;
    let capped = 0;
    for (let i = 0; i < n; i++) {
      const day = pick(rng, DAYS);
      const field = fields.get(day);
      if (field === undefined) throw new Error('no field');
      const skilled = randomRecord(rng, day, SKILLED);
      passive.push(simulate(skilled, field).distance);
      random.push(simulate(randomRecord(rng, day, UNIFORM), field).distance);
      const b = BOTS[0];
      if (b === undefined) throw new Error('no bots');
      const r = playBot(skilled, field, b);
      bot.push(r.distance);
      if (r.ticks >= MAX_TICKS) capped++;
      const fd = firstDrop(skilled, field);
      if (fd.before || fd.after) drop++;
    }
    const med = (l: number[]): string => quantile([...l].sort((a, b) => a - b), 0.5).toFixed(0).padStart(5);
    const reach = (z: number): string => ((100 * bot.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / n).toFixed(0).padStart(3);
    const end = ((100 * bot.filter((d) => d >= FIELD_LENGTH - 1).length) / n).toFixed(1);
    console.log(`  ${(id ?? 'none').padEnd(12)} passive ${med(passive)}  bot ${med(bot)}  random ${med(random)}  bot zone 4/6/8 ${reach(3)}/${reach(5)}/${reach(7)}%  field end ${end}%  first drop ${((100 * drop) / n).toFixed(0)}%  bot at time cap ${((100 * capped) / n).toFixed(1)}%`);
  }
}

/**
 * The daily themes (docs/themes.md): each built theme forced on the report's DAYS against a plain day (the same days
 * with none). Casual player (playCasual on skilled aims): the hero thing met (any, and the first one inside 400 m),
 * where the first one met is, median distance, air time, zone 8; the boost bot's pace (real s at pace 1.3); and the
 * thing the theme names, measured: bombs that are giants, gravity, the second bounce's height against the first
 * landing's on a plain day, the slide above GROUND.glideTop, the wind. THEME_N throws per row (BALANCE_N, else 1200).
 */
/**
 * A controlled bounce: the knight thrown (power 900, angle 500) over a flat empty field with the theme (its physics
 * only, no things), the heights (m) of his first two bounces after the first landing.
 */
function flatBounces(id: TwistId | null, day: string): number[] {
  const field = { day, wind: 0, length: FIELD_LENGTH, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: id === 'slippery' ? [{ x0: 0, x1: FIELD_LENGTH }] : [], ...(id === null ? {} : { twist: id }) };
  const st = createState({ day, flier: 'knight', power: 900, angle: 500, inputs: [] }, field);
  const out: number[] = [];
  let apex = 0;
  let hits = 0;
  while (!st.atRest && out.length < 3 && st.tick < 120 * 60) {
    step(st, { input: null });
    apex = Math.max(apex, st.y);
    const h = st.events.filter((e) => e.type === 'groundHit').length;
    if (h > hits) {
      // The flight before the first ground hit is the throw; the rises after it are the bounces.
      if (hits > 0) out.push(apex);
      hits = h;
      apex = 0;
    }
  }
  return out.slice(0, 2);
}

/** Theme-era days for the themes report (on and after THEME_ANCHOR): earlier days keep the legacy twist rules. DAYS_FROM: the report's DAYS instead. */
const THEME_DAYS = process.env.DAYS_FROM !== undefined ? DAYS : Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 10, 21 + i * 3)).toISOString().slice(0, 10));

function themesReport(): void {
  const DAYS = THEME_DAYS;
  const n = Number(process.env.THEME_N ?? process.env.BALANCE_N ?? 1200) || 1200;
  console.log(`\n== themes: ${n} casual throws per row, the report's days with each theme forced, against a plain day ==`);
  // THEME_ONLY=slippery: that theme alone against plain (a comma list for several).
  const only = process.env.THEME_ONLY?.split(',');
  for (const id of ([null, ...THEME_IDS] as (TwistId | null)[]).filter((t) => only === undefined || t === null || only.includes(t))) {
    const rng = createRng('sim-report/themes');
    const t0 = Date.now();
    // THROW_K=k: each field as throw k flies it (vary.ts throwField).
    const tk = process.env.THROW_K;
    const fields = new Map(DAYS.map((d) => [d, tk === undefined ? generateField(d, [], id) : throwField(generateField(d, [], id), Number(tk))]));
    const genMs = (Date.now() - t0) / DAYS.length;
    // THEME_HEROES=0: the theme's physics and field alone, without its hero things.
    if (process.env.THEME_HEROES === '0') for (const [d, f] of fields) fields.set(d, { ...f, heroes: [] });
    const casual: number[] = [];
    const air: number[] = [];
    const pace: number[] = [];
    const firstAt: number[] = [];
    let met = 0;
    let metEarly = 0;
    let heroCount = 0;
    const slide: number[] = [];
    const bounceRise: number[] = [];
    for (let i = 0; i < n; i++) {
      const day = pick(rng, DAYS);
      const field = fields.get(day);
      if (field === undefined) throw new Error('no field');
      const sk = randomRecord(rng, day, SKILLED);
      const cr = playCasual(sk, field);
      casual.push(cr.distance);
      const heroes = cr.events.filter((e) => e.type === 'hero');
      heroCount += heroes.length;
      const h0 = heroes[0];
      if (h0 !== undefined) {
        met++;
        firstAt.push(h0.x);
        if (h0.x < 400) metEarly++;
      }
      // Air time, slides above glideTop, and bounce heights: step the casual record.
      const rec = { ...sk, inputs: cr.events.filter((e) => e.type === 'tap').map((e) => ({ tick: e.tick, kind: 'flap' as const })) };
      const st = createState(rec, field);
      let cursor = 0;
      let airTicks = 0;
      let slideFrom = -1;
      let lastGround = false;
      let apex = -Infinity;
      let landings = 0;
      while (!st.atRest) {
        const next = rec.inputs[cursor];
        const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
        if (input !== null) cursor++;
        step(st, { input });
        if (!st.grounded) {
          airTicks++;
          apex = Math.max(apex, st.y - heightAt(field.terrain, [], st.x));
        } else if (!lastGround) {
          landings++;
          // The rise of the first bounce after the first landing against the flight before it.
          if (landings === 2 && apex > 0) bounceRise.push(apex);
          apex = -Infinity;
        }
        const v = Math.hypot(st.vx, st.vy);
        if (st.grounded && v > GROUND.glideTop && slideFrom < 0) slideFrom = st.x;
        if (slideFrom >= 0 && (!st.grounded || v <= GROUND.glideTop)) {
          slide.push(st.x - slideFrom);
          slideFrom = -1;
        }
        lastGround = st.grounded;
      }
      air.push(airTicks / TICKS_PER_SECOND);
      const br = playBot(sk, field, BOOST_BOT);
      const brec = { ...sk, inputs: br.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
      const bs = createState(brec, field);
      let bc = 0;
      while (!bs.atRest) {
        const next = brec.inputs[bc];
        const input = next !== undefined && next.tick === bs.tick + 1 ? next.kind : null;
        if (input !== null) bc++;
        step(bs, { input });
      }
      pace.push(bs.tick / TICKS_PER_SECOND / 1.3);
    }
    const srt = (l: number[]): number[] => [...l].sort((a, b) => a - b);
    const med = (l: number[]): number => (l.length === 0 ? NaN : quantile(srt(l), 0.5));
    const pct = (k: number): string => ((100 * k) / n).toFixed(1);
    const z8 = pct(casual.filter((d) => d >= (TIER_STARTS[7] ?? 0)).length);
    const anyField = fields.get(DAYS[0] ?? '');
    const bombs = [...fields.values()].flatMap((f) => f.objects.filter((o) => o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg'));
    const giants = bombs.filter((o) => o.kind === 'giantKeg').length;
    const heroesPer = [...fields.values()].map((f) => (f.heroes ?? []).length);
    const firstHero = [...fields.values()].map((f) => f.heroes?.[0]?.x ?? NaN);
    const name = id === null ? 'plain' : themeName(id);
    console.log(`  ${name.padEnd(17)} casual median ${med(casual).toFixed(0).padStart(5)} m  air ${med(air).toFixed(1)} s  zone 8 ${z8.padStart(5)}%  pace p50/p99 ${quantile(srt(pace), 0.5).toFixed(1)}/${quantile(srt(pace), 0.99).toFixed(1)} s`);
    console.log(`  ${''.padEnd(17)} hero met ${pct(met)}%  first inside 400 m ${pct(metEarly)}%  first met at median ${med(firstAt).toFixed(0)} m  heroes met per throw ${(heroCount / n).toFixed(2)}  heroes per field ${med(heroesPer)}  first hero at median ${med(firstHero).toFixed(0)} m`);
    console.log(`  ${''.padEnd(17)} bombs giant ${((100 * giants) / Math.max(1, bombs.length)).toFixed(0)}%  gravity x${overridesOf(id, DAYS[0]).gravityScale}  wind median ${med([...fields.values()].map((f) => f.wind)).toFixed(0)} m/s  first bounce rise median ${med(bounceRise).toFixed(1)} m  flat drop bounce 1/2 ${flatBounces(id, DAYS[0] ?? '').map((h) => h.toFixed(1)).join('/')} m  slide above glideTop median ${med(slide).toFixed(1)} m p90 ${quantile(srt(slide), 0.9).toFixed(0)} m  field ${genMs.toFixed(0)} ms${anyField === undefined ? '' : ''}`);
    // Batch 2's named things: hanging (balloon) bombs per field, zones with the day's thing, charges at launch.
    const hanging = med([...fields.values()].map((f) => f.objects.filter((o) => (o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg') && o.y - heightAt(f.terrain, [], o.x) > OBJECTS[o.kind].r + 0.5).length));
    const ez = overridesOf(id, DAYS[0]).everyZone;
    const zoneShare = ez === null ? '-' : `${[...fields.values()].reduce((a, f) => a + dayZones(f.day, FIELD_LENGTH).filter((z) => f.objects.some((o) => o.kind === ez && o.x >= z.startM && o.x < z.endM)).length, 0)}/${[...fields.values()].reduce((a, f) => a + dayZones(f.day, FIELD_LENGTH).length, 0)}`;
    const startCharges = createState({ day: DAYS[0] ?? '', flier: 'knight', power: 900, angle: 400, inputs: [] }, anyField ?? generateField(DAYS[0] ?? '')).charges;
    console.log(`  ${''.padEnd(17)} hanging bombs per field median ${hanging}  zones with ${ez ?? 'the thing'} ${zoneShare}  charges at launch ${startCharges}`);
  }
}

/**
 * The special items (RIDES): how often a skilled bot throw meets each kind,
 * and the distance it adds: the same record replayed on the field without
 * that object (the inputs stay the same, so the gain is approximate).
 */
function ridesReport(): void {
  const rng = createRng('sim-report/rides');
  const n = Number(process.env.RIDES_N ?? 1000) || 1000;
  // The special items, and the transformation bubbles (FORMS).
  const kinds = ['cannon', 'pad', 'cluster', 'formBall', 'formBouncy', 'formBird', 'formRocket'] as const;
  const hits = new Map<string, number>(kinds.map((k) => [k, 0]));
  const reached = new Map<string, number>(kinds.map((k) => [k, 0]));
  const gains = new Map<string, number[]>(kinds.map((k) => [k, []]));
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const base = randomRecord(rng, day, SKILLED);
    const r = playBot(base, field, b);
    const rec: ThrowRecord = { ...base, inputs: r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
    field.objects.forEach((o, k) => {
      if (!(kinds as readonly string[]).includes(o.kind)) return;
      if (r.distance >= o.x) reached.set(o.kind, (reached.get(o.kind) ?? 0) + 1);
      const met = r.events.some((e) => 'object' in e && e.object === k);
      if (!met) return;
      hits.set(o.kind, (hits.get(o.kind) ?? 0) + 1);
      const without: Field = { ...field, objects: field.objects.filter((_, j) => j !== k) };
      gains.get(o.kind)?.push(r.distance - simulate(rec, without).distance);
    });
  }
  console.log(`\n== rides: ${n} skilled bot throws ==`);
  for (const k of kinds) {
    const g = gains.get(k) ?? [];
    const med = g.length === 0 ? 0 : quantile([...g].sort((p, q) => p - q), 0.5);
    console.log(`  ${k.padEnd(8)} met in ${((100 * (hits.get(k) ?? 0)) / n).toFixed(1)}% of throws (${(((hits.get(k) ?? 0) / Math.max(1, reached.get(k) ?? 0)) * 100).toFixed(0)}% of those that passed one)  median distance gain ${med.toFixed(0)} m`);
  }
}

/**
 * Rare far items (user, 2026-11-16): per zone, the special items and
 * transformation bubbles per field, how many are grand (FieldObject.grand),
 * how often a skilled bot throw that reaches the zone meets one there, and
 * the median distance a meeting adds (the record replayed without it).
 */
function rareReport(): void {
  const rng = createRng('sim-report/rare');
  const n = Number(process.env.RARE_N ?? 1000) || 1000;
  const kinds = new Set(['cannon', 'pad', 'cluster', 'formBall', 'formBouncy', 'formBird', 'formRocket']);
  const zoneOf = (x: number): number => Math.min(TIER_STARTS.length - 1, tierAt(x));
  const rows = TIER_STARTS.length;
  const perField = new Array<number>(rows).fill(0);
  const grand = new Array<number>(rows).fill(0);
  for (const day of DAYS)
    for (const o of generateField(day).objects)
      if (kinds.has(o.kind)) {
        perField[zoneOf(o.x)]! += 1;
        if ((o.grand ?? 0) > 0) grand[zoneOf(o.x)]! += 1;
      }
  const reached = new Array<number>(rows).fill(0);
  const met = new Array<number>(rows).fill(0);
  const gains: number[][] = Array.from({ length: rows }, () => []);
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const base = randomRecord(rng, day, SKILLED);
    const r = playBot(base, field, b);
    const rec: ThrowRecord = { ...base, inputs: r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
    for (let z = 0; z < rows; z++) if (r.distance >= (TIER_STARTS[z] ?? 0)) reached[z]! += 1;
    field.objects.forEach((o, k) => {
      if (!kinds.has(o.kind) || !r.events.some((e) => 'object' in e && e.object === k)) return;
      const z = zoneOf(o.x);
      met[z]! += 1;
      const without: Field = { ...field, objects: field.objects.filter((_, j) => j !== k) };
      gains[z]!.push(r.distance - simulate(rec, without).distance);
    });
  }
  console.log(`\n== rare far items: specials and bubbles per zone, ${DAYS.length} fields, ${n} skilled bot throws ==`);
  for (let z = 1; z < rows; z++) {
    const g = gains[z] ?? [];
    const med = g.length === 0 ? 0 : quantile([...g].sort((p, q) => p - q), 0.5);
    console.log(`  zone ${String(z + 1).padStart(2)} from ${String(TIER_STARTS[z]).padStart(5)} m  per field ${((perField[z] ?? 0) / DAYS.length).toFixed(2)}  grand ${((grand[z] ?? 0) / DAYS.length).toFixed(2)}  met by ${(((met[z] ?? 0) / Math.max(1, reached[z] ?? 0)) * 100).toFixed(0).padStart(3)}% of throws that reach it  median gain ${med.toFixed(0).padStart(4)} m (n=${g.length})`);
  }
}

/**
 * Sky bombs (SKY): per field, how many of each kind; how often a skilled
 * bot throw and a passive one hit each kind; and the distance a hit adds:
 * the same record replayed on the field without that object (approximate,
 * as for the rides).
 */
function skyReport(): void {
  const rng = createRng('sim-report/sky');
  const n = Number(process.env.SKY_N ?? 1000) || 1000;
  const kinds = ['gull', 'mine', 'cloud', 'puff', 'geese', 'meteor'] as const;
  const perField = new Map<string, number>(kinds.map((k) => [k, 0]));
  for (const day of DAYS) for (const o of generateField(day).objects) if (perField.has(o.kind)) perField.set(o.kind, (perField.get(o.kind) ?? 0) + 1);
  const hits = new Map<string, number>(kinds.map((k) => [k, 0]));
  const passiveHits = new Map<string, number>(kinds.map((k) => [k, 0]));
  const gains = new Map<string, number[]>(kinds.map((k) => [k, []]));
  const perThrow: number[] = [];
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const base = randomRecord(rng, day, SKILLED);
    const p = simulate(base, field);
    const r = playBot(base, field, b);
    const rec: ThrowRecord = { ...base, inputs: r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
    let count = 0;
    for (const e of p.events) {
      const o = e.type === 'blast' ? field.objects[e.object] : undefined;
      if (o !== undefined && passiveHits.has(o.kind)) passiveHits.set(o.kind, (passiveHits.get(o.kind) ?? 0) + 1);
    }
    for (const e of r.events) {
      const o = e.type === 'blast' ? field.objects[e.object] : undefined;
      if (o === undefined || e.type !== 'blast' || !hits.has(o.kind)) continue;
      count++;
      hits.set(o.kind, (hits.get(o.kind) ?? 0) + 1);
      const without: Field = { ...field, objects: field.objects.filter((_, j) => j !== e.object) };
      gains.get(o.kind)?.push(r.distance - simulate(rec, without).distance);
    }
    perThrow.push(count);
  }
  console.log(`\n== sky: ${DAYS.length} fields, ${n} skilled throws (bot and passive) ==`);
  console.log(`per field        ${kinds.map((k) => `${k} ${((perField.get(k) ?? 0) / DAYS.length).toFixed(1)}`).join('  ')}`);
  console.log(`bot sky hits     per throw ${(perThrow.reduce((a, c) => a + c, 0) / n).toFixed(2)}  throws with one or more ${((100 * perThrow.filter((c) => c > 0).length) / n).toFixed(1)}%`);
  for (const k of kinds) {
    const g = gains.get(k) ?? [];
    const med = g.length === 0 ? 0 : quantile([...g].sort((p, q) => p - q), 0.5);
    const mean = g.length === 0 ? 0 : g.reduce((a, c) => a + c, 0) / g.length;
    console.log(`  ${k.padEnd(6)} bot hits per throw ${((hits.get(k) ?? 0) / n).toFixed(2)}  passive ${((passiveHits.get(k) ?? 0) / n).toFixed(2)}  distance gain per hit median ${med.toFixed(0)} m  mean ${mean.toFixed(0)} m`);
  }
}

/**
 * The dragon ride (SKY_DRAGON): over 60 days (dragons are rare, 20 days
 * hold too few), how many fields have a dragon, how often a skilled throw
 * rides it (passive and the bot), and the distance a ride adds: the same
 * record replayed on the field without the dragon. The passive gain is
 * exact; the bot's is approximate (its dash input is dropped in the replay).
 */
function dragonReport(): void {
  const rng = createRng('sim-report/dragon');
  const n = Number(process.env.DRAGON_N ?? 3000) || 3000;
  const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));
  const fields = new Map(days.map((d) => [d, generateField(d)]));
  const withDragon = days.filter((d) => fields.get(d)?.dragon !== undefined).length;
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  let botRides = 0;
  let passiveRides = 0;
  let onDragonDays = 0;
  let dashes = 0;
  const pGains: number[] = [];
  const bGains: number[] = [];
  const places: number[] = [];
  const rideLen: number[] = [];
  for (let i = 0; i < n; i++) {
    const day = pick(rng, days);
    const field = fields.get(day);
    if (field === undefined) continue;
    const base = randomRecord(rng, day, SKILLED);
    if (field.dragon === undefined) continue;
    onDragonDays++;
    const without: Field = { ...field };
    delete without.dragon;
    const p = simulate(base, field);
    const pb = p.events.find((e) => e.type === 'dragonBoard');
    if (pb !== undefined) {
      passiveRides++;
      pGains.push(p.distance - simulate(base, without).distance);
      places.push(pb.x);
      const toss = p.events.find((e) => e.type === 'dragonToss');
      if (toss !== undefined) rideLen.push(toss.x - pb.x);
    }
    const r = playBot(base, field, b);
    const board = r.events.find((e) => e.type === 'dragonBoard');
    if (board === undefined) continue;
    botRides++;
    if (r.events.some((e) => e.type === 'dragonDash')) dashes++;
    const dashTicks = new Set(r.events.filter((e) => e.type === 'dragonDash').map((e) => e.tick));
    const rec: ThrowRecord = { ...base, inputs: r.events.filter((e) => (e.type === 'tap' && !dashTicks.has(e.tick)) || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : (e.type as 'diveStart' | 'diveEnd') })) };
    bGains.push(r.distance - simulate(rec, without).distance);
  }
  const med = (l: number[]): string => (l.length === 0 ? '-' : quantile([...l].sort((a, c) => a - c), 0.5).toFixed(0));
  const q = (l: number[], p: number): string => (l.length === 0 ? '-' : quantile([...l].sort((a, c) => a - c), p).toFixed(0));
  const all = n;
  console.log(`\n== dragon ride: ${days.length} fields, ${n} skilled throws (passive and bot) ==`);
  console.log(`fields with a dragon ${withDragon} of ${days.length}; throws on a dragon day ${((100 * onDragonDays) / all).toFixed(1)}%`);
  console.log(`rides    passive ${((100 * passiveRides) / all).toFixed(2)}% of all throws (${((100 * passiveRides) / Math.max(1, onDragonDays)).toFixed(1)}% on dragon days)  bot ${((100 * botRides) / all).toFixed(2)}% (${((100 * botRides) / Math.max(1, onDragonDays)).toFixed(1)}% on dragon days)`);
  console.log(`gain     passive median ${med(pGains)} m  p10 ${q(pGains, 0.1)}  p90 ${q(pGains, 0.9)} (n=${pGains.length})  bot median ${med(bGains)} m (n=${bGains.length}, approximate)`);
  console.log(`ride     metres on its back median ${med(rideLen)}  boarding x median ${med(places)} m  p10 ${q(places, 0.1)}  p90 ${q(places, 0.9)}  bot dashed in ${botRides === 0 ? 0 : ((100 * dashes) / botRides).toFixed(0)}% of rides`);
}

/** Star lines: lines and stars per field, and how often skilled throws (passive and the bot) complete a line. */
function starsReport(): void {
  const rng = createRng('sim-report/stars');
  const n = Number(process.env.STARS_N ?? 1000) || 1000;
  let lines = 0;
  let starsInField = 0;
  for (const day of DAYS) {
    const f = generateField(day);
    lines += new Set(f.stars.map((st) => st.line)).size;
    starsInField += f.stars.length;
  }
  let passiveLine = 0;
  let botLine = 0;
  let passiveStars = 0;
  let botStars = 0;
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const rec = randomRecord(rng, day, SKILLED);
    const p = simulate(rec, field);
    const r = playBot(rec, field, b);
    if (p.events.some((e) => e.type === 'starLine')) passiveLine++;
    if (r.events.some((e) => e.type === 'starLine')) botLine++;
    passiveStars += p.events.filter((e) => e.type === 'star').length;
    botStars += r.events.filter((e) => e.type === 'star').length;
  }
  const pct = (k: number): string => ((100 * k) / n).toFixed(1);
  console.log(`\n== stars: ${DAYS.length} fields, ${n} skilled throws ==`);
  console.log(`per field        lines ${(lines / DAYS.length).toFixed(1)}  stars ${(starsInField / DAYS.length).toFixed(0)}`);
  console.log(`complete a line  passive ${pct(passiveLine)}%  bot ${pct(botLine)}%`);
  console.log(`stars per throw  passive ${(passiveStars / n).toFixed(2)}  bot ${(botStars / n).toFixed(2)}`);
}

/**
 * Daily missions for a skilled player: on each of MISSIONS_DAYS days, SCORED_PER_DAY (five)
 * scored bot throws with skilled launches (one flier per day), each replayed
 * on the craters of the ones before. For every kind and slot of the mission
 * table, the share of days it would be done; and the crown (all three of
 * the day's own missions) share.
 */
function missionsReport(): void {
  const days = Number(process.env.MISSIONS_DAYS ?? 300) || 300;
  const rng = createRng('sim-report/missions');
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  const kinds = Object.keys(MISSION_TABLE) as MissionKind[];
  const done = new Map<string, number>();
  let crowns = 0;
  for (let d = 0; d < days; d++) {
    const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
    const field = generateField(day);
    const flier = pick(rng, dailyCast(day));
    const band = perfectAngleBand(field, flier);
    const throws: ThrowSummary[] = [];
    let craters: Crater[] = [];
    for (let k = 0; k < SCORED_PER_DAY; k++) {
      const base: ThrowRecord = { ...randomRecord(rng, day, SKILLED), flier };
      const bot = playBot(base, field, b);
      const rec: ThrowRecord = { ...base, inputs: bot.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
      const r = simulate(rec, field, craters);
      craters = r.craters;
      throws.push(summarizeThrow(rec, r, band));
    }
    for (const kind of kinds)
      MISSION_TABLE[kind].targets.forEach((target, slot) => {
        if (target === null) return;
        const st = evaluateMissions([{ kind, target, label: '' }], throws);
        if (st.missions[0]?.done === true) done.set(`${kind}/${slot}`, (done.get(`${kind}/${slot}`) ?? 0) + 1);
      });
    if (evaluateMissions(dailyMissions(day), throws).crown) crowns++;
  }
  console.log(`\n== missions: ${days} days, ${SCORED_PER_DAY} skilled bot throws per day ==`);
  for (const kind of kinds)
    MISSION_TABLE[kind].targets.forEach((target, slot) => {
      if (target === null) return;
      const label = missionLabel(kind, target, '2027-01-01');
      console.log(`  ${['easy  ', 'medium', 'hard  '][slot]} ${kind.padEnd(8)} ${String(target).padStart(3)}  done on ${((100 * (done.get(`${kind}/${slot}`) ?? 0)) / days).toFixed(0).padStart(3)}% of days  (${label})`);
    });
  console.log(`  crown (all three of the day's missions) on ${((100 * crowns) / days).toFixed(0)}% of days`);
}

/**
 * The daily cast: each roster flier on the same CAST_DAYS days and the same
 * skilled launches, flown by the first bot. Per flier: passive and bot
 * medians, zone reach, and the bot median per twist (best twist named).
 * Also how often each flier is in the day's three over a year.
 */
function castReport(): void {
  const days = Number(process.env.CAST_DAYS ?? 140) || 140;
  const per = Number(process.env.CAST_THROWS ?? 12) || 12;
  const b = BOTS[0];
  if (b === undefined) throw new Error('no bots');
  const list = Array.from({ length: days }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i * 2)).toISOString().slice(0, 10));
  const fields = list.map((d) => generateField(d));
  const med = (l: number[]): number => quantile([...l].sort((a, c) => a - c), 0.5);
  console.log(`\n== cast: ${ROSTER.length} fliers, ${days} days x ${per} skilled throws, bot 1 ==`);
  const rows: { id: string; bot: number }[] = [];
  const want = (process.env.CAST_ONLY ?? '').split(',').filter((x) => x !== '');
  for (const id of ROSTER.filter((r) => want.length === 0 || want.includes(r))) {
    const rng = createRng('sim-report/cast');
    const passive: number[] = [];
    const bot: number[] = [];
    const byTwist = new Map<string, number[]>();
    fields.forEach((field, k) => {
      const day = list[k] ?? '';
      const tw = twistForDay(day)?.id ?? 'none';
      for (let i = 0; i < per; i++) {
        const base: ThrowRecord = { ...randomRecord(rng, day, SKILLED), flier: id };
        passive.push(simulate(base, field).distance);
        const d = playBot(base, field, b).distance;
        bot.push(d);
        byTwist.set(tw, [...(byTwist.get(tw) ?? []), d]);
      }
    });
    const reach = (z: number): string => ((100 * bot.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / bot.length).toFixed(0);
    // Best twist: the twist where this flier's median beats its own overall median by the largest share.
    const all = med(bot);
    const tw = [...byTwist].filter(([t]) => t !== 'none').map(([t, l]) => [t, med(l) / all] as const).sort((a, c) => c[1] - a[1]);
    const best = tw[0];
    rows.push({ id, bot: all });
    console.log(`  ${id.padEnd(7)} ${TRAIT[id].padEnd(8)} passive ${med(passive).toFixed(0).padStart(4)}  bot ${all.toFixed(0).padStart(4)}  zone 4 ${reach(3).padStart(3)}%  zone 6 ${reach(5).padStart(3)}%  zone 8 ${reach(7).padStart(3)}%  best twist ${best === undefined ? '-' : `${best[0]} (+${((best[1] - 1) * 100).toFixed(0)}%)`}`);
  }
  const lo = Math.min(...rows.map((r) => r.bot));
  const hi = Math.max(...rows.map((r) => r.bot));
  console.log(`  spread of bot medians: ${lo.toFixed(0)} to ${hi.toFixed(0)} m, ${(((hi - lo) / lo) * 100).toFixed(1)}% (target under 12%)`);
  const seen = new Map<string, number>();
  for (let d = 0; d < 365; d++) for (const id of dailyCast(new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10))) seen.set(id, (seen.get(id) ?? 0) + 1);
  console.log(`  days in the cast over 2027: ${ROSTER.map((id) => `${id} ${seen.get(id) ?? 0}`).join('  ')}`);
}

/**
 * The zone creatures (creatures.ts): for skilled throws played by the first
 * bot, how often each kind is met (of the throws that passed one), the bot's
 * median gain on throws that met it (against the same bot on the field
 * without creatures), and the zone reach with and without creatures.
 */
function creaturesReport(): void {
  const rng = createRng('sim-report/creatures');
  // The player's bot: BOOST only, as DIVE left the game.
  const bot = BOOST_BOT;
  const met = new Map<string, number>();
  const passed = new Map<string, number>();
  const gains = new Map<string, number[]>();
  const withC: number[] = [];
  const without: number[] = [];
  const perThrow: number[] = [];
  const pGains = new Map<string, number[]>();
  let passiveMeets = 0;
  for (let i = 0; i < TAP_SEARCH_THROWS; i++) {
    const day = pick(rng, DAYS);
    const field = generateField(day);
    const bare: Field = { ...field };
    delete bare.creatures;
    const base = randomRecord(rng, day, SKILLED);
    const a = playBot(base, field, bot);
    const b = playBot(base, bare, bot);
    withC.push(a.distance);
    without.push(b.distance);
    const pa = simulate(base, field);
    const pKinds = new Set<string>();
    for (const e of pa.events) if (e.type === 'creature' || e.type === 'creatureGrab') pKinds.add(e.kind);
    if (pKinds.size > 0) {
      passiveMeets++;
      const pb = simulate(base, bare).distance;
      for (const k of pKinds) pGains.set(k, [...(pGains.get(k) ?? []), pa.distance - pb]);
    }
    const hits = a.events.filter((e) => e.type === 'creature');
    perThrow.push(hits.length);
    const kinds = new Set<string>();
    for (const e of hits) if (e.type === 'creature') kinds.add(e.kind);
    for (const c of field.creatures ?? []) if (c.x < a.distance) passed.set(c.kind, (passed.get(c.kind) ?? 0) + 1);
    for (const k of kinds) {
      met.set(k, (met.get(k) ?? 0) + 1);
      gains.set(k, [...(gains.get(k) ?? []), a.distance - b.distance]);
    }
  }
  const med = (l: number[]): number => (l.length === 0 ? 0 : quantile([...l].sort((x, y) => x - y), 0.5));
  const reach = (l: number[], z: number): string => ((100 * l.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / l.length).toFixed(1);
  console.log(`\n== creatures: ${TAP_SEARCH_THROWS} skilled throws, boost bot; and passive pairs ==`);
  console.log(`median distance  with ${med(withC).toFixed(1)}  without ${med(without).toFixed(1)}`);
  console.log(`zone reach with     zone 4 ${reach(withC, 3)}%  zone 6 ${reach(withC, 5)}%  zone 8 ${reach(withC, 7)}%`);
  console.log(`zone reach without  zone 4 ${reach(without, 3)}%  zone 6 ${reach(without, 5)}%  zone 8 ${reach(without, 7)}%`);
  console.log(`creatures met per throw  mean ${(perThrow.reduce((x, y) => x + y, 0) / perThrow.length).toFixed(2)}; passive throws meeting one ${((100 * passiveMeets) / TAP_SEARCH_THROWS).toFixed(1)}%`);
  for (const [k, n] of [...passed].sort()) {
    const m = met.get(k) ?? 0;
    const pg = pGains.get(k) ?? [];
    console.log(`  ${k.padEnd(8)} met in ${String(m).padStart(4)} throws (${((100 * m) / Math.max(1, n)).toFixed(0).padStart(3)}% of passes)  median gain ${med(gains.get(k) ?? []).toFixed(0).padStart(4)} m  mean ${((gains.get(k) ?? []).reduce((x, y) => x + y, 0) / Math.max(1, m)).toFixed(0).padStart(4)} m;  passive met ${String(pg.length).padStart(4)}  median gain ${med(pg).toFixed(0).padStart(4)} m`);
  }
}

/** Events that act on him: after the last of these, the rest of the throw is the empty tail. */
const ACTS: ReadonlySet<SimEventType> = new Set<SimEventType>(['blast', 'jackpot', 'bounce', 'lift', 'spring', 'padBounce', 'cannonFire', 'rocketEnd', 'clusterPop', 'formStart', 'creature', 'lava', 'dragonToss'] as SimEventType[]);
const BLASTS: ReadonlySet<SimEventType> = new Set<SimEventType>(['blast', 'jackpot']);
/** Seconds of sim time from the last event that acted on him (or the launch) to rest. */
function tailSeconds(r: SimResult, only: ReadonlySet<SimEventType> = ACTS): number {
  let last = 0;
  for (const e of r.events) if (only.has(e.type)) last = Math.max(last, e.tick);
  return (r.ticks - last) / TICKS_PER_SECOND;
}

/**
 * Balance (review 6, items 1 to 4): the empty tail (last act to rest) of
 * uniform passive and bot throws, the first random throw (uniform passive),
 * PERFECT launches with no input (distance, FRENZY and LEGEND shares), and
 * the bot's pace. BALANCE_N throws per row.
 */
/**
 * REVIEW-10 defect 1: whether the last `span` m before the stop hold nothing at all that he could meet on the ground or
 * near it: no ground or low bomb, ride or element (sky kinds left out), no creature, vent, mirror, or lava lake.
 */
const EMPTY_TAIL_M = 150;
function emptyTailField(field: Field, stop: number, span = EMPTY_TAIL_M): boolean {
  const inside = (x: number): boolean => x >= stop - span && x <= stop;
  if (field.objects.some((o) => !isSky(o) && inside(o.x))) return false;
  if ((field.creatures ?? []).some((c) => inside(c.x))) return false;
  if ((field.vents ?? []).some((v) => inside(v.x)) || (field.mirrors ?? []).some((m) => inside(m.x))) return false;
  return !(field.lavas ?? []).some((l) => l.x1 >= stop - span && l.x0 <= stop);
}

function balanceReport(): void {
  const n = Number(process.env.BALANCE_N ?? 1200) || 1200;
  const rng = createRng('sim-report/balance');
  const b = BOOST_BOT;
  // THROW_K=0: each day's field as throw k flies it (vary.ts throwField; from EARLY_SINCE no throw flies the generated field).
  const tk = process.env.THROW_K;
  const fields = new Map(DAYS.map((d) => [d, tk === undefined ? generateField(d) : throwField(generateField(d), Number(tk))]));
  const bands = new Map<string, { lo: number; hi: number } | null>();
  const passive: number[] = [];
  const active: number[] = [];
  const casual: number[] = [];
  const casualCombo: number[] = [];
  /** BOOST's worth (2026-11-19): the casual player's distance with its taps against the same aim with none. */
  const tapGain: number[] = [];
  /** Creature rides per casual throw (CRIDES): the share with one, and the count. */
  const casualRides: number[] = [];
  /** Throws that met any creature (touch, grab or ride): the boost bot's (the active player) and the casual player's. */
  let botMetAny = 0;
  let casualMetAny = 0;
  /** Casual throws whose last EMPTY_TAIL_M m before the stop hold no object (emptyTailField). */
  let casualEmptyTail = 0;
  /**
   * The same endings with the glide's goals (GLIDE_STARS): a post counts when he slid past it slowly in those metres (a
   * sim postPass, POST_GOAL.speed), a collectible when a glide trail star stands there; and the trail stars collected
   * in the final glide (after the last event that acted on him, ACTS).
   */
  let tailObjOrPost = 0;
  let tailObjOrStar = 0;
  let tailAny = 0;
  const glideGot: number[] = [];
  const trailGot: number[] = [];
  /** Per biome and day: casual throws that reached the zone, and those that met its creature in it. */
  const zoneMeet = new Map<string, { reached: number; met: number }>();
  /** The same per slot in the day's order (zone 1 is always the Camp). */
  const slotMeet: { reached: number; met: number }[] = [];
  /** The random tapper (REVIEW-9): its distance, and its gain against the same aim with no taps. */
  const randomTap: number[] = [];
  const randomGain: number[] = [];
  const pace: number[] = [];
  /** The boost bot's throws with their real time, for PACE_DUMP=n (the n slowest). */
  const slow: { real: number; day: string; dist: number; ground: number; tail: number; combo: number; rides: number; blasts: number; order: string }[] = [];
  const tailP: number[] = [];
  const tailB: number[] = [];
  const blastP: number[] = [];
  const blastB: number[] = [];
  const first: number[] = [];
  const firstTut: number[] = [];
  const perfect: number[] = [];
  let pFrenzy = 0;
  let pLegend = 0;
  let pFever = 0;
  let pCount = 0;
  for (let i = 0; i < n; i++) {
    const day = pick(rng, DAYS);
    const field = fields.get(day);
    if (field === undefined) throw new Error('no field');
    const uRec = randomRecord(rng, day, UNIFORM);
    const u = simulate(uRec, field);
    first.push(u.distance);
    // The tutorial's first throw: one BOOST on the first fall (tutorial.ts holds the BOOST step until a push), here at
    // three quarters of the way to the first ground contact.
    firstTut.push(simulate({ ...uRec, inputs: [{ tick: Math.max(1, Math.round(airWindow(u) * 0.75)), kind: 'flap' }] }, field).distance);
    tailP.push(tailSeconds(u));
    if (u.events.some((e) => BLASTS.has(e.type))) blastP.push(tailSeconds(u, BLASTS));
    const sk = randomRecord(rng, day, SKILLED);
    const br = playBot(sk, field, b);
    passive.push(simulate(sk, field).distance);
    active.push(br.distance);
    const cr = playCasual(sk, field);
    casual.push(cr.distance);
    casualCombo.push(Math.max(0, ...cr.events.map((e) => ('combo' in e ? e.combo : 0))));
    casualRides.push(cr.events.filter((e) => e.type === 'creatureRide').length);
    const metAny = (r: SimResult): boolean => r.events.some((e) => e.type === 'creature' || e.type === 'creatureRide' || e.type === 'creatureGrab');
    if (metAny(br)) botMetAny++;
    if (metAny(cr)) casualMetAny++;
    {
      const empty = emptyTailField(field, cr.distance);
      if (empty) casualEmptyTail++;
      const lo = cr.distance - EMPTY_TAIL_M;
      const post = cr.events.some((e) => e.type === 'postPass' && e.x >= lo);
      const star = field.stars.some((st) => st.ground === true && st.x >= lo && st.x <= cr.distance);
      if (!empty || post) tailObjOrPost++;
      if (!empty || star) tailObjOrStar++;
      if (!empty || post || star) tailAny++;
      let lastAct = 0;
      for (const e of cr.events) if (ACTS.has(e.type)) lastAct = Math.max(lastAct, e.tick);
      const ground = cr.events.filter((e) => e.type === 'star' && field.stars[e.star]?.ground === true);
      trailGot.push(ground.length);
      glideGot.push(ground.filter((e) => e.tick > lastAct).length);
    }
    // Per zone of the day's first pass: reached by this casual throw, and its creature met there.
    for (const [slot, z] of dayZonesFor(day).slice(0, BEYOND_TIER).entries()) {
      if (cr.distance < z.startM + 12) continue;
      const met = cr.events.some((e) => (e.type === 'creature' || e.type === 'creatureRide' || e.type === 'creatureGrab') && (field.creatures?.[e.creature]?.x ?? -1) >= z.startM && (field.creatures?.[e.creature]?.x ?? -1) < z.endM);
      const key = `${z.id}|${day}`;
      const row = zoneMeet.get(key) ?? { reached: 0, met: 0 };
      row.reached++;
      if (met) row.met++;
      zoneMeet.set(key, row);
      const sr = slotMeet[slot] ?? { reached: 0, met: 0 };
      sr.reached++;
      if (met) sr.met++;
      slotMeet[slot] = sr;
    }
    {
      const none = simulate(sk, field).distance;
      tapGain.push((cr.distance - none) / Math.max(1, none));
      const rt = playRandomTaps(sk, field).distance;
      randomTap.push(rt);
      randomGain.push((rt - none) / Math.max(1, none));
    }
    // Real seconds as in the control section: one pace, air and ground (1.3).
    {
      const rec = { ...sk, inputs: br.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
      const st = createState(rec, field);
      let cursor = 0;
      let real = 0;
      let ground = 0;
      while (!st.atRest) {
        const next = rec.inputs[cursor];
        const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
        if (input !== null) cursor++;
        step(st, { input });
        real += 1 / 120 / 1.3;
        if (st.grounded) ground++;
      }
      pace.push(real);
      slow.push({
        real,
        day,
        dist: br.distance,
        ground: ground / Math.max(1, st.tick),
        tail: tailSeconds(br),
        combo: Math.max(0, ...br.events.map((e) => ('combo' in e ? e.combo : 0))),
        rides: br.events.filter((e) => e.type === 'creatureRide' || e.type === 'dragonBoard' || e.type === 'rocketStart' || e.type === 'cannonIn').length,
        blasts: br.events.filter((e) => BLASTS.has(e.type)).length,
        order: dayZonesFor(day).slice(1, 7).map((z) => z.id).join(','),
      });
    }
    tailB.push(tailSeconds(br));
    if (br.events.some((e) => BLASTS.has(e.type))) blastB.push(tailSeconds(br, BLASTS));
    const flier = pick(rng, dailyCast(day));
    const key = `${day}/${flier}`;
    if (!bands.has(key)) bands.set(key, perfectAngleBand(field, flier));
    const band = bands.get(key) ?? null;
    if (band === null) continue;
    const rec: ThrowRecord = { day, flier, power: nextInt(rng, LAUNCH.goldPowerFrom, INPUT_MAX), angle: nextInt(rng, band.lo, band.hi), inputs: [] };
    const r = simulate(rec, field);
    perfect.push(r.distance);
    pCount++;
    const top = Math.max(0, ...r.events.map((e) => ('combo' in e ? e.combo : 0)));
    if (top >= 5) pFever++;
    if (top >= 10) pFrenzy++;
    if (top >= 12) pLegend++;
  }
  const pct = (k: number, of: number): string => ((100 * k) / Math.max(1, of)).toFixed(1);
  const medOf = (l: number[]): number => quantile([...l].sort((x, y) => x - y), 0.5);
  const reach = (z: number): string => ((100 * active.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / active.length).toFixed(1);
  console.log(`\n== balance: ${n} throws per row; bot = boost bot (no dive) ==`);
  const reachC = (z: number): string => ((100 * casual.filter((d) => d >= (TIER_STARTS[z] ?? 0)).length) / casual.length).toFixed(1);
  console.log(`casual player (m)                 median ${medOf(casual).toFixed(1)}  mean ${(casual.reduce((a, b) => a + b, 0) / Math.max(1, casual.length)).toFixed(0)}  p10 ${quantile([...casual].sort((x, y) => x - y), 0.1).toFixed(0)}  p90 ${quantile([...casual].sort((x, y) => x - y), 0.9).toFixed(0)}  zone 4 ${reachC(3)}%  zone 6 ${reachC(5)}%  zone 8 ${reachC(7)}%  best combo median x${medOf(casualCombo)}  x7+ ${pct(casualCombo.filter((c) => c >= 7).length, casualCombo.length)}%`);
  console.log(`casual empty end                  last ${EMPTY_TAIL_M} m before the stop hold no object in ${pct(casualEmptyTail, casual.length)}% of throws (target 35% or less)`);
  console.log(`casual end, goals in last ${EMPTY_TAIL_M} m  object or slow post pass ${pct(tailObjOrPost, casual.length)}%  object or trail star ${pct(tailObjOrStar, casual.length)}%  any of them ${pct(tailAny, casual.length)}%  (target 85% with stars)`);
  console.log(`glide stars (casual)              final glide median ${medOf(glideGot)}  p25 ${quantile([...glideGot].sort((x, y) => x - y), 0.25)}  p75 ${quantile([...glideGot].sort((x, y) => x - y), 0.75)}  whole throw median ${medOf(trailGot)}  (target final glide 4 or more)`);
  console.log(`casual rides                      ride in ${pct(casualRides.filter((r) => r > 0).length, casualRides.length)}% of throws  2+ ${pct(casualRides.filter((r) => r > 1).length, casualRides.length)}%  mean ${(casualRides.reduce((a, r) => a + r, 0) / Math.max(1, casualRides.length)).toFixed(2)}`);
  console.log(`creature met (any, per throw)      boost bot ${pct(botMetAny, n)}%  casual ${pct(casualMetAny, n)}%  (target: an active throw meets one in 90% or more)`);
  {
    const byZone = new Map<string, { days: number; metDays: number; reached: number; met: number }>();
    for (const [key, r] of zoneMeet) {
      const id = key.split('|')[0] ?? '';
      const z = byZone.get(id) ?? { days: 0, metDays: 0, reached: 0, met: 0 };
      z.days++;
      if (r.met * 2 >= r.reached) z.metDays++;
      z.reached += r.reached;
      z.met += r.met;
      byZone.set(id, z);
    }
    console.log(`creature met per zone (casual)    zone: days reached, days met (half or more of its throws), %; throws met %`);
    for (const [id, z] of [...byZone].sort((a, b) => a[0].localeCompare(b[0])))
      console.log(`  ${id.padEnd(10)} days ${String(z.days).padStart(3)}  met ${String(z.metDays).padStart(3)}  ${pct(z.metDays, z.days).padStart(5)}%   throws ${pct(z.met, z.reached).padStart(5)}% (n=${z.reached})`);
  }
  console.log(`  by slot: ${slotMeet.map((r, i) => `zone ${i + 1} ${pct(r.met, r.reached)}%`).join('  ')}`);
  console.log(`BOOST's worth (casual taps)       gain on ${pct(tapGain.filter((g) => g > 0.001).length, tapGain.length)}% of throws  median gain ${(100 * medOf(tapGain)).toFixed(0)}%  (the same aims with no taps)`);
  console.log(`random tapper (1 per ${RANDOM_TAP.every} s)      median ${medOf(randomTap).toFixed(1)}  beats no taps on ${pct(randomGain.filter((g) => g > 0.001).length, randomGain.length)}%  median gain ${(100 * medOf(randomGain)).toFixed(0)}%  worse on ${pct(randomGain.filter((g) => g < -0.001).length, randomGain.length)}%`);
  console.log(`skilled launches (m)              passive median ${medOf(passive).toFixed(1)}  mean ${(passive.reduce((a, b) => a + b, 0) / Math.max(1, passive.length)).toFixed(0)}  boost bot median ${medOf(active).toFixed(1)}  ratio ${(medOf(active) / Math.max(1, medOf(passive))).toFixed(2)}  zone 4 ${reach(3)}%  zone 6 ${reach(5)}%  zone 8 ${reach(7)}%`);
  console.log(`boost bot pace (s real)           ${summary(pace)}`);
  const dump = Number(process.env.PACE_DUMP ?? 0);
  if (dump > 0) {
    console.log(`  the ${dump} slowest boost bot throws: real s, day, m, ground share, empty tail s, best combo, rides, blasts, zones 2-7`);
    for (const t of slow.sort((a, b) => b.real - a.real).slice(0, dump))
      console.log(`    ${t.real.toFixed(1).padStart(5)} s  ${t.day}  ${t.dist.toFixed(0).padStart(5)} m  ground ${(t.ground * 100).toFixed(0).padStart(3)}%  tail ${t.tail.toFixed(1).padStart(4)} s  x${t.combo}  rides ${t.rides}  blasts ${String(t.blasts).padStart(2)}  ${t.order}`);
  }
  console.log(`empty tail (s, last act to rest)  uniform passive ${summary(tailP, 2)}`);
  console.log(`                                  boost bot       ${summary(tailB, 2)}`);
  console.log(`empty tail real (s, pace 1.3)     uniform passive ${summary(tailP.map((t) => t / 1.3), 2)}`);
  console.log(`                                  boost bot       ${summary(tailB.map((t) => t / 1.3), 2)}`);
  console.log(`last blast to rest (s)            uniform passive ${summary(blastP, 2)}  (n=${blastP.length}, throws with a blast)`);
  console.log(`                                  boost bot       ${summary(blastB, 2)}  (n=${blastB.length})`);
  console.log(`first random throw (m)            ${summary(first)}`);
  console.log(`  with the tutorial's one boost    ${summary(firstTut)}`);
  console.log(`PERFECT, no input (m)             ${summary(perfect)}  combo 5+ ${pct(pFever, pCount)}%  x10 ${pct(pFrenzy, pCount)}%  x12 ${pct(pLegend, pCount)}%  (n=${pCount})`);
}

/**
 * Player styles on the same aims (REVIEW-11, defect 1: taps barely change the result). STYLE_DAYS days (36), STYLE_N
 * skilled aims per day (10), each flown by: none (no taps), lazy (2-3 random taps), slow (a tap when he looks slow),
 * casual (the judge's early taps and the ending's SAVE), smart (the boost bot). Target: smart at least 1.5 times none
 * and 1.3 times lazy.
 */
function stylesReport(): void {
  const days = Array.from({ length: Number(process.env.STYLE_DAYS ?? 36) || 36 }, (_, i) => new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10));
  const per = Number(process.env.STYLE_N ?? 10) || 10;
  const rng = createRng('sim-report/styles');
  const styles = ['none', 'lazy', 'slow', 'casual', 'smart'] as const;
  const dist = new Map<string, number[]>(styles.map((k) => [k, []]));
  const taps = new Map<string, number[]>(styles.map((k) => [k, []]));
  for (const day of days) {
    const field = generateField(day);
    for (let i = 0; i < per; i++) {
      const rec = randomRecord(rng, day, SKILLED);
      const runs: Record<(typeof styles)[number], SimResult> = {
        none: simulate(rec, field),
        lazy: playLazy(rec, field),
        slow: playWhenSlow(rec, field),
        casual: playCasual(rec, field),
        smart: playBot(rec, field, BOOST_BOT),
      };
      for (const k of styles) {
        dist.get(k)?.push(runs[k].distance);
        taps.get(k)?.push(runs[k].events.filter((e) => e.type === 'tap' && e.frenzy !== true).length);
      }
    }
  }
  const med = (l: number[]): number => quantile([...l].sort((a, b) => a - b), 0.5);
  const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  const none = med(dist.get('none') ?? []);
  const lazy = med(dist.get('lazy') ?? []);
  console.log(`\n== styles: ${days.length} days x ${per} skilled aims, the same aims per style ==`);
  for (const k of styles) {
    const d = dist.get(k) ?? [];
    const m = med(d);
    const z4 = (100 * d.filter((x) => x >= (TIER_STARTS[3] ?? 0)).length) / d.length;
    const z6 = (100 * d.filter((x) => x >= (TIER_STARTS[5] ?? 0)).length) / d.length;
    console.log(`  ${k.padEnd(7)} median ${m.toFixed(0).padStart(5)} m  p25 ${quantile([...d].sort((a, b) => a - b), 0.25).toFixed(0).padStart(5)}  p75 ${quantile([...d].sort((a, b) => a - b), 0.75).toFixed(0).padStart(5)}  x none ${(m / Math.max(1, none)).toFixed(2)}  x lazy ${(m / Math.max(1, lazy)).toFixed(2)}  taps ${mean(taps.get(k) ?? []).toFixed(1)}  zone 4 ${z4.toFixed(0)}%  zone 6 ${z6.toFixed(0)}%`);
  }
}

/**
 * Ground endings (REVIEW-11 #3, REVIEW-12 #5: the last 6-13 s of many throws are a flat creep on the ground). Per
 * throw: the final slide (from the last tick in the air to rest), and the final low phase (from the last tick he was
 * more than GROUND_END_H m over the ground, or the last event that acted on him, to rest: small hops count as
 * ground). GEND_DAYS days (30) x GEND_N skilled aims (10), flown by none, casual and smart. Sim seconds.
 * Target: low phase median under about 5 s, at most 15% over 8 s.
 */
const GROUND_END_H = 3;
const GROUND_END_HIT = 1.5;
/** The client's flight pace (client/tuning.ts FLIGHT_PACE): real seconds are sim seconds over it. */
const FLIGHT_PACE_REPORT = 1.3;
function groundEndReport(): void {
  const days = Array.from({ length: Number(process.env.GEND_DAYS ?? 30) || 30 }, (_, i) => new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10));
  const per = Number(process.env.GEND_N ?? 10) || 10;
  const rng = createRng('sim-report/ground-end');
  const styles = ['none', 'casual', 'smart'] as const;
  const slide = new Map<string, number[]>(styles.map((k) => [k, []]));
  const low = new Map<string, number[]>(styles.map((k) => [k, []]));
  const lowM = new Map<string, number[]>(styles.map((k) => [k, []]));
  const dist = new Map<string, number[]>(styles.map((k) => [k, []]));
  const quiet = new Map<string, number[]>(styles.map((k) => [k, []]));
  /** Ground hops (a push while sliding: the SAVE!) and those that met something within GROUND_END_HIT seconds. */
  const hops = new Map<string, { n: number; hit: number }>(styles.map((k) => [k, { n: 0, hit: 0 }]));
  // GEND_THEME=tailwind: every day with that theme forced (the ground endings of one theme).
  const theme = process.env.GEND_THEME as TwistId | undefined;
  for (const day of days) {
    const field = theme === undefined ? generateField(day) : generateField(day, [], theme);
    for (let i = 0; i < per; i++) {
      const base = randomRecord(rng, day, SKILLED);
      const runs: Record<(typeof styles)[number], SimResult> = { none: simulate(base, field), casual: playCasual(base, field), smart: playBot(base, field, BOOST_BOT) };
      for (const k of styles) {
        const r = runs[k];
        const rec: ThrowRecord = { ...base, inputs: r.events.filter((e) => e.type === 'tap' || e.type === 'diveStart' || e.type === 'diveEnd').map((e) => ({ tick: e.tick, kind: e.type === 'tap' ? ('flap' as const) : e.type })) };
        const st = createState(rec, field);
        let cursor = 0;
        let lastAir = 0;
        let lastHigh = 0;
        let highX = 0;
        let lastAct = 0;
        let hopAt = -1;
        const hop = hops.get(k) ?? { n: 0, hit: 0 };
        while (!st.atRest) {
          const next = rec.inputs[cursor];
          const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
          if (input !== null) cursor++;
          const n0 = st.events.length;
          const wasGrounded = st.grounded;
          step(st, { input });
          if (wasGrounded && st.events.slice(n0).some((e) => e.type === 'tap')) {
            hop.n++;
            hopAt = st.tick;
          }
          if (!st.grounded) lastAir = st.tick;
          const acted = st.events.slice(n0).some((e) => ACTS.has(e.type));
          if (acted) {
            lastAct = st.tick;
            if (hopAt >= 0 && st.tick - hopAt <= GROUND_END_HIT * TICKS_PER_SECOND) hop.hit++;
            hopAt = -1;
          }
          if (acted || st.y - FLIER_RADIUS - heightAt(field.terrain, st.craters, st.x) > GROUND_END_H) {
            lastHigh = st.tick;
            highX = st.x;
          }
        }
        slide.get(k)?.push((st.tick - lastAir) / TICKS_PER_SECOND);
        low.get(k)?.push((st.tick - lastHigh) / TICKS_PER_SECOND);
        lowM.get(k)?.push(st.farX - highX);
        dist.get(k)?.push(r.distance);
        quiet.get(k)?.push((st.tick - lastAct) / TICKS_PER_SECOND);
      }
    }
  }
  const med = (l: number[]): number => quantile([...l].sort((a, b) => a - b), 0.5);
  const over = (l: number[], t: number): string => ((100 * l.filter((x) => x > t).length) / Math.max(1, l.length)).toFixed(0);
  console.log(`\n== ground endings${theme === undefined ? '' : ` (${theme} forced)`}: ${days.length} days x ${per} skilled aims; sim s; low = last ${GROUND_END_H} m up or act to rest ==`);
  for (const k of styles) {
    const lo = low.get(k) ?? [];
    const sl = slide.get(k) ?? [];
    console.log(`  ${k.padEnd(7)} dist median ${med(dist.get(k) ?? []).toFixed(0).padStart(5)} m  low phase median ${med(lo).toFixed(1)} s  p90 ${quantile([...lo].sort((a, b) => a - b), 0.9).toFixed(1)}  >6 s ${over(lo, 6)}%  >8 s ${over(lo, 8)}%  metres median ${med(lowM.get(k) ?? []).toFixed(0)}  final slide median ${med(sl).toFixed(1)} s  >8 s ${over(sl, 8)}%`);
    const q = quiet.get(k) ?? [];
    console.log(`          real (/${FLIGHT_PACE_REPORT}) low median ${(med(lo) / FLIGHT_PACE_REPORT).toFixed(1)} s  >8 s real ${over(lo, 8 * FLIGHT_PACE_REPORT)}%   last act to rest (hops count) median ${med(q).toFixed(1)} s  >8 s ${over(q, 8)}%  >12 s ${over(q, 12)}%   ground hops ${(hops.get(k)?.n ?? 0) / Math.max(1, lo.length)} per throw, meeting something ${((100 * (hops.get(k)?.hit ?? 0)) / Math.max(1, hops.get(k)?.n ?? 0)).toFixed(0)}%`);
  }
}

/**
 * Later throws (REVIEW-12 #6: the first throw of the day was the best). LATER_DAYS days (30) x LATER_P players (6), each
 * with SCORED_PER_DAY casual throws on their own skilled aims, throw k on throwField(field, k) over the craters of the
 * throws before it. Prints the median per throw index, and the same aims flown with and without those craters.
 */
function laterReport(): void {
  // LATER_FROM=2026-11-28: the days from that one (the balance report's 40 days with LATER_DAYS=40).
  const [ly, lm, ld] = (process.env.LATER_FROM ?? '2026-11-21').split('-').map(Number) as [number, number, number];
  const days = Array.from({ length: Number(process.env.LATER_DAYS ?? 30) || 30 }, (_, i) => new Date(Date.UTC(ly, lm - 1, ld + i)).toISOString().slice(0, 10));
  const players = Number(process.env.LATER_P ?? 6) || 6;
  const rng = createRng('sim-report/later');
  const byK: number[][] = Array.from({ length: SCORED_PER_DAY }, () => []);
  let withC = 0;
  let without = 0;
  let worse = 0;
  let pairs = 0;
  for (const day of days) {
    const field = generateField(day);
    for (let p = 0; p < players; p++) {
      let craters: readonly Crater[] = [];
      for (let k = 0; k < SCORED_PER_DAY; k++) {
        const rec = randomRecord(rng, day, SKILLED);
        const f = throwField(field, k);
        const r = playCasual(rec, f, craters);
        byK[k]?.push(r.distance);
        if (k > 0) {
          const none = playCasual(rec, f).distance;
          withC += r.distance;
          without += none;
          pairs++;
          if (r.distance < none * 0.95) worse++;
        }
        craters = r.craters;
      }
    }
  }
  const med = (l: number[]): number => quantile([...l].sort((a, b) => a - b), 0.5);
  console.log(`\n== later throws: ${days.length} days x ${players} players x ${SCORED_PER_DAY} casual throws, craters kept ==`);
  console.log(`  median by throw index  ${byK.map((l, k) => `#${k + 1} ${med(l).toFixed(0)}`).join('  ')}`);
  console.log(`  throws 2-5 with the day's craters vs none: total ${((100 * withC) / Math.max(1, without)).toFixed(1)}%  worse by 5%+ on ${((100 * worse) / Math.max(1, pairs)).toFixed(0)}%`);
}

const maxByFlier = flierMax(DAYS[0] ?? '2026-11-12');
if (only.length === 0) {
  console.log(
    `empty-field max per flier (m): ${[...maxByFlier].map(([f, d]) => `${f} ${d}`).join('  ')}`
  );
  for (const day of DAYS.slice(0, 5)) {
    const f = generateField(day);
    const kinds = new Map<string, number>();
    for (const o of f.objects) kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1);
    console.log(
      `${day}: wind ${f.wind}  objects ${f.objects.length}  ${[...kinds].map(([k, n]) => `${k}=${n}`).join(' ')}`
    );
  }
}
if (want('uniform')) report(UNIFORM, maxByFlier);
if (want('skilled')) report(SKILLED, maxByFlier);
if (want('zones')) zoneReport();
if (want('feel')) feelReport();
if (want('control')) controlReport();
if (want('cast')) castReport();
if (want('first-drop')) firstDropReport();
if (want('aim')) aimReport();
if (want('active-aim')) activeAimReport();
if (want('aim-cast')) aimCastReport();
if (want('endings')) endingsReport();
if (want('quiet')) quietReport();
if (want('quiet-far')) quietFarReport();
if (want('craters')) craterReport();
if (want('variety')) {
  varietyReport();
  sameSpotReport();
}
if (want('twists')) twistReport();
if (want('themes')) themesReport();
if (want('rides')) ridesReport();
if (want('rare')) rareReport();
if (want('stars')) starsReport();
if (want('sky')) skyReport();
if (want('dragon')) dragonReport();
if (want('missions')) missionsReport();
if (want('creatures')) creaturesReport();
if (want('balance')) balanceReport();
if (want('styles')) stylesReport();
if (want('ground-end')) groundEndReport();
if (want('later')) laterReport();
