/**
 * Daily missions and the facts of one throw. Pure: the server scores missions
 * from its replays, and the client can show live progress with the same code.
 * Only scored throws count; practice throws never reach this module.
 */
import { perfectAngleBand as simPerfectAngleBand } from './sim/aim';
import { dailyRng, nextInt } from './sim/rng';
import { LAUNCH } from './sim/tuning';
import { twistForDay } from './sim/twist';
import { REACH_SINCE, tierAt, zoneName } from './sim/zones';
import type { Field, FlierId, SimResult, ThrowRecord } from './sim/types';

/** What one scored throw did: all from the server's replay. */
export type ThrowSummary = {
  /** Metres, one decimal. */
  distance: number;
  /** Zone index 0 to 7 where the throw ended. */
  zone: number;
  stars: number;
  bestCombo: number;
  /** Blasts hit while diving. */
  slams: number;
  rockets: number;
  /** Rides: rockets, cannon shots, and spring-pad bounces. Absent on summaries stored before the special items. */
  rides?: number;
  /** The golden bomb (jackpot) was hit. */
  golden: boolean;
  /** Gold power and gold angle at launch: the client's PERFECT verdict. */
  perfect: boolean;
};

export type MissionKind = 'zone' | 'combo' | 'slams' | 'stars' | 'rocket' | 'golden' | 'perfect';

export type Mission = { kind: MissionKind; target: number; label: string };

export type MissionProgress = Mission & { value: number; done: boolean };

export type MissionsState = { missions: MissionProgress[]; crown: boolean };

/**
 * The fixed list. Each kind has a target per difficulty slot (easy, medium,
 * hard); null means the kind is not offered in that slot. `sum` kinds add up
 * over the day's scored throws; the others take the best single throw.
 */
export const MISSION_TABLE: Record<MissionKind, { targets: readonly [number | null, number | null, number | null]; sum: boolean }> = {
  // Tuned for five scored throws a day (sim-report missions: easy about 70%, medium about 55%, hard about 40% of days).
  zone: { targets: [5, 6, 6], sum: false },
  combo: { targets: [6, 7, 9], sum: false },
  slams: { targets: [5, 7, 9], sum: true },
  // Stars: the glide trails (GLIDE_STARS, 2026-11-20) about doubled the day's stars; the targets keep the same shares.
  stars: { targets: [81, 97, 111], sum: true },
  rocket: { targets: [null, 3, 5], sum: true },
  golden: { targets: [null, null, 1], sum: false },
  perfect: { targets: [3, 3, null], sum: true },
};

export const MISSION_KINDS: readonly MissionKind[] = ['zone', 'combo', 'slams', 'stars', 'rocket', 'golden', 'perfect'];

export function missionLabel(kind: MissionKind, target: number, day: string): string {
  switch (kind) {
    case 'zone':
      return `Reach ${zoneName(day, target)}`;
    case 'combo':
      return `Make a combo of ${target}`;
    case 'slams':
      return target === 1 ? 'Slam a bomb' : `Slam ${target} bombs`;
    case 'stars':
      return `Collect ${target} stars`;
    case 'rocket':
      return target === 1 ? 'Ride a rocket, cannon or pad' : `Ride ${target} rockets, cannons or pads`;
    case 'golden':
      return 'Hit the golden bomb';
    case 'perfect':
      return target === 1 ? 'Make a PERFECT launch' : `Make ${target} PERFECT launches`;
  }
}

/** The day's three missions: one easy, one medium, one hard, three different kinds. */
export function dailyMissions(day: string): Mission[] {
  const rng = dailyRng(day, 'missions');
  const out: Mission[] = [];
  for (let slot = 0; slot < 3; slot++) {
    const open = MISSION_KINDS.filter((k) => MISSION_TABLE[k].targets[slot] !== null && !out.some((m) => m.kind === k));
    const kind = open[nextInt(rng, 0, open.length - 1)];
    if (kind === undefined) throw new Error('mission table has too few kinds');
    const target = MISSION_TABLE[kind].targets[slot] ?? 1;
    out.push({ kind, target, label: missionLabel(kind, target, day) });
  }
  return out;
}

function valueOf(kind: MissionKind, s: ThrowSummary): number {
  switch (kind) {
    case 'zone':
      return s.zone;
    case 'combo':
      return s.bestCombo;
    case 'slams':
      return s.slams;
    case 'stars':
      return s.stars;
    case 'rocket':
      return s.rides ?? s.rockets;
    case 'golden':
      return s.golden ? 1 : 0;
    case 'perfect':
      return s.perfect ? 1 : 0;
  }
}

/** Mission progress from the day's scored throws. All three done gives the daily crown. */
export function evaluateMissions(missions: readonly Mission[], throws: readonly ThrowSummary[]): MissionsState {
  const out = missions.map((m) => {
    const values = throws.map((t) => valueOf(m.kind, t));
    const value = MISSION_TABLE[m.kind].sum ? values.reduce((a, b) => a + b, 0) : Math.max(0, ...values);
    return { ...m, value, done: value >= m.target };
  });
  return { missions: out, crown: out.length > 0 && out.every((m) => m.done) };
}

/** The gold angle band (sim/aim.ts): the same search as the client's. */
export function perfectAngleBand(field: Field, flier: FlierId): { lo: number; hi: number } | null {
  return simPerfectAngleBand(field, flier);
}

export function isPerfectLaunch(record: ThrowRecord, band: { lo: number; hi: number } | null): boolean {
  return record.power >= LAUNCH.goldPowerFrom && band !== null && record.angle >= band.lo && record.angle <= band.hi;
}

/** The facts of one verified throw. `band` is perfectAngleBand(field, record.flier). */
export function summarizeThrow(record: ThrowRecord, result: SimResult, band: { lo: number; hi: number } | null): ThrowSummary {
  let stars = 0;
  let bestCombo = 0;
  let slams = 0;
  let rockets = 0;
  let rides = 0;
  let golden = false;
  // Golden Day has no jackpot: its five golden bombs are the hero things, so from REACH_SINCE a hero hit is the golden
  // bomb there (a "Hit the golden bomb" mission on Golden Day, e.g. 2027-01-04, could not be done). Days before it keep
  // their completion exactly (missions-freeze.test.ts).
  const goldenDay = record.day >= REACH_SINCE && twistForDay(record.day)?.id === 'goldenDay';
  for (const e of result.events) {
    if (e.type === 'star') stars++;
    if (e.type === 'postPass') stars += e.stars;
    if (e.type === 'rocketStart') rockets++;
    if (e.type === 'rocketStart' || e.type === 'cannonIn' || e.type === 'padBounce') rides++;
    if (e.type === 'jackpot' || (goldenDay && e.type === 'hero')) golden = true;
    if (e.type === 'blast' && e.slam) slams++;
    if ('combo' in e && e.combo > bestCombo) bestCombo = e.combo;
  }
  return {
    distance: result.distance,
    zone: tierAt(result.distance),
    stars,
    bestCombo,
    slams,
    rockets,
    rides,
    golden,
    perfect: isPerfectLaunch(record, band),
  };
}
