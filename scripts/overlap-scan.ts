/**
 * Scans days for a zone element (ballista, windmill, bell tower) whose drawn box touches another object's box.
 * `npx tsx scripts/overlap-scan.ts [from] [to]` (YYYY-MM-DD). Throw 0 (the generated field) only.
 */
import { generateField } from '../src/shared/sim/field';
import { profileHeight } from '../src/shared/sim/terrain';
import { CREATURES, MIRROR, OBJECTS, VARY, VENT } from '../src/shared/sim/tuning';
import { heroShape } from '../src/shared/sim/sim';
import type { Field, FieldObject } from '../src/shared/sim/types';

type Box = { x0: number; x1: number; y0: number; y1: number };
const shared = (a: Box, b: Box): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const isElement = (o: FieldObject): o is FieldObject & { kind: 'windmill' | 'bellTower' | 'ballista' } => o.kind === 'windmill' || o.kind === 'bellTower' || o.kind === 'ballista';

function box(field: Field, o: FieldObject): Box {
  if (isElement(o)) {
    const e = VARY.element[o.kind];
    const g = profileHeight(field.terrain, o.x);
    return { x0: o.x - e.hw, x1: o.x + e.hw, y0: g, y1: g + e.top };
  }
  const s = OBJECTS[o.kind];
  const hw = s.shape === 'circle' ? s.r : s.hw;
  const hh = s.shape === 'circle' ? s.r : s.hh;
  return { x0: o.x - hw, x1: o.x + hw, y0: o.y - hh, y1: o.y + hh };
}

const from = process.argv[2] ?? '2026-11-21';
const to = process.argv[3] ?? '2027-01-31';
let days = 0;
let bad = 0;
let sceneryBad = 0;
for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) {
  const day = new Date(t).toISOString().slice(0, 10);
  const field = generateField(day);
  days++;
  const hits: string[] = [];
  const scenery: string[] = [];
  for (const e of field.objects.filter(isElement)) {
    const eb = box(field, e);
    for (const o of field.objects) {
      if (o === e) continue;
      const a = shared(eb, box(field, o));
      if (a > 0.01) hits.push(`${e.kind}@${e.x.toFixed(1)} x ${o.kind}@${o.x.toFixed(1)},${o.y.toFixed(1)}`);
    }
    const g = (x: number): number => profileHeight(field.terrain, x);
    const others: [string, Box][] = [
      ...(field.creatures ?? []).map((c): [string, Box] => { const t = CREATURES.kinds[c.kind]; return [`creature ${c.kind}@${c.x.toFixed(1)}`, { x0: c.x + t.ox - t.hw, x1: c.x + t.ox + t.hw, y0: g(c.x), y1: g(c.x) + 2 * t.hh }]; }),
      ...(field.vents ?? []).map((v): [string, Box] => [`vent@${v.x.toFixed(1)}`, { x0: v.x - VENT.hw, x1: v.x + VENT.hw, y0: g(v.x), y1: g(v.x) + VENT.height }]),
      ...(field.mirrors ?? []).map((m): [string, Box] => [`mirror@${m.x.toFixed(1)}`, { x0: m.x - MIRROR.hw, x1: m.x + MIRROR.hw, y0: g(m.x), y1: g(m.x) + MIRROR.height }]),
      ...(field.lavas ?? []).map((l): [string, Box] => [`lava@${l.x0.toFixed(1)}`, { x0: l.x0, x1: l.x1, y0: g((l.x0 + l.x1) / 2) - 1, y1: g((l.x0 + l.x1) / 2) + 1 }]),
    ];
    const hs = heroShape(field.twist);
    if (hs !== null) for (const h of field.heroes ?? []) others.push([`hero@${h.x.toFixed(1)}`, hs.shape === 'circle' ? { x0: h.x - hs.r, x1: h.x + hs.r, y0: h.y - hs.r, y1: h.y + hs.r } : { x0: h.x - hs.hw, x1: h.x + hs.hw, y0: h.y, y1: h.y + hs.top }]);
    for (const [name, b] of others) if (shared(eb, b) > 0.01) scenery.push(`${e.kind}@${e.x.toFixed(1)} x ${name}`);
  }
  if (scenery.length > 0) {
    sceneryBad++;
    console.log(day, '(scenery)', scenery.join('; '));
  }
  if (hits.length > 0) {
    bad++;
    console.log(day, hits.join('; '));
  }
}
console.log(`${bad} of ${days} days with an element/object overlap; ${sceneryBad} with an element/scenery overlap (creature, vent, mirror, lava, hero)`);
