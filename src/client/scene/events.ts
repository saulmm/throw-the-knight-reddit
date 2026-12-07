/**
 * The scene's event bus: the sim's events as they play, plus a few scene
 * moments. Modules that only present (the result card, celebrations,
 * transitions) listen here instead of reaching into the flight code.
 */
import type { SimEvent } from '../../shared/sim/types';

export type SceneEvents = {
  /** Every sim event, in order, on the frame it plays. */
  sim: SimEvent;
  /** The phase changed (angle, lock, power, fire, flight, landed, result). */
  phaseChanged: { from: string; to: string };
  /** A throw came to rest: its distance, and whether it was practice. */
  throwEnded: { distance: number; practice: boolean; newBest: boolean; newRecord: boolean };
  /** The knight passed today's best (`best`) or the all-time record (`record`) in flight. */
  recordPassed: { kind: 'best' | 'record'; distance: number };
  /** The combo grew to this count (2 and up). */
  comboStep: { combo: number; fever: boolean };
  /** A combo of 2 or more ended (a ground touch, or the throw stopped). */
  comboBroken: { combo: number };
  /** The knight passed a flag: an earlier throw of today, today's best, the all-time record, or yesterday's best. */
  flagPassed: { index: number; kind: 'throw' | 'best' | 'record' | 'yesterday' };
  /** A ground contact: the impact speed (m/s) and the angle below the horizontal (degrees). */
  landed: { speed: number; angle: number };
  /** The knight came to rest: the throw's summary. */
  /** The wardrobe was opened: the "new!" marks are seen. */
  wardrobeSeen: Record<string, never>;
  /** The worn loadout changed (the scene redraws the knight, catapult, commander, flag, trail). */
  loadoutChanged: Record<string, never>;
  /** Cosmetics unlocked by the last throw (wardrobe ids). */
  unlocked: { ids: string[] };
  /** `events`: the throw's sim events (the end card's thanks row reads which placed bombs launched him). */
  throwStopped: { distance: number; bestCombo: number; stars: number; highest: number; zone: number; practice: boolean; events: readonly SimEvent[] };
  /** The knight entered this zone index (1 to 7) for the first time today. */
  zoneEntered: { zone: number };
  /** The API answered a scored throw (net.ts): the rank (null when not on the server), players, streak, and best. */
  netResult: { rank: number | null; players: number; streak: number; isNewBest: boolean; best: number };
  // start: the start screen's moments, for the analytics wiring (start.ts).
  /** THROW on the start screen: the aim begins. */
  startPressed: { throwsUsed: number; first: boolean };
  /** The leaderboard sheet opened, from the start screen or the result card. */
  leaderboardOpened: { from: 'start' | 'result' };
  /** The how-to-play sheet opened. */
  howToOpened: { from: 'start' | 'result' };
};

type Handler<T> = (payload: T) => void;

export class SceneBus {
  private readonly handlers: { [K in keyof SceneEvents]?: Handler<SceneEvents[K]>[] } = {};

  on<K extends keyof SceneEvents>(type: K, fn: Handler<SceneEvents[K]>): () => void {
    const list = (this.handlers[type] ??= []) as Handler<SceneEvents[K]>[];
    list.push(fn);
    return () => {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }

  emit<K extends keyof SceneEvents>(type: K, payload: SceneEvents[K]): void {
    for (const fn of (this.handlers[type] ?? []) as Handler<SceneEvents[K]>[]) fn(payload);
  }
}
