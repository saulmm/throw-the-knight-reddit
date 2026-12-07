# Launcher design research

Bracketed numbers refer to the source list. Values marked "proposal" are tuning suggestions, not source values.

## 1. Core pleasures and their mechanisms

| Pleasure | Mechanisms that produce it |
|---|---|
| Anticipation at launch | A visible wind-up: crank turns, hammer rises, a short hold before release. Release gets a hit-stop, a camera kick and a loud bass sound [2][3]. |
| The long ride | Speed that you can see: parallax, speed lines, a distance counter that ticks fast. Zone changes act as milestones. Burrito Bison Revenge uses doors between regions as "a milestone to aim for" [5]. |
| Chain luck versus skill | "Happy outcomes feel like a result of player skill, while negative results feel like bad luck" [5]. Give credit for chains to the player (combo text, rising pitch). Put the blame for stops on the world (a comic snail). |
| Near misses | The flier passes an object by a few pixels. Show a "whoosh" and a short slow-down so the player sees how close it was. |
| "One more go" | Runs are short, about one minute per session [5]. The restart costs one tap. The result screen shows the gap to the best throw. |
| Last-second save | Nanaca Crash gives three boosts and a slow recharging down-kick. "Most of the run is spent waiting for the right moment" [5]. A saved charge that rescues a dying run is the best story a player can tell. |

## 2. Player agency during flight

Genre inputs:
- One-shot boosts: Nanaca Crash gives three helper summons [5][13].
- Dive or slam: Nanaca Crash has a recharging down-kick. Burrito Bison Revenge has a timed rocket slam [5].
- Steering and fuel: Learn to Fly 2 gives more control [5]. Not verified: its exact tilt and fuel rules.

Rationing: a small fixed count, or a charge that refills over time or on a hit. Always show the remaining count.

One thumb: tap and hold are the only inputs that work without text. Swipes conflict with feed scrolling, and 575 found that dragging was not well supported [11].

Recommendation: keep the flap and add a dive. This gives skill a way to aim into objects.
- **Tap = Flap.** Up impulse 6 m/s, forward impulse 2 m/s. Start each throw with 1 charge. Each boost hit adds 1 charge, maximum 3. Show the charges as feathers on the shell.
- **Hold = Dive.** While held, gravity is 2.0x and the flier pitches down. Minimum hold is 120 ms, so a tap never becomes a dive. Dives are unlimited.
- **Dive hit bonus.** A boost object hit during a dive gives 1.3x its impulse and shows "SLAM!".
- **Ground dive.** A dive into bare ground gives one hard bounce at 60% of vertical speed. Allow one per throw, so a dive is never a pure loss.

## 3. Field object design

Genre vocabulary:
- **Boost** (TNT, bombs): adds speed. This is the main source of distance.
- **Bounce** (springs, trampolines): converts downward speed into upward speed. It saves a dying run.
- **Stop** (flytraps, spikes, the Nanaca Crash girl that ends the run [13]): ends the run cleanly. It gives the punchline.
- **Carry** (a griffin in Sisyphus Needs a Nap [4]): it takes the flier along a path for a few seconds. It is a rest beat with guaranteed progress. The griffin "made the game feel a lot better" [4].
- **Multiplier**: order-based specials. In Nanaca Crash, some characters trigger a special when a certain other character comes next. A rare special sends the flier horizontally over 90 to 100 characters [13].
- **Risk and reward**: one object that can help or hurt, based on angle or timing.

Spacing and telegraphing:
- Nanaca Crash shows a small indicator of what is coming [5]. Show icons at the right screen edge for objects up to 1.5 screens ahead.
- Spacing rule (proposal): the maximum gap between two boost objects must be less than the glide distance of a flier at the speed floor of that zone. A good throw then always finds a next hit. A bad throw still ends.
- Spread the bombs: use a minimum gap of 25 m between explosive objects, plus a jitter of ±30% (proposal). The owner asked for spread, not clusters.
- An explosion must always add net forward speed. Use rebound speed = max(incoming × 1.15, zone floor) at the incoming angle, with the angle clamped to 20–65° (proposal). A rebound into the ground feels unfair.

