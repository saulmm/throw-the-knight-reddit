# Sound

All sound comes from `src/client/audio/sfx.ts`. The module makes each sound in code with the Web Audio API. It uses no audio files and no dependencies. The style is handheld chiptune: 25% pulse, square, triangle, saw and noise voices, short envelopes, pitch sweeps and short arpeggios.

To hear the sounds, run `npm run dev:local` and open `/sfx.html`. The page has a button for each sound, sliders for its options, and three scripted scenes.

## Rules for the game scene

- Sound is off by default. The player turns it on with a HUD button. The module stores the choice in `localStorage` under `moe:sound`.
- Every call is safe at any time. Before `unlock()`, and while sound is off, each call does nothing.
- Call `unlock()` from a user gesture (`pointerdown`, `click`). iOS and Chrome keep the AudioContext suspended until a gesture.
- Make one `Sfx` for the whole page. Do not make one per scene.
- On iPhone, the ringer switch mutes Web Audio. This is a platform limit.

## Setup: unlock on the first tap, HUD toggle, tab visibility

```ts
import { createSfx } from './audio/sfx';

export const sfx = createSfx();

// Unlock on the first tap anywhere. unlock() does nothing more after the first call
// unless the context was suspended again (iOS can suspend it after a call or a lock).
window.addEventListener('pointerdown', () => sfx.unlock(), { capture: true });

// HUD toggle. The click is a gesture, so setEnabled(true) also unlocks.
function onSoundButton(button: HTMLButtonElement): void {
  const on = !sfx.isEnabled();
  sfx.setEnabled(on);
  if (on) sfx.play('uiTap');
  button.setAttribute('aria-pressed', String(on));
}

// Stop the audio clock while the tab is hidden.
document.addEventListener('visibilitychange', () => (document.hidden ? sfx.suspend() : sfx.resume()));
```

`setVolume(0..1)` sets the output level. The default is 0.8.

## API

- `play(name, opts?)` plays a one-shot.
- `loop(name, opts?)` starts a continuous sound and returns a handle. Call `handle.set(opts)` each frame or on change. Call `handle.stop()` at the end. The stop has a short fade, so it does not click.
- A loop handle from a disabled or locked engine is a no-op. A loop does not start later by itself if the player turns sound on during it.
- `play()` on a loop name plays a 0.9 s preview, in which `speed` and `power` sweep from 0 to 1.

Options. The engine clamps every value to its range, so out-of-range or `NaN` values are safe.

| Option | Range | Default | Meaning |
|---|---|---|---|
| `pitch` | -24..24 | 0 | Semitones |
| `gain` | 0..1.5 | 1 | Voice level; 1 is the designed level |
| `pan` | -1..1 | 0 | Stereo position, for example from the screen x |
| `size` | 0..2 | 0 | Bomb size: 0 small, 1 big, 2 giant |
| `combo` | 0..64, integer | 0 | Combo or chain count |
| `speed` | 0..1 | 0.5 | Speed or closeness |
| `power` | 0..1 | 0 | Hammer power (`hammerRise` only) |

## Trigger table

