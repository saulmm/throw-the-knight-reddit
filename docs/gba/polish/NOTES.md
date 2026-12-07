# Second art pass: notes for the game developer

Branch `art-polish`. Generators in `art/gba/`, baked sheets in `assets/sprites/gba/`, comparisons in this folder (`<name>-before-after.png`: 8x frames before and after, then 1x and 3x in the camp scene).

Bake: `npm run gba` (it also runs the automatic checks in `art/gba/checks.ts`). Review views: `npx tsx art/gba/look.ts <sheet> [anim ...]`. Comparisons: `npx tsx art/gba/polish.ts [family]`.

## Rules the checks enforce
- Every pixel is in the palette of `art/gba/style.ts`. No pure black.
- Colours per frame: over 15 is a warning; over 24 is an error (over 40 for props larger than 64 x 64).
- Every animation on `main` keeps its name, frame count, and frame sizes, and every point keeps its value.
- Only animations that the game plays by time (`GbaArt.frame`) can grow: bomb idles, the balloon idle, and the castle idle and cheer.
- `knight-*`, `monk`, and `launcher` get no new animations. The cosmetics atlases and `unlocks.test.ts` mirror them frame for frame. New frames for these go in companion sheets: `gags-*` and `commander-extra`.

New palette ramps in `style.ts`. Each one reuses existing colours and adds no new colour:
- `smoke`: smoke puffs.
- `cinder`: smoke while it cools.
- `iron`: the giant bomb, iron straps, and boots.

## How the critic's findings were answered
- **Defect 4 (explosion reads as a fried egg and soap bubbles):**
  - The air blast is redrawn: an anticipation pop, an 8-point star burst with a white core, a fat lumpy fireball with an outline and two inner tones, curling tongues, and a red cooling rim.
  - The fireball collapses into 5 separate filled puffs, which go pale cream and then light grey. The puffs have a light top-left and a darker lower-right. They have no outline and are never hollow.
  - The debris is curved bomb-shell shards with a steel glint. They stay hidden until they clear the fireball, and they fly on arcs with sparks.
  - New ground versions are flat-bottomed and have a dirt fan and clods.
  - Frame 0 is designed to be held through the 70 to 110 ms hit-stop: a crisp white 8-point pop with a yellow rim.
- **Defect 9 (flier has no face):**
  - The visor slit now holds 2 x 2 eyes with pupils, and the eyes look along the path: up, ahead, or down.
  - A mouth hole under the slit shows 8 mouth shapes.
  - There are 14 eye states, among them scream, smug, angry, panic, dizzy, and happy.
- **Defect 8 (commander does not read as a knight):**
  - He is redrawn as an armoured knight: helmet with a raised visor, plume, breastplate, shoulder plates, tabard, and a handlebar moustache.
  - The hammer is a wooden handle with a banded steel head in every frame.
  - In the crank frames his hand turns the catapult's new ratchet crank.
  - At the strike, the hammer's face meets a red trigger peg on the catapult.
- **Defect 20 (static bombs with dot faces):**
  - Each bomb has a 6-frame idle: a 1 px breath on frames 3 and 4, a blink on frame 5, and a 4-frame spark.
  - The eyes are white with pupils. Each kind has its own face.
  - The giant bomb is now dark iron with a red riveted band, so it no longer reads as the rocket bomb.
  - Each bomb has new reaction frames.
- **Defect 22 (stock castle and catapult):**
  - The castle has a leaning left tower with a crooked roof and ivy, a patched wall, a raised portcullis, a lit window, an emblem banner with a bomb on it, and guards who act.
  - The catapult has wood grain, iron straps with bolts, spoked wheels with iron tyres, a rope coil at the pivot, a ratchet crank, a trigger peg, a beam that bends under load, and an iron-rimmed bucket.
- **Section 11 points:**
  - The flier's cape is now a streaming flag with a travelling wave, not a bar.
  - The ride rocket is redrawn as the round rocket bomb (fins, goggles, face). Before, it was a separate missile.
  - The crater no longer has a white hole. It has a dark burnt bowl and a lit rim.
  - The `fly` holds stay at 6. The game picks the fly frame by index, not by time, so the holds have no effect.

## Families, ratings, and new animations
Ratings are charm / craft from 1 to 10. "Before" ratings use my own scores, and the critic's scores where they differ.

