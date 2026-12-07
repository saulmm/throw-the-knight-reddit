# Yetisports research

Bracketed numbers refer to the source list. "Proposal" marks our tuning values. "Memory" marks play recollection that no source confirms. For juice, camera and field objects, see `launcher-design-research.md`.

## 1. Facts

**Origin.** Chris Hilgert made the first game, a yeti that bats a penguin, in four days for the membership site 1moregame.com [3]. The game went online on 19 January 2004 [1][2]. It had no title and no brand. The only text was "1978 Reinhold + Yeti" on a rock, a joke about Reinhold Messner [3][9]. The official site later named Hilgert and Edelweiss Medienwerkstatt (Austria) [3].

**Spread.** A friend of the creator sent the link to a mailing list. It reached Slashdot on 18 January, Europe on 19 January and the USA on 21 January [3]. Index.hu reported lost productivity at Microsoft and Novell [3] (not verified). Forum score threads started on 21 January (Operation Sports), 30 January (AnandTech) and 31 January (PLUG) [10][11][12]. The file was a single SWF, so other sites re-hosted it and modders made clones such as "Bloody Pingu Throw" [2][9][14].

**Scale** (publisher or fan claims, none audited): 21 million games and 3.2 million unique clients in the first three days of Part 5 [4]; "more than 300 million" plays per month (June 2004) [4]; "over 100,000 bored office workers every day" (about 2009) [13]; 300 million users since 2004 [7]. Server load stories: none found (not verified).

**Office competition was the product.** In June 2004 Edelweiss sold at most 100 licences per part. Each licence gave a company a localised high-score database for its own competition [4].

**Parts and mechanics** [1][7][8]:

| Part | Date | Mechanic |
|---|---|---|
| 1 Pingu Throw | 19 Jan 2004 | Click 1: penguin jumps off an ice wall. Click 2: yeti swings. Timing sets the angle. |
| 2 Orca Slap | 12 Feb 2004 | An orca flips a penguin up. Click to hit it with a snowball into a target. |
| 3 Seal Bounce | 18 Mar 2004 | Two clicks: the yeti spins and releases. Seals on the walls bounce the penguin higher. Five throws, summed. |
| 4 Albatros Overload | 29 Apr 2004 | A stomp launches the penguin onto an albatross. The player flaps, which drains energy. |
| 5 Flamingo Drive | 17 Jun 2004 | Golf with a flamingo club. Five shots. Animals and terrain change the outcome. |
| 6 Big Wave | 2 Sep 2004 | Arrow keys, surfing on a shrinking wave. |
| 7 Snowboard Freeride | 14 Oct 2004 | Race against 10 penguins, tricks on jumps. |
| 8 Jungle Swing | 4 Apr 2005 | Timed jumps between branches. |
| 9 Final Spit | 7 Jul 2005 | A llama spits at penguins. Planned as the last part. |
| 10 Icicle Climb | not dated | Throw 12 icicles into a cliff so penguins climb. |

Stage Dive (15 Sep 2004) was a ten-click special stage. Release rhythm in 2004: one new part every 5 to 7 weeks. Ylympics combined Parts 1 to 5 with a total score [1].

**Remakes.** Pingu Throw Second Edition added mid-air rotation of the penguin [2][9]. Giant Bomb dates it 2005, Wikipedia lists a "Pingu Throw SE" PC remake in 2010 (sources disagree). Later versions: Yetisports Deluxe (PC/PS1, 2004), World Tour (2005), Arctic Adventures (PC/PS2/Xbox, 2005), Penguin Party Island (Wii, 2010), a PSP mini (2009), iOS from 2009, and iOS/Android Collections [1][2]. The 3D console games scored badly (PC Games 3/10, OXM UK 4/10) [1]. A 2015 review called the iPhone collection "no fun at all" compared with the browser originals [15].

**What the creator said.** I found no interview with Hilgert. The only publisher quotes are about licensing [4]. Every "why it worked" claim below is inference from players and reviewers.

## 2. Pingu Throw, second by second

Confirmed by sources: the two clicks, the jump, the falling penguin, the swing, timing that sets the angle, outcomes of far, short or a full miss, face-plants, bounces, a slide, and a score with one decimal [2][10][11][16][17]. Durations are memory estimates (not verified).

