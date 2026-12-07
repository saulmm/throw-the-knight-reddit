import { createSfx, type Sfx, type SfxLoop, type SfxName, type SfxOpts } from '../audio/sfx';
import type { CreatureKind, ObjectKind, SimEvent, SkyKind } from '../../shared/sim/types';

/** Each zone creature's voice at its launch (creatures.ts). */
const CREATURE_SOUND: Record<CreatureKind, SfxName> = {
  goat: 'goatBonk',
  cow: 'cowMoo',
  rooster: 'roosterBoing',
  bear: 'bearWhack',
  frog: 'frogFling',
  pony: 'ponyNeigh',
  whale: 'whaleSpout',
  worm: 'wormPop',
  puffball: 'puffPoof',
  yeti: 'yetiBowl',
  golem: 'golemPunt',
  salamander: 'salamanderBurp',
  mole: 'moleSneeze',
  turtle: 'turtleFlip',
  beetle: 'beetleSproing',
  cat: 'catSwat',
  monkey: 'monkeyHoot',
};

/**
 * Every sound the scene makes, in one place (see docs/sound.md for the
 * trigger table). The scene calls these methods at its moments; tuning a
 * sound or its trigger happens here, not in the scene.
 */
/** Each creature ride's lead note after the shared sting, in semitones from G5 (rideLead): low for the big ones. */
const RIDE_LEAD: Partial<Record<string, number>> = { goat: 0, cow: -5, rooster: 5, bear: -7, frog: 2, pony: 4, whale: -12, worm: -3, puffball: 7, yeti: -9, golem: -14, salamander: -2, turtle: -10, beetle: 3 };

export class SceneSound {
  readonly sfx: Sfx = createSfx();
  private hammer: SfxLoop | null = null;
  private dive: SfxLoop | null = null;
  private slide: SfxLoop | null = null;
  private fever: SfxLoop | null = null;
  private rocket: SfxLoop | null = null;
  private feverOn = false;
  /** Free boosts since FRENZY started: the chime climbs with each one. */
  private frenzyPushes = 0;
  /** Counts reset() calls, so a delayed sound of an earlier throw does not play. */
  private throwId = 0;
  private lastCrankStep = -1;
  private lastGapTick = 0;
  private starChain = 0;
  private lastStarAt = -1e9;
  /** The glide trail's run (GLIDE_STARS): its note, the last star's time, trail and place. */
  private glideChain = 0;
  private lastGlideAt = -1e9;
  private glideLine = -1;
  private glideIndex = -1;

  constructor() {
    window.addEventListener('pointerdown', () => this.sfx.unlock(), { capture: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.sfx.suspend() : this.sfx.resume()));
  }

  /**
   * A theme's hero moment (scene/heroes.ts), batch 2's own sounds: Balloon Day's pops, Boost Day's gold chime, Rocket
   * Day's ignition, Cannon Day's boom, Bell Day's bong; batch 3's dragon roar, gold blast, meteor strike and eruption; batch 4's hooves, honks, twinkle, firework, boing and fanfare. False for a theme whose sound heroes.ts plays itself.
   */
  hero(theme: string, pan = 0): boolean {
    const name: SfxName | undefined = ({ bombRain: 'heroBalloons', boostDay: 'heroGem', rocketDay: 'heroRocket', cannonDay: 'heroCannon', bellDay: 'heroBell', redDragon: 'heroDragon', goldenDay: 'heroGolden', meteorDay: 'heroMeteor', lavaDay: 'heroLava', stampede: 'heroStampede', gooseDay: 'heroGoose', starShower: 'heroStar', fireworkNight: 'heroFirework', springDay: 'heroSpring', kingsDay: 'heroCrown' } as Partial<Record<string, SfxName>>)[theme];
    if (name === undefined) return false;
    this.sfx.play(name, { pan });
    return true;
  }

  /** For presentation modules: play any sound by name. */
  play(name: SfxName, opts?: SfxOpts): void {
    this.sfx.play(name, opts);
  }

  enabled(): boolean {
    return this.sfx.isEnabled();
  }

  /** The HUD button: turns sound on or off (remembered by the engine). */
  toggle(): boolean {
    const on = !this.sfx.isEnabled();
    this.sfx.setEnabled(on);
    if (on) this.sfx.play('uiTap');
    return on;
  }

  /** A BOOST tap with no charges left: a dull thunk (the HUD rate-limits the call with its shake). */
  boostEmpty(): void {
    this.sfx.play('boostEmpty');
  }

