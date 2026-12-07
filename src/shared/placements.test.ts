import { describe, expect, it } from 'vitest';
import {
  ANON_NAME,
  PLACE_RULES,
  anonymiseOwner,
  blockedSpans,
  checkPlacement,
  countableLaunches,
  fieldForDay,
  kindSpec,
  launchedPlacements,
  nearestPermittedX,
  parsePlacementInput,
  placeableKinds,
  placementWeight,
  publicPlacements,
  selectPlacements,
} from './placements';
import type { Candidate, FrozenPlacement, KindSpec } from './placements';
import { generateField, sectionOf } from './sim/field';
import { simulate } from './sim/sim';
import type { Field, ThrowRecord } from './sim/types';

const DAY = '2026-11-15';
const base = generateField(DAY);

/** Permitted whole-metre spots on the base field, at least `gap` apart, from `from` on. */
function freeSpots(field: Field, n: number, from: number = PLACE_RULES.minX, gap: number = PLACE_RULES.minGap): number[] {
  const out: number[] = [];
  for (let x = from; x <= PLACE_RULES.maxX && out.length < n; x++) {
    if (checkPlacement({ kind: 'bomb', x }, field) !== null) continue;
    if (out.some((o) => Math.abs(o - x) < gap)) continue;
    out.push(x);
  }
  return out;
}

const cand = (owner: string, x: number, streak = 1): Candidate => ({ owner, name: `n_${owner}`, kind: 'bomb', x, streak });

describe('what can be placed', () => {
  it('offers the black bomb, and only kinds the sim accepts', () => {
    const ids = placeableKinds().map((k) => k.id);
    expect(ids).toContain('bomb');
    // The sim does not accept a placed spring in this branch; the catalogue keeps the name for later.
    expect(kindSpec('spring')).toBeDefined();
    expect(ids).not.toContain('spring');
  });

  it('parses a strict body', () => {
    expect(parsePlacementInput({ kind: 'bomb', x: 300 })).toEqual({ ok: true, input: { kind: 'bomb', x: 300 } });
    expect(parsePlacementInput({ kind: 'bomb', x: 300, y: 4 })).toEqual({ ok: true, input: { kind: 'bomb', x: 300, y: 4 } });
    expect(parsePlacementInput({ kind: 'bomb', x: 300, text: 'hi' }).ok).toBe(false);
    expect(parsePlacementInput({ kind: 'bomb', x: '300' }).ok).toBe(false);
    expect(parsePlacementInput(null).ok).toBe(false);
    expect(parsePlacementInput([1]).ok).toBe(false);
  });
});

describe('where', () => {
  const x = freeSpots(base, 1)[0] ?? 0;

  it('accepts a bomb in a free, permitted spot', () => {
    expect(checkPlacement({ kind: 'bomb', x }, base)).toBeNull();
  });

  it('rejects unknown and disabled kinds', () => {
    expect(checkPlacement({ kind: 'dragon', x }, base)).toMatch(/unknown kind/);
    expect(checkPlacement({ kind: 'spring', x }, base)).toMatch(/not placeable/);
  });

  it('rejects out of zone and unquantised positions', () => {
    expect(checkPlacement({ kind: 'bomb', x: PLACE_RULES.minX - 1 }, base)).toMatch(/at least/);
    expect(checkPlacement({ kind: 'bomb', x: 50 }, base)).toMatch(/at least/);
    expect(checkPlacement({ kind: 'bomb', x: PLACE_RULES.maxX + 1 }, base)).toMatch(/at most/);
    expect(checkPlacement({ kind: 'bomb', x: x + 0.5 }, base)).toMatch(/whole/);
    expect(checkPlacement({ kind: 'bomb', x: Number.NaN }, base)).toMatch(/whole/);
  });

  it('rejects a spot too close to another object', () => {
    const o = base.objects.find((b) => b.x > PLACE_RULES.minX + 20);
    expect(o).toBeDefined();
    expect(checkPlacement({ kind: 'bomb', x: Math.round(o?.x ?? 0) }, base)).toMatch(/too close/);
  });

  it('rejects a height for a ground kind, and checks the range of a hanging kind', () => {
    expect(checkPlacement({ kind: 'bomb', x, y: 4 }, base)).toMatch(/no y/);
    const hanging: KindSpec[] = [{ id: 'hangingBomb', sim: 'pot', hang: { min: 3, max: 12 } }];
    expect(checkPlacement({ kind: 'hangingBomb', x, y: 5 }, base, hanging)).toBeNull();
    expect(checkPlacement({ kind: 'hangingBomb', x, y: 20 }, base, hanging)).toMatch(/y must be/);
    expect(checkPlacement({ kind: 'hangingBomb', x }, base, hanging)).toMatch(/y must be/);
  });

  it('lists blocked spans that agree with checkPlacement', () => {
    const spans = blockedSpans(base);
    expect(spans[0]).toMatchObject({ to: PLACE_RULES.minX, why: 'start' });
    for (let px = 0; px <= 2800; px++) {
      const blocked = spans.some((s) => px > s.from && px < s.to);
      const ok = checkPlacement({ kind: 'bomb', x: px }, base) === null;
      expect(blocked, `x ${px}`).toBe(!ok);
    }
  });

  it('snaps to the nearest permitted spot', () => {
    const o = base.objects.find((b) => b.x > PLACE_RULES.minX + 20);
    const snapped = nearestPermittedX({ kind: 'bomb', x: o?.x ?? 0 }, base);
    expect(snapped).not.toBeNull();
    expect(checkPlacement({ kind: 'bomb', x: snapped ?? 0 }, base)).toBeNull();
  });
});