Decisive end without unfairness:
- Use a stop object that the player can see 1.5 screens ahead and can flap or dive past.
- Use a rolling friction end that lasts at most 1.5 s. Below 3 m/s, end the run at once with a comic pose.

Nine original objects for a comic medieval world:
1. **Powder keg** (boost): explodes on contact, with a forward rebound at the incoming angle plus 15% speed.
2. **Catapult cart** (boost, fixed angle): flings the flier at 45°, with speed = max(current, zone floor × 1.4).
3. **Abbey bell** (bounce): rings and returns the flier upward with 90% of its vertical speed. Each later bell in one throw rings one note higher.
4. **Haystack** (soft save): the flier sinks in, then pops out at 45° with 70% speed. It stops a ground death once.
5. **Jousting knight** (risk and reward): a hit on the lance tip gives a big boost. A hit on the horse gives a stop.
6. **Carrier goose flock** (carry): carries the flier for 2.5 s along an arc of 80 m, then releases it at 30°.
7. **Bishop's censer** (multiplier): the next boost within 3 s gets 2x impulse. A trail of smoke shows the window.
8. **Market stall awning** (bounce, low): a shallow bounce at 25°. It keeps a low flier alive.
9. **Giant snail** (stop, existing): it catches the flier with a slow comic gulp, which is the run's punchline.

## 4. Pacing and escalation over distance

- Run length: about one minute per session [5]. Wardle wanted "three minutes of your time a day, and that's it" [9]. Target 15–30 s per throw, so three throws take about 2 minutes.
- Speed floor per zone (proposal): a boost never leaves the flier slower than the floor. Zone 1 floor: 18 m/s. Add 15% per zone, so zone 8 floor is about 48 m/s. This removes the slow middle.
- Escalation per zone: object size +10%, explosion radius and shake +15%, one new object type per zone. A new music layer starts at each zone gate. The owner asked for more drama with distance.
- Zone gates: a 600 ms banner and short slow motion, as milestones like the doors in [5].
- Avoid the death roll: end the ground slide within 1.5 s.
- Punchline: the last 600 ms run at 0.4x speed. Then a zoom-in of 1.3x on the stopped knight with a comic reaction. Then the distance number drops in with a stamp sound.

## 5. Launch controls

Genre schemes:
- Pull-back and release (Angry Birds; Launcha Libre with wrestling ring ropes [14]). Angry Birds shows a dotted arc while you aim [15].
- Two timing meters, angle then power (Kitten Cannon; Toss the Turtle). Not verified from a primary source.
- One tap at a moving target (Nanaca Crash: the run starts when the bike hits the flier [13]).

Intuitive without text:
- The meter must look like the thing it controls: a visible barrel turns, a visible hammer arc swings.
- Mark the sweet spot on the meter with a gold band. A hit in the band gives "PERFECT", a flash and a stronger sound.
- Show a pulsing finger icon on the first frame only, with no words. Hearthvale found "every retention hook worked better shown than explained" [10].
- Show a ghost arc of the best previous throw.

Launch versus flight (proposal): the launch sets about 35% of the final distance and the flight sets about 65%. A perfect launch must never guarantee a win. A weak launch must still allow a comeback through chains.

First five seconds:
1. The monk idles. A finger icon pulses over the crank. Tap 1 stops the crank.
2. A finger icon pulses over the hammer. Tap 2 releases the hammer.
3. The first keg sits at a fixed place 60–80 m from the launch on every seed. Every launch angle reaches it. The first boost then happens within 3 s.
4. On the first throw of the day, a feather icon pulses when flight starts. This teaches the flap.

## 6. Juice checklist