### 1. Flier knight (`knight-balanced`, `knight-heavy`, `knight-light`; new `gags-*`)
- Weak before: the eyes were two bars in a slit, with no expression. The `fly` frames were rotations of one figure. The cape was a blue blob that read as an arm. There were no arms that acted. The rolled frames broke into pieces.
- What changed:
  - Each pose is built from parts at explicit points, with no whole-figure rotation.
  - The head leads, the arms reach along the path, the legs and cape trail, and the eyes look along the path.
  - Limbs are short chibi capsules with leather mittens and boots.
  - The tumble is a tucked ball, and its limbs move round it.
  - The light flier's plume droops from the tip of its pointed helmet.
- Before 5 / 5 (critic 4 / 6). After 7.5 / 7.
- Weakest: where the front arm crosses the chest, a 1 px steel collar shows. The tumble ball is small.
- New animations in `gags-<flier>.json`: same 24 x 24 box, `points.centre` (12, 13), draw like `knight-<flier>`.

| Animation | Frames | Holds | Moment |
|---|---|---|---|
| `scream` | 3 | 4,4,4 | Launch, first 0.2 s (loop) |
| `panic` | 3 | 4,4,4 | Diving at a bomb, just before a slam (loop) |
| `brace` | 2 | 4,4 | Holding dive, close to a bomb (loop) |
| `smug` | 2 | 12,12 | Cruising with combo 3 or more (loop) |
| `stuck` | 4 | 6 each | Steep landing: head stuck in the ground, boots kicking (loop). The head below row 18 is cut; a dirt mound sits at rows 17 to 21. |
| `slide` | 2 | 6,6 | Shallow landing, long belly slide with a grass moustache (loop) |
| `pancake` | 5 | 6,14,4,5,10 | Very hard landing: flat, hold, pop up, overshoot, settle (once) |
| `thumbs` | 2 | 24,8 | Came to rest in a crater (loop) |
| `flagcape` | 4 | 10,8,10,8 | Rolled into a distance flag and wears it as a cape (loop) |
| `salute` | 3 | 6,30,10 | In the bucket before the first aim (once) |
| `dance` | 6 | 6 each | New best at rest (loop) |

### 2. Explosions and effects (`boom-fire`, `boom-gold`; new `boom-ground`, `fx`; `crater`)
- Weak before: a flat disc with a white centre, then the same circles recoloured, then hollow grey rings as smoke, and black squares as debris.
- What changed: see Defect 4 above. The gold look adds coins and twinkling sparkles.
- Frame sizes stay 51, 64, and 83, with 12 frames. The holds are 2,2,3,3,4,4,5,6,7,8,8,8 (60 ticks; before it was 58).
- Before 4 / 4 (critic 3 / 4). After 8 / 7.5.
- Weakest: the first ground smoke frames still touch each other. Size 0 is coarse at 51 px.
- Crater: before 3 / 4, after 7 / 7.
- `fx` sheet: no before. 7 / 7. Weakest: at 8x the fever flame looks a little like a hand.
- New:
  - `boom-ground.json`:
    - `ground0`, `ground1`, `ground2`: 12 frames each, the same holds and widths as `size0` to `size2`.
    - `slam`: 12 frames, the giant width.
    - Each frame is cropped at the surface: its last row is the ground. Draw it with origin (0.5, 1) on the surface instead of (0.5, 0.7).
    - The fire look only. For a golden bomb on the ground, keep `boom-gold` `sizeN`.
  - `fx.json`:

| Animation | Frames | Size | Moment |
|---|---|---|---|
| `dust` | 4 | 12 x 8 | Landing, skid, or slide puff. Spawn 2 that move apart. |
| `sparkle` | 4 | 7 x 7 | Glints, star lines |
| `star-burst` | 5 | 20 x 20 | Star pick-up |
| `gem-burst` | 5 | 20 x 20 | Gem pick-up |
| `speed` | 3 | 16 x 3 | Speed lines behind the knight (turn along the velocity) |
| `fever` | 4 | 24 x 24 | Fever flame. Knight box and centre (12, 13); draw it behind the knight. |
| `coin` | 4 | 6 x 7 | Coins for records (spawn many, give them gravity) |
| `confetti` | 8 | 40 x 40 | Record celebration |
| `firework-red`, `firework-blue`, `firework-gold` | 8 each | 48 x 48 | All-time record, night twist |