  /** The arm sweeping: a ratchet tick each 5 degrees, pitched by the angle (0..1). */
  crank(angle01: number): void {
    const stepIndex = Math.floor(angle01 * 14);
    if (stepIndex !== this.lastCrankStep) this.sfx.play('crankTick', { pitch: -6 + angle01 * 14 });
    this.lastCrankStep = stepIndex;
  }

  /** The big dragon's wing beat (the ride's flap cycle, and once as it notices him). */
  dragonWing(pan: number, gain = 0.7): void {
    this.sfx.play('dragonWing', { pan, gain });
  }
  /** Red Dragon Day: the red dragon's flame through the ride (repeated), and the blast of flame at its fire toss. */
  dragonFlame(pan: number, gain = 0.8): void {
    this.sfx.play('dragonFlame', { pan, gain });
  }
  dragonFireToss(pan: number): void {
    this.sfx.play('dragonFire', { pan });
  }

  /** A sky bomb wakes as he comes near it: the gull squawks, the others blip. */
  skyWake(kind: SkyKind, pan: number): void {
    this.sfx.play(kind === 'gull' ? 'squawk' : 'skyWake', { pan, gain: 0.6 });
  }

  angleLock(): void {
    this.sfx.play('angleLock');
  }

  /** The hammer rises with the power bar (0..1); null stops the rise. */
  hammerPower(power: number | null): void {
    if (power === null) {
      this.hammer?.stop();
      this.hammer = null;
      return;
    }
    this.hammer ??= this.sfx.loop('hammerRise');
    this.hammer.set({ power });
  }

  launch(): void {
    this.hammerPower(null);
    this.sfx.play('hammerHit');
    setTimeout(() => this.sfx.play('launch'), 40);
  }

  verdict(word: 'PERFECT' | 'GREAT' | 'GOOD' | 'LOW'): void {
    this.sfx.play(word === 'PERFECT' ? 'verdictPerfect' : word === 'GREAT' ? 'verdictGreat' : word === 'GOOD' ? 'verdictGood' : 'verdictLow');
  }