Source numbers: hit-stop of 30–50 ms for light hits, 60–100 ms for heavy hits and 100–150 ms for critical hits [7]. One Godot example uses 80 ms at time scale 0.05 [7]. Shake uses the trauma model: trauma is 0–1, it decays linearly, and the shake is trauma raised to a power (usually 2) with Perlin noise [8]. Camera lead is about 25% of screen width (Defender) [6]. All other values are proposals.

| Event | Visual | Camera | Time | Sound |
|---|---|---|---|---|
| Hammer hit (launch) | White flash 1 frame, dust ring, squash of shell 0.7x for 80 ms | Kick 12 px against travel, trauma +0.5 | Hit-stop 90 ms | Bass thump + crowd "oh" |
| Perfect launch | Gold flash, "PERFECT" stamp | Zoom 1.1x for 200 ms | Hit-stop 140 ms | Extra bell chime |
| Keg or pot explosion | First frame a white circle [2], smoke that stays on the ground [2], debris | Trauma +0.4 (zone 1) to +0.7 (zone 8) | Hit-stop 60–100 ms, then 0.6x for 150 ms | Explosion with more bass [2], pitch +1 semitone per combo |
| Bounce (bell, hare, awning) | Squash 0.6x then stretch 1.3x for 120 ms | Trauma +0.15 | Hit-stop 30 ms | Pitch rises with combo |
| Dragon updraft | Flame streaks, speed lines | Zoom out to 0.85x over 300 ms | None | Roar, wind loop |
| Combo +1 | Number pops at 1.4x and settles in 150 ms | None | None | Rising scale |
| Combo of 5 or more | Fire trail on shell | Trauma +0.2 | 0.7x for 200 ms | Choir stab |
| Flap | Feather burst, shell tilts up 15° | None | None | Short flap |
| Near miss (under 20 px) | "Whoosh" streak | None | 0.5x for 120 ms | Whoosh |
| Zone gate | Banner 600 ms, palette change | Zoom out 0.9x | 0.5x for 300 ms | New music layer |
| Golden jackpot | Coin burst, screen tint | Trauma +0.8 | Hit-stop 150 ms, 0.4x for 400 ms | Fanfare |
| Giant snail stop | Gulp animation, shell wobble | Ease to 1.3x zoom in 500 ms | 0.4x for the last 600 ms | Comic gulp + sad trombone |
| New best | Flag drops at distance, confetti | Hold 800 ms on flag | None | Fanfare |

Rules: cap trauma at 1.0. Use shake² with maximum offset 18 px and maximum roll 3° (proposal). Use a haptic pulse of 20–40 ms on explosions when the platform allows it (not verified on Reddit webviews).

## 7. Camera for fast side-scrolling flight

From Keren's "Scroll Back" [6]:
- **Forward focus:** Defender biases the view "around 25% screen-width forward."
- **Projected focus:** Mushroom 11 aims the camera where the object will be soon. This suits continuous flight.
- Plain lerp lets a fast object "hit the edges of screen before the camera can catch up." Use a velocity-aware smoothing such as SmoothDamp.
- **Speed-up zone:** Super Mario Bros. speeds the camera up at about 25% off-center. This avoids a jump from zero to full camera speed.
- **Zoom to fit:** Smash Bros. zooms out when the subjects separate.

Formulas (proposal):
- Target x = flier.x + clamp(vx × 0.35 s, 0, 0.30 × viewWidth).
- Target y = flier.y + vy × 0.15 s.
- Camera x: critically damped spring, smooth time 0.12 s. Camera y: smooth time 0.25 s. Vertical motion must be calmer than horizontal motion.
- Vertical dead zone: ±12% of the view height around the target. Inside this zone, the camera does not move vertically.
- Zoom = lerp(1.0, 0.7, clamp((speed − 15) / 45, 0, 1)), smoothed over 0.4 s. Zoom out further when the flier is high, so the ground stays in view.
- Ground lock: keep the ground line in view at all times. Then the player can judge the altitude.
- Add shake after smoothing, never into the follow position.
- Readability: a 2 px dark outline and a motion trail on the flier. Above the view, show an edge arrow with the height in metres.