1. **Before the input.** A static snow scene. The penguin stands on the top of an ice wall, the yeti waits below with a club. No menu, no text needed. "You can click anywhere" [16].
2. **Click 1.** The penguin jumps and falls past the yeti. The fall takes about 1 s (memory).
3. **Click 2, the only skill.** The yeti swings at a moving target. Early or late timing changes the launch angle [2]. Too far off gives a total miss [17]. There is no power bar and no aim [18].
4. **First 500 ms after the hit.** The penguin leaves fast, at the angle the timing gave. The player knows at once if the hit was good: low and fast, or a "high trajectory and a face-plant" [16].
5. **Flight.** A few seconds, the camera follows. Nothing to do.
6. **Landing and slide.** The penguin bounces and slides on its belly. On mobile, a slide instead of a nose-dive "adds a significant amount" [8]. The slide is where most of the variation lives.
7. **Score.** One number with one decimal, for example 539.1 or 573 [10][11].
8. **Restart.** One click. The penguin is back on the wall.

One attempt took about 8 to 12 s (memory). Players reported scores "after a few tries" and play "since this morning" [11][16]. Good scores clustered at 475 to 593 [10][11], so the decimal mattered. Results varied a lot near the edge of the window: "a whole lot of misses and short face plants before I finally got the timing right again" [16]. The physics depended on frame rate, so a slow machine gave over 1000 [12]. Players treated that as a secret trick.

**Comedy and surprise.** The premise, the face-plant, the whiff, the belly slide, the hidden Messner joke [3][9].

## 3. Why it was compelling

**P1. Zero friction.** No title screen, one click to start, one to retry [16].
- R1. From the end of the slide to a live crank: at most 600 ms on practice and 1 s on scored throws (proposal).
- R2. The crank starts to turn when the post opens. The first tap is the first input.

**P2. One input, hidden depth.** A single timing against a falling body. The angle is the only output, and it reads at once [2][18].
- R3. Make the angle tap the "real" skill and the power tap forgiving (see section 6).
- R4. Show the launch quality inside the first 300 ms: a "PERFECT"/"GOOD"/"LOW" stamp at the hit, before the flight.

**P3. A readable number to beat.** One decimal number. Players posted it as text [10][11].
- R5. Show distance with one decimal everywhere: HUD at stop, card, comments (1,487.3 m).

**P4. Legible near misses.** The player saw why a throw failed: too high, too low, missed [16].
- R6. At the stop, show the best-throw ghost flag and the gap: "−12.4 m to your best".

**P5. Slapstick.** Face-plants and belly slides [16], "oddly satisfying" [17].
- R7. Give the flier three landing poses by impact angle: face-plant (steep), belly slide (shallow), tumble (fast). Give the operator three reactions by result relative to the player's best.

**P6. Short sessions.** "Could be played for two minutes or two hours" [17].
- R8. One throw, start to card, in 15 to 25 s. A daily session of three throws under 2 minutes.

**P7. Shareable scores and office competition.** Forum threads of numbers [10][11][16]; company licences with local tables [4]; global ranks ("ranked #103", "obsessed" with the top 1000) [5].
- R9. Rank tiers with round edges: "Top 1000", "Top 100", "Top 10" in today's post.

**P8. Sound.** No source describes the sounds (not verified). Memory: a hard club crack and a soft snow thud.
- R10. The hammer hit sound has two layers. The perfect hit has a third, higher layer.

**P9. "Just one more".** A retry cost less than the last miss hurt.
- R11. Practice has no result card, only the distance stamp and a "throw again" state under the thumb.

## 4. What the sequels added

| Addition | Part | Result |
|---|---|---|
| Second input in the air: limited flaps that drain energy | Albatros Overload | Kept in every collection [1][7]. Limited flaps are a known good shape. |
| Bounce off animals | Seal Bounce | Players found the sum of 5 throws tense and posted totals all night [5]. |
| Aim at a target with variable hits | Orca Slap | Players called it "HARD!!!" and did not know what to aim for [5]. |
| Rotate in mid-air | Pingu SE | Not enough evidence on reception. |
| Several shots and hazards | Flamingo Drive | 21M plays in 3 days, but the launch spike may be cumulative hype [4]. |
| Arrow-key control | Big Wave, Snowboard | Moved away from one button. No evidence of the same pull. |
| 3D, campaigns, multiplayer | Arctic Adventures | Bad reviews [1]. |

