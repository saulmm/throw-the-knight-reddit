import * as Phaser from 'phaser';
import { dropGpuCopy } from '../gba/bake';
import { SceneBus } from './events';
import { generateField } from '../../shared/sim/field';
import { dayTwist } from '../twistArt';
import { drawTwistFx } from './twistFx';
import { installWardrobe, openWardrobe } from './wardrobeEntry';
import { prefetchLater } from './lazyModules';
import { type Band, type Crater, cratersOn, heightAt } from '../../shared/sim/terrain';
import { ART_PX_PER_M, LAUNCH, OBJECTS, SPECIAL, TAP } from '../../shared/sim/tuning';
import type { Field, FieldObject, FlierId, ObjectKind, ThrowRecord } from '../../shared/sim/types';
import { dailyCast, isFlierId, type CastId } from '../../shared/sim/fliers';
import { isValidDay } from '../../shared/sim/rng';
import { todayUtc } from '../day';
import { renderDpr } from '../dpr';
import { AIM, CAMERA, COLORS, FLIER_POSE, FONT, FX, FLIGHT_PACE, LANDED_PAUSE, LANDED_PAUSE_LATER, END_CARD_CLEAR, END_CARD_TOP_ROOM, SETTLE_LEFT, SETTLE_PACE, GAG_CLOSE, PRACTICE_GAG_CLOSE, LAUNCH_CLOSE, LAUNCH_FEEL, MAX_FRAME_SECONDS, THROWS_PER_DAY } from '../tuning';
import { angleAt, powerAt, toInput } from './aim';
import { bandLater, bandNow, keep, knownBand } from './band';
import { BEYOND_TIER, dayZones, tierAt, zoneIndexAt, zoneListIndex, zoneName, zoneOfTier, zoneOrder, type DayZone } from '../../shared/sim/zones';
import { Camera } from './camera';
import { Fx } from './fx';
import { FrameGuard, quality } from '../quality';
import { Hud } from './hud';
import { DayStore, readRecord, storeRecord } from '../dayStore';
import { dailyMissions, evaluateMissions, summarizeThrow, type Mission } from '../../shared/missions';
import { createState, distanceOf, onSlick, simulate, standsOnGround, step as simStep } from '../../shared/sim/sim';
import { drawRideExtras, onRideEvents } from './rides';
import { forceSpecial, onSpecialEvents, specialTimeScale } from './zoneSpecials';
import { drawSkyExtras, onSkyEvents } from './sky';
import { drawDragon, drawDragonMarker, forceDragon, onDragonEvents } from './dragonRide';
import { onFormEvents } from './forms';
import { drawFrenzy, onFrenzyEvents, resetFrenzy } from './frenzy';
import { drawArmed, onArmedEvents, resetArmed } from './armed';
import { isSkyKind } from '../../shared/sim/sky';
import { ThrowRunner } from './runner';
import { GbaArt, UPSCALE, firstFliers, preloadGba } from '../gba/art';
import { Digits } from '../gba/digits';
import { SceneSound } from './sounds';
import { World, preloadWorld } from '../gba/world';
import { fillDisc, Phase, TrailPoint, SHORT_GAP, almostWidth, readBest, dayBefore, PRESS_FLASH, HINT_THROWS, readCount, storeCount, ZOOM_MAX, ZOOM_MIN, FX_COLORS } from './shared';
import { updatePartyHat } from './partyHat';
import { aimGroundFrac, aimTarget, checkLaunchGeometry, drawArc, drawCatapult, drawMonk, launchRadians } from './stage';
import { bombRects, drawFlier, drawSlide, drawTrail, gapAhead, knightSafe, onKey, push, slideGap, updatePose } from './flight';
import { flightTarget } from './follow';
import { returnToCatapult, finishReturn } from './transitions';
import { spawnBoom, spawnBurst, drawBooms, drawObject } from './blasts';
import { drawLaunchFlocks, drawSkyBands, resetLaunchFlocks } from './skyBands';
import { resetPerches } from './perch';
import { drawCometRide, drawRare } from './rareFx';
import { drawSlideFx } from './slideFx';
import { drawTraitFx, lastFired, traitEvents } from './traitFx';
import { collectGem, lineToPush, drawFxAnims, drawGems, drawHighClouds, drawStars, spawnDust, spawnFx } from './pickups';
import { drawClimbWisps, drawCombo, drawUi, drawTopLines, drawBanner, drawStreaks, drawNearSpeed, smallLaneBusy } from './hudFlight';
import { drawClimbHint } from './climbHint';
import { drawSurprise } from './surprise';
import { drawBombLaugh, laughingBomb } from './bombLaugh';
import { drawCreatureRide, drawRideSplashes, rideEvent } from './creatureRides'; // "BOOST to grow the combo!" when a passive combo stalls at the cap
import { drawRuler, drawSlicks, gateLifts } from './flags';
import { clearOwnSign, tabBoxes } from './signs';
import { drawLava, drawLavaKnight, installLava } from './lava';
import { drawVents, forceVentBlow, installVents } from './vents';
import { drawHeroes, drawHeroMarker, forceHeroHit, installHeroes } from './heroes';
import { drawMirrors, forceMirrorBounce, installMirrors } from './mirrors';
import { creatureImages, drawCreatures, forceCreature, installCreatures } from './creatures';
import { CREATURE_KINDS } from '../../shared/sim/creatures';
import type { CreatureKind } from '../../shared/sim/types';
import { installMusic } from './sceneMusic';
import { installFunSounds } from './funSounds';
import { restartDay, prepareThrow, finishThrow, checkMissions, idle } from './day';
import { continueFromEnd, endCardIn, endCardTop, showResultCard, showWatchCard } from './result';
import { emptyNet, gameSession, netFromStart, refreshFlags, sendPending, sessionStart, type NetState } from './net';
import { drawTags, visibleTags } from './tags';
import type { SceneStart } from '../api/session';
import { cachedFieldForDay, earlyBandOf, primeEarlyBand, primeEarlyField } from '../fieldCache';
import { Stamps } from './stamps';
import { sameRecord } from '../../shared/api';
import { installPresentation } from './celebrate';
import { installSpecialFx, resetSpecialFx, drawSpecialFx } from './specialFx';
import { forceCombo } from './mythic'; // ui: presentation modules (celebrate, result, transitions)
import { installStart } from './start'; // start: the start screen, leaderboard, and how-to sheets
import { installComedy, type Comedy } from './comedy'; // comedy: the knight's, commander's, and bombs' gags
import { installReplayUi, replayPace, takeReplaySkip } from './replayUi';
import { installTutorial, tutorialTimeScale } from './tutorial'; // tutorial: the first-play tutorial (presentation only)
import { updateNudge } from './boostNudge'; // boostNudge: "BOOST!" when one push would reach a bomb (G1-6)
import { lapAt } from './laps';
import { drawGoalTag, nextGoal, updateGoalLine } from './goal'; // goal: the next flag or gate beyond today's best (G1-8)
import { updateTodayToast } from './todayToast'; // todayToast: what is new today, for players who skip the start screen
import { installQuip, updateQuip } from './quip'; // quip: the commander's remark on the last throw as the aim opens
import { GlideCount } from './glideCount'; // the glide trail's star counter
import { Finale } from './finale'; // finale: the tension and payoffs at the end of every throw

/** The stored demo records by name (src/client/demos.json). */
type Demos = Record<string, { record: ThrowRecord } | undefined>;

/** The page's loading screen hooks (game.html window.moeLoader); absent in tests and other pages. */
type MoeLoader = { progress(v: number): void; done(): void };
function moeLoader(): MoeLoader | undefined {
  return (window as unknown as { moeLoader?: MoeLoader }).moeLoader;
}
function loaderProgress(v: number): void {
  moeLoader()?.progress(v);
}
function loaderDone(): void {
  const l = moeLoader();
  if (l !== undefined) l.done();
  else document.getElementById('loader')?.remove();
}

/** The landed view frames for the end card only once the card is on screen (s of lead; review 6, R6-10). */
const CARD_FRAME_LEAD = 0.001;

/** The launch verdicts and their colours. */
const VERDICT_COLORS: readonly (readonly [string, string])[] = [
  ['PERFECT', '#fac832'],
  ['GREAT', '#fffae6'],
  ['GOOD', '#fffae6'],
  ['LOW', '#f0503c'],
];

