import { describe, expect, it } from 'vitest';
import { beatsCrew, CREW, crewSigns } from './crew';

describe('the catapult crew signs', () => {
  it('stand three on an empty field and give way one by one to real players', () => {
    expect(crewSigns('2026-11-22', 0).map((c) => c.member.id)).toEqual(['bert', 'mags', 'operator']);
    expect(crewSigns('2026-11-22', 1)).toHaveLength(2);
    expect(crewSigns('2026-11-22', 2)).toHaveLength(1);
    expect(crewSigns('2026-11-22', 3)).toEqual([]);
  });

  it('stand at beginner distances, the same for everyone on a day', () => {
    const a = crewSigns('2026-11-22', 0);
    expect(a).toEqual(crewSigns('2026-11-22', 0));
    for (const s of a) expect(s.dist).toBeGreaterThanOrEqual(110);
    expect(Math.max(...a.map((s) => s.dist))).toBeLessThanOrEqual(380);
    // Each portrait is 12 x 12.
    for (const m of CREW) expect(m.rows.every((r) => r.length === 12) && m.rows.length === 12).toBe(true);
  });

  it('says "You beat the crew!" once: the first throw past all of them', () => {
    const signs = crewSigns('2026-11-22', 0);
    const far = Math.max(...signs.map((s) => s.dist));
    expect(beatsCrew(signs, far + 1, [])).toBe(true);
    expect(beatsCrew(signs, far + 1, [far + 5])).toBe(false);
    expect(beatsCrew(signs, far - 1, [])).toBe(false);
    expect(beatsCrew([], 900, [])).toBe(false);
  });
});
