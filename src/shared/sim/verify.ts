import { simulate, validateRecord } from './sim';
import type { Crater } from './terrain';
import type { Field, SimResult, ThrowRecord } from './types';
import { throwField } from './vary';

export type VerifyResult =
  { ok: true; result: SimResult } | { ok: false; reason: string };

/**
 * The server's score check. Blasts dig craters that stay for the day, so a
 * throw is replayed on the ground its earlier throws left: `records` holds
 * the player's scored throws of the day in order, the last one being the
 * new throw. Each is replayed in turn, record i on throwField(field, i) (its
 * opening set pieces moved on i steps, vary.ts), and the last result is
 * returned. The caller stores result.distance and ignores any distance the
 * client sent.
 */
export function verifyThrow(records: readonly ThrowRecord[], field: Field): VerifyResult {
  if (records.length === 0) return { ok: false, reason: 'no records' };
  let craters: readonly Crater[] = [];
  let last: SimResult | null = null;
  for (const [index, record] of records.entries()) {
    const reason = validateRecord(record);
    if (reason !== null) return { ok: false, reason };
    if (record.day !== field.day)
      return {
        ok: false,
        reason: `record day ${record.day} is not field day ${field.day}`,
      };
    const result = simulate(record, throwField(field, index), craters);
    // The client keeps only inputs that acted. A replay where an input did nothing means a forged record.
    const count = (type: string): number => result.events.filter((e) => e.type === type).length;
    const want = (kind: string): number => record.inputs.filter((i) => i.kind === kind).length;
    if (count('tap') !== want('flap') || count('diveStart') !== want('diveStart') || count('diveEnd') !== want('diveEnd')) {
      return { ok: false, reason: 'an input did not act in the replay' };
    }
    craters = result.craters;
    last = result;
  }
  if (last === null) return { ok: false, reason: 'no records' };
  return { ok: true, result: last };
}