## 8. Daily retention applied to a launcher

- **Shared seed:** one field for all players each day. Wordle limited play to once a day, and Wardle said this "created a sense of scarcity, and left people wanting more" [9][16].
- **Limited attempts:** three throws, best counts. This is correct. The total time stays near three minutes [9].
- **Result card:** Wardle kept the URL out of the grid because "the grid has this really beautiful, simple aesthetic" [9]. The card must be text that people can paste into a comment. Example:
  `Day 42 · 1,487 m · 🏰🌲🌾🔥⬜⬜⬜⬜ · combo x7 · top 12%`
  One emoji per zone reached, plus the best combo and the percentile. The card shows no object positions, so it gives no spoilers.
- **Comments:** Reddit guidance says games that turn the comment section into gameplay or create inside jokes do well [12]. 575 posts each entry as a comment [11]. Post the result card as a comment from the game with one tap.
- **Ghosts and markers:** Delta-V Racing races against other players' recorded runs [10]. Plant small flags in the field at the landing points of the top 5 players and of the players' own best. When a flier passes a flag, show the name. This is the strongest community feature for a launcher.
- **Percentile rank:** "Top 12%" is kinder than a rank number.
- **Streaks without punishment:** long broken streaks can push engagement below the baseline (Silverman and Barasch 2023, quoted in [17]; not verified). Count "days played" as the main number and show the streak only as a second number. Give one free "rest day" per week that keeps the streak.
- **Small rewards:** one cosmetic per 7 days played, not consecutive.
- **Must avoid:** upgrades that raise distance (grind; in Burrito Bison Revenge the player does better "regardless of skill" [5]); any paid advantage; a first-day advantage (do not carry anything that affects distance across days); an extra throw for sharing.

## 9. Progression without power creep

- Cosmetics only: shell paint, knight helmet, launch trail, monk robe, end-pose dance.
- Alternative fliers with equal ceiling (proposal), used as the flier of the day so all players share one flier per seed: a light page (0.85x gravity, 0.85x impulse) and a heavy friar (1.15x gravity, 1.2x impulse, no flap).
- Five daily modifiers (one per day, the same for all players):
  1. **Wind day:** a constant tailwind or headwind of ±3 m/s². Banners on the field show the direction.
  2. **Feather day:** gravity 0.7x and drag 1.2x. Flights are longer and higher. The zone floors stay the same.
  3. **Dragon day:** dragons appear 3x as often. The updraft becomes a breath that ignites the next keg on contact, with 1.5x impulse.
  4. **Keg festival:** all pots become kegs. Kegs chain-explode when one is within 15 m of another. This is the only day that clusters are allowed.
  5. **Snail truce:** no giant snails. The run ends only by friction, so the speed floor drops 30% to keep the scores comparable.

## 10. Top ten changes, ranked

1. **Explosion feel pass (small).** Add hit-stop of 60–100 ms, shake by trauma, net forward rebound with a speed floor, and smoke that stays. This is the owner's first complaint, and the sources agree that impact feel comes from these layers [2][7][8].
2. **Speed floor per zone and escalation (small).** It makes it easier to get far and more dramatic with distance. These are two of the owner's requests.
3. **Camera rewrite with lead, speed zoom and spring smoothing (medium).** The owner asked for a smooth camera. A fast flier needs a forward lead or the player cannot react [6].
4. **Spacing rule and look-ahead icons (small).** Bombs spread out, and every hit feels earned [5].
5. **Field flags of the top players and of your best (medium).** This adds community spirit with no text. It is the launcher version of a ghost race [10].
6. **Result card as a one-tap comment (small).** This is the main viral and community channel on Reddit [9][12].
7. **Hold to dive, with flap charges refilled by boosts (medium).** It adds a skill decision to every second of flight [5].
8. **Wordless onboarding with a sweet-spot band and a fixed first keg (small).** The first boost comes within 3 s, and nothing needs words [10].
9. **Punchline ending (small).** Slow motion at 0.4x, a zoom-in, the snail gulp and a stamped distance. A good ending makes the player want one more go [5].
10. **Daily modifiers and the flier of the day (medium).** This gives each day its own content without power creep [10][11].