export class GameScene extends Phaser.Scene {
  /** The field of the coming or current throw: throwField(baseField, throwIndex()) (vary.ts; prepareThrow sets it). */
  field: Field;
  /** The day's field as generated (with its player objects), the same for every throw. */
  baseField!: Field;
  /** Watch mode: the shared throw's index in its player's day (its field), or null. */
  watchIndex: number | null = null;
  flier: FlierId = 'knight';
  /** The day's three fliers (fliers.ts dailyCast). */
  cast: CastId[] = [];
  distances: number[] = [];
  /** The day on this device: scored throws, practice, missions state. */
  day!: DayStore;
  missions: Mission[] = [];
  /** Missions already done today (ids), to announce each one once. */
  missionDone = new Set<string>();
  /** The current throw is practice: after the day's scored throws, it never changes the score. */
  practice = false;
  /**
   * The practice streak: practice throws in a row that each beat the one before. `last` is the previous practice
   * distance, `beat` whether this throw has passed it yet, `popAt` / `puffAt` the times the counter rose or broke.
   */
  pStreak = { n: 0, last: -1, beat: false, popAt: -1e9, puffAt: -1e9, broke: 0 };
  /** Where the practice streak sits: right of the readout as last drawn. */
  streakAnchor: { x: number; y: number } | null = null;
  /** The personal record across days, read at start. */
  record: { distance: number; day: string } | null = null;
  /** The ghost: the day's best scored throw, one point per sim tick, and the scored count it was built for. */
  ghostPath: Float32Array | null = null;
  ghostFor = -1;
  ghostFlier: FlierId = 'balanced';
  sGhost!: Phaser.GameObjects.Image;
  sRim: Phaser.GameObjects.Image[] = [];
  /** A light outer rim on the flier in flight (review 4: lost on the pink and purple backdrops): four cream copies. */
  sGlow: Phaser.GameObjects.Image[] = [];
  /** The last blast's place and time (ms): the camera holds it in frame for BLAST_HOLD seconds. */
  blastHold: { x: number; y: number; at: number } | null = null;
  /** The record celebration's camera: the knight eased to the centre of the screen, close, for `life` seconds. */
  recordFocus: { at: number; life: number } | null = null;
  /** Demos play the Edge finale only with ?finale (captures). */
  /** When the knight went over the rim (ms): he looks down over it for a moment. */
  finaleAt = -1e9;
  demoFinale = import.meta.env.DEV && new URLSearchParams(window.location.search).has('finale');
  /** Push gem sprites by gem index, and gems flying from the pick-up to the push meter. */
  gemImages = new Map<number, Phaser.GameObjects.Image>();
  flyingGems: { img: Phaser.GameObjects.Image; x: number; y: number; t0: number; socket: number }[] = [];
  /** "+1 BOOST" words where gems were taken (world m, scene ms). */
  gemWords: { text: Phaser.GameObjects.Text; x: number; y: number; t0: number }[] = [];
  /** A keyboard is in use (or likely: a fine pointer with hover): key hints replace the glove. */
  keyboard = false;
  /** The day's highest point so far (m over the launch ground), and whether this throw passed it. */
  dayTop = 0;
  passedDayTop = false;
  topPopAt = -1e9;
  maxLabel!: Phaser.GameObjects.Text;
  /** The key cap hint's label, for keyboard players. */
  keyLabel!: Phaser.GameObjects.Text;
  /** Craters the day's scored throws dug: they stay in the ground for later throws. */
  dayCraters: Crater[] = [];
  /** The flier of each scored throw, for its flag colour. */
  throwFliers: FlierId[] = [];
  /** Yesterday's best distance from local storage, or 0. */
  yesterdayBest = 0;
  /** When the knight knocked each flag flat (ms), by flag id; cleared at each throw start. */
  flagKnock = new Map<string, number>();
  phase: Phase = { kind: 'angle', t: 0 };
  camera = new Camera();
  fx = new Fx(
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  gfx: Phaser.GameObjects.Graphics;
  ui: Phaser.GameObjects.Graphics;
  distanceText: Phaser.GameObjects.Text;
  /** The readout's text as last drawn (for the test hook). */
  shownDist = '';
  private rect: DOMRect | null = null;
  private rectWatch = false;

  /**
   * Sets a Text's font size only when it changes: Phaser re-renders and re-uploads a Text's texture on every
   * setFontSize, even to the same size.
   */
  fontSize(t: Phaser.GameObjects.Text, size: number): Phaser.GameObjects.Text {
    if (t.style.fontSize !== `${size}px`) t.setFontSize(size);
    return t;
  }

  /**
   * The canvas's rectangle, read from the layout only after the canvas or the window changed size or scrolled. A
   * read each frame forced a layout after the HUD's DOM writes (about 1.5% of the frame at 4x CPU, docs/perf.md).
   */
  canvasRect(): DOMRect {
    if (!this.rectWatch) {
      this.rectWatch = true;
      const drop = (): void => {
        this.rect = null;
      };
      new ResizeObserver(drop).observe(this.game.canvas);
      window.addEventListener('resize', drop, { passive: true });
      window.addEventListener('scroll', drop, { passive: true, capture: true });
      window.visualViewport?.addEventListener('resize', drop, { passive: true });
      window.visualViewport?.addEventListener('scroll', drop, { passive: true });
    }
    this.rect ??= this.game.canvas.getBoundingClientRect();
    return this.rect;
  }
  gateLabels: Phaser.GameObjects.Text[] = [];
  /** The lap tab on a loop gate ("LAP 2", laps.ts), one per gate label. */
  gateLaps: Phaser.GameObjects.Text[] = [];
  /** The day's zones, for GbaArt.tendZones (recomputed when the field's day changes). */
  private zoneSpans: { day: string; zones: readonly DayZone[] } | null = null;
  rulerDigits!: Digits;
  hudDigits!: Digits;
  /** The fine numerals for the large readouts (drawn at half the HUD texel). */
  fineDigits!: Digits;
  /** The hundred the readout last passed, and the time of its pop. */
  gapDigits!: Digits;
  arcDigits!: Digits;
  toBeat!: Phaser.GameObjects.Text;
  /** Practice: "to beat 1,204 m  -312 m" under the readout, then "+12 m NEW!" once past today's best. */
  practiceLine!: Phaser.GameObjects.Text;
  /** "phew!" over the knight when a creeping slide just reaches the bomb. */
  phewText!: Phaser.GameObjects.Text;
  /** Practice: "BEST 1,204 m" over today's best flag in the world. */
  /** The launch verdict word, when it was shown (ms), and whether this launch was PERFECT. */
  verdict!: Phaser.GameObjects.Text;
  /** The verdict texts, made once (the current one is `verdict`). */
  private readonly verdicts = new Map<string, Phaser.GameObjects.Text>();

  private verdictText(v: string): Phaser.GameObjects.Text {
    const have = this.verdicts.get(v);
    if (have !== undefined) return have;
    const color = VERDICT_COLORS.find(([k]) => k === v)?.[1] ?? '#fffae6';
    const t = this.add
      .text(0, 0, v, { fontSize: `${Math.round(48 * this.u)}px`, fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color, stroke: '#1b192e', strokeThickness: 10 })
      .setOrigin(0.5, 0.5)
      .setDepth(4.5)
      .setVisible(false);
    this.verdicts.set(v, t);
    return t;
  }
  verdictAt = -1e9;
  readyMarked = false;
  /** The scene is built (setup ran): update and taps wait for it. */
  ready = false;
  /** What the API said at start and since (net.ts): rank, players, streak, other players' flags, name tags. */
  net: NetState = emptyNet();
  /** Watch mode on a shared-throw post: whose throw, its distance, and today's post. */
  watch: { name: string; distance: number; todayUrl: string | null; back?: () => void; own?: boolean } | null = null; // start: back ends a leaderboard watch
  /** The demo being played (?demo=), and the flight time to pause at (&t=). */
  demo: { record: ThrowRecord } | null = null;
  demoPauseAt: number | null = null;
  /** The distance readout's screen rectangle this frame, for the overlap check. */
  readoutRect: { x: number; y: number; w: number; h: number } | null = null;
  /**
   * The top HUD band (review 4: edge cards cut the readout): hudLines is the bottom of the readout and its lines (the
   * combo meter, "to beat", the gap); hudBand also holds the combo word and the zone title, eased, in device pixels.
   * Edge cards stay below hudBand; rightSlots are the right-edge cards placed this frame, so none overlap.
   */
  hudLines = -1;
  hudBand = -1;
  rightSlots: { t: number; b: number; keep?: true }[] = [];
  /** An edge card stepped aside or hid this frame for the knight or a sign (dev hook cardDodged). */
  cardDodged = false;
  /** The edge cards drawn this frame (screen boxes), so the combo label keeps off them (the label reads last frame's). */
  cardBoxes: { l: number; r: number; t: number; b: number }[] = [];
  /** The altitude gauge and its label on screen this frame (hudFlight.ts drawEdgeMarkers), or null when hidden. */
  gaugeBox: { l: number; r: number; t: number; b: number } | null = null;
  /** The stop callout's rectangle in canvas pixels while it shows (flight.ts drawSlide); the ticket sits clear of it. */
  calloutRect: { x: number; y: number; w: number; h: number } | null = null;
  /** The slide's gap numerals ("3.7m") as drawn last frame, device px, or null: TAP! keeps above them. */
  gapRect: { x: number; y: number; w: number; h: number } | null = null;
  /** Bombs on screen near the stop (game px boxes), for the callout and the ticket to keep clear of. */
  landBlockers: { l: number; r: number; t: number; b: number }[] = [];
  /** The distance boards drawn this frame (flags.ts drawRuler), in screen pixels: name tags keep off them. */
  signRects: { l: number; r: number; t: number; b: number }[] = [];
  /** Flight frames with the knight outside the safe area (DEV checks). */
  offLog: { t: number; x: number; box: number[] }[] = [];
  /** Per-frame camera samples in screen terms (DEV): position and zoom with the shake, and the time scale. */
  lastTimeScale = 1;
  /** The eased presentation pace (FLIGHT_PACE at all times; eased only after a slow-motion moment). */
  pace: number = FLIGHT_PACE;
  texLog: string[] = [];
  /** The aim sweep starts at this time (ms): after the camera is back at the catapult. */
  aimReadyAt = 0;
  /** performance.now() at the start of the last frame: a press between frames reads the scene clock moved on by it. */
  framePerf = 0;

  /** The scene clock now, for a press: time.now is the last frame's, stale on a slow device between frames. */
  pressNow(): number {
    return this.time.now + Math.max(0, performance.now() - this.framePerf);
  }

  /** performance.now() of the angle lock: the lock's hand-over to the hammer runs on the real clock, not on frames. */
  lockAtMs = 0;
  returnFading = false;
  camLog: { dt: number; x: number; y: number; s: number; sx: number; sy: number; ts: number }[] = [];
  /** The last ground contact (ms) and its strength 0..1, for squash and the camera bounce; dust puffs by place. */
  contactAt = -1e9;
  contactPower = 0;
  /** Flight time of the last ground contact (for the pancake gag). */
  lastContactT = 0;
  dust: { x: number; t0: number; size: number }[] = [];
  /** When each hanging bomb's balloon popped (ms), by object index. */
  popAt = new Map<number, number>();
  /** Throws this player has launched before (local storage): hints show for the first HINT_THROWS. */
  throwsSeen = readCount('moe:throws');
  /** The running throw is the player's very first: the screen stays quiet (no edge markers, no to-beat line). */
  firstEver = false;
  /** Every scene sound, mapped in one place (sounds.ts). */
  readonly sfxMap = new SceneSound();
  paceLog: { rt: number; st: number; vh: number; grey: number }[] = [];
  /** The landing pose, from the angle of the last hard ground contact, and the velocity of the frame before it. */
  landing: 'face' | 'belly' | 'back' = 'belly';
  lastVel = { vx: 0, vy: 0 };
  perfectTrail = false;
  uiDigits!: Digits;
  helmets: Phaser.GameObjects.Image[] = [];
  /** The near plane in front of the ground: speed blades and soil streaks. */
  front!: Phaser.GameObjects.Graphics;
  /** The rocket under the knight during a ride. */
  sRocket!: Phaser.GameObjects.Image;
  /** Combo display state: the last combo seen, its pop time, the word's time, the drop when the ground ended it, and the throw's best. */
  comboDigits!: Digits;
  comboWord!: Phaser.GameObjects.Text;
  /** The scene's own combo word (comboWord points at a cached box text for the x10+ words; mythic.ts mythicWordBox). */
  comboWordMain!: Phaser.GameObjects.Text;
  /** Fever's glow, flames, embers, and vignette. */
  feverFx!: Phaser.GameObjects.Graphics;
  lastCombo = 0;
  /** The combo label's box this frame (screen pixels), or null: a dev hook checks it against bombs and boards. */
  comboRect: { x: number; y: number; w: number; h: number } | null = null;
  comboPopAt = -1e9;
  comboWordAt = -1e9;
  /** The step whose word shows (its size and life). */
  comboWordCombo = 0;
  /** When a big combo rung flared the screen edges (ms). */
  comboFlareAt = -1e9;
  /** The zone banner's side: low (above the buttons) while the knight is high. */
  /** 1 while a zone gate's sign is readable on screen (the banner then hides), eased. */
  bannerGate = 0;
  comboDropAt = -1e9;
  comboDropped = 0;
  bestCombo = 0;
  /** Stars: sparkles where they were collected, this throw's count, and the day's count from earlier throws. */
  sparkles: { x: number; y: number; t0: number }[] = [];
  throwStars = 0;
  dayStars = 0;
  /** When the last star line completed (ms), and its word. */
  lineAt = -1e9;
  /** The first star of an early throw (ms): a +1 rises by the star counter. */
  starPingAt = -1e9;
  /** The star counter's last shown total and when it changed (ms). */
  starsShown = 0;
  starsChangedAt = -1e9;
  /** Stars of a full line flying into the PUSH button (decoration; the sim already gave the charge). */
  flyingStars: { img: Phaser.GameObjects.Image; x: number; y: number; t0: number; socket: number; arrived: boolean }[] = [];
  /** White wisps left where the knight flew through clouds. */
  wisps: { x: number; y: number; t0: number }[] = [];
  lastWisp = -1e9;
  lineWord!: Phaser.GameObjects.Text;
  /** The knight's art texel on screen before his squash and stretch (for the one-scale check). */
  knightTexel = 0;
  /** Sim time scale in the last metre before a bomb while sliding: the "almost" moment. */
  slideSlow = 1;
  /** The settle pace (SETTLE_PACE once he is within SETTLE_LEFT of his final distance), eased; 1 otherwise. */
  settle = 1;
  /** DEV: ?nosettle turns the settle off, to measure the old wait (scripts/endcard-timing.ts). */
  private readonly settleOn = !(import.meta.env.DEV && new URLSearchParams(location.search).has('nosettle'));
  /** The gap to the next bomb when the knight stopped, if he stopped within SHORT_GAP of it. */
  shortGap = -1;
  /** The almost-moment's closeness (0 far, 1 at the bomb) and that bomb's index, set each frame by drawSlide. */
  almostK = 0;
  almostBomb = -1;
  /** When the last "phew" played (ms), for its little word pop. */
  phewAt = -1e9;
  /** When he last passed close by a bomb without touching it (ms): the small "close!" puff (gameplay review 1, item 7). */
  closeAt = -1e9;
  readoutHundred = 0;
  readoutPop = -1;
  trail: TrailPoint[] = [];
  /** Deepest zone reached today, the zones already announced today, and the zone banner. */
  reachedTier = 0;
  announced = new Set<number>([0]);
  banner: Phaser.GameObjects.Text;
  bannerAge = Infinity;
  /** The verdict word's world x, fixed on its first frame (null when hidden). */
  verdictWX: number | null = null;
  simClock = 0;
  pressFlash = 0;
  hud: Hud;
  /** The scene's event bus (events.ts): sim events and scene moments for presentation modules. */
  readonly bus = new SceneBus();
  /** The comedy layer (comedy.ts): gag poses, landing holds, funny words. */
  comedy!: Comedy;
  /** Hand-typed pixel shapes drawn as baked images (stamps.ts). */
  stamps!: Stamps;
  finale!: Finale;
  glideCount!: GlideCount;
  /** The phase seen last frame, for phaseChanged; and the records already passed this throw. */
  busPhase = '';
  /** The last slick sparkle (ms). */
  lastSpray = 0;
  /** Slick patches, drawn above the near grass. */
  slickGfx!: Phaser.GameObjects.Graphics;
  /** The zone banner's screen y, chosen when it appears (-1 before the first). */
  bannerY = -1;
  busCombo = 0;
  /** The distance readout's look, set by presentation modules ('gold' while ahead of a record), or null. */
  readoutStyle: 'gold' | null = null;
  passed = new Set<string>();
  cameraWidth = 0;
  cameraHeight = 0;
  frameTimes: number[] = [];
  /** Steps quality down after a second of slow frames (quality.ts). */
  private readonly guard = new FrameGuard();
  /** Dev capture hook: the world metre the view is held at, and the flight altitude it is seen from (window.__moe.peek), or null. */
  moePeek: { m: number; alt: number | null } | null = null;
  /** Dev capture hook state (window.__moe): pause, single steps, fixed inputs, and work time per frame. */
  moePaused = false;
  moeSteps = 0;
  moeInput: { power?: number; angle?: number } = {};
  moePauseBefore: { type: string; ticks: number } | null = null;
  workTimes: number[] = [];
  /** Flier orientation (radians, y up), its angular speed, and the wobble clock. */
  shake = { x: 0, y: 0 };
  world: World;
  /** Angle inputs at which a throw at good power hits the field's first pot: the gold band of the sweep. */
  perfectAngles: { lo: number; hi: number } | null = null;
  /** The handheld sprites and the actors drawn from them. */
  art: GbaArt;
  sMonk: Phaser.GameObjects.Image;
  sBase: Phaser.GameObjects.Image;
  sArm: Phaser.GameObjects.Image;
  sKnight: Phaser.GameObjects.Image;
  sFront: Phaser.GameObjects.Image;
  sCastle: Phaser.GameObjects.Image;
  objImages = new Map<number, Phaser.GameObjects.Image>();
  balloons = new Map<number, Phaser.GameObjects.Image>();
  craters = new Map<number, Phaser.GameObjects.Image>();
  rocks: { x: number; t0: number }[] = [];
  /** Bomb reactions: when each bomb woke as the knight came near, and when it was relieved after a near miss (ms). */
  wokeAt = new Map<number, number>();
  relievedAt = new Map<number, number>();
  /** One-shot fx animations in the world (pickups.ts). */
  /** Pooled world clouds at altitude (pickups.ts). */
  cloudImages: Phaser.GameObjects.Image[] = [];
  fxAnims: { img: Phaser.GameObjects.Image; anim: string; x: number; y: number; vx: number; ground: boolean; size: number; scale: number; t0: number }[] = [];
  /** The fever flame behind the knight. */
  sFever!: Phaser.GameObjects.Image;
  booms: { img: Phaser.GameObjects.Image; x: number; y: number; ground: boolean; sheet: string; anim: string; size: number; t0: number; slam: boolean; gfx?: Phaser.GameObjects.Graphics; minor?: readonly [number, number]; boost?: number }[] = [];
  /** Effect clock in 60 Hz ticks: it follows slow motion and stops in hit-stop. */
  effTicks = 0;
  /** The explosions' clock runs in real time, through slow motion and hit-stop, so the bang always plays at full speed. */
  boomTicks = 0;
  /** Phase times of the last tap, boost, and bonk, for the knight's reactions. */
  lastTap = -1e9;
  /** Scene ms of the last BOOST that spent a charge (flight.ts push, BOOST_REARM), or far in the past. */
  boostSpentAt = -1e9;
  lastBoost = -1e9;
  /** Flight times of the last spring launch and the last clamp onto a rocket. */
  lastSpring = -1e9;
  lastGrab = -1e9;
  /** The spring that threw him last (object index). */
  lastSpringObj = -1;
  /** Flight time when the rocket under him began to sputter, or null. */
  coughAt: number | null = null;
  /** Springs that threw him: object index to the time (ms) of the throw, for the boing. */
  springHits = new Map<number, number>();
  /** Smoke puffs behind a ridden rocket, in world metres. */
  puffs: { x: number; y: number; t0: number; vx: number }[] = [];
  /** The last push in the air or on the ground: where (world metres), the velocity it gave, and when (boomTicks, real time), for its burst. */
  pushFx: { x: number; y: number; vx: number; vy: number; t0: number } | null = null;
  lastPuff = 0;
  lastBonk = -1e9;
  pose = 0;
  poseVel = 0;
  poseClock = 0;
  /** Device pixel ratio: the canvas is in device pixels, so UI sizes scale by this. */
  u = 1;
  /** start: the start screen is up; the aim waits and scene taps do nothing (start.ts). */
  held = false;

  constructor() {
    super('GameScene');
  }

  preload(): void {
    // Raw sheets and landscape files are only read as images to bake from (gba/art.ts, gba/world.ts), never drawn:
    // their GPU copy goes as soon as it loads (perf 2026-11-17: 60 to 70 MB of raws waited on the GPU for their bake).
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
      if (key.startsWith('gbaraw:') || key.startsWith('landraw:')) dropGpuCopy(this, key);
    });
    performance.mark('moe:preload');
    // The page's loading screen (game.html): the scene's files fill most of its bar; the first frame finishes it.
    loaderProgress(0.15);
    this.load.on('progress', (v: number) => loaderProgress(0.15 + 0.75 * v));
    preloadGba(this, firstFliers(todayUtc(), window.location.search));
    preloadWorld(this, todayUtc());
  }

  create(): void {
    performance.mark('moe:create');
    this.u = renderDpr();
    this.stamps = new Stamps(this);
    // The start waits for init (net.ts; 1.5 s at most). Until then the page's first-paint sky and loader show, never default numbers.
    const params = new URLSearchParams(window.location.search);
    const start = params.get('demo') === null ? sessionStart() : null;
    if (start === null) {
      // The stored demos (?demo=<name>, dev and perf only) are their own chunk: the page never loads them otherwise.
      const load = Object.values(import.meta.glob('../demos.json', { import: 'default' }))[0];
      this.game.canvas.style.visibility = 'hidden';
      void (load?.() ?? Promise.resolve({})).then((d) => {
        this.game.canvas.style.visibility = '';
        this.setup(null, d as Demos);
      });
      return;
    }
    this.game.canvas.style.visibility = 'hidden';
    // The day's field may be on its way from a worker (fieldEarly.ts): setup builds it only if it is not.
    void Promise.all([start, primeEarlyField()]).then(([s]) => {
      this.game.canvas.style.visibility = '';
      this.setup(s);
    });
  }

  /** Builds the scene once the start state is known: `start` is null for a demo (`demos`: the stored demos). */
  private setup(start: SceneStart | null, demos: Demos = {}): void {
    // Demo mode (?demo=<name>): play a stored record on its own day, with no taps (see scripts/find-demos.ts).
    const params = new URLSearchParams(window.location.search);
    const demoName = params.get('demo');
    const demo = demoName === null ? undefined : demos[demoName];
    if (demoName !== null && demo === undefined) throw new Error(`no demo named ${demoName}`);
    this.demo = demo ?? null;
    const demoAt = Number(params.get('t'));
    this.demoPauseAt = this.demo !== null && Number.isFinite(demoAt) && demoAt > 0 ? demoAt : null;
    if (this.demo !== null) {
      this.flier = this.demo.record.flier;
      this.throwsSeen = HINT_THROWS;
    }
    // Watch mode on a shared-throw post: the demo runner plays that throw on its day's field.
    const replay = start?.replay ?? null;
    if (replay !== null && this.demo === null) {
      this.demo = { record: replay.record };
      this.watch = { name: replay.name, distance: replay.distance, todayUrl: replay.today?.url ?? null };
      this.watchIndex = replay.throwIndex ?? 0;
      this.flier = replay.record.flier;
      this.throwsSeen = HINT_THROWS;
    }
    if (start !== null) this.net = netFromStart(start);
    // The day comes from init (the post's day), never from the device clock; the field holds the day's player objects.
    this.field =
      replay !== null
        ? cachedFieldForDay(replay.day, replay.placements ?? [])
        : this.demo !== null || start === null
          ? cachedFieldForDay(this.demo?.record.day ?? todayUtc())
          : cachedFieldForDay(start.day, start.placements);
    // Captures: ?day=YYYY-MM-DD plays that day's field and cast (development only; also a VITE_PERF build, for scripts/perf.ts).
    if ((import.meta.env.DEV || import.meta.env.VITE_PERF === '1') && this.demo === null && isValidDay(params.get('day') ?? '')) this.field = generateField(params.get('day') ?? '');
    // Captures: ?twist=<id> plays today on that twist's field (development only; the server keeps the real twist).
    if (import.meta.env.DEV && params.has('twist')) {
      const tw = dayTwist(this.field.day);
      if ((tw ?? undefined) !== this.field.twist) this.field = generateField(this.field.day, [], tw);
    }
    // Captures: ?cometAt=<m>&cometY=<m> moves the day's comet there (10 m over the ground without cometY), so a ride can be shown (development only).
    const cometAt = Number(params.get('cometAt'));
    if (import.meta.env.DEV && Number.isFinite(cometAt) && cometAt > 0) {
      const comet = this.field.objects.find((o) => (o.grand ?? 0) >= 3);
      if (comet !== undefined) {
        comet.x = cometAt;
        const cy = Number(params.get('cometY'));
        comet.y = Number.isFinite(cy) && cy > 0 ? cy : this.groundH(cometAt) + 10;
        this.field.objects.sort((a, b) => a.x - b.x);
      }
    }
    this.baseField = this.field;
    // The day's three fliers: the first is the default; a demo or a shared throw keeps its own.
    this.cast = dailyCast(this.field.day);
    const forced = import.meta.env.DEV ? params.get('flier') : null;
    if (this.demo === null) this.flier = isFlierId(forced) ? forced : (this.cast[0] ?? 'knight');
    this.yesterdayBest = start !== null && start.yesterdayBest > 0 ? start.yesterdayBest : readBest(dayBefore(this.field.day));
    // The day so far on this device: scored throws replayed for distances, craters, missions, and the ghost.
    // The gold band of each throw's own field (vary.ts throwField), as the server's checkThrow finds it. Throw 0 flies
    // the base field before EARLY_SINCE. Each band is kept per field object and flier (band.ts).
    const bandOf = (field: Field, f: FlierId): { lo: number; hi: number } | null => {
      // The live throw: its band is already found (the search is a long task on the stop frame, perf5).
      if (field === this.field && f === this.flier && this.perfectAngles !== null) return this.perfectAngles;
      return bandNow(field, f);
    };
    this.day = new DayStore(this.baseField, this.demo === null, bandOf, this.demo === null ? (start?.scored ?? []) : []);
    this.missions = dailyMissions(this.field.day);
    // The record across days: the device's, or the server's personal best when that is further (stored, so the celebrations see it).
    if (this.demo === null && start !== null && start.personalBest > (readRecord()?.distance ?? 0)) {
      const today = start.best !== null && Math.abs(start.best - start.personalBest) < 0.05;
      storeRecord(start.personalBest, today ? this.field.day : dayBefore(this.field.day));
    }
    this.record = this.demo === null ? readRecord() : null;
    if (this.demo === null && start?.init.missions.crown === true) this.day.crowned = true;
    for (const t of this.day.scored) {
      this.distances.push(t.result.distance);
      this.throwFliers.push(t.record.flier);
      this.dayStars += t.summary.stars;
      this.reachedTier = Math.max(this.reachedTier, t.summary.zone);
    }
    this.dayCraters = this.day.craters.slice();
    this.dayTop = Math.max(0, ...this.day.scored.map((t) => t.result.maxHeight));
    for (const m of evaluateMissions(this.missions, this.day.summaries()).missions) if (m.done) this.missionDone.add(m.kind);
    if (this.demo === null) for (const m of start?.init.missions.missions ?? []) if (m.done) this.missionDone.add(m.kind);
    this.cameras.main.setBackgroundColor(COLORS.desk);
    this.world = new World(this, this.field.day);
    // The gold angle band (a few hundred short throws, 200 ms or more at 4x; perf5) never runs here: prepareThrow (below)
    // asks findBand, which takes the early field worker's answer (load3) or the band worker's (perf12). The start screen
    // covers the aim gauge until then, and the release finds it at once if it is still missing.
    this.gfx = this.add.graphics().setDepth(0);
    this.ui = this.add.graphics().setDepth(3);
    this.art = new GbaArt(this, zoneOrder(this.field.day), (this.field.creatures ?? []).map((c) => c.kind), this.field.twist);
    // Sheets drawn only at a few places (perf10): the lava pools' (15 MB at 3x density), and the golden bomb's blasts
    // (13 MB; Golden Day's heroes blow gold anywhere).
    this.art.streamAt('lava', (this.field.lavas ?? []).map((l) => ({ startM: l.x0, endM: l.x1 })));
    this.streamPlaces();
    performance.mark('moe:art');
    const actor = (sheet: string, depth: number): Phaser.GameObjects.Image => this.add.image(0, 0, this.art.texture(sheet), this.art.index(sheet, Object.keys(this.art.sheet(sheet).anims)[0] ?? '', 0)).setDepth(depth);
    this.sBase = actor('launcher', 0.9);
    this.sArm = actor('launcher', 0.95);
    this.sMonk = actor('monk', 1.1);
    this.sKnight = actor('knight-balanced', 1.2);
    // A one-texel ink rim around the knight while he is in or just out of a blast (four dark copies offset by a texel):
    // a light rim vanished on the white-hot fireball, the dark one reads on fire and on sky.
    for (let i = 0; i < 4; i++) this.sRim.push(actor('knight-balanced', 1.19).setVisible(false).setTint(0x1b192e).setTintMode(Phaser.TintModes.FILL));
    // A light outer rim at reduced alpha, one texel outside his own ink outline, so he reads on any backdrop.
    for (let i = 0; i < 4; i++) this.sGlow.push(actor('knight-balanced', 1.18).setVisible(false).setTint(0xfffae6).setTintMode(Phaser.TintModes.FILL));
    // The bucket's front lip over the seated knight, and the castle behind everything at the start.
    this.sFront = actor('launcher', 1.25);
    this.sCastle = actor('castle', 0.3);
    const style = (
      size: number,
      weight = 'normal'
    ): Phaser.Types.GameObjects.Text.TextStyle => ({
      fontFamily: FONT,
      fontSize: `${Math.round(size * this.u)}px`,
      fontStyle: weight,
      color: COLORS.text,
    });
    this.keyLabel = this.add
      .text(0, 0, 'SPACE', { fontFamily: '"Pixelify Sans", monospace', fontSize: '12px', fontStyle: '700', color: '#2a2a7a' })
      .setOrigin(0.5, 0.5)
      .setDepth(3.05)
      .setVisible(false);
    this.maxLabel = this.add
      .text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: '12px', fontStyle: '700', color: '#ffffff', stroke: '#1b192e', strokeThickness: 3 })
      .setDepth(0.7)
      .setVisible(false);
    for (let i = 0; i < 3; i++) {
      this.gateLabels.push(
        this.add.text(0, 0, '', { ...style(24, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#fffae6', stroke: '#1b192e', strokeThickness: 5 }).setOrigin(0.5, 0.5).setDepth(0.1)
      );
      this.gateLaps.push(this.add.text(0, 0, '', { ...style(20, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#1b192e' }).setOrigin(0.5, 0.5).setDepth(0.1).setVisible(false));
    }
    this.rulerDigits = new Digits(this, this.art, 0.1);
    this.hudDigits = new Digits(this, this.art, 4);
    this.fineDigits = new Digits(this, this.art, 4, 'digits-fine');
    this.gapDigits = new Digits(this, this.art, 3, 'digits-fine');
    this.arcDigits = new Digits(this, this.art, 0.9);
    checkLaunchGeometry(this);
    // One text per verdict, drawn and uploaded here: a setText and setColor at the release redrew and uploaded the
    // text in the launch frame (8 ms of a 51 ms long task at 6x; perf5).
    // Made in idle time after the first frame (four texts were 60 ms of the load at 4x); the release makes any missing.
    this.verdict = this.verdictText('GOOD');
    idle(() => {
      for (const [v] of VERDICT_COLORS) if (this.sys.isActive()) this.verdictText(v);
    }, 3000);
    this.toBeat = this.add
      .text(0, 0, 'to beat', { ...style(24, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#fffae6', stroke: '#1b192e', strokeThickness: 6 })
      .setOrigin(1, 0.5)
      .setDepth(4)
      .setVisible(false);
    this.practiceLine = this.add
      .text(0, 0, '', { ...style(24, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#fffae6', stroke: '#1b192e', strokeThickness: 6 })
      .setOrigin(0.5, 0.5)
      .setDepth(4)
      .setVisible(false);
    this.phewText = this.add
      .text(0, 0, '', { ...style(24, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#fffae6', stroke: '#1b192e', strokeThickness: 6 })
      .setOrigin(0.5, 1)
      .setDepth(4)
      .setVisible(false);
    this.uiDigits = new Digits(this, this.art, 3.2);
    this.comboDigits = new Digits(this, this.art, 3.3, 'digits-fine');
    this.comboWord = this.add
      .text(0, 0, '', { ...style(48, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#ffb726', stroke: '#1b192e', strokeThickness: 10 })
      .setOrigin(0.5, 0.5)
      .setDepth(4.4)
      .setVisible(false);
    this.comboWordMain = this.comboWord;
    this.slickGfx = this.add.graphics().setDepth(0.16);
    this.feverFx = this.add.graphics().setDepth(0.95).setBlendMode(Phaser.BlendModes.ADD);
    this.sFever = this.add.image(0, 0, this.art.texture('fx'), this.art.index('fx', 'fever', 0)).setDepth(1.17).setVisible(false);
    this.lineWord = this.add
      .text(0, 0, 'STAR LINE! +1 BOOST', { ...style(40, '700'), fontFamily: '"Pixelify Sans", monospace', color: '#fff58c', stroke: '#943b1e', strokeThickness: 8 })
      .setOrigin(0.5, 0.5)
      .setDepth(3.4)
      .setVisible(false);
    this.front = this.add.graphics().setDepth(0.15);
    this.sRocket = this.add.image(0, 0, this.art.texture('rocket-ride'), this.art.index('rocket-ride', 'ride', 0)).setDepth(1.15).setVisible(false);
    // The distance: large ink numerals with a pale outline, legible on any sky.
    this.distanceText = this.add
      .text(0, 0, '', { ...style(40, '600'), fontFamily: '"Pixelify Sans", monospace', color: '#2a2a7a', stroke: '#ffffff', strokeThickness: 7 * this.u })
      .setOrigin(0.5, 0)
      .setDepth(4);
    this.banner = this.add
      .text(0, 0, '', { ...style(30), fontFamily: '"Pixelify Sans", monospace', fontStyle: '700', color: '#2a2a7a', stroke: '#ffffff', strokeThickness: 6 * this.u })
      .setOrigin(0.5, 0.5)
      .setDepth(4)
      .setVisible(false);

    const root = document.getElementById('hud');
    if (root === null) throw new Error('missing #hud element');
    this.hud = new Hud(root, {
      onFlier: (id) => {
        this.flier = id;
        this.findBand();
        this.hud.showFliers(true, id);
      },
      onAgain: () => restartDay(this),
      onPush: () => {
        if (this.phase.kind === 'flight') {
          this.pressFlash = PRESS_FLASH;
          push(this, this.phase.runner);
        }
      },
      onWardrobe: () => openWardrobe(),
      onPractice: () => {
        this.hud.hideResult();
        this.startThrow();
      },
      onMotion: () => this.setReducedMotion(!this.fx.reducedMotion),
      onSound: () => this.hud.showSound(this.sfxMap.toggle()),
    });
    // One flier until the player's second day: the choice comes once the loop is known.
    this.hud.setCast(this.cast.includes(this.flier as CastId) ? this.cast : [this.flier, ...this.cast].slice(0, 3));
    // Captures: ?cast shows the row on any day (development only).
    this.hud.fliersAllowed = this.demo === null && ((import.meta.env.DEV && params.has('cast')) || (this.record !== null && this.record.day !== this.field.day));
    this.hud.showFliers(true, this.flier);
    this.hud.showSound(this.sfxMap.enabled());
    this.sGhost = this.add.image(0, 0, this.art.texture('knight-balanced'), this.art.index('knight-balanced', 'fly', 2)).setDepth(1.18).setVisible(false);
    this.comedy = installComedy(this);
    installQuip(this);
    this.finale = new Finale(this);
    this.glideCount = new GlideCount(this);
    installLava(this);
    installVents(this);
    installHeroes(this);
    installMirrors(this);
    installCreatures(this);
    this.bus.on('sim', (e) => rideEvent(this, e as { type: string; x: number; y: number; kind?: string }));
    installMusic(this); // zone music (sceneMusic.ts) and the fun noises (funSounds.ts), both on the bus
    installFunSounds(this);
    installSpecialFx(this); // the special bombs' own blast looks
    installPresentation(this); // ui: celebrations, ticket and result card, transitions (before the result card can show)
    installWardrobe(this);
    // The hanger's "new!" badge: on after a throw that unlocked something, off once the wardrobe is opened.
    this.bus.on('unlocked', () => this.hud.showWardrobeNew(true));
    this.bus.on('wardrobeSeen', () => this.hud.showWardrobeNew(false));
    if (this.demo === null && this.distances.length >= THROWS_PER_DAY) {
      // Back after the day's throws: the result first, practice from there.
      this.phase = { kind: 'result' };
      showResultCard(this);
    } else prepareThrow(this);
    installStart(this); // start: shows the start screen and holds the aim until THROW
    installTutorial(this);
    installReplayUi(this); // watch mode: the REPLAY badge and the control bar
    this.setReducedMotion(this.fx.reducedMotion);

    // Native listener: it runs in the DOM event itself, so the state change lands before the next frame.
    this.game.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onTap();
    });
    // Key hints (SPACE, the key caps on the buttons, "SPACE!" for "TAP!") show after a real key press, or at once on a
    // desktop pointer (fine, with hover): a touch player never sees them.
    this.keyboard = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    window.addEventListener('keydown', (e) => onKey(this, e, true));
    window.addEventListener('keyup', (e) => onKey(this, e, false));
    this.camera.resize(this.scale.width, this.scale.height, this.zoomOneScale() * ZOOM_MAX, this.zoomOneScale() * ZOOM_MIN);
    this.camera.snap(aimTarget(this));
    if (this.demo !== null) {
      // The demo skips the aim: the hammer falls at once with the record's power and angle.
      this.hud.showFliers(false, this.flier);
      this.phase = { kind: 'fire', t: 0, power: this.demo.record.power, angle: this.demo.record.angle };
    }
    this.ready = true;
    this.connect(start);
    if (import.meta.env.DEV || import.meta.env.VITE_PERF === '1') {
      // Read by the browser test scripts (and scripts/perf.ts on a build made with VITE_PERF=1).
      Object.assign(window, {
        greybox: {
          phase: () => this.phase.kind,
          distances: () => [...this.distances],
          frameTimes: () => this.frameTimes.splice(0),
          tick: () =>
            this.phase.kind === 'flight' ? this.phase.runner.state.tick : -1,
          aimT: () =>
            this.phase.kind === 'power' || this.phase.kind === 'angle' || this.phase.kind === 'lock'
              ? this.phase.t
              : -1,
          pose: () => this.pose,
          height: () =>
            this.phase.kind === 'flight' ? this.phase.runner.state.y : 0,
          events: () =>
            this.phase.kind === 'flight'
              ? this.phase.runner.forecast().events
              : [],
        },
        // The capture hook for npm run shots: pause before an event, step frames, and fix the inputs.
        __moe: {
          /** The scene itself, for capture scripts that draw probe objects. */
          scene: () => this,
          phase: () => this.phase.kind,
          distances: () => [...this.distances],
          tap: () => this.onTap(),
          /** Throw again from the landed scene (the end card's main button). */
          again: () => {
            if (this.phase.kind === 'landed') this.afterLanding();
          },
          setInput: (i: { power?: number; angle?: number }) => (this.moeInput = { ...i }),
          perfectBand: () => this.perfectAngles,
          pauseBefore: (type: string, ticks = 0) => (this.moePauseBefore = { type, ticks }),
          pause: () => (this.moePaused = true),
          resume: () => {
            this.moePaused = false;
            this.moeSteps = 0;
          },
          step: (n = 1) => (this.moeSteps += n),
          /**
           * Holds the view at world metre m (null lets the camera follow again): captures of any place, such as a
           * zone join. With `alt`, the zoom and the rise are the flight camera's for a knight that high over m at 40 m/s.
           */
          peek: (m: number | null, alt?: number) => (this.moePeek = m === null ? null : { m, alt: alt ?? null }),
          paused: () => this.moePaused && this.moeSteps === 0,
          /** Each zone gate's banner top (texels, by start metre; negative when blocked) as last drawn (scripts/gatebanner-shots.ts). */
          gateLifts: () => [...gateLifts],
          /** The running throw's sim tick, or -1 out of flight (scripts/sky-shots.ts). */
          tick: () => (this.phase.kind === 'flight' ? this.phase.runner.state.tick : -1),
          stepsLeft: () => this.moeSteps,
          /** Blows lava vent i now, with no throw running (scripts/zone-shots.ts). */
          ventBlow: (i: number) => forceVentBlow(this, i),
          heroHit: (i: number) => forceHeroHit(this, i),
          mirrorBounce: (i: number) => forceMirrorBounce(this, i),
          /** The field's zone creatures (scripts/creature-shots.ts). */
          creatures: () => (this.field.creatures ?? []).map((c) => ({ ...c })),
          shownDistance: () => this.shownDist,
          /** The gap (m) to the next ground bomb while he slides slowly, or -1 (scripts/gap-shots.ts). */
          slideGap: () => (this.phase.kind === 'flight' ? (slideGap(this, this.phase.runner)?.gap ?? -1) : -1),
          /** The gap to the next bomb at the stop when he stopped just short of it, else -1 (scripts/endcard-timing.ts). */
          shortGap: () => this.shortGap,
          /** Inputs whose throw from here stops within SHORT_GAP of a bomb, for the "almost" end card (scripts/endcard-timing.ts). */
          almostInputs: (max = 3) => {
            const out: { power: number; angle: number; gap: number }[] = [];
            for (let power = 40; power <= 1000 && out.length < max; power += 4)
              for (const angle of [300, 400, 500, 600]) {
                const st = createState({ day: this.field.day, flier: this.flier, power, angle, inputs: [] }, this.field, this.dayCraters);
                while (!st.atRest) simStep(st, { input: null });
                const g = gapAhead(this, { state: st } as ThrowRunner);
                if (g !== null && g.gap < SHORT_GAP) out.push({ power, angle, gap: g.gap });
              }
            return out;
          },
          streak: () => ({ ...this.pStreak }),
          pace: () => this.paceLog.splice(0),
          // A press in flight: a tap, however long (there is no dive since 2026-11-17).
          press: (_ms: number) => this.onTap(),
          charges: () => (this.phase.kind === 'flight' ? this.phase.runner.state.charges : -1),
          /** The low-end guard's state (quality.ts) and the sheet enlargement this load. */
          quality: () => ({ ...quality, upscale: UPSCALE }),
          frenzy: () => (this.phase.kind === 'flight' ? this.phase.runner.state.frenzyLeft : -1),
          motion: () => (this.phase.kind === 'flight' ? { vx: this.phase.runner.state.vx, grounded: this.phase.runner.state.grounded } : null),
          /** The live throw's sim state: its numbers and flags, and the record so far (debugging a stuck throw). */
          simState: () => {
            if (this.phase.kind !== 'flight' && this.phase.kind !== 'landed') return null;
            const st = this.phase.runner.state as unknown as Record<string, unknown>;
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(st)) if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
            return { state: out, record: this.phase.runner.finalRecord, timeScale: this.lastTimeScale };
          },
          /** The live throw's field and day craters, as objects (in-page replay checks). */
          simInputs: () => (this.phase.kind === 'flight' || this.phase.kind === 'landed' ? { field: this.phase.runner.state.field, sceneField: this.field, craters: this.dayCraters, events: this.phase.runner.state.events } : null),
          /** Raises the running throw's combo to n now, as if a blast did it (scripts/mythic-shots.ts). */
          forceCombo: (n: number) => forceCombo(this, n),
          /** Moves or kicks the running throw (scripts/farend-shots.ts: reach the Edge and the loop in a short capture). */
          setMotion: (m: { x?: number; y?: number; vx?: number; vy?: number }) => {
            if (this.phase.kind !== 'flight') return false;
            this.phase.runner.moved = true;
            Object.assign(this.phase.runner.state, m, m.y !== undefined || m.vy !== undefined ? { grounded: false } : {});
            return true;
          },
          /** Other players' signs with any distances (scripts/digits-shots.ts: 4- and 5-digit signs). */
          setOthers: (list: { name: string; distance: number; rank: number }[]) => (this.net.others = list.map((o) => ({ ...o, flier: 'knight' as const }))),
          /** The day's star total, shown by the counter for 2 s (scripts/digits-shots.ts: a 3-digit count beside a 5-digit readout). */
          setDayStars: (n: number) => (this.dayStars = n),
          /** The result card for a day of these distances, as if all were scored (scripts/digits-shots.ts). */
          showResult: (ds: number[]) => {
            this.distances = [...ds];
            showResultCard(this);
          },
          combo: () => (this.phase.kind === 'flight' ? { combo: this.phase.runner.state.combo, fever: this.phase.runner.state.fever } : { combo: 0, fever: false }),
          inputs: () => (this.phase.kind === 'flight' || this.phase.kind === 'landed' ? this.phase.runner.finalRecord.inputs : []),
          // Screen pixels per art texel of the knight, a visible bomb, the signs, and the ground strip: one scale means all equal.
          scales: () => {
            const bomb = [...this.objImages.values()].find((i) => i.visible);
            return { knight: this.knightTexel, bomb: bomb === undefined ? -1 : bomb.scaleX * UPSCALE, sign: this.worldT(), ground: this.world.groundTexel() };
          },
          // Whether the knight's rectangle meets the distance readout's.
          knightUnderReadout: () => {
            const r = this.readoutRect;
            const k = this.sKnight.getBounds();
            return r !== null && this.phase.kind === 'flight' && k.x < r.x + r.w && k.x + k.width > r.x && k.y < r.y + r.h && k.y + k.height > r.y;
          },
          knightOnScreen: () => knightSafe(this),
          /** The knight's sprite on screen in CSS px, its texture and frame (scripts/groundcam-shots.ts measures his opaque rows). */
          knightBox: () => {
            const k = this.sKnight;
            const b = k.getBounds();
            const css = this.canvasRect().width / this.scale.width;
            return { x: b.x * css, y: b.y * css, w: b.width * css, h: b.height * css, tex: k.texture.key, frame: String(k.frame.name), fw: k.frame.cutWidth, fh: k.frame.cutHeight, vis: k.visible };
          },
          art: () => this.art.stats(),
          camera: () => ({ scale: this.camera.scale, max: (this.camera as unknown as { maxScale: number }).maxScale, gw: (this.camera as unknown as { gw: number }).gw, gf: (this.camera as unknown as { groundFrac: number }).groundFrac, fin: this.finale.camera !== undefined && (this.finale as unknown as { active: boolean }).active }),
          nearMisses: () => this.relievedAt.size,
          // The ground line under the knight as a share of the screen height (the soil below it is 1 minus this).
          groundLine: () => {
            const p = this.phase;
            const x = p.kind === 'flight' || p.kind === 'landed' ? p.runner.state.x : 0;
            return { y: (this.camera.sy(this.groundH(x)) + this.shake.y) / this.scale.height, grounded: p.kind === 'flight' ? p.runner.state.grounded : p.kind === 'landed', ph: p.kind, save: this.finale.saving(), cardIn: endCardIn(), cardTop: endCardTop(), t: p.kind === 'landed' ? p.t : -1 };
          },
          traitFired: () => lastFired,
          // The combo label's box and what it must keep off (bombs near him and the post boards), in screen pixels.
          comboBox: () => ({
            c: this.comboRect,
            s: [...this.signRects],
            b: this.phase.kind === 'flight' ? bombRects(this, this.phase.runner, this.phase.runner.state.x) : [],
            k: this.canvasRect().width / this.scale.width,
          }),
          // Whether an edge card stepped aside or hid for the knight or a post sign this frame, and the flight time.
          cardDodged: () => ({ d: this.cardDodged, t: this.phase.kind === 'flight' ? this.phase.t : -1 }),
          landBlockers: () => ({ b: this.landBlockers, c: this.calloutRect, k: this.canvasRect().width / this.scale.width }),
          // Whether the combo word meets the altitude gauge or its label now (none should).
          wordOnGauge: () => {
            const b = this.gaugeBox;
            if (b === null || !this.comboWord.visible || this.comboWord.alpha < 0.05) return false;
            const w = this.comboWord.getBounds();
            return w.left < b.r && w.right > b.l && w.top < b.b && w.bottom > b.t;
          },
          // Which flight texts meet the knight's box now (review 3: none should).
          textOnKnight: () => {
            const kb = this.sKnight.getBounds();
            const hit = (o: Phaser.GameObjects.Text): boolean => o.visible && o.alpha > 0.3 && Phaser.Geom.Rectangle.Overlaps(o.getBounds(), kb);
            return [...(hit(this.banner) ? ['banner'] : []), ...(hit(this.comboWord) ? ['comboWord'] : [])];
          },
          // Which hint labels ("TAP!" on the canvas, the tutorial and BOOST labels in the page) sit on a name sign, a post
          // board or a sign's bottom tab now (firstrun-shots.ts; none should).
          labelsOnBoards: () => {
            const cv = this.canvasRect();
            const k = cv.width / this.scale.width;
            const boxes = [...this.signRects, ...tabBoxes];
            const out: string[] = [];
            const on = (name: string, l: number, t: number, r: number, b: number): void => {
              if (boxes.some((o) => o.l < r && o.r > l && o.t < b && o.b > t)) out.push(name);
            };
            for (const o of this.children.list) {
              if (o instanceof Phaser.GameObjects.Text && (o.text === 'TAP!' || o.text === 'SPACE!') && o.visible && o.alpha > 0.3) {
                const g = o.getBounds();
                on('TAP!', g.left, g.top, g.right, g.bottom);
              }
            }
            for (const sel of ['#hud .tut-label', '#hud .push-meter .boost-label']) {
              const e = document.querySelector<HTMLElement>(sel);
              if (e === null || e.hidden || e.offsetParent === null) continue;
              const r = e.getBoundingClientRect();
              on(`${e.textContent ?? sel}`, (r.left - cv.left) / k, (r.top - cv.top) / k, (r.right - cv.left) / k, (r.bottom - cv.top) / k);
            }
            return out;
          },
          // Visible scene texts (alpha over 0.3): the ending's labels for the one-label check.
          texts: () => this.children.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.visible && o.alpha > 0.3 && o.text !== '').map((o) => ({ t: o.text, a: Math.round(o.alpha * 100) / 100, d: o.depth })),
          // Flight frames where the knight left the safe area, since the last call.
          offLog: () => this.offLog.splice(0),
          camLog: () => this.camLog.splice(0),
          // World sprites drawn at a texel other than the world's (one pixel density), since the last call.
          texLog: () => this.texLog.splice(0),
          timing: () => Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('moe:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])),
          banner: () => ({ text: this.banner.text, visible: this.banner.visible, age: this.bannerAge }),
          tier: () => (this.phase.kind === 'flight' ? tierAt(this.phase.runner.state.x) : 0),
          forecast: () => (this.phase.kind === 'flight' ? this.phase.runner.forecast().events.map((e) => e.type) : []),
          frameTimes: () => this.frameTimes.splice(0),
          workTimes: () => this.workTimes.splice(0),
          tags: () => visibleTags(),
          /**
           * scripts/perf.ts's natural ride throw: the first aim (power, angle; no inputs) on today's real field and
           * craters whose throw meets a rideable creature, or null. Searched before the measured window; the throw
           * itself has no hook.
           */
          /** Dev captures: the first aim (no inputs) whose throw meets an object of `kind` (a zone special), or null. */
          findHit: (kind: string) => {
            for (let power = 1000; power >= 650; power -= 10) {
              for (let angle = 250; angle <= 750; angle += 15) {
                const rec = { day: this.field.day, flier: this.flier, power, angle, inputs: [] };
                const ev = simulate(rec, this.field, this.dayCraters).events.find((e) => 'object' in e && this.field.objects[e.object]?.kind === kind);
                if (ev !== undefined) return { power, angle, x: Math.round(ev.x), type: ev.type, ox: 'object' in ev ? Math.round(this.field.objects[ev.object]?.x ?? ev.x) : ev.x };
              }
            }
            return null;
          },
          /** Dev captures: the first aim (no inputs) whose throw has an event of `type` (a gem, say; `beforeBlast`: before any blast), or null. */
          findEvent: (type: string, beforeBlast = false) => {
            for (let power = 1000; power >= 650; power -= 10) {
              for (let angle = 250; angle <= 750; angle += 15) {
                const rec = { day: this.field.day, flier: this.flier, power, angle, inputs: [] };
                const evs = simulate(rec, this.field, this.dayCraters).events;
                const ev = evs.find((e) => e.type === type);
                if (beforeBlast && ev !== undefined && evs.some((e) => (e.type === 'blast' || e.type === 'jackpot') && e.tick < ev.tick)) continue;
                if (ev !== undefined) return { power, angle, x: Math.round(ev.x), tick: ev.tick };
              }
            }
            return null;
          },
          /** Dev captures: a mission toast now. */
          toast: (text: string) => this.hud.toast(text),
          findRide: () => {
            for (let power = 1000; power >= 700; power -= 15) {
              for (let angle = 300; angle <= 700; angle += 20) {
                const rec = { day: this.field.day, flier: this.flier, power, angle, inputs: [] };
                const ev = simulate(rec, this.field, this.dayCraters).events.find((e) => e.type === 'creatureRide');
                if (ev !== undefined && ev.type === 'creatureRide') return { power, angle, kind: ev.kind, x: Math.round(ev.x) };
              }
            }
            return null;
          },
          /** Live counts for scripts/perf.ts: display objects (containers opened), tweens, and textures. */
          perf: () => {
            let objects = 0;
            const walk = (list: readonly Phaser.GameObjects.GameObject[]): void => {
              for (const o of list) {
                objects++;
                if (o instanceof Phaser.GameObjects.Container) walk(o.list);
              }
            };
            walk(this.children.list);
            return { top: this.children.list.length, objects, tweens: this.tweens.getTweens().length, textures: this.textures.getTextureKeys().length };
          },
          /** The largest textures by pixel count, as "key WxH", and the display objects by type (scripts/perf.ts). */
          perfDetail: () => {
            const all = this.textures
              .getTextureKeys()
              .map((k) => this.textures.get(k).source.map((s) => ({ k, w: s.width, h: s.height })))
              .flat()
              .sort((a, b) => b.w * b.h - a.w * a.h);
            const tex = all.slice(0, 30).map((t) => `${t.k} ${t.w}x${t.h}`);
            // MB by kind (the key up to its first colon, land: by zone folder).
            const byKind: Record<string, number> = {};
            // GPU MB by kind and the largest GPU textures (sources with a live WebGL copy only).
            const gpu: Record<string, number> = {};
            const gpuTop: { k: string; mb: number }[] = [];
            for (const k of this.textures.getTextureKeys())
              for (const src of this.textures.get(k).source) {
                if (!(src as unknown as { glTexture: unknown }).glTexture) continue;
                const mb = (src.width * src.height * 4) / 1048576;
                const kind = /^(land:[^/]+|[^:]+)/.exec(k)?.[1] ?? k;
                gpu[kind] = (gpu[kind] ?? 0) + mb;
                gpuTop.push({ k, mb });
              }
            for (const t of all) {
              const kind = /^(land:[^/]+|[^:]+)/.exec(t.k)?.[1] ?? t.k;
              byKind[kind] = (byKind[kind] ?? 0) + Math.round((t.w * t.h * 4) / 10485.76) / 100;
            }
            const types: Record<string, number> = {};
            const census = (list: readonly Phaser.GameObjects.GameObject[], at: string): void => {
              for (const o of list) {
                const tex = 'texture' in o && (o as Phaser.GameObjects.Image).texture ? (o as Phaser.GameObjects.Image).texture.key : '';
                const k = `${at}${o.type}:${tex}${o.name ? `#${o.name}` : ''}`;
                types[k] = (types[k] ?? 0) + 1;
                if (o instanceof Phaser.GameObjects.Container) census(o.list, `${at}${o.name || 'c'}>`);
              }
            };
            census(this.children.list, '');
            return { gpu: Object.entries(gpu).map(([k, v]) => [k, Math.round(v * 10) / 10] as [string, number]).sort((a, b) => b[1] - a[1]), gpuTop: gpuTop.sort((a, b) => b.mb - a.mb).slice(0, 120).map((t) => `${t.k} ${t.mb.toFixed(1)}`), tex, byKind: Object.entries(byKind).sort((a, b) => b[1] - a[1]).slice(0, 12), types: Object.entries(types).sort((a, b) => b[1] - a[1]) };
          },
        },
      });
    }
  }

  /** After the scene is built: the throws the server lacks, the other players' flags, and the late-init path. */
  private connect(start: SceneStart | null): void {
    const s = gameSession();
    if (start === null || s === null || this.demo !== null) return;
    void sendPending(this, start.pending).then(() => refreshFlags(this));
    s.onOnline = (late) => {
      // init answered after the start: the field is the same, so send what was played meanwhile and show the flags.
      this.net.rank = late.rank;
      this.net.players = late.players;
      this.net.nameTags = late.nameTags;
      this.net.commented = late.init.commented;
      this.net.shared = late.init.shared;
      const missing = this.day.scored.map((t) => t.record).filter((r) => !late.init.throws.some((t) => sameRecord(t.record, r)));
      void sendPending(this, missing).then(() => refreshFlags(this));
    };
  }

  /** Watch mode: the shared throw again from the hammer fall. */
  watchAgain(): void {
    if (this.demo === null) return;
    this.hud.hideResult();
    this.startThrow();
    finishReturn(this);
    this.hud.showFliers(false, this.flier);
    this.phase = { kind: 'fire', t: 0, power: this.demo.record.power, angle: this.demo.record.angle };
  }

  setReducedMotion(on: boolean): void {
    this.fx.reducedMotion = on;
    // The DOM HUD follows the game's own toggle as well as the OS setting.
    document.body.classList.toggle('reduced-motion', on);
    this.camera.fixedZoom = on;
    this.hud.showMotion(on);
  }

  /**
   * Streams the sheets drawn at a few places by where this throw's field has them (GbaArt.streamAt): the zone
   * creatures' and the golden bomb's blasts (13 MB; Golden Day's heroes blow gold anywhere). vary.ts throwField moves
   * both per throw of the day, so prepareThrow calls this again.
   */
  streamPlaces(): void {
    this.art.streamCreatures(this.field.creatures ?? []);
    if (this.field.twist !== 'goldenDay') {
      const gold = this.field.objects.filter((o) => o.kind === 'jackpot').map((o) => ({ startM: o.x, endM: o.x }));
      for (const n of ['blast-gold-1', 'blast-gold-2']) this.art.streamAt(n, gold);
    }
  }

  /** The coming throw's index in the day (vary.ts throwField): the scored throws so far, or the shared throw's own. */
  throwIndex(): number {
    return this.watchIndex ?? this.day.scored.length;
  }

  /**
   * The gold band of this throw's field and flier: at once when known, else from the band worker (band.ts, perf12).
   * The aim gauge shows it when it comes; the release finds it at once if it is still missing.
   */
  findBand(): void {
    const field = this.field;
    const flier = this.flier;
    const current = (): boolean => this.field === field && this.flier === flier;
    // The early field worker's answer for the coming throw (load3, perf12), when this is that throw's field.
    const early = (): void => {
      const e = this.demo === null && this.watchIndex === null ? earlyBandOf(this.baseField, flier, this.throwIndex()) : undefined;
      if (e !== undefined && knownBand(field, flier) === undefined) keep(field, flier, e);
    };
    early();
    const k = knownBand(field, flier);
    this.perfectAngles = k ?? null;
    if (k !== undefined) return;
    // At the load the early worker is still on it: wait for its answer before asking the band worker (no second search).
    void primeEarlyBand()
      .then(() => {
        if (!current()) return undefined;
        early();
        return bandLater(field, flier);
      })
      .then((b) => {
        if (b !== undefined && current()) this.perfectAngles ??= b;
      });
  }

  startThrow(): void {
    this.trail = [];
    this.throwStars = 0;
    this.sparkles = [];
    this.lastCombo = 0;
    this.bestCombo = 0;
    this.sfxMap.reset();
    resetFrenzy(this);
    resetArmed(this);
    this.popAt.clear();
    this.dust = [];
    for (const b of this.balloons.values()) b.setAlpha(1);
    this.flagKnock.clear();
    this.fx.reset();
    // Effects and reactions from the last throw never carry over.
    for (const b of this.booms) {
      b.img.destroy();
      b.gfx?.destroy();
    }
    this.booms = [];
    resetSpecialFx(this);
    this.wokeAt.clear();
    for (const f of this.fxAnims) f.img.destroy();
    this.fxAnims = [];
    this.relievedAt.clear();
    this.lastTap = this.lastBoost = this.lastBonk = -1e9;
    this.lastSpring = this.lastGrab = -1e9;
    this.coughAt = null;
    this.springHits.clear();
    this.puffs = [];
    this.pushFx = null;
    this.blastHold = null;
    this.recordFocus = null;
    for (const f of this.flyingGems) f.img.destroy();
    this.flyingGems = [];
    for (const w of this.gemWords) w.text.destroy();
    this.gemWords = [];
    for (const f of this.flyingStars) f.img.destroy();
    this.flyingStars = [];
    this.passedDayTop = false;
    this.camera.punch = 1;
    this.phase = { kind: 'angle', t: 0 };
    // The day's fliers take turns (REVIEW-10: every throw of a day felt the same): throw 2 is the first guest, throw 3
    // the second, throw 4 the knight again. A default only: the player can still switch (on a later day's flier row).
    if (this.demo === null && this.cast.length > 1) {
      const next = this.cast[this.distances.length % this.cast.length];
      if (next !== undefined && next !== this.flier) {
        this.flier = next;
        // prepareThrow below finds the band, on this throw's own field (perf12: a search here was a long task on the
        // Throw again tap, on the last throw's field).
        this.perfectAngles = null;
        if (next !== 'knight') this.hud.toast(`Try the ${next} this throw!`, false, next);
      }
      // A first-day player is never switched with no way back: the flier row shows from the first rotated throw
      // (hidden on the very first throw, where the knight is the default).
      if (this.distances.length > 0) this.hud.fliersAllowed = true;
    }
    returnToCatapult(this);
    this.hud.showFliers(true, this.flier);
    this.verdictAt = -1e9;
    this.perfectTrail = false;
    this.shortGap = -1;
    prepareThrow(this);
    // The third scored throw is announced: the last chance today.
    if (this.distances.length === THROWS_PER_DAY - 1) {
      this.banner.setText('Last throw!');
      this.sfxMap.lastThrow();
      this.bannerAge = 0;
    }
  }

  onTap(): void {
    if (!this.ready) return;
    if (this.held) return; // start: the start screen is up
    if (this.demo === null) gameSession()?.firstTap();
    const p = this.phase;
    this.pressFlash = PRESS_FLASH;
    switch (p.kind) {
      case 'angle':
        // The aim is not live during the camera's return or the start screen's exit (the arm rests): a tap there is
        // never lost, it ends that wait at once and the arm starts to sweep. It does not lock: the arm has not swept.
        // Any tap clears the commander's reaction to the last throw (comedy.ts).
        this.comedy.clearAimReaction();
        if (this.pressNow() < this.aimReadyAt) {
          finishReturn(this);
          return;
        }
        this.phase = { kind: 'lock', t: 0, angle: this.moeInput.angle ?? toInput(angleAt(p.t)) };
        this.lockAtMs = performance.now();
        this.hud.showFliers(false, this.flier);
        this.sfxMap.angleLock();
        return;
      case 'lock': {
        // A tap during the change from crank to hammer is not lost and never fires: the hammer starts rising now.
        // Once the change is over on the real clock it is the strike, even when no frame has run since the lock (a
        // slow, loaded device: the strike press was taken as "start the hammer" and the throw sat in power).
        const since = (performance.now() - this.lockAtMs) / 1000 - AIM.lockSeconds;
        if (since < 0) this.phase = { kind: 'power', t: 0, angle: p.angle };
        else this.phase = { kind: 'fire', t: 0, power: this.moeInput.power ?? toInput(powerAt(since)), angle: p.angle };
        return;
      }
      case 'power':
        // The hammer starts down in this frame; the release follows when it hits the trigger.
        this.phase = { kind: 'fire', t: 0, power: this.moeInput.power ?? toInput(powerAt(p.t)), angle: p.angle };
        return;
      case 'fire':
        return;
      case 'flight':
        // A tap anywhere on the scene pushes, on pointer down.
        push(this, p.runner);
        return;
      case 'landed':
        // The end card: a tap before it shows brings it at once; once it is up, a tap anywhere off its buttons (or
        // Space or Enter) throws again. A short guard keeps a late BOOST tap from skipping it (result.ts END_GUARD).
        if (!this.holdsEndCard()) this.afterLanding();
        else continueFromEnd(this);
        return;
      case 'result':
        return;
    }
  }

  /** The hammer hits the trigger: the throw starts with the record chosen at the tap. */
  release(power: number, angle: number): void {
    // Dev capture hook (?dragon): the day's dragon on this throw's path (dragonRide.ts).
    // Dev capture hook (?creature=<kind>): one creature of that kind on this throw's path (creatures.ts).
    // Also in a VITE_PERF build, for scripts/perf.ts's ride and dragon scenarios.
    const capture = import.meta.env.DEV || import.meta.env.VITE_PERF === '1';
    const wantCreature = capture ? new URLSearchParams(location.search).get('creature') : null;
    if (wantCreature !== null && (CREATURE_KINDS as string[]).includes(wantCreature)) this.field = forceCreature(this.field, { day: this.field.day, flier: this.flier, power, angle, inputs: [] }, wantCreature as CreatureKind, this.dayCraters);
    // Dev capture hook (?special=<kind>): one zone special on this throw's path (zoneSpecials.ts).
    const wantSpecial = capture ? new URLSearchParams(location.search).get('special') : null;
    if (wantSpecial !== null && wantSpecial in OBJECTS) this.field = forceSpecial(this.field, { day: this.field.day, flier: this.flier, power, angle, inputs: [] }, wantSpecial as ObjectKind, this.dayCraters, new URLSearchParams(location.search).has('ground'));
    if (capture && new URLSearchParams(location.search).has('dragon')) this.field = forceDragon(this.field, { day: this.field.day, flier: this.flier, power, angle, inputs: [] }, this.dayCraters);
    if (wantCreature !== null || wantSpecial !== null) this.streamPlaces();
    const runner = new ThrowRunner(
      { day: this.field.day, flier: this.flier, power, angle, inputs: [] },
      this.field,
      this.dayCraters,
      this.demo?.record.inputs ?? []
    );
    this.simClock = 0;
    this.pose = launchRadians(this, angle);
    this.poseVel = 0;
    this.firstEver = this.throwsSeen === 0;
    this.throwsSeen++;
    storeCount('moe:throws', this.throwsSeen);
    // The sim launches from the drawn bucket (LAUNCH geometry), so the knight flies on from where he sat.
    this.phase = { kind: 'flight', runner, angle, power, t: 0 };
    // The verdict on the launch: gold power and gold angle make PERFECT.
    const goldPower = power >= LAUNCH.goldPowerFrom;
    const band = (this.perfectAngles ??= bandNow(this.field, this.flier));
    const goldAngle = band !== null && angle >= band.lo && angle <= band.hi;
    const verdict = goldPower && goldAngle ? 'PERFECT' : goldPower || goldAngle ? 'GREAT' : power >= 600 ? 'GOOD' : 'LOW';
    this.verdict.setVisible(false);
    this.verdict = this.verdictText(verdict);
    this.verdictAt = this.time.now;
    this.hud.showMissions(null);
    this.sfxMap.launch();
    // The hammer's hit, seen on the same frame as its sound and through the hold: a star burst at the bucket and a puff
    // of dust off the catapult (first-throw feel pass: the hit had a sound and a freeze but nothing to see).
    const cup = runner.position();
    spawnFx(this, 'star-burst', cup.x, cup.y, { scale: 2, depth: 1.3 });
    spawnDust(this, cup.x - 1.5, 1.2);
    // The hit beat: the hammer lands and everything holds for a few frames before the knight leaves.
    this.fx.hold(LAUNCH_FEEL.beat);
    this.fx.kick(0, LAUNCH_FEEL.kickPixels);
    this.fx.shake(0.2);
    this.sfxMap.verdict(verdict);
    this.perfectTrail = verdict === 'PERFECT';
  }

  /**
   * The end card holds the landed scene after every throw, outside demos and watch mode (review 5: the day's last
   * scored throw had the old ticket). On that last one its main button, See results, goes on to the result card.
   */
  holdsEndCard(): boolean {
    return this.demo === null && this.watch === null;
  }

  afterLanding(): void {
    if (this.watch !== null) {
      this.phase = { kind: 'result' };
      showWatchCard(this);
      return;
    }
    if (this.practice || this.distances.length < THROWS_PER_DAY) {
      this.startThrow();
    } else {
      this.phase = { kind: 'result' };
      showResultCard(this);
    }
  }

  /**
   * One pixel density (DEV): every visible world sprite (depth under 2) must be
   * drawn at the world texel, within 1%. The knight's own squash and stretch
   * and the digit pools are not checked.
   */
  texelCheck(): void {
    const wt = this.worldT();
    for (const o of this.children.list) {
      if (!(o instanceof Phaser.GameObjects.Image) || !o.visible || o.depth >= 2 || o.alpha === 0) continue;
      const key = o.texture.key;
      if (!key.startsWith('gba:')) continue;
      const sheet = key.slice(4);
      if (sheet === 'digits' || sheet.startsWith('knight-') || sheet.startsWith('gags-') || sheet === 'rocket-ride') continue;
      const t = Math.abs(o.scaleX) * this.art.upscaleOf(sheet);
      if (Math.abs(t / wt - 1) > 0.01) this.texLog.push(`${sheet} ${(t / wt).toFixed(3)}x`);
    }
  }

  /** For presentation modules: the distance readout's look ('gold' or the normal one). */
  setReadoutStyle(style: 'gold' | null): void {
    this.readoutStyle = style;
  }

  override update(_time: number, frameMs: number): void {
    const prevFrame = this.framePerf;
    this.framePerf = performance.now();
    if (!this.ready) return;
    // The low-end guard reads the real frame interval (Phaser's delta is smoothed), at the aim and in flight.
    const k = this.phase.kind;
    this.guard.sample(this.framePerf - prevFrame, k === 'angle' || k === 'power' || k === 'flight');
    if (this.phase.kind !== this.busPhase) {
      if (this.phase.kind === 'flight') this.passed.clear();
      this.bus.emit('phaseChanged', { from: this.busPhase, to: this.phase.kind });
      this.busPhase = this.phase.kind;
    }
    // The first frame (the aim, or a demo's hammer fall): load the rest and warm the sheets.
    // A finished day opens on the result card, not the aim: it is a first frame too (else the loader and the
    // landscape tiles never load, 2026-11-16).
    if (!this.readyMarked && (this.phase.kind === 'angle' || this.phase.kind === 'result' || this.demo !== null)) {
      this.readyMarked = true;
      performance.mark('moe:ready');
      this.art.loadDeferred();
      this.art.warmUp([this.flier, ...this.cast]);
      this.world.loadRest();
      loaderDone();
      prefetchLater();
      gameSession()?.appReady();
    }
    let deltaMs = frameMs;
    const t0 = performance.now();
    if (import.meta.env.DEV) {
      this.frameTimes.push(frameMs);
      const pb = this.moePauseBefore;
      if (pb !== null && this.phase.kind === 'flight') {
        const tick = this.phase.runner.state.tick;
        const next = this.phase.runner.forecast().events.find((e) => e.type === pb.type && e.tick > tick);
        if (next !== undefined && next.tick - tick <= pb.ticks + 2) {
          this.moePaused = true;
          this.moePauseBefore = null;
        }
      }
      // A demo with &t=<seconds> pauses that far into the flight.
      if (this.demoPauseAt !== null && this.phase.kind === 'flight' && this.phase.t >= this.demoPauseAt) {
        this.moePaused = true;
        this.demoPauseAt = null;
      }
      if (this.moePaused) {
        // Paused: run only the steps asked for, each a fixed 60 Hz frame.
        if (this.moeSteps <= 0) return;
        this.moeSteps--;
        deltaMs = 1000 / 60;
      }
    }
    this.stamps.begin();
    const dt = Math.min(deltaMs / 1000, MAX_FRAME_SECONDS);
    if (
      this.scale.width !== this.cameraWidth ||
      this.scale.height !== this.cameraHeight
    ) {
      this.cameraWidth = this.scale.width;
      this.cameraHeight = this.scale.height;
      this.camera.resize(this.scale.width, this.scale.height, this.zoomOneScale() * ZOOM_MAX, this.zoomOneScale() * ZOOM_MIN);
    }
    this.pressFlash = Math.max(0, this.pressFlash - dt);
    this.fx.update(dt);
    // A big combo word holds the zone title back; it shows in full once the word is gone (hudFlight drawBanner).
    if (!smallLaneBusy(this)) this.bannerAge += dt;
    this.boomTicks += dt * 60;
    const p = this.phase;
    switch (p.kind) {
      case 'angle':
      case 'power':
        // The sweep waits until the return to the catapult has finished: the aim starts on a still, framed scene.
        if (!(p.kind === 'angle' && this.time.now < this.aimReadyAt)) p.t += dt;
        this.camera.update(dt, aimTarget(this));
        if (p.kind === 'angle') this.sfxMap.crank(angleAt(p.t));
        else this.sfxMap.hammerPower(powerAt(p.t));
        break;
      case 'lock':
        p.t += dt;
        this.camera.update(dt, aimTarget(this));
        if (performance.now() - this.lockAtMs >= AIM.lockSeconds * 1000) this.phase = { kind: 'power', t: 0, angle: p.angle };
        break;
      case 'fire':
        p.t += dt;
        this.camera.update(dt, aimTarget(this));
        if (p.t >= AIM.releaseDelay) this.release(p.power, p.angle);
        break;
      case 'flight': {
        p.t += dt;
        // The launch eases into speed so the eye sees him leave the bucket, rise, and accelerate.
        const beat = LAUNCH_FEEL.beat;
        const lu = Math.max(0, Math.min(1, (p.t - beat) / LAUNCH_FEEL.easeSeconds));
        const launchEase = this.fx.reducedMotion ? 1 : LAUNCH_FEEL.startPace + (1 - LAUNCH_FEEL.startPace) * lu * lu * (3 - 2 * lu);
        // One pace at any time and in any state (user, 2026-11-18: "no faster playback ... at the same time scale";
        // REVIEW-9 R9-A): the ground plays as the air does. Only slow motion (slideSlow, comedy, specials) changes it.
        const st0 = p.runner.state;
        const paceWant = FLIGHT_PACE;
        this.pace += (paceWant - this.pace) * (1 - Math.exp(-dt * (paceWant > this.pace ? 2.5 : st0.grounded ? 6 : 30)));
        // The settle: on the ground with under SETTLE_LEFT metres left to his final distance, he looks stopped, but the
        // sim's creep rule can keep him rocking for up to 1.5 s more near a bomb (and the last-metre slow-down made it
        // longer). That tail runs SETTLE_PACE times faster, so the end card comes soon after the visible stop.
        const settling = this.settleOn && st0.grounded && p.runner.forecastDone() && p.runner.forecast().distance - distanceOf(st0) < SETTLE_LEFT;
        this.settle += ((settling ? SETTLE_PACE : 1) - this.settle) * (1 - Math.exp(-dt * 12));
        // comedy: a landing gag holds the sim still (presentation only, like the hit-stop).
        const simDt = this.fx.simSeconds(dt) * Math.max(this.slideSlow * this.pace, this.settle) * launchEase * this.comedy.timeScale() * tutorialTimeScale() * specialTimeScale(this) * replayPace(this, dt);
        this.lastTimeScale = dt > 0 ? simDt / dt : 0;
        this.simClock += simDt;
        this.effTicks += simDt * 60;
        const chargesBefore = p.runner.state.charges;
        // Watch mode's Skip (replayUi.ts): the rest of the throw in this frame, with no effects or sounds of the skipped
        // part; the zone he stops in is not announced. The stop below then goes straight to the watch card.
        const skipped = takeReplaySkip(this);
        if (skipped) {
          p.runner.finishNow();
          this.fx.reset();
          this.sfxMap.reset();
          this.announced.add(zoneOfTier(tierAt(p.runner.state.x)));
          this.announced.add(1000 + zoneListIndex(p.runner.state.x));
          if (import.meta.env.DEV && this.watch !== null && Math.abs(distanceOf(p.runner.state) - this.watch.distance) > 0.05)
            console.error(`skip stopped at ${distanceOf(p.runner.state)} m, the watched throw scored ${this.watch.distance} m`);
        }
        const events = p.runner.advance(simDt);
        p.runner.pumpForecast();
        traitEvents(this, p.runner, events);
        this.sfxMap.events(
          events,
          (x) => Math.max(-1, Math.min(1, (this.camera.sx(x) / this.scale.width) * 2 - 1)),
          (i) => {
            const k = this.field.objects[i]?.kind;
            return k === 'giantKeg' ? 2 : k === 'keg' ? 1 : 0;
          },
          p.runner.state.charges > chargesBefore,
          (i) => {
            const k = this.field.objects[i]?.kind;
            return k !== undefined && isSkyKind(k) ? k : null;
          },
          (i) => this.field.objects[i]?.kind ?? null
        );
        // Missions tick live: a combo or a slam can finish one in the air.
        if (events.some((e) => e.type === 'blast' || e.type === 'jackpot' || e.type === 'star' || e.type === 'rocketEnd' || e.type === 'spring' || e.type === 'rocketStart'))
          checkMissions(this, 
            summarizeThrow(
              { day: this.field.day, flier: this.flier, power: p.power, angle: p.angle, inputs: [] },
              { distance: distanceOf(p.runner.state), ticks: p.runner.state.tick, events: p.runner.state.events, craters: [], maxHeight: 0 },
              this.perfectAngles
            )
          );
        const stNow = p.runner.state;
        if (stNow.diving) this.sfxMap.diveSpeed(Math.min(1, Math.max(0, -stNow.vy / 120)));
        if (stNow.ride > 0) this.sfxMap.rideProgress(1 - stNow.ride / SPECIAL.rocketTicks);
        const sl = slideGap(this, p.runner);
        // On a slick patch: a high, fast scrape and sparkles thrown up behind him.
        const slickNow = stNow.grounded && Math.abs(stNow.vx) > 3 && onSlick(this.field, stNow.x);
        if (slickNow) {
          this.sfxMap.slideSpeed(1);
          if (this.time.now - this.lastSpray > 90 && !this.fx.reducedMotion) {
            this.lastSpray = this.time.now;
            spawnFx(this, 'sparkle', stNow.x - 1.2, this.groundH(stNow.x) + 0.6);
          }
        }
        if (sl !== null) {
          if (!slickNow) this.sfxMap.slideSpeed(Math.min(1, Math.abs(stNow.vx) / 12));
          // The ending's tension (finale.ts) has its own heartbeat and ticks.
          if (!this.finale.active) this.sfxMap.gap(sl.gap, this.time.now);
        } else if (!slickNow) this.sfxMap.slideSpeed(null);
        // After a blast the flier's velocity is the push direction (when the blast reached it).
        const sv = p.runner.state;
        const sp = Math.sqrt(sv.vx * sv.vx + sv.vy * sv.vy);
        const pushDir = sp > 1e-6 ? { x: sv.vx / sp, y: sv.vy / sp } : { x: 0.7, y: 0.7 };
        // Kegs hit harder in every effect.
        this.fx.onEvents(events, FX_COLORS, pushDir, (i) => {
          const k = this.field.objects[i]?.kind;
          return k === 'giantKeg' ? 1.7 : k === 'keg' ? 1.35 : 1;
        });
        onRideEvents(this, p.runner, events);
        onSpecialEvents(this, p.runner, events);
        onSkyEvents(this, p.runner, events);
        onDragonEvents(this, p.runner, events);
        onFormEvents(this, events);
        onFrenzyEvents(this, events);
        onArmedEvents(this, p.runner, events);
        for (const e of events) {
          this.bus.emit('sim', e);
          // A combo of 2 or more that drops back: broken.
          if (p.runner.state.combo < this.busCombo && this.busCombo >= 2) this.bus.emit('comboBroken', { combo: this.busCombo });
          this.busCombo = p.runner.state.combo;
          if ((e.type === 'blast' || e.type === 'jackpot' || e.type === 'spring' || e.type === 'rocketStart') && e.combo >= 2)
            this.bus.emit('comboStep', { combo: e.combo, fever: p.runner.state.fever });
          if (e.type === 'bounce' || e.type === 'stop' || e.type === 'groundHit')
            this.poseVel += FLIER_POSE.bounceKick * (e.type === 'groundHit' ? 0.6 : 1);
          if (e.type === 'tap') {
            this.lastTap = p.t;
            this.pushFx = { x: e.x, y: e.y, vx: p.runner.state.vx, vy: p.runner.state.vy, t0: this.boomTicks };
            // The lean snaps up and forward onto the new velocity, with a small overshoot: the boost is felt in the pose.
            if (!this.fx.reducedMotion) {
              this.pose = Math.atan2(p.runner.state.vy, p.runner.state.vx);
              this.poseVel = FLIER_POSE.boostKick;
            }
          }
          if (e.type === 'blast' || e.type === 'bounce' || e.type === 'lift' || e.type === 'jackpot') this.lastBoost = p.t;
          if (e.type === 'groundHit' || e.type === 'stop') {
            this.bus.emit('landed', { speed: Math.hypot(this.lastVel.vx, this.lastVel.vy), angle: (Math.atan2(-this.lastVel.vy, Math.abs(this.lastVel.vx)) * 180) / Math.PI });
            this.lastBonk = p.t;
            // Squash, dust, and a small camera bounce, all scaled by the impact speed.
            const impact = Math.min(1, Math.abs(this.lastVel.vy) / 90);
            this.contactAt = this.time.now;
            this.contactPower = impact;
            this.lastContactT = p.t;
            spawnDust(this, e.x, 0.6 + impact * 0.8);
            // The landing pose comes from the last hard contact's angle: steep is nose first, shallow a belly slide.
            const deg = (Math.atan2(-this.lastVel.vy, Math.abs(this.lastVel.vx)) * 180) / Math.PI;
            this.landing = deg > 50 ? 'face' : deg < 22 ? 'belly' : 'back';
          }
          if (e.type === 'starLine') {
            this.lineAt = this.time.now;
            lineToPush(this, e.x, e.y, p.runner.state.charges);
          }
          if (e.type === 'postPass') {
            // The glide's goal (POST_GOAL): its star bonus, and PAST 900! (finale.ts).
            this.throwStars += e.stars;
            this.finale.onPostPass(e.post, e.x, e.y);
          }
          if (e.type === 'star') {
            spawnFx(this, 'star-burst', e.x, e.y);
            this.glideCount.onStar(e);
            this.throwStars++;
            if (this.throwStars === 1 && this.throwsSeen <= HINT_THROWS && this.demo === null) this.starPingAt = this.time.now;
          }
          if (e.type === 'spring') {
            this.lastSpring = p.t;
            this.lastSpringObj = e.object;
            this.springHits.set(e.object, this.time.now);
          }
          if (e.type === 'rocketStart') {
            this.lastGrab = p.t;
            this.coughAt = null;
            for (let i = 0; i < 5; i++) this.puffs.push({ x: e.x - 1 + i * 0.6, y: e.y - 1.2, t0: this.time.now - i * 40, vx: 0 });
          }
          if (e.type === 'rocketEnd') this.coughAt = null;
          if (e.type === 'gem') collectGem(this, e.x, e.y, p.runner.state.charges, this.hud.shownCharges() + this.flyingGems.length >= TAP.maxCharges);
          if (e.type === 'nearMiss') {
            // He passed within a metre of a bomb: a small puff where he came closest, and a small "close!".
            this.closeAt = this.time.now;
            for (let i = 0; i < 6; i++) this.puffs.push({ x: e.x - 1 + i * 0.4, y: e.y - 0.8 + (i % 2) * 0.6, t0: this.time.now - i * 25, vx: 0 });
          }
          if (e.type === 'rocketEnd' && e.burst) spawnBurst(this, e.x, e.y);
          if (e.type === 'blast' || e.type === 'jackpot') {
            // He reached a bomb at the last moment of the ending's tension: CLUTCH! (finale.ts), a bigger blast.
            const clutch = this.finale.onBoom(e.x, e.y, Math.hypot(this.lastVel.vx, this.lastVel.vy));
            // He just made it on a creeping slide: a tiny "phew" (the payoff of the almost-moment).
            if (!clutch && this.almostK > 0.6 && e.object === this.almostBomb) {
              this.sfxMap.sfx.play('phew');
              this.phewAt = this.time.now;
            }
            spawnBoom(this, e.object, e.combo, (e.type === 'blast' && e.slam) || clutch, e.type === 'blast' && e.armed === true);
            const bo = this.field.objects[e.object];
            if (bo !== undefined) this.blastHold = { x: bo.x, y: bo.y, at: this.time.now };
            // A ground blast throws a puff of dirt from where it digs.
            const o = this.field.objects[e.object];
            if (o !== undefined && this.onGroundObject(o)) {
              // A ring of dust thrown out along the ground round the crater, wider than the blast.
              spawnDust(this, o.x, 1.6);
              spawnDust(this, o.x - 2.2, 1.2);
              spawnDust(this, o.x + 2.2, 1.2);
              spawnDust(this, o.x - 4, 0.8);
              spawnDust(this, o.x + 4, 0.8);
            }
          }
        }
        updatePose(this, simDt, p.runner);
        this.lastVel = { vx: p.runner.state.vx, vy: p.runner.state.vy };
        const pos = p.runner.position();
        // Records passed in flight (scored throws only): today's best before this throw, then the all-time record.
        if (!this.practice && this.demo === null) {
          const dNow = pos.x - LAUNCH.x;
          const best = this.distances.length > 0 ? Math.max(...this.distances) : 0;
          // The celebration camera starts 0.3 s (real time) before the predicted crossing, so he is centred and close
          // when the banner lands.
          const lead = Math.max(0, p.runner.state.vx) * 0.3 * FLIGHT_PACE;
          if (best > 0 && !this.passed.has('best') && this.recordFocus === null && dNow + lead > best && dNow < best) this.recordFocus = { at: this.time.now, life: 1.9 };
          if (best > 0 && dNow > best && !this.passed.has('best')) {
            this.passed.add('best');
            this.bus.emit('recordPassed', { kind: 'best', distance: best });
          }
          const rec = this.record;
          if (rec !== null && rec.day !== this.field.day && dNow > rec.distance && !this.passed.has('record')) {
            this.passed.add('record');
            this.bus.emit('recordPassed', { kind: 'record', distance: rec.distance });
          }
        }
        const last = this.trail[this.trail.length - 1];
        if (
          last === undefined ||
          Math.hypot(pos.x - last.x, pos.y - last.y) >= FX.trailStep
        ) {
          this.trail.push({ ...pos, t: this.simClock });
        }
        while ((this.trail[0]?.t ?? Infinity) < this.simClock - FX.trailSeconds)
          this.trail.shift();
        // The journey: the view widens with the zone, and a new zone is announced once a day.
        const tier = zoneOfTier(tierAt(pos.x));
        this.reachedTier = Math.max(this.reachedTier, tier);
        // The Beyond's later tiers are harder but no wider: the view keeps the Edge's widest zoom.
        this.camera.widen = 1 + CAMERA.tierWiden * Math.min(tier, BEYOND_TIER - 1);
        if (!this.announced.has(tier)) {
          this.announced.add(tier);
          this.banner.setText(zoneName(this.field.day, tier));
          if (tier > 0) {
            // Over the rim the finale (celebrate.ts) has its own banner and fanfare.
            if (tier !== BEYOND_TIER) this.sfxMap.zoneEnter(tier);
            this.bus.emit('zoneEntered', { zone: tier });
          }
          this.bannerAge = tier === BEYOND_TIER ? FX.zoneBanner : 0;
        }
        // The loop (zones.ts LOOP): each zone past the first Beyond bridge is announced once a day too, with its loop number.
        const listed = zoneListIndex(pos.x);
        if (listed > BEYOND_TIER && !this.announced.has(1000 + listed)) {
          this.announced.add(1000 + listed);
          const slot = zoneIndexAt(pos.x);
          this.banner.setText(`${zoneName(this.field.day, slot)} · Lap ${lapAt(pos.x)}`);
          if (slot !== BEYOND_TIER) this.sfxMap.zoneEnter(slot);
          this.bannerAge = 0;
        }
        // Hit-stop freezes the camera too, so the frozen frame reads as an impact.
        if (import.meta.env.DEV) {
          // Pace log: on-screen speed in view heights per second, with this camera and with the grey-box camera rule.
          const st = p.runner.state;
          const sp = Math.hypot(st.vx, st.vy);
          const H = this.scale.height;
          const grey = Math.min((H * 0.78) / Math.max(16, st.y * 1.6 + 4), this.scale.width / 32);
          this.paceLog.push({ rt: dt, st: simDt, vh: (sp * this.camera.scale) / H, grey: (sp * grey) / H });
        }
        const slide = slideGap(this, p.runner);
        // The ending's tension (finale.ts): its last-metre slow-down eases in and out over about 120 ms.
        this.finale.update(dt, p.runner);
        this.glideCount.update(p.runner);
        updateNudge(this, p.runner, dt);
        const slowWant = this.finale.slowWant();
        this.slideSlow += (slowWant - this.slideSlow) * (1 - Math.exp(-dt * 14));
        if (p.t < LAUNCH_FEEL.beat + LAUNCH_FEEL.holdCamera && !this.fx.reducedMotion) {
          // The first moment stays on the catapult: the knight leaves the bucket, the commander follows through.
          this.camera.update(dt, aimTarget(this));
        } else if (simDt > 0 || (this.comedy.closeUp() && !this.fx.reducedMotion)) {
          // On a slow slide the camera eases in (up to the texel clamp) and keeps the next bomb in view.
          // The "almost!" ending: within 15 m of a bomb on a slow slide, the camera closes in on the knight and the bomb
          // together, the pair centred and lifted to the middle third (the camera's own caps keep the ease calm).
          const near = slide !== null && slide.gap < 15;
          const fin = this.finale.camera(pos, p.runner);
          if (fin !== null) this.camera.update(dt, fin);
          else if (near) {
            const mid = (pos.x + slide.x) / 2;
            const shift = ((0.5 - CAMERA.anchorScreenX) * this.scale.width) / Math.max(1e-6, this.camera.scale);
            this.camera.update(dt, { x: mid - shift, y: this.groundH(mid), ground: this.groundH(mid), vx: 0, vy: 0, width: almostWidth(slide.gap), height: 6, groundFrac: CAMERA.endGround, zoomRateMax: 1.2, halfWidthPx: 21 * this.worldT(), kx: pos.x, ky: pos.y });
          } else {
            // The first moment of flight keeps the closest framing, so the scream reads as he leaves the cup.
            const t0 = flightTarget(this, pos, p.runner);
            // A landing gag closes in to zoom 1.0 on him, so the joke reads (comedy.ts closeUp).
            const gagClose = this.comedy.closeUp() && !this.fx.reducedMotion;
            this.camera.update(dt, p.t < LAUNCH_FEEL.beat + LAUNCH_CLOSE ? { ...t0, scale: 1e9 } : gagClose ? { ...t0, scale: 1e9, zoomRateMax: 1.8 } : t0);
          }
        }
        if (p.runner.done) {
          finishThrow(this, p.runner);
          this.slideSlow = 1;
          this.settle = 1;
          const g = gapAhead(this, p.runner);
          this.shortGap = g !== null && g.gap < SHORT_GAP ? g.gap : -1;
          if (skipped) this.shortGap = -1;
          if (this.shortGap >= 0) this.sfxMap.almost();
          this.finale.onStop(this.shortGap);
          // (the stop stamp sounds when the callout appears, after the landing gag)
          // ui: the newBest sound plays in flight when he passes today's best (celebrate.ts), not here.
          this.phase = {
            kind: 'landed',
            t: 0,
            runner: p.runner,
            angle: p.angle,
            power: p.power,
          };
          if (skipped) {
            // The view is at the stop at once (no glide over the skipped metres), and the card comes now.
            const at = p.runner.position();
            this.camera.snap({ ...at, vx: 0, vy: 0, lead: 1, groundFrac: aimGroundFrac(this), ground: this.groundH(at.x), halfWidthPx: 21 * this.worldT() });
            this.afterLanding();
          }
        }
        break;
      }
      case 'landed': {
        p.t += dt;
        updatePose(this, dt, p.runner);
        this.finale.updateLanded(dt, p.t);
        this.glideCount.update(p.runner);
        const pos = p.runner.position();
        // A stop just short of a bomb keeps the close "almost!" framing (knight and bomb centred, the ground mid-screen).
        const g = this.shortGap >= 0 ? gapAhead(this, p.runner) : null;
        // The end card sits low (result.ts): the ground line stays above its top edge, so the landed knight shows.
        // Only as the card comes in (review 6, R6-10): before, the landed view kept the ground line up for a card
        // not yet there, and half the screen was soil while he slid to a stop.
        const cardTop = this.holdsEndCard() && endCardIn() < CARD_FRAME_LEAD ? endCardTop() - END_CARD_CLEAR : 1;
        // Over the card the camera's usual room above the knight is too much (it pushed the ground onto the card's top
        // edge on a phone): only the top HUD's band is kept free.
        const topRoom = cardTop < 1 ? END_CARD_TOP_ROOM : undefined;
        if (g !== null) {
          const mid = (pos.x + g.x) / 2;
          const shift = ((0.5 - CAMERA.anchorScreenX) * this.scale.width) / Math.max(1e-6, this.camera.scale);
          // While the bomb laughs (bombLaugh.ts) the pair is framed close, zoom up to 1.0, so the laugh reads.
          const laugh = laughingBomb(this) >= 0 && !this.fx.reducedMotion ? { scale: 1e9 } : {};
          this.camera.update(dt, { x: mid - shift, y: this.groundH(mid), ground: this.groundH(mid), vx: 0, vy: 0, width: almostWidth(g.gap), height: 6, groundFrac: Math.min(0.62, cardTop), topRoom, zoomRateMax: 1.2, halfWidthPx: 21 * this.worldT(), kx: pos.x, ky: pos.y, ...laugh });
        } else {
          // The landing gag first: a gentle ease to zoom 1.0 on the knight (no punch), then back to the landed framing
          // for the callout.
          const gagEnd = this.practice ? PRACTICE_GAG_CLOSE : GAG_CLOSE;
          // Over the end card the close-up keeps the ground above the card too: the card comes before the gag ends.
          // Over the end card the close-up holds (review 5 item 8: the end beat must read above the card at zoom 1.0).
          const close = p.t < gagEnd || cardTop < 1 ? { scale: 1e9, zoomRateMax: 1.6, groundFrac: Math.min(0.66, cardTop) } : {};
          // lead: the follow's screen share (camera.ts), so he stays where the flight left him (about 45% from the left).
          // holdLead: his screen share stays where the stop left it, so the view behind the end card is still.
          this.camera.update(dt, { ...pos, vx: 0, vy: 0, lead: 1, holdLead: true, groundFrac: Math.min(aimGroundFrac(this), cardTop), topRoom, ground: this.groundH(pos.x), halfWidthPx: 21 * this.worldT(), ...close });
        }
        // The callout's stamp sounds when it appears, after the gag.
        const gagEnd = this.shortGap >= 0 ? 0 : this.practice ? PRACTICE_GAG_CLOSE : GAG_CLOSE;
        if (p.t >= gagEnd && p.t - dt < gagEnd && this.shortGap < 0) this.sfxMap.stamp();
        // The end card holds the scene (result.ts); only the day's last scored throw moves on, to the result card.
        if (!this.holdsEndCard() && p.t >= (this.throwsSeen <= 1 ? LANDED_PAUSE : LANDED_PAUSE_LATER)) this.afterLanding();
        break;
      }
      case 'result':
        break;
    }
    // A touch closer during a rocket ride.
    const ridingNow = this.phase.kind === 'flight' && this.phase.runner.state.ride > 0 && !this.fx.reducedMotion;
    this.camera.close += ((ridingNow ? 1.12 : 1) - this.camera.close) * Math.min(1, (frameMs / 1000) * 3);
    // The zoom-out punch after a blast.
    const sb = this.fx.sinceBlast();
    // No zoom punch: zoom changes only through the camera's own capped spring.
    void sb;
    this.camera.punch = 1;
    this.draw();
    if (import.meta.env.DEV) {
      this.workTimes.push(performance.now() - t0);
      // The squash on a spring draws him on the spring's top for its hit-stop, away from the followed position: not checked.
      if (this.phase.kind === 'flight' && this.texLog.length < 200 && Math.floor(this.time.now / 16.7) % 10 === 0) this.texelCheck();
      if (this.camLog.length < 20000) {
        const c = this.camera;
        this.camLog.push({ dt: frameMs / 1000, x: c.x, y: c.liftNow(), s: c.scale, sx: this.shake.x, sy: this.shake.y, ts: this.lastTimeScale });
      }
      if (this.phase.kind === 'flight' && this.phase.t > 0.3 && this.phase.t - this.lastSpring > 0.01 && !knightSafe(this) && this.offLog.length < 500) {
        const b = this.sKnight.getBounds();
        this.offLog.push({ t: this.phase.t, x: this.phase.runner.state.x, box: [b.left, b.top, b.right, b.bottom].map(Math.round) });
      }
    }
  }

  runner(): ThrowRunner | null {
    return this.phase.kind === 'flight' || this.phase.kind === 'landed'
      ? this.phase.runner
      : null;
  }

  draw(): void {
    const g = this.gfx;
    const c = this.camera;
    const W = this.scale.width;
    const H = this.scale.height;
    const u = this.u;
    const shake = this.fx.shakeOffset(u);
    // A light tremble that grows with speed in flight: the ground rushes.
    if (!this.fx.reducedMotion && this.phase.kind === 'flight') {
      const sp = Math.hypot(this.phase.runner.state.vx, this.phase.runner.state.vy);
      const amp = this.hudT() * 0.8 * Math.max(0, Math.min(1, (sp - 60) / 100));
      shake.x += Math.sin(this.time.now / 23) * amp;
      shake.y += Math.cos(this.time.now / 31) * amp;
    }
    // A hard landing bounces the camera a little.
    const lb = (this.time.now - this.contactAt) / 1000;
    if (lb < 0.25 && !this.fx.reducedMotion) shake.y += Math.sin(lb * 40) * (1 - lb / 0.25) * this.contactPower * 3 * this.hudT();
    this.shake = shake;
    g.clear();
    g.setPosition(shake.x, shake.y);

    if (import.meta.env.DEV && this.moePeek !== null) {
      const { m, alt } = this.moePeek;
      if (alt !== null) {
        const g = this.groundH(m);
        c.widen = 1 + CAMERA.tierWiden * Math.min(zoneOfTier(tierAt(m)), BEYOND_TIER - 1);
        c.snap({ x: m, y: g + alt, vx: 40, vy: 0, ground: g });
      }
      c.x = m;
    }
    const groundY = c.sy(0);
    const [leftM, rightM] = c.visibleX();
    // Zone-only sheets (the Crystal Canyon's, the Ember Foothills'): built near their zone, freed away from it.
    if (this.zoneSpans?.day !== this.field.day) this.zoneSpans = { day: this.field.day, zones: dayZones(this.field.day, this.field.length) };
    this.art.tendZones(rightM, this.zoneSpans.zones);
    this.world.reducedMotion = this.fx.reducedMotion;
    this.world.update({
      width: W,
      height: H,
      groundY,
      leftM,
      scale: c.scale,
      shakeX: shake.x,
      shakeY: shake.y,
      time: this.time.now / 1000,
      wind: this.field.wind,
      ground: (m: number) => this.groundH(m),
      knightY: this.phase.kind === 'flight' ? c.sy(this.phase.runner.position().y) : null,
    });
    resetPerches(this.runner());
    drawRuler(this, groundY, shake);
    drawSlicks(this);
    drawLava(this);
    drawHighClouds(this);
    drawSkyBands(this, this.runner());
    resetLaunchFlocks(this.runner());
    drawLaunchFlocks(this, this.runner());
    drawTwistFx(this);
    drawStars(this, this.runner());
    drawGems(this, this.runner());
    drawTopLines(this, this.runner());

    const [left, right] = c.visibleX();
    const runner = this.runner();
    const shown = new Set<number>();
    this.field.objects.forEach((o, i) => {
      if (o.x < left - 10 || o.x > right + 10) return;
      shown.add(i);
      drawObject(this, o, i, runner);
      drawRare(this, o, i, runner);
    });
    drawCometRide(this, runner);
    // Objects that left the view hide their sprites, so nothing stays behind at an old position.
    for (const [i, img] of this.objImages) if (!shown.has(i)) img.setVisible(false);
    for (const [i, img] of this.balloons) if (!shown.has(i)) img.setVisible(false);
    drawTags(this, shake);
    // One goal per throw after the first (goal.ts): the aim line and the NEXT tag in the field.
    const goal = nextGoal(this);
    drawGoalTag(this, goal, shake);
    updateGoalLine(this, goal);


    // Every crater in the ground gets its scorch at the bowl's bottom: earlier throws' craters are paler, older scars.
    const live = this.liveCraters();
    live.forEach((cr, i) => {
      let img = this.craters.get(i);
      if (img === undefined) {
        img = this.add.image(0, 0, this.art.texture('crater'), this.art.index('crater', 'idle', i % 3)).setDepth(0.2).setOrigin(0.5, 0.5);
        this.craters.set(i, img);
      }
      const visible = cr.x + cr.half > left - 10 && cr.x - cr.half < right + 10;
      const old = i < this.dayCraters.length && this.phase.kind !== 'result' && live !== this.shownDayCraters();
      // The scorch art is 30 px wide: as wide as the bowl.
      // At native size, like every sprite; the bowl in the ground shape carries the crater's real width.
      void ART_PX_PER_M;
      img
        .setVisible(visible)
        .setAlpha(old ? 0.55 : 1)
        .setScale(this.worldT() / UPSCALE)
        .setPosition(c.sx(cr.x) + shake.x, c.sy(this.groundH(cr.x)) + shake.y);
    });
    for (const [i, img] of this.craters) if (i >= live.length) img.setVisible(false);
    // Dust puffs from ground contacts and digs: round, pale, rising and fading in half a second.
    this.dust = this.dust.filter((d) => this.time.now - d.t0 < 600);
    for (const d of this.dust) {
      const age = (this.time.now - d.t0) / 600;
      const T = this.worldT();
      const gy = c.sy(this.groundH(d.x)) + shake.y;
      for (let k = -1; k <= 1; k++) {
        const r = (2 + 3 * age) * T * d.size * (k === 0 ? 1.2 : 0.9);
        fillDisc(g.fillStyle(0xf2d08d, 0.7 * (1 - age)), c.sx(d.x) + shake.x + k * (4 + 8 * age) * T * d.size, gy - (2 + 6 * age) * T * d.size, r);
      }
    }

    drawFxAnims(this);
    drawCatapult(this);
    drawMonk(this);
    updatePartyHat(this); // partyHat: the streak party hat on the commander
    if (!this.held) drawArc(this); // start: no aim arc under the start screen
    updateTodayToast(this); // todayToast: the day's Today card for feed players, on the first aim
    updateQuip(this);
    drawTrail(this);

    drawBooms(this);
    drawSpecialFx(this);

    drawSlideFx(this, runner);
    drawTraitFx(this, runner);
    drawSlide(this, runner);
    this.finale.draw();
    drawCombo(this, runner);
    drawClimbHint(this, runner);
    drawSurprise(this);
    drawBombLaugh(this);
    drawRideExtras(this, runner);
    drawSkyExtras(this, runner);
    drawCreatures(this, runner);
    drawVents(this, runner);
    drawHeroes(this, runner);
    drawMirrors(this, runner);
    drawCreatureRide(this, runner);
    drawRideSplashes(this);
    drawDragon(this, runner);
    drawFlier(this, runner);
    drawLavaKnight(this, runner);
    drawStreaks(this, runner, W, H);
    drawClimbWisps(this, runner, W, H);
    drawNearSpeed(this, runner, W);
    drawBanner(this, W, H);
    if (!this.held) drawUi(this, runner, W, H); // start: no aim HUD under the start screen
    drawFrenzy(this, runner);
    drawArmed(this, runner);
    if (!this.held) drawDragonMarker(this, runner, W, H);
    if (!this.held) drawHeroMarker(this, runner, W, H);
    // As the end card comes, the bombs, balloons and creatures over the own sign step back (REVIEW-15 #5).
    clearOwnSign(this, [...this.objImages.values(), ...this.balloons.values(), ...creatureImages(this)], endCardIn());
  }

  /** The craters in the ground now: the running throw's, or the day's between throws. */
  liveCraters(): readonly Crater[] {
    const p = this.phase;
    return p.kind === 'flight' || p.kind === 'landed' ? p.runner.state.craters : this.shownDayCraters();
  }

  /** The day's craters (kept on the generated field) as they lie on the shown throw's field (vary.ts bands). */
  shownDayCraters(): readonly Crater[] {
    const bands = this.field.bands;
    if (bands === undefined) return this.dayCraters;
    if (this.cratersShown?.bands !== bands || this.cratersShown.from !== this.dayCraters) this.cratersShown = { bands, from: this.dayCraters, on: cratersOn(bands, this.dayCraters) };
    return this.cratersShown.on;
  }

  private cratersShown: { bands: readonly Band[]; from: readonly Crater[]; on: Crater[] } | null = null;

  /** The ground height in metres at a world x, with today's craters. */
  groundH(x: number): number {
    return heightAt(this.field.terrain, this.liveCraters(), x);
  }

  /** A bomb standing on the ground (not raised or hanging). */
  onGroundObject(o: FieldObject): boolean {
    return standsOnGround(this.field, o);
  }

  /** The ground height under a ground object as the throw started: earlier throws' craters lower it (sim settleOnCraters). */
  groundUnder(o: FieldObject): number {
    return heightAt(this.field.terrain, this.shownDayCraters(), o.x);
  }

  /** Device pixels per HUD texel: the HUD alone keeps one size on screen. */
  hudT(): number {
    return this.scale.height / CAMERA.spriteTexelsPerHeight;
  }

  /** Device pixels per art texel in the world at the current zoom: every sprite, sign, and plane uses it. */
  worldT(): number {
    return this.camera.scale / ART_PX_PER_M;
  }

  /** The camera's scale at zoom 1: one art texel is one HUD-size texel. */
  zoomOneScale(): number {
    return this.hudT() * ART_PX_PER_M;
  }

  /** A two-number point from a sheet's points, in sprite pixels. */
  point(sheet: string, key: string): [number, number] {
    const v = this.art.sheet(sheet).points[key];
    if (!Array.isArray(v) || typeof v[0] !== 'number' || typeof v[1] !== 'number') throw new Error(`sheet ${sheet} has no point ${key}`);
    return [v[0], v[1]];
  }
}
