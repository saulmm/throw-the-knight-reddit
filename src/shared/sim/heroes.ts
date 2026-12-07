/**
 * The theme's hero things (docs/themes.md, tuning HERO): the day's thing
 * that most casual throws meet. The generator flies probe throws over the
 * finished field (the day's cast, the skilled band of angles and powers, the
 * casual player's early taps) and puts HERO[theme].count hero things where
 * the most probes not yet served pass (the first inside HERO.firstBy): on the ground for a column (spring
 * mushroom, ice ramp), on the ground or in the air for a circle (giant bomb,
 * moon rock, gust). With no probe left to serve, the next stands at a seeded place further on.
 * Pure: the same field always gives the same things.
 */
import { dailyCast } from './fliers';
import { dailyRng, nextRange } from './rng';
import { canPush, createState, heroReachX, heroShape, heroTouch, reachBatch, step } from './sim';
import { isSky } from './sky';
import { overridesOf } from './twist';
import { throwField } from './vary';
import { heightAt } from './terrain';
import { DT, HERO, HERO_EARLY, HERO_REACH, HERO_REACH2, INPUT_MAX, MIRROR, OBJECTS, VENT } from './tuning';
import type { Field, Hero, ThrowRecord } from './types';
import { EARLY_SINCE, ZONES6_SINCE } from './zones';

/** One probe's path: for each whole metre of x it crossed, the heights of its centre there. */
type Path = Map<number, number[]>;

function probePaths(field: Field): Path[] {
  const out: Path[] = [];
  const ridden = field.day >= EARLY_SINCE;
  const [a0, a1] = HERO.probeAngle;
  for (const flier of dailyCast(field.day))
    for (let a = 0; a < HERO.probeAngles; a++)
      for (const power of HERO.probePowers) {
        const angle = Math.round(a0 + ((a1 - a0) * a) / Math.max(1, HERO.probeAngles - 1));
        const rec: ThrowRecord = { day: field.day, flier, power: Math.min(INPUT_MAX, power), angle, inputs: [] };
        const s = createState(rec, field);
        const path: Path = new Map();
        let px = s.x;
        let py = s.y;
        let last = -1e9;
        const gap = Math.round(HERO.probeGap / DT);
        while (!s.atRest && s.x <= HERO.probeTo) {
          // The casual player (scripts/bot.ts playCasual): every charge in the first probeEarly s, one each probeGap s;
          // after that one when he slides slowly with a charge left.
          const t = s.tick * DT;
          const want = s.tick - last >= gap && canPush(s) && ((t >= HERO.probeFrom && t < HERO.probeEarly && !s.grounded) || (t >= HERO.probeEarly && s.grounded && Math.hypot(s.vx, s.vy) < HERO.probeSave));
          const input = want ? ('flap' as const) : null;
          if (want) last = s.tick + 1;
          step(s, { input });
          // From EARLY_SINCE: no place on a ride, the dragon, or a catcher's hold (a hero thing is not met there); early
          // creatures made rides common in the hero band, and things on ride paths went unmet.
          if (ridden && (s.cride.left > 0 || s.mount > 0 || s.crit.hold > 0)) {
            px = s.x;
            py = s.y;
            continue;
          }
          // Every whole metre between the last place and this one, its height on the straight step.
          const lo = Math.ceil(Math.min(px, s.x));
          const hi = Math.floor(Math.max(px, s.x));
          for (let x = lo; x <= hi; x++) {
            const t = s.x === px ? 0 : (x - px) / (s.x - px);
            const y = py + (s.y - py) * t;
            const list = path.get(x);
            if (list === undefined) path.set(x, [y]);
            else list.push(y);
          }
          px = s.x;
          py = s.y;
        }
        out.push(path);
      }
  return out;
}

/**
 * The reach probes (HERO_REACH, from REACH_SINCE): `probes` seeded throws of the skilled band (HERO.probeAngle,
 * HERO_REACH.power, a flier of the day's cast), each on the field of one of the day's scored throws (vary.ts
 * throwField: the opening's pieces trade places per throw), a `passive` share with no tap and the rest with the casual
 * player's early taps (and, from probeEarly s, one when he slides slowly), up to HERO_REACH.to m. `early`: each path's
 * points in its first `time` s (over the day's gravity scale) at most maxUp m over the ground, where a normal throw is
 * low in its opening seconds; `full`: all its points.
 */
