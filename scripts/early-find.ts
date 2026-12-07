/**
 * Finds passive throws (no taps; the day's first flier) that meet an early creature (EARLY) in a leap: the knight at
 * least 2 m over its head at the touch. One per band A biome, for scripts/early-shots.ts.
 * Run: npx tsx scripts/early-find.ts [days]
 */
import { generateField } from '../src/shared/sim/field';
import { throwField } from '../src/shared/sim/vary';
import { simulate } from '../src/shared/sim/sim';
import { heightAt } from '../src/shared/sim/terrain';
import { CREATURES, FLIER_RADIUS } from '../src/shared/sim/tuning';
import { dailyCast } from '../src/shared/sim/fliers';
import { EARLY_SINCE } from '../src/shared/sim/zones';
const days = Number(process.argv[2] ?? 12);
const found = new Map<string, string>();
for (let i = 0; i < days; i++) {
  const [y, m, d] = EARLY_SINCE.split('-').map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
  // The field the first throw flies (vary.ts: a traded one from EARLY_SINCE).
  const f = throwField(generateField(day), 0);
  const flier = dailyCast(day)[0] ?? 'knight';
  for (let power = 860; power <= 1000; power += 20)
    for (let angle = 260; angle <= 520; angle += 10) {
      const r = simulate({ day, flier, power, angle, inputs: [] }, f);
      const e = r.events.find((q) => q.type === 'creature' || q.type === 'creatureGrab' || q.type === 'creatureRide');
      if (e === undefined || !('creature' in e)) continue;
      const c = f.creatures?.[e.creature];
      if (c === undefined || c.leap === undefined || found.has(c.kind)) continue;
      const over = e.y - FLIER_RADIUS - (heightAt(f.terrain, [], c.x) + 2 * CREATURES.kinds[c.kind].hh);
      if (over < 2) continue;
      found.set(c.kind, `${c.kind} day=${day} flier=${flier} power=${power} angle=${angle} type=${e.type} x=${c.x} over=${over.toFixed(1)} tick=${e.tick}`);
    }
}
for (const v of found.values()) console.log(v);