### 3. Bombs (`bomb-*`, `balloon`, `rocket-ride`, `gem`)
- Weak before: the idle was static and only the spark moved. The faces were dots. The giant bomb was red like the rocket bomb. The ride rocket was a missile that did not match its bomb.
- What changed: each kind now has its own face and details:
  - Black bomb: sleepy, with big white eyes.
  - Big bomb: tough, with heavy brows, a gap-tooth grin, and a riveted cheek patch.
  - Giant bomb: grumpy, dark iron with a red riveted band.
  - Golden bomb: smug, with half-lids, a smirk, a crown cap, and a shine sweep.
  - Rocket bomb: goggles on the cap.
  - Spring bomb: a happy face on a fat coil that reads as a spring at any height.
  - The faces look left, towards the incoming knight. The balloon has a highlight and a tied knot.
- Ratings, before → after:
  - Bombs: 4 / 6 (critic 4 / 7) → 7.5 / 7. Weakest: the big bomb is the same navy as the small one; it differs by face and patch only. The golden crown merges with the body at 1x.
  - Spring: 7 / 7 → 7.5 / 7.
  - Ride rocket: 5 / 6 → 7 / 7.
  - Gem: 6 / 7 → 7 / 7 (the idle is unchanged).
- Animations in every `bomb-small/big/giant/golden/rocket.json` (`idle` grew from 4 to 6 frames; the game plays it by time):

| Animation | Frames | Moment |
|---|---|---|
| `sleep` | 4 | Knight far away (loop, Zz rising) |
| `wake` | 3 | Knight comes within about 30 m (once, then `idle`) |
| `look` | 2 | Knight flying over (loop) |
| `panic` | 4 | Knight diving at it (loop, shakes 1 px) |
| `relieved` | 3 | Knight passes and misses it (once, then `idle` or `sleep`) |
| `shine` | 6 | `bomb-golden` only: a smug shine sweep, about every 2 s |

- `bomb-spring.json`: `compress` (3 frames, the knight lands on it, before `boing`) and `look` (2). The `idle`, `boing`, and `flash` frame sizes are unchanged, and the coil base stays on the bottom rows.
- `gem.json`: `turn` (6 frames, a full turn with a glint). It can replace `idle` or play now and then.
- `balloon.json`: `idle` grew from 2 to 4 frames (played by time).

### 4. Commander (`monk`; new `commander-extra`)
- Weak before: he read as an old woman in a red robe, the hammer head looked like a hat, and the crank frames had no crank.
- What changed: see Defect 8 above.
  - Idle: he shifts his weight with a blink while the hammer waits behind him, standing on its head.
  - Crank: his face strains on the push stroke.
  - Raise: the hammer climbs over his back shoulder, so its head shows beside the helmet.
  - Strike: anticipation, smear, impact (squash, a star, and dust on the trigger), hold, and follow-through.
  - Box 32 x 32, feet (13, 31). `RAISE_ANGLES` and all frame counts are unchanged.
- Before 3 / 5 (critic). After 7 / 7.
- Weakest:
  - The hammer that rests behind him is partly cut by the left edge of the frame.
  - In `hands-on-head` and `cover-eyes` the gauntlets are small against the face.
  - On the keyboard aim screen the SPACE hint covers his face. That is game code; move the hint right of the crank, as the critic says.
- New in `commander-extra.json`: box 32 x 42 with `points.feet` (13, 41), which gives 10 rows of headroom.

| Animation | Frames | Holds | Moment |
|---|---|---|---|
| `tap` | 4 | 8,6,8,6 | Player waits too long in the aim (loop) |
| `shrug` | 2 | 16,20 | An ordinary throw |
| `hands-on-head` | 2 | 12,18 | Stopped just short of a bomb |
| `cover-eyes` | 2 | 20,14 | Weak launch |
| `helmet-toss` | 6 | 6,6,10,8,6,16 | New record: throws the helmet up and catches it (once) |
| `sneeze` | 4 | 16,14,8,18 | Rare silly idle |

### 5. Catapult (`launcher`)
- Weak before: a flat cart with an A-frame and a spoon. It had no metal, no rope, and no crank to turn.
- What changed: see Defect 22 above. The base keeps 4 crank frames: the ratchet's spokes and the handle turn a quarter per frame.
- New points in `launcher.json`:
  - `crank` (11, 44): the hub. The game already puts the commander's hands here (`LAUNCHER_CRANK_X` 11, 11 px above the ground).
  - `trigger` (22.5, 37.5): the peg's knob, where the hammer face lands at `strike-2`.