function reachPaths(field: Field, maxUp: number, time: number, probes: number): { early: Path[]; full: Path[] } {
  const early: Path[] = [];
  const full: Path[] = [];
  const [a0, a1] = HERO.probeAngle;
  const [p0 = 850, p1 = 1000] = HERO_REACH.power;
  const end = Math.round(time / overridesOf(field.twist, field.day).gravityScale / DT);
  const gap = Math.round(HERO.probeGap / DT);
  const ground = (x: number): number => heightAt(field.terrain, [], x);
  const cast = dailyCast(field.day);
  const rng = dailyRng(field.day, 'heroReach');
  const fields = Array.from({ length: HERO_REACH.throws }, (_, k) => throwField(field, k));
  for (let n = 0; n < probes; n++) {
    const f = fields[n % fields.length] ?? field;
    const flier = cast[Math.floor(nextRange(rng, 0, cast.length)) % cast.length] ?? 'knight';
    const angle = Math.round(nextRange(rng, a0, a1));
    const power = Math.min(INPUT_MAX, Math.round(nextRange(rng, p0, p1)));
    const tapped = n % HERO_REACH.passiveEvery !== 0;
    const s = createState({ day: field.day, flier, power, angle, inputs: [] }, f);
    const path: Path = new Map();
    const all: Path = new Map();
    let px = s.x;
    let py = s.y;
    let last = -1e9;
    while (!s.atRest && s.x <= HERO_REACH.to) {
      const t = s.tick * DT;
      const want = tapped && s.tick - last >= gap && canPush(s) && ((t >= HERO.probeFrom && t < HERO.probeEarly && !s.grounded) || (t >= HERO.probeEarly && s.grounded && Math.hypot(s.vx, s.vy) < HERO.probeSave));
      if (want) last = s.tick + 1;
      step(s, { input: want ? 'flap' : null });
      if (s.cride.left > 0 || s.mount > 0 || s.crit.hold > 0) {
        px = s.x;
        py = s.y;
        continue;
      }
      const lo = Math.ceil(Math.min(px, s.x));
      const hi = Math.floor(Math.max(px, s.x));
      for (let x = lo; x <= hi; x++) {
        const y = py + (s.y - py) * (s.x === px ? 0 : (x - px) / (s.x - px));
        const each = all.get(x);
        if (each === undefined) all.set(x, [y]);
        else each.push(y);
        if (s.tick > end || y - ground(x) > maxUp) continue;
        const list = path.get(x);
        if (list === undefined) path.set(x, [y]);
        else list.push(y);
      }
      px = s.x;
      py = s.y;
    }
    early.push(path);
    full.push(all);
  }
  return { early, full };
}

/** Whether a probe path meets a hero thing at (x, y) of the day's shape. */
function meets(path: Path, x: number, y: number, hs: NonNullable<ReturnType<typeof heroShape>>, twist: Field['twist']): boolean {
  const reach = heroReachX(twist);
  for (let xi = Math.ceil(x - reach); xi <= Math.floor(x + reach); xi++) {
    const ys = path.get(xi);
    if (ys === undefined) continue;
    for (const py of ys) {
      if (hs.shape === 'column') {
        if (heroTouch(twist, xi - x, py - y)) return true;
      } else if ((xi - x) * (xi - x) + (py - y) * (py - y) <= reach * reach) return true;
    }
  }
  return false;
}