describe('selection', () => {
  const spots = freeSpots(base, 120);
  const many = spots.map((x, i) => cand(`t2_${String(i).padStart(3, '0')}`, x, i % 15));

  it('is deterministic for a day whatever the order of submission', () => {
    const a = selectPlacements(DAY, many, base);
    const b = selectPlacements(DAY, [...many].reverse(), base);
    const c = selectPlacements(DAY, [...many.slice(50), ...many.slice(0, 50)], base);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(selectPlacements('2026-11-16', many, base)).not.toEqual(a);
  });

  it('keeps the caps per section and in total', () => {
    const picked = selectPlacements(DAY, many, base);
    expect(picked.length).toBeLessThanOrEqual(PLACE_RULES.total);
    const per = new Map<number, number>();
    for (const p of picked) per.set(sectionOf(p.x), (per.get(sectionOf(p.x)) ?? 0) + 1);
    for (const n of per.values()) expect(n).toBeLessThanOrEqual(PLACE_RULES.perSection);
    expect(picked.map((p) => p.id)).toEqual(picked.map((_, i) => `p${i + 1}`));
  });

  it('fills the total when there are enough sections', () => {
    // Two far-apart spots per section in every open section: 27 sections x 2 = 54 > 40.
    const wide = freeSpots(base, 400, PLACE_RULES.minX, 30).map((x, i) => cand(`t2_w${i}`, x));
    expect(selectPlacements(DAY, wide, base)).toHaveLength(PLACE_RULES.total);
  });

  it('resolves spacing conflicts in sampled order', () => {
    const x = spots[0] ?? 0;
    const crowd = [cand('t2_a', x), cand('t2_b', x + 1), cand('t2_c', x + 2)];
    const picked = selectPlacements(DAY, crowd, base);
    expect(picked).toHaveLength(1);
  });

  it('keeps one candidate per owner, the last one', () => {
    const [x1 = 0, x2 = 0] = spots;
    const picked = selectPlacements(DAY, [cand('t2_a', x1), cand('t2_a', x2)], base);
    expect(picked).toHaveLength(1);
    expect(picked[0]?.x).toBe(x2);
  });

  it('skips candidates that are no longer valid', () => {
    expect(selectPlacements(DAY, [{ ...cand('t2_a', 10) }], base)).toEqual([]);
  });

  it('bounds the streak bonus at +50%', () => {
    expect(placementWeight(1)).toBe(1);
    expect(placementWeight(0)).toBe(1);
    expect(placementWeight(3)).toBeCloseTo(1.1);
    expect(placementWeight(11)).toBeCloseTo(1.5);
    expect(placementWeight(400)).toBeCloseTo(1.5);
    expect(placementWeight(Number.NaN)).toBe(1);
  });

  it('favours streaks a little, over many days', () => {
    // Two candidates in one section with room for one: who wins over 150 days? (Each day builds a full field, so
    // 400 days timed out under load.)
    let longWins = 0;
    let total = 0;
    for (let d = 0; d < 150; d++) {
      const day = new Date(Date.UTC(2027, 0, 1) + d * 86_400_000).toISOString().slice(0, 10);
      const f = generateField(day);
      const [x1, x2] = freeSpots(f, 2, 1000, 1);
      if (x1 === undefined || x2 === undefined) continue;
      const picked = selectPlacements(day, [cand('t2_long', x1, 30), cand('t2_new', x2, 1)], f);
      if (picked.length !== 1) continue;
      total++;
      if (picked[0]?.owner === 't2_long') longWins++;
    }
    // Weight 1.5 against 1: an expected share of 60%.
    expect(total).toBeGreaterThan(110);
    expect(longWins / total).toBeGreaterThan(0.5);
    expect(longWins / total).toBeLessThan(0.68);
    // 400 fields: each one samples its first-drop launches (field.ts firstDropBombs).
  }, 300_000);
});