| Sound | Event | Opts |
|---|---|---|
| `crankTick` | Each step of the crank during the angle sweep (about every 5 degrees) | `pitch`: map the angle to -6..+8 |
| `angleLock` | Tap that locks the angle | none |
| `hammerRise` (loop) | Start when the power phase starts; stop on the hit or on a cancel | `set({ power })` each frame, power 0..1 |
| `hammerHit` | The hammer strikes the catapult | none |
| `launch` | The flier leaves the bucket (same frame as the hit, or 50 ms after) | none |
| `verdictPerfect` / `verdictGreat` / `verdictGood` / `verdictLow` | The verdict word appears | none |
| `flap` | Each push (flap), also a free one in FRENZY: chirp, soft kick, and air puff for the burst | `pan` optional |
| `diveStart` (loop) | Hold to dive starts | `set({ speed })` each frame, speed = downward speed / max, 0..1 |
| `diveEnd` | Dive released while in the air | none; stop the `diveStart` loop in the same frame |
| `heartbeat` | The ending's tension (`src/client/scene/finale.ts`): from about 2 s before every stop, every 780 ms down to 380 ms. Without the tension, the almost-moment: under 6 m to a bomb on a creeping slide, faster as the gap closes | `gain`: 0.95 with a bomb or lava ahead, 0.6 on a plain stop |
| `phew` | A creeping slide just reaches the bomb it was creeping toward (not when `clutch` plays) | none |
| `clutch` | CLUTCH!: he touches a bomb while still creeping at the end of the tension (under 4.5 m/s); plays with the `boom` | none |
| `bombSigh` | The bomb he stopped just short of breathes out in relief, 0.2 s after the stop (after `almost`) | none |
| (muffle) | During the ending's tension every other sound goes through a lowpass (18 kHz down to 1.2 kHz) and drops to 0.6 of its level; `heartbeat`, `gapTick`, `clutch`, `bombSigh`, `almost` and `phew` stay clear (`Sfx.setMuffle`) | tension 0..1 |
| `lava` | A lava lake burns the knight and throws him high (sim `lava` event): a sharp FSSSH with his yelp in it | `pan` |
| `creatureNotice` | A zone creature notices the knight coming (scene, about 28 m ahead): a tiny "!" blip | `pan` |
| `creatureLeap` | An early creature (sim EARLY: band A, from EARLY_SINCE) leaps up to catch him as he passes over it (scene, at the touch): a springy "hup" | none |
| `creatureCatch` | A catcher (the bear, the yeti) grabs him (sim `creatureGrab`): a padded whump | `pan` |
| `goatBonk` | The Camp goat tosses him (sim `creature`, goat): a hollow BONK and a bleat | `pan` |
| `cowMoo` | The Fields cow bucks him (sim `creature`, cow): a hoof thump and a long MOOO | `pan` |
| `roosterBoing` | He bounces off the Village rooster's belly (sim `creature`, rooster): a springy BOING and a cluck | `pan` |
| `bearWhack` | The Old Wood bear swats him on (sim `creature`, bear): a WHACK and a happy grumble | `pan` |
| `frogShlurp` | The Fen frog's tongue grabs him (sim `creatureGrab`, frog): a wet SHLURP | `pan` |
| `frogFling` | The frog flings him (sim `creature`, frog): a pop and RIB-BIT | `pan` |
| `ponyNeigh` | The Moor pony back-kicks him on (sim `creature`, pony): two clops and a whinny | `pan` |
| `whaleSpout` | The Storm Coast whale spouts him up (sim `creature`, whale): a rising FWOOSH, a hum, falling drops | `pan` |
| `wormPop` | The Dune Sea sand worm bursts up under him (sim `creature`, worm): a sandy hiss, a pop, a TA-DA | `pan` |
| `puffPoof` | The Mushroom Grove puffball poofs him up (sim `creature`, puffball): a soft wide POOF and a whoomp | `pan` |
| `yetiBowl` | The Frost Ridge yeti bowls him on in a snowball (sim `creature`, yeti; the catch plays `creatureCatch`): a snow crunch, a whoosh, a HOO-HOO | `pan` |
| `golemPunt` | The Edge golem punts him (sim `creature`, golem): a stone THUD, a crystal chime, a rumble | `pan` |
| `salamanderBurp` | The Ember salamander burps him on (sim `creature`, salamander): a rubbery croak, a fireball WHOOMPH, a chirp | `pan` |
| `ventBlow` | A lava vent's column throws him (sim `vent`): a rushing roar of fire, a rumble, a rising whistle | `pan` |
| `moleSneeze` | The Crystal Canyon's gem mole sneezes him on (sim `creature`, mole): two squeaky in-breaths, the ACHOO, a tinkle of crystal dust | `pan` |
| `catSwat` | The Giant's Banquet's cat bats him on (sim `creature`, cat): a rising MRROW and a paw swat | `pan` |
| `monkeyHoot` | The Vine Temple's monkey swings him on (sim `creature`, monkey): OOH-OOH-AH | `pan` |
| `mirrorChime` | A mirror crystal bounces him on (sim `mirror`): a bright glass ping arpeggio, a ringing tone, an airy whoosh | `pan` |
| `turtleFlip` | The Sunken Reef's sea turtle flips him on (sim `creature`, turtle): a watery bloop, a splashy swish, a rising bubble trill | `pan` |
| `beetleSproing` | The Clockwork Forge's wind-up beetle springs him on (sim `creature`, beetle): three ratchet clicks, a coiled spring boing, a tin clank | `pan` |
| `pufferPuff` | The pufferfish bomb blasts (sim `blast` on a `puffer`), over the boom: a rubbery inflating squeak and a wet pop | `pan` |
| `cogClank` | The cog bomb blasts (sim `blast` on a `cog`), over the boom: a heavy metal clank and a ratchet spin | `pan` |
| `pistonPunch` | The steam piston punches him on (sim `piston`): a steam hiss, the ram's punch, a brass clang | `pan` |
| `heroBalloons` | Balloon Day: the knight pops the BALLOON BUNCH (sim `hero`; trigger `SceneSound.hero`): three bright pops 90 ms apart, then a rising C6-E6-G6-C7 arpeggio | `pan` |
| `heroGem` | Boost Day: he grabs the GOLDEN GEM (sim `hero`): a shimmering gold pulse arpeggio over a triangle, and a rising bright ring | `pan` |
| `heroRocket` | Rocket Day: the BIG ROCKET fires him on (sim `hero`): an ignition roar, a rising sawtooth engine, a whistle | `pan` |
| `heroCannon` | Cannon Day: the TOWER CANNON fires him (sim `hero`): a deep boom, a crack, a smoky rumble | `pan` |
| `heroBell` | Bell Day: he rings the BELL TOWER (sim `hero`): one big bong of bell partials that rings out over a second | `pan` |
| `heroDragon` | Red Dragon Day: he lands on a RED DRAGON (sim `hero`, with the ride's own boarding sounds): a growling roar, a breath of fire, a bright fanfare | `pan` |
| `heroGolden` | Golden Day: he hits a GOLDEN BOMB (sim `hero`): a heavy gold blast and a shower of coin pings | `pan` |
| `heroMeteor` | Meteor Day: he smashes a METEOR (sim `hero`): a falling whistle, a deep impact and a rocky crunch | `pan` |
| `heroLava` | Lava Day: he hits the LAVA GEYSER (sim `hero`): a bubbling gloop, then an eruption roar over a rumble | `pan` |
| `heroStampede` | Stampede Day: the STAMPEDE flings him on (sim `hero`): a thunder of hooves over a dusty rumble, and a bleat | `pan` |
| `heroGoose` | Goose Day: a V of geese flies him on (sim `hero`): two nasal honks and a rush of wings | `pan` |
| `heroStar` | Star Shower: he catches a SHOOTING STAR (sim `hero`): a twinkling rising arpeggio over a sweep and a shimmer | `pan` |
| `heroFirework` | Firework Night: he lights the FIREWORK CRATE (sim `hero`): a launch whistle, a deep boom and a long crackle | `pan` |
| `heroSpring` | Spring Day: the GIANT SPRING launches him (sim `hero`): a big rising boing with a metal tick | `pan` |
| `heroCrown` | King's Day: he grabs the ROYAL CROWN (sim `hero`): a short brass fanfare and coin pings | `pan` |
| `cloudPoof` | The knight punches through the cloud deck (about 76 m, up or down) | none |
| `slam` | A dive hits a bomb: play `slam`, then `boom` 40 to 80 ms later | none |
| `boom` | Every blast | `size` (0, 1, 2 for small, big, giant), `combo` (the combo count after this blast; 0 for no tag), `pan` |
| `rocketRide` (loop) | Red rocket ride starts; stop when the ride ends | `set({ speed })`, the ride progress 0..1 |
| `comboBreak` | A combo of 3 to 9 breaks: a sad slide whistle | none |
| `rocketGrab` | Knight clamps onto a red rocket (rocketStart) | none |
| `rocketCough` | Red rocket sputters, 0.4 s before its burst | none |
| `rocketBurst` | Red rocket ride ends | none |
| `spring` | Blue spring bomb launches the knight | none |
| `golden` | Golden jackpot bomb | none; play it with `boom` |
| `star` | Each star collected | `combo`: index of this star in the current chain (0, 1, 2...); reset to 0 after about 0.6 s with no star |
| `glideStar` | Each glide trail star collected (a star event with `ground`) | `combo`: index of this star in the run, one major-scale step higher per star; the run goes on while the stars come within 1.2 s or are the next ones of the same trail (a hop skips up to three), else it resets to 0; `pan` |
| `starLine` | A full star line is complete | none |
| `chargeGain` | A flap charge is gained (from a blast or a star line) | none |
| `star` x2 + `chargeGain` / `boostFull` | A gem is taken (sim `gem`): two chimes (combo 9, then 12 at 70 ms), then `chargeGain` at 420 ms ("+1 BOOST"); with no charge gained ("BOOST FULL") `boostFull` at 160 ms instead: two soft taps on one note | `pan` on the first chime |
| `armGlint` | A BOOST arms him and the gold trail starts (`armed.ts`, a sim `tap` while unarmed; not in FRENZY or the demo): a faint high glint after the flap, 160 ms | none |
| `fullPower` | FULL POWER!: an armed set piece kicks at full (`armed.ts`, with the word), over the set piece's own sound: a soft punch, an octave slide up, a held G major chord and a gold sparkle, 440 ms. An unarmed kick has none | none |
| `kickHint` | "BOOST first: next hit full power!" shows (`armed.ts`, an unarmed set piece on the first throws, at most twice a session): a soft two-note tip, 250 ms | none |
| `tapCall` | The ending's TAP! (`finale.ts`): each time the BOOST button lights up with charges left, with its ring pulse. It skips the muffle (DRY), 200 ms | none |
| `zap` | The knight hits a storm cloud (sky bomb) | `combo`, `pan` |
| `squawk` | A gull's bomb blasts (90 ms after the boom), or a gull wakes as he nears | `pan` |
| `skyWake` | A sky mine or a storm cloud wakes as he nears | `pan` |
| `starLine` + form sound | He takes a transformation bubble: `slam` (cannonball), `spring` (rubber ball), `flap` (bird), `rocketGrab` (rocket knight) | `pan` |
| `diveEnd` | The transformation wears off | `pan` |
| `dragonWing` | The big dragon's wing beat: once as it notices him, then on each downstroke of the ride (quieter) | `pan`, `gain` |
| `dragonBoard` | He lands on the dragon's back (the ride starts); `dragonWing` 260 ms later, `chargeGain` at 160 ms | `pan` |
| `dragonFire` | BOOST on the dragon: its one fire-breath dash | `pan` |
| `dragonRoar` | The dragon tosses him on with a happy roar; `starLine` 120 ms later; on Red Dragon Day also `dragonFire` (the fire toss, `src/client/scene/dragonRide.ts`) | `pan` |
| `dragonFlame` | Red Dragon Day: the red dragon breathes fire all through the ride, one every 300 ms (`src/client/scene/dragonRide.ts`) | `pan`, `gain` |
| `comboWord` | The combo word shows, at every step from x3 to x9 (pitch climbs a major step per step; x5 and x8 add a sparkle run). From x10 the rung's own sound plays instead | `combo`: the combo count |
| `beyond` | He goes over the rim of the world into the Beyond (2800 m, once a day, with the BEYOND! banner): a soft falling wind, a D lydian climb D5 to D6, a held D6/A6 fifth over a low D3, and a high B6 ping that echoes three times, 1.5 s (`src/client/scene/celebrate.ts` edgeFinale) | none |
| `transcend` | The combo reaches x10 (UNREAL): a choir swell under a rising arpeggio, 1.0 s (`src/client/scene/mythic.ts`) | none |
| `mythic` | The combo reaches x11 (MYTHIC): a fuller choir a step higher, the arpeggio, two bell strikes, 1.15 s | none |
| `legend` | The combo reaches x12 (LEGEND): a full fanfare with a chord, bass, and a sparkle run, 1.4 s | none |
| `legendEcho` | Each blast past x12 while the combo lasts: a short sparkle run and a bell, 0.4 s | none |
| `aww` | A combo of x10 or more breaks: a sighing crowd "aww", 0.75 s. It replaces `comboBreak` for these combos | none |
| `frenzyStart` | FRENZY starts (sim `frenzyStart`, combo x10: free boosts): a rising shimmer, a pentatonic run up two octaves into a held high chord, 0.9 s. It sits above the x10 choir (`transcend`) | none |
| `frenzyPush` | Each free boost in FRENZY (sim `tap` with `frenzy`): a quick bright chime on top of `flap`, 140 ms; the note climbs A major pentatonic with each push | `combo`: the push index since FRENZY started, `pan` |
| `feverStart` | Combo reaches fever (5) | none |
| `feverLoop` (loop) | Start about 0.7 s after `feverStart`; stop at fever end | `set({ speed })` optional, opens the filter |
| `feverEnd` | Fever ends (ground contact) | none |
| `bounce` | Each ground bounce | `speed`: impact speed / max, 0..1 |
| `skip` | A shallow stone-like skip | `speed`: 0..1 |
| `slideLoop` (loop) | The final slide starts; stop on stop | `set({ speed })` each frame, ground speed / max, 0..1 |
| `gapTick` | During the slide toward the next bomb, when the gap is under about 15 m. During the ending's tension with a bomb ahead: every 360 ms down to 140 ms, between the heartbeats | `speed`: closeness 0..1; call every 400 ms far away, down to every 120 ms near |
| `almost` | The knight stops just short of a bomb (gap under about 3 m) | none |
| `stop` | The knight comes to rest | none |
| `stamp` | The stop callout stamps in, 90 ms after `stop` (not when `almost` plays) | none |
| `ticketIn` | The throw's ticket appears after the callout | none |
| `rivalLead` | The end card's rival row says "You lead!" (`result.ts`): 0.28 s after the card's `ticketIn`, a small sparkle run, 500 ms. The "u/X is N m ahead" row stays silent | none |
| `flagKnock` | The knight passes or hits a flag, a post or the day's best flag | `pan` optional |
| `hundred` | Each 100 m passed | none |
| `zoneEnter` | The knight passes a zone gate | `pitch`: for example `[0, 2, 4, 5, 7, 9, 11, 12][zone - 1]` |
| `rideSting` | A creature ride starts (every ride) | none |
| `rideLead` | Right after `rideSting`: the creature's own held note | `pitch`: per creature (sounds.ts RIDE_LEAD) |
| `fireworkPop` | A firework bomb blasts (Siege Camp) | none |
| `hayFlump` | A hay bale bomb blasts (Mill Fields) | none |
| `bellDing` | A bell bomb blasts, and its second ring (`pitch` 3) | `pitch` |
| `bellDong` | The bell tower rings (Village) | none |
| `ballistaTwang` | The ballista fires (Siege Camp) | none |
| `windmillWhoosh` | The windmill's sails fling him (Mill Fields) | none |
| `jellyBoing` | A plum pudding blasts, and each jelly bounce after it (sim `jelly`, higher each time) (Giant's Banquet) | `pitch`, `pan` |
| `coconutBonk` | A coconut bomb blasts (Vine Temple) | `pan` |
| `spoonFlip` | The giant spoon flips him (Giant's Banquet) | `pan` |
| `idolGust` | The golden idol's gust pushes him (Vine Temple) | `pan` |
| `newBest` | The distance beats the personal best | none |
| `resultIn` | The result card slides in | none |
| `countTick` | Each digit step of a count-up | `pitch`: rise slowly, for example `i / 4` |
| `missionDone` | A daily mission completes | none |
| `crown` | Rank stamp or a record across days | none |
| `uiTap` | Taps on HUD and menu buttons | none |
| `boostEmpty` | A BOOST tap with no charges left, with the button's small shake and the empty sockets' blink (at most once per 450 ms) | none |
| `lastThrow` | The third scored throw starts | none |

The engine already limits these cases:
- Retrigger: each sound has a minimum interval (default 30 ms; `crankTick` 25 ms, `countTick` 20 ms, `gapTick` and `uiTap` 50 ms, `boostEmpty` 250 ms, `armGlint` and `boostFull` 150 ms, `tapCall` 300 ms, `fullPower` 400 ms, `kickHint` and `rivalLead` 500 ms, verdicts 300 ms, `newBest`, `crown`, `transcend`, `beyond`, `mythic`, `legend`, and `aww` 500 ms). A call inside the interval is dropped.
- Voices: 20 one-shots at most. A new one-shot steals the oldest with a 10 ms fade. Loops do not count and are never stolen.

## Signal path

Voice gain, then pan, then bus (drive 0.6), then highpass 60 Hz, then lowpass 7.5 kHz, then compressor (threshold -8 dB, ratio 16, attack 2 ms, release 120 ms), then soft clipper, then volume, then output.

- The highpass keeps energy off phone speakers below 60 Hz. The lowpass keeps the square-wave harmonics soft.
- The browser compressor adds automatic makeup gain (about 1.55x here). A quiet sound leaves at about 0.93x of its designed level. Only `boom` and `slam` reach the threshold.
- The clipper is linear up to 0.6, then has a tanh knee. Its output never goes above 0.89. Many booms together cannot clip.
- Noise comes from one shared 1 s buffer, generated from a fixed LCG. Each noise voice reads it from a random offset.
- No `AudioWorklet`. The module falls back to `webkitAudioContext`. On iOS it starts a silent one-sample buffer inside the unlock gesture.

## Measurements

Command: `npx tsx scripts/sfx-measure.ts` with `npm run dev:local -- --port 5181` running. The script renders each sound with `OfflineAudioContext` (44.1 kHz, stereo) in headless Chromium, with volume 1 and default opts unless the row says otherwise. Each sound starts at 0.5 s, so the compressor is at rest.

- Peak: the highest sample after the limiter. The pass limit is 0.98.
- Peak, no limiter: the same render without the drive, compressor and clipper, at the designed voice levels.
- Length: time from the start to the last sample above -60 dBFS. The designed length in the code comment is often a little longer, because the exponential tails go below -60 dBFS early.
- Energy below 60 Hz and above 5 kHz: share of the total energy, through 2nd-order filters. The 60 Hz filter is gentle, so the low share also counts some energy at 60 to 100 Hz.
- Loops show a 0.9 s preview with a sweep of `speed` and `power` from 0 to 1.

| Sound | Peak | Peak, no limiter | Length (s) | Energy < 60 Hz | Energy > 5 kHz |
|---|---|---|---|---|---|
| crankTick | 0.171 | 0.185 | 0.032 | 0.0% | 7.2% |
| angleLock | 0.428 | 0.461 | 0.167 | 0.7% | 0.5% |
| hammerHit | 0.612 | 0.661 | 0.095 | 0.2% | 0.1% |
| launch | 0.173 | 0.187 | 0.259 | 0.0% | 9.9% |
| verdictPerfect | 0.352 | 0.380 | 0.443 | 0.0% | 1.8% |
| verdictGreat | 0.274 | 0.296 | 0.333 | 0.2% | 1.4% |
| verdictGood | 0.220 | 0.238 | 0.165 | 0.0% | 0.4% |
| verdictLow | 0.204 | 0.220 | 0.413 | 0.2% | 0.0% |
| flap | 0.151 | 0.163 | 0.057 | 0.0% | 4.8% |
| diveEnd | 0.121 | 0.131 | 0.051 | 0.0% | 4.4% |
| slam | 0.730 | 0.885 | 0.230 | 2.5% | 0.0% |
| boom | 0.750 | 0.964 | 0.402 | 3.0% | 2.0% |
| rocketBurst | 0.552 | 0.596 | 0.221 | 1.7% | 2.8% |
| spring | 0.413 | 0.445 | 0.304 | 0.5% | 0.0% |
| golden | 0.217 | 0.234 | 0.816 | 0.0% | 2.7% |
| star | 0.219 | 0.236 | 0.169 | 0.0% | 0.2% |
| starLine | 0.176 | 0.190 | 0.462 | 0.0% | 1.7% |
| chargeGain | 0.165 | 0.178 | 0.108 | 0.0% | 0.3% |
| comboWord | 0.265 | 0.285 | 0.213 | 0.0% | 1.8% |
| feverStart | 0.314 | 0.338 | 0.733 | 0.2% | 1.3% |
| feverEnd | 0.148 | 0.160 | 0.291 | 0.0% | 0.2% |
| bounce | 0.289 | 0.312 | 0.108 | 1.4% | 0.0% |
| skip | 0.166 | 0.179 | 0.051 | 0.0% | 0.1% |
| gapTick | 0.193 | 0.209 | 0.033 | 0.0% | 1.0% |
| almost | 0.205 | 0.221 | 0.593 | 0.1% | 0.0% |
| stop | 0.521 | 0.563 | 0.282 | 2.7% | 0.0% |
| flagKnock | 0.424 | 0.457 | 0.056 | 0.0% | 0.1% |
| hundred | 0.171 | 0.185 | 0.098 | 0.0% | 2.4% |
| zoneEnter | 0.218 | 0.236 | 0.433 | 0.0% | 0.8% |
| newBest | 0.406 | 0.439 | 1.213 | 1.0% | 0.9% |
| transcend | 0.341 | 0.368 | 0.967 | 1.9% | 0.9% |
| beyond | 0.321 | 0.346 | 1.455 | 1.5% | 0.5% |
| mythic | 0.355 | 0.383 | 1.112 | 1.3% | 0.4% |
| legend | 0.438 | 0.473 | 1.353 | 1.2% | 0.8% |
| legendEcho | 0.141 | 0.152 | 0.413 | 0.0% | 1.2% |
| aww | 0.175 | 0.188 | 0.762 | 0.1% | 0.0% |
| resultIn | 0.085 | 0.092 | 0.183 | 0.1% | 2.7% |
| countTick | 0.071 | 0.077 | 0.031 | 0.0% | 11.3% |
| missionDone | 0.207 | 0.223 | 0.380 | 0.0% | 1.0% |
| crown | 0.347 | 0.375 | 0.983 | 0.2% | 1.3% |
| uiTap | 0.132 | 0.143 | 0.028 | 0.0% | 0.5% |
| lastThrow | 0.215 | 0.232 | 0.293 | 0.0% | 1.4% |
| frenzyStart | 0.234 | 0.252 | 0.882 | 0.0% | 7.0% |
| frenzyPush | 0.232 | 0.250 | 0.120 | 0.0% | 0.3% |
| armGlint | 0.061 | 0.066 | 0.135 | 0.0% | 10.1% |
| fullPower | 0.246 | 0.266 | 0.422 | 1.0% | 0.9% |
| kickHint | 0.123 | 0.132 | 0.209 | 0.0% | 0.2% |
| boostFull | 0.115 | 0.124 | 0.139 | 0.0% | 0.3% |
| tapCall | 0.158 | 0.171 | 0.179 | 0.0% | 0.8% |
| rivalLead | 0.129 | 0.139 | 0.513 | 0.0% | 2.6% |
| mumble | 0.142 | 0.153 | 0.313 | 0.1% | 0.1% |
| hammerRise (preview) | 0.278 | 0.300 | 1.025 | 0.9% | 0.9% |
| diveStart (preview) | 0.221 | 0.239 | 1.020 | 0.0% | 3.4% |
| rocketRide (preview) | 0.314 | 0.338 | 0.993 | 4.1% | 0.4% |
| feverLoop (preview) | 0.193 | 0.208 | 1.004 | 3.3% | 0.0% |
| slideLoop (preview) | 0.087 | 0.094 | 0.997 | 0.0% | 8.1% |
| boom size 0 | 0.750 | 0.964 | 0.402 | 3.0% | 2.0% |
| boom size 2 | 0.715 | 0.838 | 0.669 | 6.8% | 0.8% |
| boom size 2 combo 15 | 0.715 | 0.838 | 0.669 | 5.3% | 2.0% |
| star combo 10 | 0.208 | 0.224 | 0.166 | 0.0% | 7.2% |
| bounce speed 1 | 0.434 | 0.469 | 0.143 | 1.3% | 0.0% |
| 10 booms at once (size 2, combo 3) | 0.856 | 6.845 | 0.728 | 5.4% | 0.7% |
| 10 booms at once (sizes 0..1.8, combos 1..10, gain 1.5) | 0.885 | 10.141 | 0.655 | 2.0% | 1.8% |

Results:
- No sound is silent. The quietest is `countTick` at 0.071.
- No render clips. The highest peak is 0.885, from ten booms at gain 1.5. Without the limiter, the same render peaks at 10.1.
- Booms last 0.40 s (size 0) to 0.67 s (size 2), inside the 400 to 900 ms target. `newBest` lasts 1.21 s; `legend`, the longest, 1.35 s.
- The sounds with the most energy above 5 kHz (`countTick`, `launch`, `slideLoop`, `star` at combo 10, `crankTick`) are all quiet, with peaks of 0.21 or less.

Not verified: the sound on real phone speakers, in Safari, and in Firefox (the compressor makeup gain can differ by browser); how loud the sounds feel (only peaks are measured, not loudness); whether the sounds are pleasant.

## Fun noises

The fun noises (user, 2026-11-16: "more fun noises") are in `src/client/audio/funSfx.ts`. They join the bank in `sfx.ts`, so they use the same voices, throttle, ducking and limiter. The triggers are in `src/client/scene/funSounds.ts`, which listens on the scene bus. The flight code has no calls into it. Each sound has two rate limits: the engine gap below, and the rule in the table.

| Sound | Event | Rule | Engine gap |
|---|---|---|---|
| `boing` | Each ground contact faster than 9 m/s (`landed` on the bus); it plays with `bounce` | `speed` = (impact - 9) / 61, 0..1, raises the pitch (120 to 260 Hz base) and the length; `gain` 0.55..1 | 120 ms |
| `oof` | A hard landing: faster than 38 m/s and steeper than 35 degrees, 70 ms after the contact | at most one each 1.8 s; random pitch -1..+1 | 600 ms |
| `wheee` | A launch in the gold power zone (260 ms after the hit); the dragon's toss and the cannon (pitch +2) | at most one each 4 s | 1.5 s |
| `hup` | A boost (sim `tap`) | at most one each 0.7 s, so a FRENZY of free pushes does not chatter; gain 0.8 | 300 ms |
| `fuse` | He comes within 7 m of a live bomb (pot, keg, giant keg, jackpot, cluster, mine) | once per bomb per throw, at most one each 0.3 s; `pan` from the bomb; gain 0.7 | 250 ms |
| `chirp` | A launch flock scatters as he passes (`flockHooks.scatter` in `skyBands.ts`): three chirps, 0, 90 and 210 ms | at most one flock each 1.2 s | 150 ms |
| `ooh` | A near miss (sim `nearMiss`), 120 ms after the whoosh | at most one each 4 s; gain 0.8 | 1.5 s |
| `whoosh` | A near miss | `speed` = his speed / 95 m/s; `pan` from the place | 250 ms |
| `snicker` | The bomb he stopped just short of laughs (`bombLaugh.ts`, near-miss ending, gap under 3 m): four nasal "heh"s, 360 ms | one each 1.1 s while it laughs; pitch +4 small bomb, -3 big, -7 giant, +2 golden; gain 0.8, the golden 1.2; 0.45 of that behind the end card; `pan` from the bomb | 800 ms |
| `mumble` | The commander's speech bubble opens at the aim (`quip.ts`; trigger `SceneSound.quip`, not through funSounds.ts): three low voice syllables, 300 ms | gain 0.8 | 600 ms |
| `aww` | A combo of x5 to x9 breaks, 260 ms after the slide whistle (from x10 the big `aww` plays already) | gain 0.5 | 500 ms |
| wind (not in the bank) | In flight: one looping noise read through a bandpass on the effects bus, 3 nodes for the whole flight | silent under 28 m/s; level 0.09 x k squared at k = (speed - 28) / 67; bandpass 450 to 1950 Hz | none |

## Music

Low ambient music per zone (user, 2026-11-16: "there should be some ambient music (low) per zone"). Files:

- `src/client/audio/musicCore.ts`: the notation, the compiler and the conductor. Pure TypeScript, unit-tested.
- `src/client/audio/themes.ts`: the twelve themes.
- `src/client/audio/music.ts`: the Web Audio engine.
- `src/client/scene/sceneMusic.ts`: the scene wiring, on the scene bus.

Audition: `/sfx.html`, panel "Music". The panel has a button for each theme, the three moods, the bright layer, a blast with its duck, and a zone run (each theme for 8 s, with the cross-fades).

### Rules

- One tempo for all themes: 112 bpm. A bar of 4/4 is 2.14 s; a waltz bar (3/4) is 1.61 s. Each theme is 8 bars (17.1 s in 4/4).
- The aim screen plays the Camp theme at the aim level. In flight the theme follows the zone under the knight (`biomeAt(zoneOrder(day), x)`). After the stop the theme stays, at the rest level.
- A new theme starts on the current theme's next bar line. The old theme fades out over 1.8 s, the new one fades in over 1.5 s. When zones pass quickly, two themes play at most: an older fading theme is cut.
- Every third pass of a theme, the lead rests, so the loop breathes over minutes.
- The music follows the sound switch. Off, or a hidden tab, or a suspended context: the engine stops every node at once, and the timer slows to 200 ms. It starts again with a 1.2 s fade-in.
- The music also has its own flag, `moe:music` in `localStorage` (`music.setEnabled`). No button sets it yet: the sound button stays one switch for all sound. The perf script uses the flag.
- The feed splash makes no sound; it has no music.

### Ducks and the bright layer

| Event | Music |
|---|---|
| A blast of a pot | duck 30% for 220 ms |
| A keg, a giant keg, a slam, the jackpot, the cannon | duck 55% for 450 ms |
| Lava | duck 50% for 500 ms |
| The combo word, x3 to x9 | duck 40% for 450 ms (x5 and x8: 55%) |
| The combo reaches x10 and more | duck 70% for 1.1 s, and the bright layer on until the combo breaks |
| A record passed in flight | duck 65% for 1.4 s |
| A throw ends with a new best or a record | duck 60% for 1.5 s |
| The slide toward the next bomb, gap under 15 m | duck 35% to 75% as the gap closes, held while the gap lasts |
| `frenzyStart` / `frenzyEnd` (sim events from the FRENZY branch) | bright layer on / off |
| The dragon ride (`dragonBoard` to `dragonToss`) | bright layer on |
| A new aim, the landing, the result | bright layer off |

A duck goes down over about 30 ms and comes back with a time constant of 180 ms. Other modules duck with `musicOf(gs)?.duck(amount, ms)` (`sceneMusic.ts`), for example the end's heartbeat.

The bright layer is a 25% pulse arpeggio of the bar's chord, an octave over the tonic, in 16ths (12 per waltz bar). It fades in over about 0.15 s and out over about 0.3 s.

### Themes

| Zone | Theme | Key and scale | Lead | Character |
|---|---|---|---|---|
| Siege Camp | `camp` | C major | 25% pulse | Cheerful march: oom-pah bass, off-beat stabs, snare roll into the loop |
| Mill Fields | `fields` | F major | triangle | Pastoral: long notes, a rolling arpeggio, a soft shaker |
| Village | `village` | G major | square | Bouncy: staccato, ska stabs, a little swing |
| Old Wood | `wood` | D harmonic minor | triangle, echo | Mysterious: slow line, sparse woodblock |
| Fen | `fen` | Bb major | 12.5% pulse | Bubbly swing: walking bass, Charleston stabs, swung hats |
| Moor | `moor` | E minor | triangle, echo | Windy minor: a lonely line over a held pad, slow kick |
| Storm Coast | `coast` | A minor | 25% pulse | Driving: octave bass in 8ths, arpeggio, busy snare |
| Dune Sea | `dunes` | E phrygian dominant | 12.5% pulse | Exotic: ornaments, a drone pad, woodblock "tabla" |
| Mushroom Grove | `grove` | F lydian, 3/4 | triangle, echo | Dreamy waltz: oom-pah-pah |
| Frost Ridge | `ridge` | E major | 12.5% pulse, echo | Sparkly bells: short decays over a bell arpeggio |
| Edge of the World | `edge` | D lydian | triangle, echo | Airy and in awe: long high notes over a pad, the major II chord |
| The Beyond | `beyond` | C lydian | triangle, echo | The Camp march come back changed, no snare |

### Engine

- One timer, every 50 ms, schedules 0.25 s ahead on the audio clock. No timer per note.
- Each note is two nodes: an oscillator (or a read of a shared 0.5 s noise buffer, for the snare and hats) and its envelope gain. They go to shared channel gains of the theme (lead, bass, harm, drum, spark). The theme has one fade gain, one level trim, two drum filters, and an optional echo (one delay with feedback through a lowpass) and one vibrato oscillator for the whole lead.
- Path: note, channel gain, theme fade, theme trim, mood level, duck, lowpass 6 kHz, the Sfx music input, the sound volume. The music skips the effects' drive, compressor and clipper, so a blast never pumps it.
- Mood levels: aim 0.6, flight 1, rest 0.55 of the master level 0.1.
- Theme trims (so the themes sit about as loud): camp 1.1, fields 0.9, village 1, wood 0.85, fen 1.15, moor 0.8, coast 1.1, dunes 1.2, grove 0.9, ridge 1, edge 0.8, beyond 0.9.

### Notation (themes.ts)

One string for each bar, tokens with spaces between them. The token count of a bar sets its grid (8 tokens in 4/4 are 8ths, 16 are 16ths, 6 in 3/4 are 8ths).

- lead: a scale degree (1 to 14; 8 is 1 an octave up), with an optional `b` or `#`, and `'` or `,` for an octave up or down; `-` holds the note (also over a bar line); `.` is a rest.
- bass: steps from the chord root (1 or R the root, 3 the third, 5 the fifth, 8 the octave), `-`, `.`. The bass folds into G2 to F#3 for every key.
- harm: chord tones (1 root, 2 third, 3 fifth, 4 the root an octave up), `C` the whole chord, `-`, `.`. With `pad: true`, a long `C` is a held pad with a slow swell.
- drums: one character for each step: `k` kick, `s` snare, `h` hat, `o` open hat, `t` woodblock, `x` kick and hat, `y` snare and hat. `fill` replaces the drums of the last bar.
- chords: one entry for each bar, a scale degree. "4 5" splits the bar in halves.

### Measurements: level

Command: `npx tsx scripts/music-measure.ts` with `npm run dev:local -- --port 5223` running. Each theme renders offline for 20 s (44.1 kHz) through the real Sfx engine's music input, at volume 1 and the flight level. The first 1.5 s (the fade-in) is not counted. The boom renders the same way; its peak is the reference. The aim level is 4.4 dB under these numbers, the rest level 5.2 dB under.

| Sound | Peak | RMS | Peak vs boom peak (dB) | RMS vs boom peak (dB) | Notes / s | Length (s) |
|---|---|---|---|---|---|---|
| boom (reference) | 0.750 | 0.0348 | 0.0 | -26.7 |  | 0.40 |
| camp | 0.084 | 0.0112 | -19.0 | -36.5 | 11.0 | 20.00 |
| fields | 0.068 | 0.0126 | -20.9 | -35.5 | 9.3 | 20.00 |
| village | 0.077 | 0.0122 | -19.8 | -35.8 | 13.7 | 20.00 |
| wood | 0.060 | 0.0133 | -21.9 | -35.0 | 5.2 | 20.00 |
| fen | 0.078 | 0.0106 | -19.6 | -37.0 | 13.9 | 20.00 |
| moor | 0.073 | 0.0132 | -20.2 | -35.1 | 5.1 | 20.00 |
| coast | 0.082 | 0.0112 | -19.2 | -36.5 | 12.1 | 20.00 |
| dunes | 0.094 | 0.0104 | -18.1 | -37.2 | 7.8 | 20.00 |
| grove | 0.067 | 0.0121 | -21.0 | -35.8 | 7.8 | 20.00 |
| ridge | 0.065 | 0.0119 | -21.2 | -36.0 | 10.2 | 20.00 |
| edge | 0.062 | 0.0137 | -21.7 | -34.8 | 3.8 | 20.00 |
| beyond | 0.061 | 0.0120 | -21.7 | -35.9 | 8.6 | 20.00 |
| coast + bright layer | 0.101 | 0.0117 | -17.4 | -36.1 | 19.4 | 20.00 |
| boing | 0.232 | 0.0123 | -10.2 | -35.7 |  | 0.22 |
| oof | 0.173 | 0.0189 | -12.8 | -32.0 |  | 0.19 |
| wheee | 0.133 | 0.0229 | -15.0 | -30.3 |  | 0.49 |
| hup | 0.174 | 0.0149 | -12.7 | -34.0 |  | 0.12 |
| fuse | 0.097 | 0.0045 | -17.8 | -44.4 |  | 0.26 |
| chirp | 0.102 | 0.0042 | -17.3 | -45.1 |  | 0.12 |
| ooh | 0.171 | 0.0262 | -12.9 | -29.1 |  | 0.62 |
| whoosh | 0.070 | 0.0035 | -20.6 | -46.6 |  | 0.23 |
| boing speed 1 | 0.233 | 0.0135 | -10.2 | -34.9 |  | 0.27 |

Results:
- In flight every theme peaks 18 to 22 dB under a boom's peak (target 18 to 24 dB). On the aim screen it is 22 to 26 dB under.
- The themes' RMS levels sit inside 2.4 dB of each other, after the trims.
- The bright layer adds 1.6 dB of peak and about 7 notes a second.
- The fun noises peak between 0.07 (`whoosh`) and 0.23 (`boing`), the same range as `flap`, `bounce` and `star`. In the game most of them play at a gain under 1 (see the table above).

### Measurements: cost

Command: `npx tsx scripts/music-perf.ts --runs 4` with `npm run dev:local -- --port 5223` running. Full Chromium on the GPU (channel `chromium`), 390x664, DPR 3, touch, CPU throttled 4x. Each run: 6 s of the aim screen, then a throw at angle 420 and power 960 with pushes, up to 25 s. The runs alternate music on and off (`moe:music`). Sound is on in both, so the difference is the music alone. 2026-11-16, on a machine shared with other agents.

| Music | Aim median ms | Aim p95 ms | Flight median ms | Flight p95 ms | Flight p99 ms | Frames |
|---|---|---|---|---|---|---|
| on | 8.4 | 17.0 | 8.9 | 25.0 | 42.5 | 4780 |
| off | 8.3 | 16.6 | 8.6 | 24.9 | 49.9 | 5045 |

- Frame times with music on and off are the same within the noise of the runs. An earlier pass of 3 runs had one stalled run (204 frames in 6 s) and is not used.
- The p95 in flight is about 25 ms in both cases, over the 16.7 ms budget. That is the game without music on this loaded machine; the music does not change it.
- The music engine's own main-thread time (`window.__music.stats()`): 66 to 86 ms over about 13 s, so about 0.3 ms per scheduler tick at 4x, or about 0.6% of the main thread. It schedules 11 to 15 notes a second, two nodes each.
- The audio thread is not throttled by CDP, so its cost is not in these numbers.

Not verified: how any of this sounds. The agent that made the music and the fun noises cannot listen. Every theme, every voice blip and the balance against the effects need the user's ear. Also not verified: phone speakers, Safari, and Firefox.