export function generateHeroes(field: Field): Hero[] {
  const hs = heroShape(field.twist);
  // Only on a theme day: the twist days before the themes keep the field they were played on.
  if (hs === null || !overridesOf(field.twist, field.day).theme) return [];
  /** A day before ZONES6_SINCE keeps its next12 hero places. */
  const old = field.day < ZONES6_SINCE;
  const ground = (x: number): number => heightAt(field.terrain, [], x);
  // A ground thing (column) keeps HERO.columnClear from each object's own body; any other keeps HERO.clear from its centre.
  const column = hs.shape === 'column';
  const bodyOf = (o: Field['objects'][number]): number => {
    const sh = OBJECTS[o.kind];
    return column ? (sh.shape === 'circle' ? sh.r : sh.hw) : 0;
  };
  const groundThings = [
    ...field.objects.filter((o) => !isSky(o)).map((o) => ({ x0: o.x - bodyOf(o), x1: o.x + bodyOf(o) })),
    ...(field.lavas ?? []),
    ...(field.vents ?? []).map((v) => ({ x0: v.x - (column ? VENT.hw : 0), x1: v.x + (column ? VENT.hw : 0) })),
    ...(field.mirrors ?? []).map((v) => ({ x0: v.x - (column ? MIRROR.hw : 0), x1: v.x + (column ? MIRROR.hw : 0) })),
    ...(field.creatures ?? []).map((c) => ({ x0: c.x - (column ? HERO.creatureBody : 0), x1: c.x + (column ? HERO.creatureBody : 0) })),
  ];
  const half = hs.shape === 'circle' ? hs.r : hs.hw;
  /** Room for a thing at (x, y): on the ground, clear of ground things along x; in the air, clear of every object. */
  const roomAt = (x: number, y: number): boolean => {
    const low = hs.shape === 'column' || y - ground(x) < hs.r + 3;
    const clear = column ? HERO.columnClear : HERO.clear;
    if (low && groundThings.some((g) => x + half + clear > g.x0 && x - half - clear < g.x1)) return false;
    return field.objects.every((o) => {
      const sh = OBJECTS[o.kind];
      const r = sh.shape === 'circle' ? sh.r : Math.max(sh.hw, sh.hh);
      // A column: no object's body inside its box (with columnClear); the ground objects are kept off above.
      if (column) return Math.abs(o.x - x) >= half + r + HERO.columnClear || o.y - r >= y + hs.top + HERO.columnClear;
      return Math.abs(o.x - x) > half + r + HERO.airClear || Math.abs(o.y - y) > half + r + HERO.airClear;
    });
  };
  // From REACH_SINCE the reach probes stand for the throws (HERO_REACH); before it, the probe throws over the field.
  // From REACH2_SINCE the second batch (HERO_REACH2) the same way, with its own per-theme numbers.
  const batch = reachBatch(field.day, field.twist);
  const reachDay = batch > 0;
  const second = batch === 2;
  const theme = field.twist ?? '';
  const tall = second ? HERO_REACH2.tall.includes(theme) : (HERO_REACH.tall as readonly string[]).includes(theme);
  const lowTop = hs.shape === 'column' ? 0 : Math.min(reachDay && !tall ? HERO_REACH.top : hs.hang[1], HERO_REACH.lowTop);
  // A ground thing of the second batch counts early passes up to its own top: it stands from the ground up.
  const earlyUp = second && hs.shape === 'column' ? hs.top + heroReachX(field.twist) : lowTop + heroReachX(field.twist);
  const mc = reachDay ? reachPaths(field, earlyUp, second ? (HERO_REACH2.timeFor[theme] ?? HERO_REACH.time) : HERO_REACH.time, second ? HERO_REACH2.probes : HERO_REACH.probes) : null;
  const paths = mc?.full ?? probePaths(field);
  const served = paths.map(() => false);
  const rng = dailyRng(field.day, 'heroes');
  const out: Hero[] = [];
  // Candidate places on a grid: x from x0 by stepX to probeTo; heights `hang` over the ground by stepY (one, the
  // ground, for a column). Each probe path lists the cells it meets once; a cell's count is its unserved paths.
  const x0 = HERO.from + half;
  const probeTo = reachDay ? HERO_REACH.to : HERO.probeTo;
  const nx = Math.max(0, Math.floor((probeTo - x0) / HERO.stepX) + 1);
  // From REACH_SINCE no thing hangs over HERO_REACH.top m, but on a day about height (HERO_REACH.tall).
  const hangTop = reachDay && !tall ? Math.min(hs.hang[1], HERO_REACH.top) : hs.hang[1];
  const ny = hs.shape === 'column' ? 1 : Math.floor((hangTop - hs.hang[0]) / HERO.stepY) + 1;
  const gAt = Array.from({ length: nx }, (_, i) => ground(x0 + i * HERO.stepX));
  const yAt = (i: number, j: number): number => (gAt[i] ?? 0) + (hs.shape === 'column' ? 0 : hs.hang[0] + j * HERO.stepY);
  const reach = heroReachX(field.twist);
  const stamp = new Int32Array(nx * ny).fill(-1);
  /** Per path, the grid cells (heights below `rows`) it meets, once each. */
  const cellLists = (ps: Path[], rows: number): number[][] => {
    stamp.fill(-1);
    return ps.map((path, k) => {
    const list: number[] = [];
    for (const [xi, ys] of path) {
      const i0 = Math.max(0, Math.ceil((xi - reach - x0) / HERO.stepX));
      const i1 = Math.min(nx - 1, Math.floor((xi + reach - x0) / HERO.stepX));
      for (let i = i0; i <= i1; i++) {
        const dx = xi - (x0 + i * HERO.stepX);
        for (const py of ys) {
          if (hs.shape === 'column') {
            const c = i;
            if (stamp[c] !== k && heroTouch(field.twist, dx, py - yAt(i, 0))) {
              stamp[c] = k;
              list.push(c);
            }
            continue;
          }
          const h = py - (gAt[i] ?? 0);
          const j0 = Math.max(0, Math.ceil((h - reach - hs.hang[0]) / HERO.stepY));
          const j1 = Math.min(rows - 1, Math.floor((h + reach - hs.hang[0]) / HERO.stepY));
          for (let j = j0; j <= j1; j++) {
            const dy = py - yAt(i, j);
            const c = i * ny + j;
            if (dx * dx + dy * dy <= reach * reach && stamp[c] !== k) {
              stamp[c] = k;
              list.push(c);
            }
          }
        }
      }
    }
    return list;
    });
  };
  const cells = cellLists(paths, ny);
  const count = new Int32Array(nx * ny);
  for (const list of cells) for (const c of list) count[c] = (count[c] ?? 0) + 1;
  const total = count.slice();
  /**
   * The best free place in [lo, hi]: the most probes not yet served, the lowest on a tie; null when none meets one.
   * `all`: with no probe left to serve, the place the most probes pass (a ground thing's early ones: casual throws
   * come down anywhere from about 250 m, so each more early column meets throws the probes do not stand for).
   */
  /** From REACH_SINCE: no thing before the first low one hangs over lowTop m (the day's first thing is low). */
  let lowFrom = -Infinity;
  const bestIn = (lo: number, hi: number, all: boolean): Hero | null => {
    let best: Hero | null = null;
    let bestScore = 0;
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * HERO.stepX;
      if (x < lo || x > hi || out.some((h) => Math.abs(h.x - x) < (all && (old || hs.shape === 'column') ? HERO.earlyApart : HERO.apart))) continue;
      for (let j = 0; j < ny; j++) {
        const c = i * ny + j;
        if (x < lowFrom && yAt(i, j) - (gAt[i] ?? 0) > lowTop) break;
        const score = (count[c] ?? 0) * 1000 + (all ? (total[c] ?? 0) : 0);
        if (score > bestScore && roomAt(x, yAt(i, j))) {
          bestScore = score;
          best = { x, y: yAt(i, j) };
        }
      }
    }
    return best;
  };
  const lowBombs = field.objects.filter((o) => !isSky(o) && (o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === 'bell') && o.y - ground(o.x) < HERO.dipLow);
  const beforeBomb = (): Hero | null => {
    const spots = lowBombs
      .map((b) => b.x - bodyOf(b) - half - HERO.columnClear - 0.5)
      .filter((x) => x >= HERO.dipFrom && x <= HERO.firstBy - half && out.every((h) => Math.abs(h.x - x) >= HERO.earlyApart) && roomAt(x, ground(x)))
      .sort((p, q) => Math.abs(p - HERO.dipAt) - Math.abs(q - HERO.dipAt));
    const x = spots[0];
    return x === undefined ? null : { x, y: ground(x) };
  };
  // From EARLY_SINCE a theme may stand more things (HERO_EARLY: every throw meets a traded field, 2026-11-26).
  const more = field.day >= EARLY_SINCE && field.twist !== undefined ? HERO_EARLY[field.twist] : undefined;
  const things = more?.count ?? hs.count;
  const early = more?.early ?? hs.early;
  /** Marks the probes a new thing at b meets as served. */
  const serve = (b: Hero): void => {
    paths.forEach((p, i) => {
      if (served[i] || !meets(p, b.x, b.y, hs, field.twist)) return;
      served[i] = true;
      for (const c of cells[i] ?? []) count[c] = (count[c] ?? 0) - 1;
    });
  };
  // From REACH_SINCE (HERO_REACH): the first things stand where normal throws are in their first seconds, at most
  // lowTop m up: each where the most reach probes not yet met pass, the earliest and lowest on a tie.
  const low = reachDay ? Math.min(things, (second ? HERO_REACH2.lowFor[theme] : HERO_REACH.lowFor[theme]) ?? HERO_REACH.low) : 0;
  if (low > 0 && mc !== null) {
    const rows = column ? 1 : Math.max(1, Math.floor((lowTop - hs.hang[0]) / HERO.stepY) + 1);
    const rp = mc.early;
    const rcells = cellLists(rp, rows);
    const rcount = new Int32Array(nx * ny);
    for (const list of rcells) for (const c of list) rcount[c] = (rcount[c] ?? 0) + 1;
    const rserved = rp.map(() => false);
    while (out.length < low) {
      let best: Hero | null = null;
      let bestScore = 0;
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * HERO.stepX;
        if (out.some((h) => Math.abs(h.x - x) < HERO_REACH.apart)) continue;
        for (let j = 0; j < rows; j++) {
          const score = rcount[i * ny + j] ?? 0;
          if (score > bestScore && roomAt(x, yAt(i, j))) {
            bestScore = score;
            best = { x, y: yAt(i, j) };
          }
        }
      }
      if (best === null) break;
      const b = best;
      rp.forEach((p, i) => {
        if (rserved[i] || !meets(p, b.x, b.y, hs, field.twist)) return;
        rserved[i] = true;
        for (const c of rcells[i] ?? []) rcount[c] = (rcount[c] ?? 0) - 1;
      });
      serve(b);
      out.push({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 100) / 100 });
    }
    lowFrom = out.reduce((m, h) => Math.min(m, h.x), Infinity);
  }
  for (let k = out.length; k < things; k++) {
    // The first `early` inside HERO.firstBy, so the day shows early; the rest where the most probes still pass.
    const earlyColumn = k < early && hs.shape === 'column';
    // Golden Day's early bombs too (2026-11-26: its met share fell from 85% to 78% with the zones5a orders): with every
    // probe served, the next early one goes where the most probes pass, not to a seeded place further on.
    let best = bestIn(HERO.from + half, k < early ? HERO.firstBy - half : probeTo, earlyColumn || (!old && k < early && field.twist === 'goldenDay'));
    // An early ground thing with no probe passing low in the window: just before a low bomb there (throws come down
    // onto bombs), the one nearest HERO.dipAt first.
    if (best === null && earlyColumn) best = beforeBomb();
    if (best === null) {
      // No probe left to serve: a seeded place past the last one, stepping on until there is room.
      const last = out.reduce((m, h) => Math.max(m, h.x), HERO.from as number);
      const x0 = last + HERO.apart + nextRange(rng, 0, HERO.apart);
      const h = hs.shape === 'column' ? 0 : nextRange(rng, hs.hang[0], Math.min(hangTop, hs.hang[0] + 18));
      for (let x = x0; x < Math.min(field.length - half, x0 + 200); x += 3)
        if (roomAt(x, ground(x) + h)) {
          best = { x, y: ground(x) + h };
          break;
        }
    }
    if (best === null) break;
    serve(best);
    out.push({ x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 100) / 100 });
  }
  return out.sort((p, q) => p.x - q.x);
}