**Lessons.** An added input works when its cost (energy, flap count) and its goal (stay up) are visible. It fails when the goal is unclear (Orca Slap) or the one-button feel goes (3D games). Every successful part kept "launch, then watch the number grow".

**Compared with our flap and dive.**
- Too little: none. Flap charges are Albatros Overload in its proven form.
- Too much: flap, dive, slam, combo, fever and star lines all arrive in the first throw. The player has no idle moment to watch the number.
- R12. On the first throw of a new player, hide stars and the combo counter. Show only the distance and the flap charges. Show stars from throw 2, the combo from the first combo of 3.
- R13. Keep the dive. Do not add steering or rotation. Pingu SE added rotation, and no source shows that it improved the game.

## 5. Scoring and comparison

Formats: a single best distance (Pingu Throw), a sum of five throws (Seal Bounce, Flamingo Drive), a total across parts (Ylympics), and global ranks (by April 2004) [1][5].

What made people post: a plain decimal number, a rival's number in the same thread ("I wanna see proof") [11], and rank milestones [5]. The sum format made stories: "got greedy... choked on the fourth and fifth throws" [5].

**For us.**
- R14. Keep best-of-three as the score. It is forgiving, and a whiff does not ruin the day. Add the sum story on the card: show all three throws, with the best one bold. Example: `Day 42 · 1,487.3 m (612.0 · 1,487.3 · 903.8) · Top 8%`.
- R15. Throw 3 gets a "last throw" banner and the gap to the player's best in the HUD before the tap.
- R16. Practice shows its distance with a "practice" tag, never in comments or ranks. It is the infinite retry loop of the original.
- R17. The comment from the game contains the number first. Readers compare numbers, not images.

## 6. Feel details, cheap to build

**Timing windows.** No source gives milliseconds for Pingu Throw (not verified). Our current values in `src/client/tuning.ts`: power period 1.5 s, ease 1.6, top zone from 0.9. The top zone then lasts about 96 ms per cycle (2 × 0.75 s × (1 − 0.9^(1/1.6))). Angle period is 1.7 s, lock 0.25 s.
- R18. Perfect window 90 to 120 ms, good window 250 to 300 ms (proposal). A total cycle of 1.2 to 1.5 s gives about 2 tries per second of waiting.
- R19. Shorten the angle period to 1.3 s (proposal). The worst-case wait before tap 1 then falls from 1.7 s to 1.3 s.

**The hit and the pause before it.** The whole reward lived in one contact frame, after a natural 1 s build-up of the fall (inference, memory).
- R20. Hit-stop 90 ms normal, 140 ms perfect, as in the launcher file.
- R21. Keep the 0.25 s lock pause. Add a 1-frame anticipation pose to the hammer at the top.

**The slide and last metres.** Most variation came from bounces and the slide [2][8].
- R22. Slide length 1.5 to 3.0 s. Friction rises as speed drops, so the last 5 m take about 0.8 s. The counter ticks in 0.1 m steps in this part.
- R23. When the flier stops within 15 m of a bomb or the best-throw flag, play 0.5x time for the last 600 ms.

**The counter.** One decimal, live during the flight, large. At stop: hold 300 ms, then a stamp (proposal).

**Poses and reactions.** See R7. Reactions cost a few sprite frames each.

## 7. Why people stopped

- Repetition: "once you've played it a couple of times, the amusement has run its course" [18].
- No progression: "nothing unlocks" [18].
- Luck and noise: misses and face-plants near the window edge [16]. Frame-rate physics made scores unfair between machines [12].
- Thin content: "a little too sparse" [8].

The publisher answered with a new part every 5 to 7 weeks (section 1).

**Fixes in a daily format.**
- The shared daily field is a new "part" each day. Make each field differ visibly in the first 5 s (first bomb place).
- Fixed-tick simulation and server replay already remove the frame-rate unfairness.
- Missions give a second goal without new controls. Include one that a weak throw can meet ("slam one bomb").
- R24. One modifier day per week. Other days only change the field.

## 8. Ten most valuable changes, ranked