describe('the frozen field', () => {
  const frozen = selectPlacements(DAY, freeSpots(base, 60, PLACE_RULES.minX, 30).map((x, i) => cand(`t2_${i}`, x)), base);

  it('is the same field for the same list, on the client and the server', () => {
    const server = fieldForDay(DAY, frozen);
    const client = fieldForDay(DAY, JSON.parse(JSON.stringify(publicPlacements(frozen))) as FrozenPlacement[]);
    expect(client.objects).toEqual(server.objects);
    expect(client.stars).toEqual(server.stars);
    expect(server.objects.filter((o) => o.owner !== null)).toHaveLength(frozen.length);
    expect(fieldForDay(DAY, []).objects).toEqual(base.objects);
  });

  it('does not change when names change', () => {
    const anon = anonymiseOwner(frozen, frozen[0]?.owner ?? '');
    expect(anon[0]).toMatchObject({ owner: null, name: null });
    expect(fieldForDay(DAY, anon).objects).toEqual(fieldForDay(DAY, frozen).objects);
    expect(publicPlacements(anon)[0]?.name).toBe(ANON_NAME);
    expect(publicPlacements(anon)[1]?.name).toBe(frozen[1]?.name);
    expect(publicPlacements([{ ...frozen[1]!, hidden: true }])[0]?.name).toBe(ANON_NAME);
    expect(publicPlacements(frozen).every((p) => !('owner' in p))).toBe(true);
  });
});

describe('counting launches', () => {
  /** A placed bomb and a throw that blasts it: the bomb sits where the plain throw first lands. */
  function hitSetup(): { frozen: FrozenPlacement[]; field: Field; record: ThrowRecord } {
    for (let power = 0; power <= 1000; power += 50) {
      for (let angle = 100; angle <= 900; angle += 50) {
        const record: ThrowRecord = { day: DAY, flier: 'balanced', power, angle, inputs: [] };
        const plain = simulate(record, base);
        // Any landing of the plain throw: a bomb placed there is in his path.
        for (const land of plain.events.filter((e) => e.type === 'groundHit')) {
          const x = Math.round(land.x);
          if (checkPlacement({ kind: 'bomb', x }, base) !== null) continue;
          const frozen: FrozenPlacement[] = [{ id: 'p1', kind: 'bomb', x, owner: 't2_owner', name: 'owner' }];
          const field = fieldForDay(DAY, frozen);
          const r = simulate(record, field);
          if (launchedPlacements(field, r.events).includes('p1')) return { frozen, field, record };
        }
      }
    }
    throw new Error('no throw hits a placed bomb');
  }

  it('finds the placed object that launched the knight, once per throw', () => {
    const { frozen, field, record } = hitSetup();
    const r = simulate(record, field);
    expect(launchedPlacements(field, r.events)).toEqual(['p1']);
    const doubled = [...r.events, ...r.events];
    expect(launchedPlacements(field, doubled)).toEqual(['p1']);
    expect(countableLaunches(field, r.events, frozen, 't2_other')).toEqual(['p1']);
    expect(countableLaunches(field, r.events, frozen, 't2_owner')).toEqual([]);
  });
});

describe('the catapult crew', () => {
  it('places up to two valid bombs, the same for everyone, named as the crew and never as a user', async () => {
    const { crewPlacements, CREW_NAME, CREW_OWNER } = await import('./placements');
    for (const day of ['2026-11-21', '2026-11-22', '2026-12-01', '2026-12-08']) {
      const base = generateField(day);
      const a = crewPlacements(day, base);
      expect(a).toEqual(crewPlacements(day, base));
      expect(a.length).toBeGreaterThan(0);
      expect(a.length).toBeLessThanOrEqual(2);
      for (const p of a) {
        expect(p.owner).toBe(CREW_OWNER);
        expect(p.name).toBe(CREW_NAME);
        expect(p.kind).toBe('bomb');
        expect(checkPlacement({ kind: p.kind, x: p.x }, base)).toBeNull();
      }
      expect(publicPlacements(a).every((p) => p.name === CREW_NAME && !p.name.startsWith('u/'))).toBe(true);
    }
  });

  it('never counts a launch for the crew', async () => {
    const { CREW_OWNER } = await import('./placements');
    const frozen: FrozenPlacement[] = [{ id: 'p1', kind: 'bomb', x: 400, owner: CREW_OWNER, name: 'Catapult crew' }];
    const field = fieldForDay('2026-11-14', frozen);
    const i = field.objects.findIndex((o) => o.owner === 'p1');
    expect(countableLaunches(field, [{ type: 'blast', object: i, x: 400, y: 0, tick: 1 } as never], frozen, 't2_a')).toEqual([]);
  });
});
