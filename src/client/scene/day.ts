import { maxHeightOf, resultOf, simulate } from '../../shared/sim/sim';
import { tierAt } from '../../shared/sim/zones';
import { throwField } from '../../shared/sim/vary';
import { THROWS_PER_DAY } from '../tuning';
import { storeHeightRecord, storeRecord, throwPath } from '../dayStore';
import { evaluateMissions, type MissionProgress, type ThrowSummary } from '../../shared/missions';
import { ThrowRunner } from './runner';
import { storeBest } from './shared';
import { sendScored, sendPractice } from './net';
import type { GameScene } from './GameScene';

/** Runs `cb` when the page is idle (or after a short wait where requestIdleCallback is missing). */
export function idle(cb: () => void, timeout = 4000): void {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => cb(), { timeout });
  else window.setTimeout(cb, 200);
}

export function restartDay(gs: GameScene): void {
  gs.distances = [];
  gs.day.clear();
  gs.dayCraters = [];
  gs.throwFliers = [];
  gs.dayStars = 0;
  gs.missionDone.clear();
  gs.fx.splats = [];
  for (const img of gs.craters.values()) img.destroy();
  gs.craters.clear();
  gs.reachedTier = 0;
  gs.announced = new Set<number>([0]);
  gs.hud.hideResult();
  gs.startThrow();
}


/** Sets the day's state for the coming throw: practice or scored, the ghost, the mission chips. */
export function prepareThrow(gs: GameScene): void {
  // Each scored throw of the day meets the opening's set pieces in a new order (vary.ts; REVIEW-11). Same x, same
  // indices: only kinds change, so the sprites keyed by index are rebuilt and the gold band is found again.
  const field = throwField(gs.baseField, gs.throwIndex());
  if (field !== gs.field) {
    gs.field = field;
    for (const img of gs.objImages.values()) img.destroy();
    gs.objImages.clear();
    gs.streamPlaces();
  }
  // The gold band of this throw's field and flier, from the band worker when it is new (perf12).
  gs.findBand();
  gs.practice = gs.distances.length >= THROWS_PER_DAY;
  gs.hud.showPractice(gs.practice ? Math.max(...gs.distances) : null);
  const best = gs.day.best();
  if (best === null) gs.ghostPath = null;
  else if (gs.ghostFor !== gs.day.scored.length) {
    gs.ghostPath = throwPath(best.record, throwField(gs.baseField, best.index), best.cratersBefore);
    gs.ghostFlier = best.record.flier;
  }
  gs.ghostFor = gs.day.scored.length;
  // A new player's first throw is quiet: no missions on screen.
  // Review 3 (simple): the missions stay off the play screens; the result card and the start screen show them.
  gs.hud.showMissions(null);
}


export function missionItems(gs: GameScene): { label: string; progress: number; target: number; done: boolean }[] {
  return evaluateMissions(gs.missions, gs.day.summaries()).missions.map((m) => ({ label: m.label, target: m.target, progress: Math.min(m.target, m.value), done: m.done }));
}


/** A throw stopped: store it (scored or practice), update the record, and announce missions it finished. */
export function finishThrow(gs: GameScene, runner: ThrowRunner): void {
  const record = runner.finalRecord;
  const shownNow = runner.distance();
  const bestBefore = gs.distances.length > 0 ? Math.max(...gs.distances) : 0;
  let newRecord = false;
  if (gs.practice) {
    gs.day.addPractice(shownNow);
    sendPractice(gs, record);
  } else {
    // The live throw's own result: no replay on the stop frame (perf3: a whole-throw replay was a long task). The
    // server replays every record; in DEV a replay in idle time still checks that the two agree.
    const t = gs.day.addScored(record, true, resultOf(runner.state), gs.field);
    const shown = runner.distance();
    if (import.meta.env.DEV) {
      const craters = t.cratersBefore;
      const field = gs.field;
      idle(() => {
        const d = simulate(record, field, craters).distance;
        if (Math.abs(d - shown) > 0.05) console.error(`replay ${d} m differs from the throw ${shown} m`);
      });
    }
    gs.distances.push(shown);
    gs.dayStars += gs.throwStars;
    // On the generated field (sim resultOf): the next throw's field lays them under their moved bombs (terrain cratersOn).
    gs.dayCraters = t.result.craters.slice();
    gs.throwFliers.push(gs.flier);
    storeBest(gs.field.day, Math.max(...gs.distances));
    // The record goes to the API at once; its answer (net.ts) brings the server's numbers.
    sendScored(gs, record);
    gs.dayTop = Math.max(gs.dayTop, t.result.maxHeight);
    if (gs.demo === null) storeHeightRecord(t.result.maxHeight);
    if (gs.demo === null && storeRecord(shown, gs.field.day)) {
      gs.record = { distance: shown, day: gs.field.day };
      newRecord = true;
    }
  }
  let bestCombo = 0;
  for (const e of runner.state.events) if ('combo' in e && e.combo > bestCombo) bestCombo = e.combo;
  // The practice streak: a practice throw short of the previous one breaks it (with a puff); the first starts it.
  if (gs.practice) {
    const ps = gs.pStreak;
    if (ps.last >= 0 && !ps.beat) {
      if (ps.n >= 2) {
        ps.broke = ps.n;
        ps.puffAt = gs.time.now;
      }
      ps.n = 1;
    } else if (ps.last < 0) ps.n = 1;
    ps.last = shownNow;
    ps.beat = false;
  }
  gs.bus.emit('throwStopped', { distance: shownNow, bestCombo, stars: gs.throwStars, highest: maxHeightOf(runner.state), zone: tierAt(shownNow), practice: gs.practice, events: runner.state.events });
  // The end card, the stop party and the reactions come one frame later: built in the stop frame they made it a long
  // task (49 to 68 ms at 6x with the store, the score post and the forecast's last slice; perf5).
  const ended = { distance: shownNow, practice: gs.practice, newBest: !gs.practice && bestBefore > 0 && shownNow > bestBefore, newRecord };
  gs.time.delayedCall(0, () => gs.bus.emit('throwEnded', ended));
  gs.throwStars = 0;
  checkMissions(gs, null);
}


/** Announces missions that are done now; `partial` is the scored throw in flight so far. Practice never counts. */
export function checkMissions(gs: GameScene, partial: ThrowSummary | null): void {
  if (gs.demo !== null || gs.practice) return;
  const results = partial === null ? gs.day.summaries() : [...gs.day.summaries(), partial];
  // The day's last scored throw at its stop: the result card that comes next shows the ticks (review 5: a mission
  // chip sat on the scene over the end card).
  const quiet = gs.firstEver || (partial === null && gs.distances.length >= THROWS_PER_DAY);
  const state: MissionProgress[] = evaluateMissions(gs.missions, results).missions;
  for (const m of state) {
    if (gs.missionDone.has(m.kind) || !m.done) continue;
    gs.missionDone.add(m.kind);
    if (quiet) continue;
    gs.hud.toast(m.label);
    gs.sfxMap.sfx.play('missionDone');
  }
  if (gs.missionDone.size === gs.missions.length && !gs.day.crowned) {
    gs.day.crowned = true;
    gs.day.save();
    if (!quiet) {
      setTimeout(() => {
        gs.hud.toast('All missions!', true);
        gs.sfxMap.sfx.play('crown');
      }, 700);
    }
  }
}