Not verified: the rules of Learn to Fly, Hedgehog Launch, Toss the Turtle, Shopping Cart Hero and Kitten Cannon (no primary source found); the original talks and Swink's book (technique lists come from a university handout [1][2]); the 2011 Burrito Bison postmortem and the full Pixelary post [18]; all "proposal" values (untested).

## Sources

1. "Juice it or lose it" (Jonasson and Purho, 2012) technique list, via a University of Bayreuth handout: https://medienwissenschaft.uni-bayreuth.de/wp-content/uploads/GxD-10-Game-Feel.pdf ; talk: https://www.youtube.com/watch?v=Fy0aCDmgnxg ; code: https://github.com/grapefrukt/juicy-breakout
2. "The art of screenshake" (Nijman, 2013) technique list, same handout as [1]; talk: https://www.youtube.com/watch?v=AJdEqssNZ-U ; summary: https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games
3. Swink, Game Feel (2009), quoted in [1].
4. eieio.games, Sisyphus Needs a Nap: https://eieio.games/blog/sisyphus-needs-a-nap
5. "Failure to stop launching": analysis of Nanaca Crash, Burrito Bison Revenge, Learn to Fly 2: https://amalgamatedwittering.blogspot.com/2013/06/failure-to-stop-launching-how-launcher.html
6. Keren, "Scroll Back: The Theory and Practice of Cameras in Side-Scrollers": https://www.gamedeveloper.com/design/scroll-back-the-theory-and-practice-of-cameras-in-side-scrollers
7. Hit-stop timings: https://bugnet.io/blog/how-to-use-hit-pause-to-make-impacts-feel-powerful ; https://uhiyama-lab.com/en/notes/godot/hit-feedback-hitstop/
8. Eiserloh, "Juicing Your Cameras With Math" (GDC 2016): https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing ; implementation: https://bevy.org/examples/camera/2d-screen-shake/ ; trauma summary: https://www.strayspark.studio/docs/godot-camera-system/noise-and-shake
9. Wardle at GDC 2022: https://www.gamedeveloper.com/marketing/josh-wardle-reflects-on-the-the-unconventional-road-to-wordle-s-success
10. Reddit x Phaser "Games with a Hook" winners: https://phaser.io/news/2026/08/games-with-a-hook-hackathon-phaser-winners
11. Thomas Park, 575, a daily haiku game for Reddit: https://thomaspark.co/2025/01/575-a-daily-haiku-game-for-reddit/
12. Reddit and Phaser hackathon brief: https://phaser.io/news/2026/06/reddit-and-phaser-launch-a-40-000-game-dev-hackathon
13. Nanaca Crash mechanics: https://strategywiki.org/wiki/NANACA†CRASH!! ; https://www.tvtropes.org/pmwiki/pmwiki.php/VideoGame/NanacaCrash
14. Burrito Bison: Launcha Libre: https://giantbomb.com/wiki/Games/Burrito_Bison_Launcha_Libre ; https://www.androidcentral.com/burrito-bison-launcha-libre-crashes-android
15. Angry Birds aim arc: https://forum.babylonjs.com/t/angry-birds-style-path-prediction/6372
16. Northeastern on Wordle: https://news.northeastern.edu/2022/01/21/what-makes-wordle-so-g-r-e-a-t/
17. Streak design: https://yukaichou.com/gamification-analysis/streak-design-gamification-motivation-burnout/ ; https://smashingmagazine.com/2026/02/designing-streak-system-ux-psychology/
18. Juicy Beast press page (Casual Connect 2011 postmortem video): https://juicybeast.com/press/ ; Pixelary lessons (partial): https://www.reddit.com/r/RedditEng/comments/1h5yc05/lessons_from_making_rpixelary