1. **One-decimal distance everywhere (small).** Scores were posted with one decimal; it splits ties and makes a 0.4 m win a story [10][11]. Rule: `1,487.3 m` in HUD, card and comments.
2. **Instant retry (small).** Zero friction was the core [16][17]. Rule: 600 ms from stop to live crank in practice, 1 s on scored throws; the crank turns on post open.
3. **Quiet first throw (small).** Too many systems at once. Rule: a new player's first throw shows only distance and flap charges.
4. **Hit verdict in 300 ms (small).** The swing result read at once [16]. Rule: PERFECT/GOOD/LOW stamp at the hit, with the extra sound layer.
5. **Shorter aim (small).** Two sweeps are slower than one click on a falling penguin. Rule: angle and power periods 1.3 s, perfect window 90 to 120 ms.
6. **Slide finish (small).** The slide carried the variation [8]. Rule: slide 1.5 to 3.0 s, last 5 m in about 0.8 s, 0.5x time near a bomb or the best flag, gap in numerals.
7. **Landing poses and operator reactions (medium).** Face-plants and belly slides were the comedy [16]. Rule: 3 landing poses by impact angle, 3 operator reactions by result against the player's best.
8. **Result card with all three throws (small).** The sum format made stories [5]. Rule: show three numbers, the best in bold, plus a rank tier.
9. **Rank tiers and the "last throw" moment (medium).** Rank milestones drove late-night play [5]. Rule: Top 1000/100/10 for the day; banner and gap to best on throw 3.
10. **Weekly modifier day (medium).** The 2004 cadence of new parts kept players [1][4]. Rule: one modifier day per week, the same for all players.

**Design risks against the Yetisports pull.**
- Slow start (two sweeps, 0.25 s lock): changes 2 and 5. Too many systems on screen: change 3.
- No idle moment in flight: keep flap charges at 3 or fewer, so the player also watches.
- No comedy of failure (a weak hammer still flies far): the LOW stamp and a face-plant give the joke without a lost throw.

Not verified: all durations in section 2 (memory), the sound design of the original, server load stories, any Hilgert quote about design, the Second Edition date, whether forum score threads used the official build, and all proposal values.

## Sources

1. Wikipedia, Yetisports: https://en.wikipedia.org/wiki/Yetisports
2. Giant Bomb, Yetisports (game): https://www.giantbomb.com/games/3030-30109/
3. Index.hu, 20 April 2004: https://index.hu/tech/net/pingu0420/
4. Pressetext, Edelweiss press release, 23 June 2004: https://www.pressetext.com/news/yetisportsorg-opens-up-to-other-websites.html ; https://pressetext.com/news/na-20040623025.html
5. Straight Dope forum, April–May 2004: https://boards.straightdope.com/t/yetis-not-just-for-penguin-smacking-anymore/242871
6. Internet Archive, full Flash collection: https://archive.org/details/yetisports-full-collection
7. Yetisports fan site: https://yetisports.org/
8. PocketGamer, Games Pack Vol. 1 review: https://www.pocketgamer.com/yeti-sports-games-pack-volume-1/review
9. Kotaku game page: https://kotaku.com/games/yetisports
10. Operation Sports forum, January 2004: https://forums.operationsports.com/fofc/archive/index.php/t-20538.html
11. AnandTech forum, 30 January 2004: https://forums.anandtech.com/threads/how-far-can-you-hit-the-penguin.1248237/
12. PLUG mailing list, February 2004: https://lists.plug.org.au/pipermail/plug/2004-February/050457.html
13. PocketGamer, Yetisports 1 Lite: https://www.pocketgamer.com/yetisports-1/iphones-yetisports-1-sees-the-lite
14. JayIsGames, 11 April 2004: https://jayisgames.com/review/penguin-sports.php
15. appgefahren, 10 March 2015: https://www.appgefahren.de/yetisports-fuer-iphone-ipad-ist-ein-reinfall-130837.html
16. Physics Forums thread (mixed versions): https://www.physicsforums.com/threads/smack-the-penguin-test-your-skills-have-fun.102874/page-4
17. WhatCulture, games played in IT class: https://whatculture.com/gaming/10-games-we-all-used-to-play-in-it-class?page=5
18. The Pixel Empire, Yetisports Deluxe (PS1) review: https://www.thepixelempire.net/yetisports-deluxe-ps-review.html
