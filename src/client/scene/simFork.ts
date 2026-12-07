/**
 * A private copy of the live sim state for a look-ahead (the BOOST ghost path, the BOOST nudge).
 * Every mutable part is deep-copied: a look-ahead that stepped into a zone creature used to mark it used on the live
 * state too (its `crit` was shared), so the live throw passed the creature while the server's replay hit it. Only
 * the field (read-only in the sim) and the twist overrides are shared; the events start empty.
 */
import type { SimState } from '../../shared/sim/sim';

export function forkSim(s: SimState): SimState {
  const { field, twist, events, ...rest } = s;
  void events;
  return { ...(structuredClone(rest) as Omit<SimState, 'field' | 'twist' | 'events'>), field, twist, events: [] } as SimState;
}