- Before 3 / 5 (critic). After 6.5 / 6.5.
- Weakest: the ratchet is small at phone size, and the wheel spokes are busy. There are no idle creak frames: the sheet is frozen by the cosmetics.

### 6. Castle (`castle`)
- Weak before: a symmetric clip-art castle. Only the flag colours moved, and the cheer showed three tiny arms.
- What changed: see Defect 22 above. The banners wave in 4 steps, and the stone has courses.
- Guards: they blink in `idle`, jump with their arms up in `cheer` (4 frames), turn to the throw in `look` (new, 4 frames), and hide behind the battlements in `duck` (new, 3 frames, for a blast near the castle).
- Before 3 / 6 (critic). After 6.5 / 7.
- Weakest: the guards are tiny, and the lean of the left tower is subtle.

### 7. Small props and HUD
- Not redrawn.
- The distance flags, posts, and gates are drawn in game code or in `art/zones/`. Both are outside this pass's scope.
- The push-meter gem and the HUD portraits come from `gem` and `knight-*` `loaded-0`. They change with those sheets: the portrait crop now shows the new face. I saw this on the aim screen.
- The digits are unchanged; the critic rated them good.

## What the code must change to use the new art
- Wire the new animations above. The sheet names are the file names, and `GbaArt` loads them automatically.
- Ground blasts: use `boom-ground` `groundN`, or `slam` for a slam, with origin (0.5, 1) on the surface.
- Fever, dust, sparkles, pick-ups, speed lines, coins, confetti, and fireworks: swap the `Graphics` shapes in `src/client/greybox/fx.ts` and `GreyBox.ts` for `fx` animations.
- Bombs: choose among `sleep`, `wake`, `idle`, `look`, `panic`, and `relieved` by the knight's distance and state. The body circle and the bottom rows are unchanged, so the placement code stays the same.
- Commander: play `commander-extra` animations with `points.feet` (13, 41).
- Optional: draw a 1-frame white flash on the trigger knob (`launcher.points.trigger`) at the strike.

## Compatibility risks
- **Texture memory.** `GbaArt.warmUp` enlarges every sheet 6 times into a canvas. The figures below come from the 1x PNG size × 36 × 4 bytes:
  - The new sheets add about 76 MB: `boom-ground` 31, `fx` 17, `gags-*` 3 × 6.6, `commander-extra` 8.
  - The castle grew from about 9 MB to 37 MB (4-frame idle and cheer, plus `look` and `duck`).
  - `boom-fire` and `boom-gold` stay at 30 MB each.
  - If phones struggle, load the new sheets lazily, or drop `castle/look` and `castle/duck` (that saves nothing alone: the sheet width comes from the 4-frame rows), or keep `castle` `idle` at 2 frames.
- **Cosmetics.** The default knight, the wooden catapult, and the commander no longer match the cosmetics layers in `art/cosmetics/`. Those layers still use the old drawings: the build's check "default loadout vs knight-balanced" will report many more differing pixels. The wardrobe knights, catapult skins, and commander outfits will look like the old style next to the new default. The cosmetics owner must redraw them on the new poses. The frame grid, names, and points are the same.
- The bomb `idle` frame count (4 to 6), the castle `idle` and `cheer` counts (2 to 4), and the balloon `idle` count (2 to 4) changed. The game plays them by time, so this is safe. Nothing reads them by index except frame 0.
- The explosion holds total 60 ticks instead of 58.
- `docs/gba/style.png` is not regenerated in the commits: the build rewrites it with the 3 new ramps.

## Not verified
- In the running game (dev server, phone size 390 x 700) I saw the new knight, commander, catapult, the edge of the castle, and the air blast. I saw the bombs, the full castle, and the ride rocket only in the review sheets and the scene strips.
- In the running game I did not see:
  - the ground blasts, `fx`, the gags, `commander-extra`, or any bomb reaction (not wired yet);
  - the cosmetics build output;
  - the heavy and light fliers.
- I checked the hammer and trigger alignment in one strike capture only: the head lands at the back of the bed with the knob beside its face.
- I did not open the cosmetics atlases.
