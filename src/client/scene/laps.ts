import { LOOP } from '../../shared/sim/zones';

/**
 * Laps of the endless loop (zones.ts LOOP), for the gates and the zone banner: lap 1 is the first journey from the
 * Camp to the Edge's end; lap 2 starts with the first Beyond bridge (LOOP.start), and each later bridge starts the
 * next lap. Difficulty still rises by tier (tierAt); the lap only names the repeat.
 */
export function lapAt(x: number): number {
  return x < LOOP.start ? 1 : Math.floor((x - LOOP.start) / LOOP.period) + 2;
}

const labels: string[] = [];
/** "LAP 2", made once per lap (the gates draw it every frame). */
export function lapLabel(lap: number): string {
  return (labels[lap] ??= `LAP ${lap}`);
}
