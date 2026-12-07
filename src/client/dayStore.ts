/**
 * The player's day on this device: the scored throws (records, so the day's
 * craters, distances, missions, and ghost can be rebuilt by replay), the
 * practice throws, and the personal record across days. Storage can be
 * missing or blocked: then the day lives in memory only.
 */
import { createState, simulate, step } from '../shared/sim/sim';
import { throwField } from '../shared/sim/vary';
import type { Crater } from '../shared/sim/terrain';
import type { Field, SimResult, ThrowRecord } from '../shared/sim/types';
import { summarizeThrow, type ThrowSummary } from '../shared/missions';

export type StoredThrow = { record: ThrowRecord };
type DayJson = { scored: StoredThrow[]; practiceDistances: number[]; crowned: boolean };
type Band = { lo: number; hi: number } | null;

/** Practice distances kept for the grey flags. */
export const PRACTICE_FLAGS = 5;

function key(day: string): string {
  return `moe:day:${day}`;
}

function read(day: string): DayJson | null {
  try {
    const raw = localStorage.getItem(key(day));
    if (raw === null) return null;
    const v = JSON.parse(raw) as Partial<DayJson>;
    if (!Array.isArray(v.scored)) return null;
    return { scored: v.scored, practiceDistances: v.practiceDistances ?? [], crowned: v.crowned === true };
  } catch {
    return null;
  }
}

/** The scored records cached on this device for a day (a cache only: init has the truth). */
export function readCachedScored(day: string): ThrowRecord[] {
  return (read(day)?.scored ?? []).map((t) => t.record).filter((r) => r.day === day);
}

/** One replayed scored throw. `index`: its place in the day's scored throws (it flew on throwField(field, index)). */
export type ScoredThrow = StoredThrow & { result: SimResult; summary: ThrowSummary; cratersBefore: Crater[]; index: number };

export class DayStore {
  readonly scored: ScoredThrow[] = [];
  practiceDistances: number[] = [];
  crowned = false;
  /** Craters the scored throws dug, in order. */
  craters: Crater[] = [];

  /**
   * `persist` false keeps the day in memory only (demos, tests); `bandOf` is the gold angle band of a flier on a throw's
   * field, for PERFECT (the throw's own field, throwField(field, index), as the server's checkThrow uses).
   * `scored`: the day's scored records in order, from the API's init; the device cache keeps only practice and the crown.
   */
  constructor(
    private readonly field: Field,
    private readonly persist: boolean,
    private readonly bandOf: (field: Field, flier: ThrowRecord['flier']) => Band,
    scored: readonly ThrowRecord[] = []
  ) {
    for (const r of scored) if (r.day === field.day) this.addScored(r, false);
    const json = persist ? read(field.day) : null;
    if (json !== null) {
      this.practiceDistances = json.practiceDistances.slice(-PRACTICE_FLAGS);
      this.crowned = json.crowned;
    }
    if (persist && scored.length > 0) this.save();
  }

  /**
   * Adds a scored throw: replays it on the day's craters so far and on its own throw's field (vary.ts), or takes `played`, the live throw's own result (the
   * same simulation; a replay on the stop frame was a long task, perf3). `flown`: the live throw's field when the caller
   * has it (throwField(field, index) again, the same object), so `bandOf` can reuse a band it already found.
   */
  addScored(record: ThrowRecord, save = true, played?: SimResult, flown?: Field): ScoredThrow {
    const cratersBefore = this.craters.slice();
    const index = this.scored.length;
    const field = flown ?? throwField(this.field, index);
    const result = played ?? simulate(record, field, cratersBefore);
    const t = { record, result, summary: summarizeThrow(record, result, this.bandOf(field, record.flier)), cratersBefore, index };
    this.scored.push(t);
    this.craters = result.craters.slice();
    if (save) this.save();
    return t;
  }

  /** A practice throw: only its distance is kept, for the grey flags. It never counts for missions. */
  addPractice(distance: number): void {
    this.practiceDistances = [...this.practiceDistances, distance].slice(-PRACTICE_FLAGS);
    this.save();
  }

  /** The scored throws' summaries, for missions. */
  summaries(): ThrowSummary[] {
    return this.scored.map((t) => t.summary);
  }

  best(): ScoredThrow | null {
    let b: ScoredThrow | null = null;
    for (const t of this.scored) if (b === null || t.result.distance > b.result.distance) b = t;
    return b;
  }

  clear(): void {
    this.scored.length = 0;
    this.practiceDistances = [];
    this.crowned = false;
    this.craters = [];
    this.save();
  }

  save(): void {
    if (!this.persist) return;
    const json: DayJson = {
      scored: this.scored.map((t) => ({ record: t.record })),
      practiceDistances: this.practiceDistances,
      crowned: this.crowned,
    };
    try {
      localStorage.setItem(key(this.field.day), JSON.stringify(json));
    } catch {
      // No storage: the day lives in memory only.
    }
  }
}

/**
 * What a replay of a board row's best throw needs to end where the server scored it: the throw's index in its
 * player's day (it flew on throwField(field, index)) and the craters their `earlier` scored throws dug, each on its
 * own field. `field`: the day's base field. The same replay as the player's own day (DayStore), with no gold band.
 */
export function replaySetup(field: Field, earlier: readonly ThrowRecord[]): { index: number; craters: Crater[] } {
  const day = new DayStore(field, false, () => null, earlier);
  return { index: day.scored.length, craters: day.craters };
}

/** The personal record across days on this device, or null. */
export function readRecord(): { distance: number; day: string } | null {
  try {
    const raw = localStorage.getItem('moe:record');
    if (raw === null) return null;
    const v = JSON.parse(raw) as { distance?: unknown; day?: unknown };
    return typeof v.distance === 'number' && typeof v.day === 'string' ? { distance: v.distance, day: v.day } : null;
  } catch {
    return null;
  }
}

/** Stores a new personal record; returns true when it beat the old one. */
export function storeRecord(distance: number, day: string): boolean {
  const old = readRecord();
  if (old !== null && old.distance >= distance) return false;
  try {
    localStorage.setItem('moe:record', JSON.stringify({ distance, day }));
  } catch {
    // No storage: the record line is a convenience only.
  }
  return true;
}

/** The highest point across days on this device (m), or 0. */
export function readHeightRecord(): number {
  try {
    const v = Number(localStorage.getItem('moe:recordHeight'));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function storeHeightRecord(h: number): void {
  if (h <= readHeightRecord()) return;
  try {
    localStorage.setItem('moe:recordHeight', String(h));
  } catch {
    // No storage: the record is a convenience only.
  }
}

/** A throw's path, one point per sim tick (x, y pairs), for the ghost. */
export function throwPath(record: ThrowRecord, field: Field, craters: readonly Crater[]): Float32Array {
  const state = createState(record, field, craters);
  const pts: number[] = [state.x, state.y];
  let cursor = 0;
  while (!state.atRest) {
    const next = record.inputs[cursor];
    const input = next !== undefined && next.tick === state.tick + 1 ? next.kind : null;
    if (input !== null) cursor++;
    step(state, { input });
    pts.push(state.x, state.y);
  }
  return new Float32Array(pts);
}
