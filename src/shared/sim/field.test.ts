import { describe, expect, it } from 'vitest';
import { profileHeight } from './terrain';
import { perfectAngleBand } from './aim';
import {
  FIELD_LENGTH,
  dryStretches,
  firstDropBombs,
  generateField,
  sectionOf,
  validatePlacement,
} from './field';
import { FIELD, FIRST_DROP, KEG, LOW_BOMBS, OBJECTS, OPENING, POT, RAIN, RIDES, SLICK, THIN, VARY, WIND } from './tuning';
import { TWIST_IDS, overridesOf } from './twist';
import { TIER_STARTS, dayZones, tierAt } from './zones';
import { simulate } from './sim';
import type { Field, PlacedObject } from './types';

function days(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(2026, 10, 12 + i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function perSection(
  field: Field,
  predicate: (o: Field['objects'][number]) => boolean
): number[] {
  const counts = new Array<number>(FIELD.sections).fill(0);
  for (const o of field.objects) if (predicate(o)) counts[sectionOf(o.x)]! += 1;
  return counts;
}

describe('field generator', () => {
  it('gives the same field for the same day', () => {
    expect(generateField('2026-11-12')).toEqual(generateField('2026-11-12'));
  });

  it('gives different fields for different days', () => {
    const a = generateField('2026-11-12');
    const b = generateField('2026-11-13');
    expect(a.objects).not.toEqual(b.objects);
  });

  it('keeps its invariants over 120 days', () => {
    for (const day of days(120)) {
      const f = generateField(day);
      expect(f.length).toBe(FIELD_LENGTH);
      expect(Math.abs(f.wind)).toBeLessThanOrEqual(WIND.max + overridesOf(f.twist, f.day).windAdd);
      // Golden Day's five golden bombs are its hero things: its one jackpot goes.
      expect(f.objects.filter((o) => o.kind === 'jackpot')).toHaveLength(overridesOf(f.twist, f.day).noJackpot ? 0 : 1);
      expect(
        f.objects.filter((o) => o.kind === 'snail' && sectionOf(o.x) === 0)
      ).toHaveLength(0);
      expect(
        f.objects.every((o) => o.x >= FIELD.firstObjectX && o.x < FIELD_LENGTH)
      ).toBe(true);
      for (let i = 1; i < f.objects.length; i++)
        expect(f.objects[i]!.x).toBeGreaterThanOrEqual(f.objects[i - 1]!.x);
      for (const n of perSection(f, () => true))
        expect(n).toBeLessThanOrEqual(FIELD.maxGenerated);
    }
  }, 180_000); // Reach days (HERO_REACH) fly more probe throws per field; 60 s was already at its edge on this machine.

  it('spreads single pots, never closer than potGap', () => {
    for (const day of days(30)) {
      // The base generator: a giant day thins sections and bomb rain adds high bombs (tested under daily twist).
      const f = generateField(day, [], null);
      // Zone special bombs (specials.ts) are plain bombs with one more rule.
      const isPot = (o: Field['objects'][number]): boolean => o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === 'rocket' || o.kind === 'spring' || o.kind === 'firework' || o.kind === 'hay' || o.kind === 'bell' || o.kind === 'pudding' || o.kind === 'coconut';
      const pots = f.objects.filter(isPot).map((o) => o.x);
      // The opening's low net (OPENING) is denser: its bombs keep OPENING.gapMin, still out of any blast's reach.
      const inNet = (x: number): boolean => x >= OPENING.groundFrom - FIELD.potGap && x <= OPENING.groundTo + FIELD.potGap;
      for (let i = 1; i < pots.length; i++)
        expect(pots[i]! - pots[i - 1]!, `${day} pot ${i}`).toBeGreaterThanOrEqual(inNet(pots[i]!) && inNet(pots[i - 1]!) ? OPENING.gapMin : FIELD.potGap);
      // A special item replaces the bombs around it: it counts as the section's content.
      const perSec = perSection(f, (o) => isPot(o) || o.kind === 'cannon' || o.kind === 'pad' || o.kind === 'cluster' || o.kind === 'ballista' || o.kind === 'windmill' || o.kind === 'bellTower' || o.kind === 'spoon' || o.kind === 'idol');
      const dry = dryStretches(day, FIELD_LENGTH);
      for (let s = FIELD.denseFromSection; s < FIELD.sections; s++) {
        // A section a dry stretch (THIN) touches may lose its bombs: the field runs dry with distance.
        if (dry.some(([a, b]) => a < (s + 1) * FIELD.sectionLength && b > s * FIELD.sectionLength)) continue;
        // Past the tier table (the Beyond and the loops) a section may hold a single bomb too (FIELD.loopLone).
        const need = (FIELD.loneShare[tierAt((s + 0.5) * FIELD.sectionLength)] ?? FIELD.loopLone) > 0 ? 1 : FIELD.potsSparse;
        // A section that starts within potGap of the first-drop band may lose one bomb to a first-drop bomb.
        const nearBand = s * FIELD.sectionLength < FIRST_DROP.maxX + FIELD.potGap;
        // A special item just over the section's edge clears bombs on this side of it too.
        const nearRide = f.objects.some((o) => (o.kind === 'cannon' || o.kind === 'pad' || o.kind === 'cluster') && o.x > s * FIELD.sectionLength - RIDES.clear && o.x < (s + 1) * FIELD.sectionLength + RIDES.clear);
        expect(perSec[s], `${day} section ${s}`).toBeGreaterThanOrEqual(nearBand || nearRide ? need - 1 : need);
      }
      // Some pots stand raised, within the stand range.
      for (const p of f.objects.filter(isPot)) {
        const shape = OBJECTS[p.kind];
        // Heights are above the terrain under the bomb.
        const stand = p.y - profileHeight(f.terrain, p.x) - (shape.shape === 'circle' ? shape.r : shape.hh);
        if (stand < 0.01) continue;
        // Heights pass through the terrain and back, so allow float rounding. Low bombs (LOW_BOMBS) hang lower.
        const low = tierAt(p.x) >= LOW_BOMBS.fromTier ? LOW_BOMBS.hangMin : Infinity;
        expect(stand).toBeGreaterThanOrEqual(Math.min(FIELD.potStandMin, FIRST_DROP.standMin, low) - 1e-9);
        expect(stand).toBeLessThanOrEqual(Math.max(FIELD.potStandMax, FIRST_DROP.standMax) + 1e-9);
      }
      // Kegs only from their tier on.
      for (const p of f.objects.filter((o) => o.kind === 'keg')) expect(tierAt(p.x)).toBeGreaterThanOrEqual(KEG.fromTier);
      // Giant kegs only from their tier on, except on Giant Bomb Day, when every plain bomb and keg is one (themes).
      if (!overridesOf(f.twist, f.day).theme || !overridesOf(f.twist, f.day).giantOnly) for (const p of f.objects.filter((o) => o.kind === 'giantKeg')) expect(tierAt(p.x)).toBeGreaterThanOrEqual(KEG.giantFromTier);
    }
  });
});

describe('first drop', () => {
  it('holds bombs in the landing band of the first descents over 200 days', () => {
    for (const day of days(200)) {
      const f = generateField(day);
      const drop = firstDropBombs(day, f.wind, f.terrain, f.slicks, f.twist);
      expect(drop.length, day).toBeGreaterThanOrEqual(2);
      expect(drop.length, day).toBeLessThanOrEqual(FIRST_DROP.bombs);
      // The first bomb sits on the ground in the opening window: the gold angle band aims at it.
      // Twists that carry throws further move the band's end out with them.
      const tw = overridesOf(f.twist, f.day);
      const maxX = Math.round(FIRST_DROP.maxX / tw.gravityScale + FIRST_DROP.windReach * tw.windAdd);
      const first = drop[0]!;
      expect(first.x, day).toBeGreaterThanOrEqual(FIRST_DROP.firstMin);
      expect(first.x, day).toBeLessThanOrEqual(FIRST_DROP.firstMax);
      expect(first.y, day).toBeCloseTo(OBJECTS.pot.r, 9);
      for (let i = 0; i < drop.length; i++) {
        const b = drop[i]!;
        expect(b.x, day).toBeLessThanOrEqual(maxX);
        if (i > 0) expect(b.x - drop[i - 1]!.x, day).toBeGreaterThanOrEqual(FIELD.potGap);
        // Each one is in the field, lifted onto the terrain, and it is the field's first pot when it comes first.
        // A giant day turns the band's bombs into giant kegs (the aim bomb into a keg).
        const o = f.objects.find((p) => (p.kind === 'pot' || p.kind === 'keg' || p.kind === 'giantKeg' || p.kind === 'firework' || p.kind === 'hay' || p.kind === 'bell' || p.kind === 'pudding' || p.kind === 'coconut') && p.x === b.x);
        expect(o, `${day} bomb at ${b.x}`).toBeDefined();
        if (o!.kind === 'pot') expect(o!.y).toBeCloseTo(b.y + profileHeight(f.terrain, b.x), 9);
      }
      expect(f.objects.find((o) => o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg')?.x, day).toBe(first.x);
      // Spread over the band, not bunched: the last one reaches past half of it.
      expect(drop[drop.length - 1]!.x, day).toBeGreaterThan((FIRST_DROP.firstMin + FIRST_DROP.maxX) / 2);
    }
  }, 180_000);
});

describe('aim bomb', () => {
  it('is a first-drop bomb that good aims hit in the air, for every flier', () => {
    for (const day of days(15)) {
      const f = generateField(day);
      const drop = firstDropBombs(day, f.wind, f.terrain, f.slicks, f.twist);
      expect(drop.some((b) => b.x === f.aim), day).toBe(true);
      for (const flier of ['balanced', 'heavy', 'light'] as const) {
        const band = perfectAngleBand(f, flier);
        expect(band, `${day} ${flier}`).not.toBeNull();
        // One target in the middle of the sweep: neither a near-vertical lob nor the whole range.
        expect(band!.hi - band!.lo, `${day} ${flier}`).toBeLessThan(400);
        expect(band!.lo, `${day} ${flier}`).toBeGreaterThan(100);
        expect(band!.hi, `${day} ${flier}`).toBeLessThan(800);
      }
    }
  }, 60_000);
});

describe('the opening (OPENING)', () => {
  it('has ground bombs through the first landing band and one gull on the steep climbs', () => {
    for (const day of days(20)) {
      const f = generateField(day);
      // No stretch of the band without a bomb longer than a net step plus its clearance from a first-drop bomb.
      // The Camp's special bombs and its ballista (specials.ts) stand in the net too.
      const xs = f.objects.filter((o) => (o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === 'firework' || o.kind === 'ballista') && o.x >= OPENING.groundFrom - OPENING.gapMax && o.x <= OPENING.groundTo + OPENING.gapMax).map((o) => o.x);
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!, day).toBeLessThanOrEqual(OPENING.gapMax + OPENING.clear);
      expect(xs.length, day).toBeGreaterThanOrEqual(3);
      const gulls = f.objects.filter((o) => o.kind === 'gull' && o.x <= OPENING.climbX[1]);
      expect(gulls, day).toHaveLength(1);
      const g = gulls[0]!;
      expect(g.x).toBeGreaterThanOrEqual(OPENING.climbX[0]);
      const h = g.y - profileHeight(f.terrain, g.x);
      expect(h).toBeGreaterThanOrEqual(OPENING.climbH[0]);
      expect(h).toBeLessThanOrEqual(OPENING.climbH[1]);
    }
  }, 60_000);
});

describe('daily twist fields', () => {
  it('keeps every bomb out of reach of another blast on every twist', () => {
    expect(OPENING.gapMin).toBeGreaterThan(POT.blastRadius * 2);
    const isBombKind = (k: string): boolean => k === 'pot' || k === 'keg' || k === 'giantKeg' || k === 'rocket' || k === 'spring';
    expect(RAIN.gap).toBeGreaterThan(POT.blastRadius * 2);
    for (const id of TWIST_IDS) {
      for (const day of days(6)) {
        const f = generateField(day, [], id);
        expect(f.twist).toBe(id);
        const bombs = f.objects.filter((o) => isBombKind(o.kind));
        const inNet = (x: number): boolean => x >= OPENING.groundFrom - FIELD.potGap && x <= OPENING.groundTo + FIELD.potGap;
        for (let i = 1; i < bombs.length; i++) expect(bombs[i]!.x - bombs[i - 1]!.x, `${id} ${day}`).toBeGreaterThanOrEqual(inNet(bombs[i]!.x) && inNet(bombs[i - 1]!.x) ? OPENING.gapMin : RAIN.gap);
        if (id === 'giantDay') expect(bombs.some((o) => o.kind === 'pot'), day).toBe(false);
        if (id === 'slippery') expect(f.slicks).toEqual([{ x0: 0, x1: FIELD_LENGTH }]);
        if (id === 'bombRain') expect(bombs.length).toBeGreaterThan(generateField(day, [], null).objects.filter((o) => isBombKind(o.kind)).length);
        // Boost Day changes the start charges only: the field's stars are the plain day's.
        if (id === 'boostDay') expect(f.stars.length).toBe(generateField(day, [], null).stars.length);
      }
    }
  }, 60_000);
});

describe('special items', () => {
  it('places one per zone from zone 2 (then one per RIDES.loopEvery metres in the loops), outside the first-drop band, with room around it', () => {
    const isBombKind = (k: string): boolean => k === 'pot' || k === 'keg' || k === 'giantKeg' || k === 'rocket' || k === 'spring';
    const kinds = new Set<string>();
    for (const day of days(40)) {
      const f = generateField(day, [], null);
      const rides = f.objects.filter((o) => o.kind === 'cannon' || o.kind === 'pad' || o.kind === 'cluster');
      // Dry stretches (THIN) clear the rides in them too (2026-11-19).
      expect(rides.length, day).toBeGreaterThanOrEqual(3);
      const last = TIER_STARTS[TIER_STARTS.length - 1] ?? 0;
      const tiers = rides.filter((r) => r.x < last).map((r) => tierAt(r.x));
      expect(new Set(tiers).size, day).toBe(tiers.length);
      const loops = rides.filter((r) => r.x >= last).map((r) => Math.floor((r.x - last) / RIDES.loopEvery));
      expect(new Set(loops).size, day).toBe(loops.length);
      for (const r of rides) {
        kinds.add(r.kind);
        expect(r.x, day).toBeGreaterThanOrEqual(FIRST_DROP.maxX + RIDES.bandGap);
        expect(f.objects.some((o) => isBombKind(o.kind) && Math.abs(o.x - r.x) < RIDES.clear), day).toBe(false);
        if (r.kind === 'cannon') {
          expect(r.angle).toBeGreaterThanOrEqual(RIDES.cannonMinDeg);
          expect(r.angle).toBeLessThanOrEqual(RIDES.cannonMaxDeg);
        }
      }
    }
    expect([...kinds].sort()).toEqual(['cannon', 'cluster', 'pad']);
  });
});

describe('star lines', () => {
  it('follow real paths, so skilled throws often complete a line', () => {
    let done = 0;
    let n = 0;
    for (const day of days(8)) {
      const f = generateField(day);
      for (const flier of ['balanced', 'heavy', 'light'] as const)
        for (const angle of [300, 380, 460])
          for (const power of [880, 960]) {
            n++;
            if (simulate({ day, flier, power, angle, inputs: [] }, f).events.some((e) => e.type === 'starLine')) done++;
          }
    }
    expect(done / n).toBeGreaterThan(0.3);
  }, 60_000);
});

describe('player-placed objects', () => {
  const placed: PlacedObject[] = [
    { kind: 'pot', x: 150, owner: 'ann' },
    { kind: 'pot', x: 160, owner: 'bo' },
    { kind: 'pot', x: 170, owner: 'cy' },
    { kind: 'pot', x: 180, owner: 'di' },
    { kind: 'pot', x: 250, owner: 'ed' },
  ];

  it('caps placed objects per section', () => {
    const f = generateField('2026-11-12', placed);
    const owned = perSection(f, (o) => o.owner !== null);
    expect(owned[1]).toBe(FIELD.placedPerSection);
    expect(owned[2]).toBe(1);
    const total = perSection(f, () => true);
    for (const n of total)
      expect(n).toBeLessThanOrEqual(
        FIELD.maxGenerated + FIELD.placedPerSection
      );
  });

  it('selects the same objects whatever the input order', () => {
    const a = generateField('2026-11-12', placed);
    const b = generateField('2026-11-12', placed.slice().reverse());
    expect(a).toEqual(b);
  });

  it('adds nothing to the generated field when nobody placed anything', () => {
    const f = generateField('2026-11-12', []);
    expect(f.objects.every((o) => o.owner === null)).toBe(true);
  });

  it('rejects objects outside the permitted zones', () => {
    expect(
      validatePlacement({ kind: 'pot', x: 50, owner: 'x' })
    ).not.toBeNull();
    expect(
      validatePlacement({ kind: 'pot', x: FIELD_LENGTH, owner: 'x' })
    ).not.toBeNull();
    expect(
      validatePlacement({ kind: 'pot', x: Number.NaN, owner: 'x' })
    ).not.toBeNull();
    expect(
      validatePlacement({ kind: 'pot', x: 150, owner: '' })
    ).not.toBeNull();
    expect(validatePlacement({ kind: 'pot', x: 150, owner: 'x' })).toBeNull();
    expect(() =>
      generateField('2026-11-12', [{ kind: 'pot', x: 10, owner: 'x' }])
    ).toThrow();
  });
});

describe('low bombs (review 4, defect 2)', () => {
  const isBombKind = (k: string): boolean => k === 'pot' || k === 'keg' || k === 'giantKeg' || k === 'rocket' || k === 'spring';
  it('leaves no long stretch without a bomb in the low hop band from LOW_BOMBS.fromTier on', () => {
    for (const day of days(6)) {
      const f = generateField(day);
      const start = TIER_STARTS[LOW_BOMBS.fromTier] ?? 0;
      const low = f.objects
        // A special item (cannon, pad, cluster) in a gap is something to hit too.
        .filter((o) => o.x >= start && (o.kind === 'cannon' || o.kind === 'pad' || o.kind === 'cluster' || (isBombKind(o.kind) && o.y - profileHeight(f.terrain, o.x) - (OBJECTS[o.kind].shape === 'circle' ? (OBJECTS[o.kind] as { r: number }).r : 0) <= LOW_BOMBS.lowMax + 1e-6)))
        .map((o) => o.x);
      // The dry stretches (THIN) are empty on purpose: a gap does not count the dry metres inside it.
      const dry = dryStretches(day, FIELD_LENGTH);
      const dryIn = (x0: number, x1: number): number => dry.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, x1) - Math.max(a, x0)), 0);
      let longest = (low[0] ?? FIELD_LENGTH) - start - dryIn(start, low[0] ?? FIELD_LENGTH);
      for (let i = 1; i < low.length; i++) if (low[i]! < FIELD_LENGTH - 2 * FIELD.sectionLength) longest = Math.max(longest, low[i]! - low[i - 1]! - dryIn(low[i - 1]!, low[i]!));
      // A gap ends gapMax past the last low bomb, or later when a high bomb or a special item needs room there, plus
      // the slack where a dry stretch ends mid-gap.
      expect(longest, day).toBeLessThanOrEqual(LOW_BOMBS.gapMax + FIELD.potGap + RIDES.clear + LOW_BOMBS.gapMax);
      expect(low.length, day).toBeGreaterThan((FIELD_LENGTH - start - dryIn(start, FIELD_LENGTH)) / (2 * LOW_BOMBS.gapMax));
    }
  });

  it('keeps dry stretches dry of slick patches past their first SLICK.dryKeep m, unless a zone would have none', () => {
    for (const day of days(8)) {
      const f = generateField(day);
      if (overridesOf(f.twist, f.day).slickAll) continue;
      const dry = dryStretches(day, FIELD_LENGTH);
      const zones = dayZones(day, FIELD_LENGTH);
      for (const p of f.slicks) {
        if (!dry.some(([a, b]) => p.x1 > a + SLICK.dryKeep && p.x0 < b)) continue;
        // A deep one is its zone's only patch.
        const z = zones.find((zz) => p.x0 >= zz.startM && p.x0 < zz.endM);
        expect(z, `${day} ${p.x0}`).toBeDefined();
        expect(f.slicks.filter((q) => z !== undefined && q.x0 >= z.startM && q.x0 < z.endM).length, `${day} ${p.x0}`).toBe(1);
      }
    }
  });

  it('runs dry with distance: stretches with no generated ground or sky bomb, longer further out (THIN)', () => {
    for (const day of days(6)) {
      const f = generateField(day);
      const dry = dryStretches(day, FIELD_LENGTH);
      expect(dry.length, day).toBeGreaterThan(3);
      expect(dry[0]![0], day).toBeGreaterThanOrEqual(THIN.from);
      // Each one longer than the last (the final one may be cut by the field's end).
      for (let i = 1; i < dry.length - 1; i++) expect(dry[i]![1] - dry[i]![0], day).toBeGreaterThanOrEqual(dry[i - 1]![1] - dry[i - 1]![0] - 1e-9);
      // Each stretch keeps exactly one thing: its lure, a ground bomb (LURE), or a sparse zone's element in its place
      // (specials.ts); nothing else that launches.
      for (const [a, b] of dry) {
        const inside = f.objects.filter((o) => o.owner === null && o.kind !== 'jackpot' && o.x >= a && o.x <= b);
        expect(inside.length, `${day} ${a.toFixed(0)}`).toBeLessThanOrEqual(1);
        for (const o of inside) expect([...(overridesOf(f.twist, f.day).giantOnly && overridesOf(f.twist, f.day).theme ? ['keg', 'giantKeg'] : ['pot', 'keg']), ...Object.keys(VARY.element)], `${day} ${o.x}`).toContain(o.kind);
      }
    }
  });
});