  /**
   * The sim's events of one frame. `pan` gives a stereo place from a world
   * x; `sizeOf` the bomb size of an object; `gained` whether a blast gave a
   * charge back; `skyOf` the sky bomb kind of an object, or null; `kindOf` any object's kind (the zone specials' voices).
   */
  events(events: readonly SimEvent[], pan: (x: number) => number, sizeOf: (object: number) => number, gained: boolean, skyOf: (object: number) => SkyKind | null = () => null, kindOf: (object: number) => ObjectKind | null = () => null): void {
    for (const e of events) {
      switch (e.type) {
        case 'tap':
          this.sfx.play('flap', { pan: pan(e.x) });
          // A free boost in FRENZY: a bright chime on top, climbing with each push.
          if (e.frenzy === true) this.sfx.play('frenzyPush', { pan: pan(e.x), combo: this.frenzyPushes++ });
          break;
        case 'frenzyStart': {
          // After the x10 rung's own sound has started (transcend), with the FRENZY! word (frenzy.ts WORD_DELAY).
          this.frenzyPushes = 0;
          const throwId = this.throwId;
          setTimeout(() => {
            if (throwId === this.throwId) this.sfx.play('frenzyStart');
          }, 600);
          break;
        }
        case 'diveStart':
          this.dive?.stop();
          this.dive = this.sfx.loop('diveStart');
          break;
        case 'diveEnd':
          this.endDive(true);
          break;
        case 'blast': {
          const sky = skyOf(e.object);
          if (sky !== null) {
            // Sky bombs: the gull squawks as its bomb goes off, the mine is a big boom, the cloud zaps.
            this.endDive(false);
            if (e.slam) this.sfx.play('slam');
            if (sky === 'cloud') this.sfx.play('zap', { combo: e.combo, pan: pan(e.x) });
            else if (sky === 'puff') this.sfx.play('spring', { pan: pan(e.x) });
            else if (sky === 'geese') {
              this.sfx.play('squawk', { pan: pan(e.x) });
              setTimeout(() => this.sfx.play('flap', { pan: pan(e.x) }), 60);
            } else this.sfx.play('boom', { size: sky === 'mine' || sky === 'meteor' ? 1 : 0, combo: e.combo, pan: pan(e.x) });
            if (sky === 'gull') setTimeout(() => this.sfx.play('squawk', { pan: pan(e.x) }), 90);
            if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
            break;
          }
          // Zone special bombs (zoneSpecials.ts): their own voice over the blast.
          const zk = kindOf(e.object);
          if (zk === 'firework') this.sfx.play('fireworkPop', { pan: pan(e.x) });
          else if (zk === 'hay') this.sfx.play('hayFlump', { pan: pan(e.x) });
          else if (zk === 'bell') this.sfx.play('bellDing', { pan: pan(e.x) });
          else if (zk === 'puffer') this.sfx.play('pufferPuff', { pan: pan(e.x) });
          else if (zk === 'cog') this.sfx.play('cogClank', { pan: pan(e.x) });
          else if (zk === 'pudding') this.sfx.play('jellyBoing', { pan: pan(e.x) });
          else if (zk === 'coconut') this.sfx.play('coconutBonk', { pan: pan(e.x) });
          const opts = { size: sizeOf(e.object), combo: e.combo, pan: pan(e.x) };
          if (e.slam) {
            this.endDive(false);
            this.sfx.play('slam');
            setTimeout(() => this.sfx.play('boom', opts), 60);
          } else this.sfx.play('boom', opts);
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        }
        case 'jackpot':
          this.endDive(false);
          this.sfx.play('golden');
          this.sfx.play('boom', { size: 1, combo: e.combo, pan: pan(e.x) });
          break;
        case 'star': {
          const now = performance.now();
          if (e.ground === true) {
            // A glide trail (GLIDE_STARS): one note higher per star while the run goes on: within 1.2 s, or the next
            // stars of the same trail (a slow glide or a hop over a few), else it starts over.
            const next = e.line === this.glideLine && e.index > this.glideIndex && e.index - this.glideIndex <= 4;
            this.glideChain = now - this.lastGlideAt < 1200 || next ? this.glideChain + 1 : 0;
            this.lastGlideAt = now;
            this.glideLine = e.line;
            this.glideIndex = e.index;
            this.sfx.play('glideStar', { combo: this.glideChain, pan: pan(e.x) });
            break;
          }
          // The chime rises along a chain of stars and starts over after a pause.
          this.starChain = now - this.lastStarAt < 600 ? this.starChain + 1 : 0;
          this.lastStarAt = now;
          this.sfx.play('star', { combo: this.starChain, pan: pan(e.x) });
          break;
        }
        case 'gem':
          // A bright two-note chime, then the charge sound as it reaches the meter ("+1 BOOST"). With every charge full
          // ("BOOSTS FULL", no charge gained) two soft same-note taps instead of the rise.
          this.sfx.play('star', { combo: 9, pan: pan(e.x) });
          setTimeout(() => this.sfx.play('star', { combo: 12 }), 70);
          setTimeout(() => this.sfx.play(gained ? 'chargeGain' : 'boostFull'), gained ? 420 : 160);
          break;
        case 'starLine':
          this.sfx.play('starLine');
          setTimeout(() => this.sfx.play('chargeGain'), 150);
          break;
        case 'formStart':
          // A transformation: a sparkle chime and the form's own sound.
          this.endDive(false);
          this.sfx.play('starLine');
          this.sfx.play(e.form === 'rocket' ? 'rocketGrab' : e.form === 'bouncy' ? 'spring' : e.form === 'bird' ? 'flap' : 'slam', { pan: pan(e.x) });
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'formEnd':
          this.sfx.play('diveEnd', { pan: pan(e.x) });
          break;
        case 'spring':
          this.sfx.play('spring');
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'dragonBoard':
          // Onto the big dragon's back: the whoosh and sparkle, a wing beat, and the charge back.
          this.endDive(false);
          this.sfx.play('dragonBoard', { pan: pan(e.x) });
          setTimeout(() => this.sfx.play('dragonWing', { pan: pan(e.x) }), 260);
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 160);
          break;
        case 'dragonDash':
          this.sfx.play('dragonFire', { pan: pan(e.x) });
          break;
        case 'dragonToss':
          this.sfx.play('dragonRoar', { pan: pan(e.x) });
          setTimeout(() => this.sfx.play('starLine'), 120);
          break;
        case 'rocketStart':
          this.rocket?.stop();
          this.sfx.play('rocketGrab');
          this.rocket = this.sfx.loop('rocketRide');
          break;
        case 'cannonIn':
          // Caught in the barrel: the clamp, then the fuse fizzing.
          this.endDive(false);
          this.sfx.play('rocketGrab', { pan: pan(e.x) });
          setTimeout(() => this.sfx.play('crankTick'), 120);
          break;
        case 'cannonFire':
          if (kindOf(e.object) === 'ballista') {
            this.sfx.play('ballistaTwang', { pan: pan(e.x) });
            break;
          }
          this.sfx.play('boom', { size: 1, combo: 2, pan: pan(e.x) });
          this.sfx.play('rocketBurst');
          break;
        case 'bellRing':
          this.sfx.play('bellDing', { pitch: 3, pan: pan(e.x) });
          break;
        case 'windmill':
          this.endDive(false);
          this.sfx.play('windmillWhoosh', { pan: pan(e.x) });
          break;
        case 'piston':
          this.endDive(false);
          this.sfx.play('pistonPunch', { pan: pan(e.x) });
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'spoon':
          this.endDive(false);
          this.sfx.play('spoonFlip', { pan: pan(e.x) });
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'idol':
          this.endDive(false);
          this.sfx.play('idolGust', { pan: pan(e.x) });
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'jelly':
          // A plum pudding's jelly bounce: a wobbly boing, a little higher each time.
          this.sfx.play('jellyBoing', { pitch: (2 - e.left) * 5, pan: pan(e.x) });
          break;
        case 'towerRing':
          this.endDive(false);
          this.sfx.play('bellDong', { pan: pan(e.x) });
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'padBounce':
          this.sfx.play('spring', { pan: pan(e.x) });
          if (gained) setTimeout(() => this.sfx.play('chargeGain'), 120);
          break;
        case 'clusterPop':
          // Each bomblet a small pop that climbs with the combo.
          this.sfx.play('boom', { size: 0, combo: e.combo, pan: pan(e.x) });
          break;
        case 'rocketEnd':
          this.rocket?.stop();
          this.rocket = null;
          if (e.burst) this.sfx.play('rocketBurst');
          break;
        case 'feverStart':
          this.sfx.play('feverStart');
          this.feverOn = true;
          setTimeout(() => {
            // Only if fever is still on: a quick landing or a new throw may have ended it.
            if (!this.feverOn) return;
            this.fever?.stop();
            this.fever = this.sfx.loop('feverLoop');
          }, 700);
          break;
        case 'feverEnd':
          this.feverOn = false;
          this.fever?.stop();
          this.fever = null;
          this.sfx.play('feverEnd');
          break;
        case 'mirror':
          // A mirror crystal: a bright glass chime as he bounces off it.
          this.sfx.play('mirrorChime', { pan: pan(e.x) });
          break;
        case 'vent':
          // A lava vent's column: the roar of fire as it throws him.
          this.sfx.play('ventBlow', { pan: pan(e.x) });
          break;
        case 'lava':
          // A lava lake: the FSSSH and his yelp; the dive (if any) ended on the touch.
          this.endDive(false);
          this.sfx.play('lava', { pan: pan(e.x) });
          break;
        case 'creatureGrab':
          // A zone creature catches him (creatures.ts): the frog's tongue, or a padded catch.
          this.endDive(false);
          this.sfx.play(e.kind === 'frog' ? 'frogShlurp' : 'creatureCatch', { pan: pan(e.x) });
          break;
        case 'creatureRide':
          // A creature carries him (creatureRides.ts): its own voice as he mounts, the shared ride sting, and its lead note.
          this.endDive(false);
          this.sfx.play(CREATURE_SOUND[e.kind], { pan: pan(e.x) });
          this.sfx.play('rideSting', { gain: 0.8 });
          this.sfx.play('rideLead', { pitch: RIDE_LEAD[e.kind] ?? 0, gain: 0.8 });
          break;
        case 'creature':
          // A zone creature launches him: its own voice.
          this.endDive(false);
          this.sfx.play(CREATURE_SOUND[e.kind], { pan: pan(e.x) });
          break;
        case 'groundHit':
          this.endDive(false);
          this.sfx.play('bounce', { speed: 0.7 });
          break;
        case 'rest':
          this.feverOn = false;
          this.fever?.stop();
          this.fever = null;
          this.endDive(false);
          this.slideSpeed(null);
          this.sfx.play('stop');
          break;
        default:
          break;
      }
    }
  }

  /** Each frame in flight: the dive's whistle follows the fall speed (0..1). */
  diveSpeed(speed: number): void {
    this.dive?.set({ speed });
  }

  /** Each frame on a rocket: the engine's roar rises with the ride's progress (0..1). */
  rideProgress(progress: number): void {
    this.rocket?.set({ speed: progress });
  }

  private endDive(audible: boolean): void {
    if (this.dive === null) return;
    this.dive.stop();
    this.dive = null;
    if (audible) this.sfx.play('diveEnd');
  }

  /** The final slide's scrape (speed 0..1); null stops it. */
  slideSpeed(speed: number | null): void {
    if (speed === null) {
      this.slide?.stop();
      this.slide = null;
      return;
    }
    this.slide ??= this.sfx.loop('slideLoop');
    this.slide.set({ speed });
  }

  /** The held breath as the gap to the next bomb closes: ticks come faster as it shrinks (gap in metres). */
  gap(gapM: number, nowMs: number): void {
    if (gapM > 15) return;
    const closeness = 1 - gapM / 15;
    const every = 400 - 280 * closeness;
    if (nowMs - this.lastGapTick < every) return;
    this.lastGapTick = nowMs;
    this.sfx.play('gapTick', { speed: closeness });
    // Under 6 m a heartbeat joins the ticks, faster as the gap closes.
    if (gapM < 6 && nowMs - this.lastBeat > 760 - 380 * (1 - gapM / 6)) {
      this.lastBeat = nowMs;
      this.sfx.play('heartbeat');
    }
  }
  private lastBeat = -1e9;

  almost(): void {
    this.sfx.play('almost');
  }

  /** The ending's tension (finale.ts), 0..1: the world sounds go muffled; 0 opens them again. */
  tension(k: number): void {
    this.sfx.setMuffle(k);
  }

  /** The ending's heartbeat (finale.ts): the caller sets its rate; gain 0..1. */
  finaleBeat(gain: number): void {
    this.sfx.play('heartbeat', { gain });
  }

  /** The ending's clock tick toward a bomb ahead (finale.ts); closeness 0..1 raises its pitch. */
  finaleTick(closeness: number): void {
    this.sfx.play('gapTick', { speed: closeness, gain: 0.8 });
  }

  /** CLUTCH!: he reached a bomb at the last moment (the boom plays from the sim event). */
  clutch(): void {
    this.sfx.play('clutch');
  }

  /** The bomb he stopped just short of breathes out in relief. */
  bombSigh(): void {
    this.sfx.play('bombSigh');
  }

  flagKnock(pan: number): void {
    this.sfx.play('flagKnock', { pan });
  }

  hundred(): void {
    this.sfx.play('hundred');
  }

  zoneEnter(zone: number): void {
    this.sfx.play('zoneEnter', { pitch: [0, 2, 4, 5, 7, 9, 11, 12, 14][zone] ?? 0 });
  }

  /** The stop callout stamps in over the knight (after the sim's own stop thud). */
  stamp(): void {
    setTimeout(() => this.sfx.play('stamp'), 90);
  }

  /** The throw's ticket appears. */
  ticketIn(): void {
    this.sfx.play('ticketIn');
  }

  newBest(): void {
    this.sfx.play('newBest');
  }

  /** Over the rim of the world: the Beyond starts (celebrate.ts edgeFinale). */
  beyond(): void {
    this.sfx.play('beyond');
  }

  lastThrow(): void {
    this.sfx.play('lastThrow');
  }

  /** A BOOST arms him (armed.ts: the gold trail starts): a faint glint after the flap. */
  armed(): void {
    this.sfx.play('armGlint');
  }

  /** FULL POWER!: an armed set piece kicks at full (armed.ts), over the set piece's own sound. */
  fullPower(): void {
    this.sfx.play('fullPower');
  }

  /** "BOOST first: next hit full power!" (armed.ts, first throws): a soft tip. */
  kickHint(): void {
    this.sfx.play('kickHint');
  }

  /** The ending's TAP! (finale.ts): the BOOST button lights with charges left. */
  tapCall(): void {
    this.sfx.play('tapCall');
  }

  /** "You lead!" on the end card (result.ts), just after the card's whoosh. */
  rivalLead(): void {
    this.sfx.play('rivalLead');
  }

  /** The commander's speech bubble at the aim (quip.ts). */
  quip(): void {
    this.sfx.play('mumble', { gain: 0.8 });
  }

  uiTap(): void {
    this.sfx.play('uiTap');
  }

  /** A new throw: every loop stops. */
  reset(): void {
    this.rocket?.stop();
    this.rocket = null;
    this.feverOn = false;
    this.fever?.stop();
    this.fever = null;
    this.hammerPower(null);
    this.endDive(false);
    this.slideSpeed(null);
    this.tension(0);
    this.lastCrankStep = -1;
    this.throwId++;
  }
}
