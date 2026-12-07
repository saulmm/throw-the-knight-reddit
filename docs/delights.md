# Delights: more stuff to enjoy

A design document. No code changed. It adds to `docs/fun-roadmap.md` and does not repeat it. Where an idea sharpens a planned feature, it says so.

Grounding: `CLAUDE.md`, `docs/review/REVIEW.md`, the research files, `src/shared/sim/` (tuning, field, events), `src/client/greybox/GreyBox.ts`, and captures of `/game.html` and `?demo=fever|short|spring` at 390x700.

Legend for each idea:
- **Cost**: S = under half a day for one developer, M = one to two days, L = more (with the reason it may still be worth it).
- **Score**: C = cosmetic only, never touches distance. T = a side number or tie-break, never the daily score. D = part of the deterministic sim, the same for every player that day, verified by the server replay.
- Deps names what exists or is planned. Risk names the main danger.

## What the game lacks today

The core works: a calm aim, clean arcs, big blasts, eight zones. But a throw has almost nothing to find, own, or tell.

- **The world does not notice the knight.** The windmill in the Mill Fields has a face and does nothing (capture `fever-9000`). Bombs have two-dot faces and a static body (review defect 20). High frames are the knight, three stars, and blue sky (`spring-3000`).
- **Every throw is the same kind of throw.** No choice before the throw changes the plan. Missions are the only goal besides distance. The three scored throws feel like one throw done three times.
- **The rewards are too rare to feel.** Fever: 0 of 840 active bot throws. Combo 3: 7 % (review defect 2). A system a player sees once a week is clutter.
- **There is nothing to discover.** No secret, no rare event, no named trick, no "did you see that?". Nothing gives a Reddit comment a story besides a number.
- **A third of each throw has no input.** 33 to 40 % of a throw is on the ground with nothing to do (review defect 7). The slide is the best suspense in the game, but the stretches before it are dead time.
- **The day leaves no marks besides craters and flags.** The craters already persist through the day. That is the strongest unused idea in the build: the field could remember everything.
- **The result card is a list** (review defect 23). It has no picture, no stamp, no story, and no reason to come back tomorrow besides the streak.

The owner asked for perks and power-ups. They answer the second and third points directly, so vein 8 carries the most weight in the ranking.

---

## Vein 1. Surprise and discovery

**1. The Hidden Cellar.** One bomb per day hides a trapdoor under its crater.
- Rule: the generator marks one ground bomb in zones 2 to 4 (`dailyRng(day, 'cellar')`). After it is blasted, its crater shows a wooden hatch. If a later throw that day comes to rest, or touches the ground at under 25 m/s, within 3 m of that crater centre, the knight drops in. He then pops out of a well 60 m further at 30 m/s and 40 degrees, with a "boing" and soot on his face.
- Payoff: throw 1 sets up throw 2. Players argue in comments about which bomb has the cellar. A sticker the first time.
- Cost M. Score D (craters are already part of the sim state; the cellar rule reads them). Deps: persistent craters, `fieldForDay`.
- Risk: a player who never blasts that bomb never sees the cellar, which is fine. It is the same rule for all, so it is fair.

**2. The Goose Line.** On some days a V of geese crosses the high sky. The lead goose carries the knight.
- Rule: on about 1 day in 5 (seeded), a goose line sits at 45 to 70 m altitude in zones 3 to 6. Touching the lead goose: carry for 2.5 s along a flat arc of +80 m, then release at 25 degrees and 45 m/s. The other geese honk in order, which makes a short tune.
- Payoff: rewards going high, which the owner wants ("things worth going up for"). It is a carry beat, the kind that "made the game feel a lot better" in the launcher research.
- Cost M. Score D. Deps: the geese art planned for the high bands.
- Risk: distance targets. Thin the bombs under the goose line by one.

**3. The Moon Barge (13th of each month).** On the 13th, a slow wooden sky-barge with a fishing hook drifts in the high sky of the Moor.
- Rule: date from the day string, so the server agrees. The hook catches the knight within 2 m, reels him up for 1 s, the barge sails 150 m, and the hook drops him. On other days the barge is a far silhouette.
- Payoff: a monthly event that the subreddit counts down to. The splash shows a moon icon on the 12th.
- Cost M. Score D.
- Risk: one strong day per month moves the monthly averages. Accept it: it is the same for everyone that day.

**4. The commander oversleeps.** Sometimes the aim screen opens with the commander asleep against the catapult wheel.
- Rule: 1 in 25 first visits of a day (client random, so not the same for all; harmless). Snore bubbles. The first tap wakes him with a jolt; his helmet spins on his head; he salutes and turns the crank. The tap does not lock the angle.
- Payoff: a "this happened to me" comment. A sticker.
- Cost S. Score C. Deps: commander redraw (review defect 8).

**5. The Plop.** The weakest possible launch has its own gag.
- Rule: power under 5 % of the gauge and angle under 15 degrees. The knight flops 4 m into the castle's water trough with a splash and a single bubble. The commander does not look.
- Payoff: the "I Surrender" flag (throw of 15 m or less) gets a scene. A sticker.
- Cost S. Score C (the distance is what the sim gives; this is presentation).
- Risk: none. It costs a scored throw only for players who try it on purpose.

**6. The Idle Ladder.** Doing nothing on the aim screen escalates.
- Rule: at 10 s the commander taps his foot (roadmap item). At 30 s he sits on the catapult frame. At 60 s he takes out a sandwich. At 120 s the knight climbs out of the bucket and naps in the grass. Any tap resets the scene to aiming, with a hurried scramble back.
- Payoff: rewards curiosity. People leave the tab open and come back to a picnic.
- Cost S. Score C.

**7. The Hat Bomb.** One bomb per day wears a tiny hat.
- Rule: seeded, one per day, in zones 1 to 6, the hat type from a list of 12 (straw hat, nightcap, tiny crown, chef's toque, bonnet, and so on). Blasting it sends the hat onto the knight for the rest of the throw.
- Payoff: a daily hunt with a visible clue. The splash shows today's hat as a silhouette: "who has the bonnet?".
- Cost S. Score C (the hat bomb is a normal bomb in the sim).

**8. Lost and found.** The knight's things from earlier throws stay in the field.
- Rule: each face-plant drops his plume or a gauntlet where he landed (client, per player). A later throw that passes within 2 m picks it up: "+1 plume" and a 3-star bonus.
- Payoff: a reason to aim at your own old landing spots. Funny when the knight wears three plumes.
- Cost S. Score C (stars are currency, not distance).

**9. The Edge Register.** Reaching the rim of the world adds your name to a book.
- Rule: a throw that passes 2,800 m (under 1 % of throws) shows a mailbox at the rim landmark. The knight drops a letter in. The server stores the name in the day's register (max 50). The splash shows "3 knights signed the Edge Register today".
- Payoff: the finale is a club, not a wall.
- Cost S to M. Score T (a list, not a score). Deps: server field `edge` in the day summary.

**10. Upside-down day (1 April only).** The commander launches and the knight works the hammer.
- Rule: date check, presentation only: the two sprites swap roles. The sim is unchanged.
- Payoff: a one-day joke that people screenshot.
- Cost S once the commander has the knight's frames, else M. Score C.

**11. The Rare Critter Table.** Small creatures show up rarely and react.
- Rule: per throw, client random, each about 1 in 40: a mole looks out of a crater and claps; a cow on the moor turns its head the whole way as the knight passes; a fen frog catches a star with its tongue; a crab on the storm coast raises a tiny sign "10/10". Never in the play band, never hit.
- Payoff: each one is a sticker (idea 37). "Found by 2.1 % of knights" makes them talk.
- Cost S each after the first. Score C.
- Risk: clutter. Keep at most one critter on screen and none behind the knight.

## Vein 2. Moment-to-moment toys

**12. Scatter the flock.** Small birds on fences and posts lift off when the knight passes.
- Rule: within 12 m, they burst up in a spiral and settle 3 s later. A direct pass through the flock: a feather puff and a "chirp" chord. The 100 m post in every zone has one fat pigeon (see idea 55).
- Payoff: the world notices him. Cheap and constant.
- Cost S. Score C.

**13. Laundry lines.** In the Village, washing lines hang across the flight band.
- Rule: 1 to 2 per day, seeded, at 6 to 14 m. Passing through one: the knight wears a random item (sock on the plume, a shirt as a cape, long johns on the helmet) for the rest of the throw. No speed change.
- Payoff: a costume gag on the most watched sprite. Screenshot bait.
- Cost S (four overlay frames). Score C.

**14. Grab the pennant.** Earlier-throw flags already get knocked flat. Now the knight can steal their pennants.
- Rule: passing within 1.5 m of a flag top in the air takes the pennant. He holds it up like a trophy for 1 s, then it streams from his back. Each pennant gives 3 stars. Your yesterday's-best flag gives 10.
- Payoff: turns the flags into small targets. Rewards a low line.
- Cost S. Score C (stars only). Deps: `flagKnock` in `GreyBox.ts`.

**15. Rain clouds that plant flowers.** Low grey clouds burst into rain when the knight flies through.
- Rule: 2 to 4 low clouds per day at 20 to 35 m. Flying through one: a rain stripe falls for 2 s. Where the rain lands, flowers grow on tomorrow's field for this player (stored locally). Hitting the same cloud on three days grows a sunflower.
- Payoff: a small personal garden along the route. A reason to come back.
- Cost M. Score C.
- Risk: none for fairness; local only.

**16. Chapel bells in order.** Three small bells hang from posts in the Village at three heights.
- Rule: each bell rings a note when touched (C, E, G). Ringing all three in one throw, in any order, plays a chord and gives one push charge. In order low to high: a full jingle and two charges.
- Payoff: a mini-puzzle for skilled players. Sharpens the planned bell tower: the small bells lead up to it.
- Cost S to M. Score D (bells give charges).

**17. Scarecrow high-five.** The Mill Fields scarecrow raises an arm when the knight comes low.
- Rule: passing within 2 m of the scarecrow's hand under 4 m altitude: a clap sound, the scarecrow spins once, straw flies.
- Payoff: a small reason to fly low early.
- Cost S. Score C.

**18. Crater drums.** Old craters play notes.
- Rule: each ground contact inside an earlier crater bowl plays a note pitched by the crater's depth. A bounce chain across three craters plays a tune.
- Payoff: the day's craters become an instrument. Players notice it on throw 3.
- Cost S. Score C. Deps: crater list (exists).

**19. Mud and soot.** The knight gets dirty and clean.
- Rule: a slide through a fen puddle makes him mud-brown from the knees down. A blast blackens his face with soot for 2 s (two white eyes blink). A rain cloud (idea 15) washes him.
- Payoff: continuity across the throw. Costs one palette swap per state.
- Cost S. Score C.

**20. Sky lanterns at the Edge.** Unlit paper lanterns hang in the Edge sky.
- Rule: touching one lights it; it rises and joins a slow line of lit lanterns. The splash shows how many lanterns the whole subreddit lit yesterday.
- Payoff: the Edge feels like a destination. Community count (idea 41).
- Cost S. Score C.

## Vein 3. Skill expression and mastery

All techniques share one support: the **stamp sheet**. A technique shows a one-word callout in flight (one per throw besides combo words, as the roadmap rule says) and a wax-seal stamp on the result card. Each stamp counts once per day. The server can confirm each one from the replay events, so stamps can appear in comments and flair.

**21. The Stamp Sheet.** The support for ideas 22 to 30.
- Rule: a pure function `techniques(events, state trace)` in `src/shared/`, run by the client and the server. Result card: a row of up to 6 stamps, gold for a first-ever, red otherwise.
- Payoff: a visible record that "I did a thing". Mission kinds can reuse it.
- Cost S to M. Score T.

**22. Skimmer.** Three shallow ground contacts in a row without a roll.
- Rule: three `groundHit` events whose landing angle is under the shallow limit (`GROUND.shallowTan`) and no rolling between them. Callout "SKIMMER". At 5: "SKIMMER x5".
- Cost S.

**23. Hammerfall.** Three slams in one air chain.
- Rule: three `blast` events with `slam: true` and no unforgiven ground contact between. Callout "HAMMERFALL".
- Cost S.

**24. Moon Shot.** Climb over 120 m.
- Rule: `maxHeight >= 120`. Callout when he passes 120 m, with the high band's stars. "Moon Shot and land a blast" is the gold version.
- Cost S.

**25. Close Shave.** A blast while skimming the ground.
- Rule: a blast where the knight's base was under 1.0 m over the terrain and falling. Callout "SHAVE".
- Cost S.

**26. Bare Hands.** Beat your earlier best today with zero pushes.
- Rule: no `tap` events and distance greater than the day's previous best. Callout on the stop: "BARE HANDS".
- Cost S.

**27. The Kiss.** Stop just short of a bomb.
- Rule: the rest position is within 0.5 m of a ground bomb's edge. "KISS". Within 0.1 m: "SMOOCH". Feeds signature idea A (the Margin).
- Cost S. Deps: `gapToBomb` (the cosmetics doc asks the server for it already).

**28. Gatecrasher.** Carry fever through a zone gate.
- Rule: fever active when x passes a zone start. Callout "GATECRASHER". Needs the combo fixes of review defect 2 to be reachable.
- Cost S.

**29. Midas.** Hit the golden bomb in a combo of 3 or more.
- Rule: `jackpot` event with `combo >= 3`. Callout "MIDAS", gold coins rain for 1 s.
- Cost S.

**30. Threaded.** Fly through the planned windmill between two sails without touching.
- Rule: pass the windmill's x within its sail radius and get no windmill event. The miller's hat flies off. Sharpens roadmap item 2.2: the windmill rewards a miss as well as a hit.
- Cost S after the landmark.

## Vein 4. Reasons to return and to talk

**31. Today's Margin board.** See signature A.

**32. The Rival Flag.** The player one rank above you plants a flag with their name in your field.
- Rule: after `api.leaderboard()`, take the row ranked just above the player and draw a flag at its distance with a `u/name` tag. Knocking it over in flight: "OVERTAKEN" and a short fanfare. At the top, the flag is the player ranked second (defend it).
- Payoff: one human target that changes as you climb. Strongest community hook for a launcher in the research (field flags of other players).
- Cost M. Score C. Risk: names only, from Reddit usernames; hide the tag for players with a hidden name.

**33. The Daily Rumour.** A one-line riddle about the golden bomb.
- Rule: built from a template and the seed: zone, height band, and neighbour. Examples: "The gold one naps where the bells go quiet." "Look up, past the second mill." Shown on the splash and on the aim screen under the date. 24 templates per zone.
- Payoff: a reason to plan an angle. A comment thread to argue in.
- Cost S. Score C.

**34. The Wanted Poster.** One bomb per day is "wanted".
- Rule: seeded, in zones 2 to 5. A small poster on the camp sign shows its silhouette and its zone. Blasting it: 15 stars and a "BOUNTY" stamp.
- Cost S. Score C (stars).

**35. Postcards.** The first gate of each zone each week gives a postcard.
- Rule: when the knight crosses a zone gate for the first time in an ISO week, the client stores a 3:2 frame of that moment (the knight, the gate, the zone backdrop). Eight per week, in an album. The frame design changes each week.
- Payoff: a collection that resets weekly, so it never runs out.
- Cost M. Score C. Risk: storage. Store the throw record and the tick, not the image; render again on demand.

**36. Streak candles.** Days played are candles in the castle window.
- Rule: one candle per day played this month. A missed day leaves a candle unlit but does not break anything. Seven in a row: the commander pins a medal on his chest. Thirty: the castle gets a banner. One rest day per week keeps the streak, as the research recommends.
- Payoff: streaks feel like decoration, not a debt.
- Cost S. Score C. Deps: streak bitfield (exists).

**37. The Sticker Book.** Every rare thing has a slot.
- Rule: about 40 slots: critters (11), secrets (1, 2, 3, 4, 5, 7, 10), techniques (22 to 30), and power-up firsts (vein 8). Unfound slots are silhouettes with a hint. The server counts the share of players who found each one: "found by 3 % of knights".
- Payoff: a long goal that is about curiosity, not grinding.
- Cost M. Score C. Deps: a small server counter per sticker.

**38. Found Today.** One sticker per day is "today's secret".
- Rule: the server picks one sticker per day from a list of findable ones (seeded). The splash shows its silhouette and live share: "Found by 4 % so far". Finding it today gives a gold border on that sticker.
- Payoff: the whole subreddit hunts one thing. Comments fill with hints.
- Cost S after idea 37. Score C.

**39. Yesterday's Champion.** A small statue at the camp.
- Rule: a wooden statue of a knight with yesterday's winner's name and distance on the plinth. If you were the winner, the statue has your loadout.
- Cost S. Score C.

**40. The Guard's Wager.** See vein 7, idea 57.

**41. The Pilgrimage.** The subreddit's total distance walks toward a landmark.
- Rule: the server sums all scored distances (it already has them). A long strip on the splash shows the total moving across a map of far-off places: "the next village: 4,120 km". Each place reached unlocks a cosmetic for everyone the next day (a castle banner, a commander hat) and starts a new leg.
- Payoff: a shared goal with a visible map.
- Cost M. Score C.
- Risk: never unlock anything that changes distance; keep it cosmetic.

## Vein 5. Reddit-native hooks

**42. Auto-titled replay posts.** The server writes the title from the throw's facts.
- Rule: a fixed template list, filled from the stamps and the result. Examples: "Day 12: u/x skimmed 5 times and kissed a bomb at 0.08 m (1,204.7 m)". "Day 12: u/x rode a goose into the Fen (811.4 m)". No free text, so no moderation load.
- Cost S. Score C. Deps: `api.share`, the stamp sheet.

**43. The result line with glyphs.** One pasteable line per day.
- Rule: `Day 42 · 1,487.3 m · 🏰🌾🏘🌲🌫⬜⬜⬜ · 🃏 Waxed Armour · 💋 0.3 m · top 12 %`. Zones as emoji, the perk card, the best stamp, the Margin.
- Payoff: comments become comparable at a glance. The perk shows the strategy.
- Cost S. Score C.

**44. The funniest frame.** The game picks the best moment and makes a card.
- Rule: a score per tick: highest combo blast, biggest face-plant, smallest stop gap, the goose ride. Store the tick. The share post opens at that frame with the stamp and distance, then plays the replay.
- Payoff: a replay post that starts at the joke, not at the catapult.
- Cost M. Score C.
- Not verified: whether a custom post can show a still image in the feed before tap. If not, the splash of a replay post can draw the frame itself (it already draws daily art).

**45. Photo mode.** Freeze and scrub after the stop.
- Rule: on the result of any throw, a camera icon. Tap: the last throw replays from the funniest frame; drag to scrub ±2 s; the HUD hides; the commander holds a picture frame at the corner.
- Cost M. Score C.

**46. Vote tomorrow's twist.** The result card offers two twists for tomorrow.
- Rule: two candidates from the seed. One vote per player. The server freezes the winner at 00:00 UTC, with the placements freeze. The splash says "Bouncy won 61 %".
- Payoff: a reason to come back: "my vote won". Comments argue.
- Cost M. Score D (the twist is the same for all). Deps: roadmap twists. Risk: low turnout days. A tie uses the seed.

**47. Call your shot.** Before throw 3, claim a zone.
- Rule: optional. Tap a zone icon on the aim screen. The game's comment then says "Called the Fen. Reached the Moor." or "Called the Fen. Did not." The claim is in the server summary, so the text is built by the server.
- Payoff: the comment is a story with a setup and a punchline.
- Cost S to M. Score C.

**48. Flair for the rarest find.** The user flair shows the rarest sticker owned.
- Rule: a fixed list of flair texts, one per sticker rarity tier ("🪿 Goose Rider", "💋 Bomb Kisser", "🕳 Cellar Dweller"). The player chooses among owned ones. Streak flair stays as the default.
- Cost S. Score C. Deps: `setUserFlair` (exists). Not verified: whether the app account can set many distinct flairs.

**49. Replay challenges.** A replay post of an old day can be played in practice.
- Rule: on a replay post, after watching, a "Try this day" button plays that day's field and perk hand in practice mode. Never scored.
- Cost M. Score C.

## Vein 6. Juice on what exists

Each line is one or two small additions to one moment, grounded in the captures.

**50. Aim.** The crank ratchet clicks, and the click pitch rises with the angle. The dotted arc twinkles from the bucket to the landing once per sweep, so the eye follows it. At the extremes of the sweep the commander leans with the arm. Cost S. Score C.

**51. Launch.** On PERFECT, the castle bell rings once and the commander's helmet pops up and lands back. The empty bucket wobbles three times after release. On LOW, a single "plink" and the commander winces. Cost S. Score C. Deps: review defect 11 (the hit-stop and camera kick come first).

**52. Push.** A ring of air stays where the push happened for 300 ms, so a player sees where he pushed from. Consecutive pushes rise in pitch. The cape whips up for 4 frames. The HUD gem on the PUSH button pops out of its socket with a "tick". Cost S. Score C.

**53. Dive.** A falling whistle that rises with speed. The knight tucks into a ball. His shadow sharpens and shrinks as the ground nears, so the player can time a slam. Bombs below him open their eyes wide. Cost S. Score C.

**54. Blast.** The bomb's last frame before contact is a face of pure alarm. Neighbour bombs within 30 m flinch and look toward the blast. The fuse cap flies off and lands later, bouncing twice, with a tiny "tink". Cost S. Score C.

**55. Combo.** Each combo step plays the next note of a scale, so a combo is a melody. The plume grows one pixel taller per step and catches fire at fever. At combo 3 the far castle fires one firework. Cost S. Score C.

**56. Fever, stars, landing, slide, stop, result.**
- Fever: grass tips the knight passes toast to brown; bombs ahead sweat one drop. Cost S.
- Stars: a line plays an arpeggio, its last star a chord; collected stars orbit him for 0.3 s and then fly to the HUD. Cost S.
- Landing: face-plants leave a knight-shaped imprint in the ground that stays all day, like the craters (signature C). Cost S.
- Slide: the slide carves a groove that stays all day; the grass sprays at the sides. Cost S.
- Stop: the knight pulls a little flag from his back and plants it himself, then sits on the ground. Cost S.
- Result: the three throw helmets stamp down like wax seals, the best one gets the crown, and stamps (idea 21) follow in a row. Cost S.

## Vein 7. Humour and running gags

**57. The Guard's Wager.** A guard on the castle wall bets on each throw.
- Rule: before each scored throw, he holds up a wooden card with his guess (seeded from the day and the throw number, between 0.6x and 1.2x of the player's best today, or 300 m on throw 1). Beat it: he drops a coin bag (10 stars) and throws his hat down. Miss it: he cheers and pockets the money.
- Payoff: a second, personal target on every throw, with a character.
- Cost S. Score C.

**58. The commander's patience.** He changes through the three scored throws.
- Rule: throw 1: a proud salute. Throw 2: a tighter grip, one foot tap. Throw 3: both hands on the hammer, one bead of sweat, and the castle guards lean over the wall. In practice: at throw 10 he brings a stool; at 25 a cup; at 50 a blanket and a book. Each practice throw also adds a small bandage to the catapult.
- Payoff: an arc across a session, with no text.
- Cost S per stage. Score C. Deps: commander redraw.

**59. The walk home.** Knights from earlier throws walk back.
- Rule: during the aim of throw 2, the knight of throw 1 limps across the field toward the castle, small in the distance, carrying his plume. During throw 3, both earlier knights walk back, one helping the other. After throw 3, they sit on the castle wall and watch practice.
- Payoff: the day has a cast. It is the funniest cheap thing in this document.
- Cost S to M. Score C.

**60. The pigeon on the post.** One pigeon sits on a 100 m post in every zone.
- Rule: he is never hurt. When the knight passes within 3 m he loses a puff of feathers and glares. Hit 10 times in one day, he wears a tiny helmet the next day. The splash shows "the pigeon was ruffled 4,212 times yesterday" (server count from events).
- Payoff: a running character that the subreddit can adopt and name.
- Cost S. Score C. Risk: tone. Keep it a puff of feathers and a glare, never harm.

**61. The camp sign.** A wooden sign at the camp exit, new text each day.
- Rule: a list of 120 short deadpan lines, picked by day. "NO THROWING KNIGHTS". "KNIGHT CROSSING". "LAST KNIGHT SEEN: 612 M". "PLEASE STOP". "BOMBS: DO NOT TOUCH". "YOU ARE HERE (FOR NOW)". On some days the sign itself is half blown away.
- Payoff: the one daily line of text a player reads, and it is a joke. The splash can show it too.
- Cost S. Score C. Risk: text review; it is a fixed list, so moderation is a one-time check.

**62. Bomb gossip.** Bombs know what is happening.
- Rule (sharpens roadmap comedy item "bombs have faces"): the fear spreads. At combo 3, all bombs on screen sweat. At fever, the next bomb tries to hop away (2 frames, it does not move in the sim). A bomb the knight missed by under 2 m exhales and wipes its brow. After the stop, the bomb nearest him leans over to look.
- Payoff: the bombs become the audience.
- Cost S after the bomb redraw. Score C.

**63. The commander's moustache.** It grows with the streak.
- Rule: 0 to 2 days: short. 7 days: curled. 14: waxed tips. 30: a moustache that reaches his shoulders. It resets slowly (one stage per missed week), never at once.
- Cost S. Score C. Deps: commander outfits in `cosmetics.md` (layered sheet).

---

## Vein 8. Perks and power-ups

Two parts. **Power-ups** are pickups in the field, part of the daily seed, the same for everyone. **Perks** are cards chosen before a scored throw, from a hand that is the same for everyone that day. Both are part of the deterministic sim, so the server replay verifies them.

A note on a user decision: CLAUDE.md says "The field has bombs only". Gems already hang in the air, so pickups follow the gem pattern: they float in a soap bubble, never on the ground, never as obstacles. This keeps the ground rule. The owner's new request ("perks or stuff") is the reason to add them.

### 8a. Field power-ups

**General rules**
- A pickup is a new field list, `field.pickups: { kind, x, y }[]`, built by `generatePickups(day, objects, terrain)` with `dailyRng(day, 'pickups')`, like `generateGems`.
- Collect radius 2.5 m (as gems). An event `pickup { kind, index }` and, for timed ones, `pickupEnd`.
- Only one timed effect at a time. A new pickup replaces the current one. Charge pickups stack with anything.
- Effect timers are in sim ticks (120 per second). Client slow-motion never changes them.
- Each pickup floats in a soap bubble with its icon inside, 16x16 texels, with a 1 px light rim (so it reads on the Storm Coast, review defect 19).
- HUD: a small icon with a draining ring beside the PUSH button while the effect lasts. No text.
- Placement: 6 to 9 per day. One every 220 to 380 m from 150 m on, at 6 to 22 m over the terrain. Never within 20 m of a bomb or a landmark (`reservedSpans`). The kind is drawn by weight from the kinds allowed in that zone. At most two of the same kind per day.
- Balance: pickups add distance. Retune with `sim-report` so the active median stays at 700 to 850 m: remove about one bomb per 1,000 m, or lower `TIER.boostPerTier`. Add a `sim-report` line per kind: share of throws that collect it and its mean distance gain. Target: no kind adds more than 6 % to a throw that collects it.

**Catalogue (12; the first six are the minimum version)**

| # | Name, icon, joke | Rule (one line) | Duration | Zones | Weight | Sound |
|---|---|---|---|---|---|---|
| P1 | **Soap Bubble**: a bubble with a rubber duck inside; the knight wears it like a fishbowl | The next ground contact is a perfect skip: keeps 95 % of the speed along the surface, keeps the combo and fever | until used or 6 s | 2 to 8 | 3 | wet "bloop", then a squeak on the skip |
| P2 | **Roast Chicken**: a drumstick; he eats it mid-air in 3 frames | Refill push charges to the maximum | instant | 1 to 8 | 3 | crunch, then a burp |
| P3 | **Spring Boots**: two coiled boots with eyes | Every ground contact is a bounce: restitution 0.85, no bounce friction, combo kept | 5 s | 2 to 7 | 2 | "doing" on each bounce, pitch rising |
| P4 | **Big Stew**: a steaming pot; he grows | Knight radius 2 m (drawn at 2x); blasts kick 1.15x; a bomb he touches while big pops with a 0.8x kick and counts for the combo | 4 s | 3 to 8 | 2 | a low "glug" and a deep voice "HUP" on each pop |
| P5 | **Four-leaf Clover**: a clover with a smug face | The next blast counts as two combo steps and kicks as a slam even without a dive | until used or 8 s | 1 to 6 | 3 | a sparkle chime; a double chime on use |
| P6 | **Firework Pack**: a strapped rocket with a lit fuse and a nervous face | A burst of thrust: 60 m/s² along 25 degrees up from the velocity direction, for 1.2 s; he cannot dive during it | 1.2 s | 3 to 8 | 2 | fizz, whoosh, crackle at the end |
| P7 | **Horseshoe Magnet**: a red magnet that grins | Stars and gems within 15 m fly to him | 4 s | 1 to 8 | 2 | a rising hum, a "tink" per star |
| P8 | **Goose Feather**: a single feather that wafts | Fall gravity 0.35x and terminal fall 14 m/s; push lift +30 % | 3 s | 4 to 8 | 2 | a soft flute trill |
| P9 | **Hourglass**: an hourglass with sleepy eyes | The client runs at 0.5x speed for 2 s of sim time; the sim is unchanged; the player gets twice the reaction time | 2 s sim | 5 to 8 | 1 | a slowed "tick... tock" |
| P10 | **Anvil**: a tiny anvil with a grin, on a string | Dive acceleration 2x; the first slam during it kicks 1.4x | 2 s | 3 to 8 | 1 | a "clang" on pickup, a heavy whistle while diving |
| P11 | **Kite**: a diamond kite with a long tail | A carry: he holds the kite and keeps his height for 2.5 s at his current horizontal speed (min 35 m/s), then lets go | 2.5 s | 2 to 6 | 1 | rustle and a whistle of wind |
| P12 | **Star Pie**: a pie with a star crust | Stars count double for this throw's star total (never distance) | 6 s | 1 to 8 | 2 | a "ding-ding" per star |

Notes:
- P7 replaces the planned "magnet bomb" in `fun-roadmap.md` part 3: one magnet is enough.
- P11 overlaps the planned "balloon bunch" (a carry). Build one of the two. The kite is cheaper (one sprite, no popping rule).
- P9 is fair: the sim and the record do not change; only the client's time scale does. The server replays it with no special rule.
- P12 is a star bonus only. Stars are currency, not score.

**First-time clarity**: a pickup appears first on the second throw of a new player (the "quiet first throw" rule). The first time each kind is collected, the game freezes 300 ms, the icon grows next to the knight, and the effect shows at once. No text.

### 8b. Perk cards (before each scored throw)

**The rule in one sentence**: each day has a hand of three perk cards, one launch, one flight, one ground, the same for every player; before each scored throw the player picks one card for that throw.

Why one hand per day, not a new hand per throw: the strategy becomes "try each card once, or bet three times on the best one". That is a real choice. It also gives comments a topic: "Waxed Armour is the play today".

**How the hand is drawn**
- `dailyHand(day, twist)`: `dailyRng(day, 'perks')` draws one card per family by weight.
- Constraint: the three cards' bot medians (from a `sim-report` table of each perk on 200 seeds) must be within 4 % of each other. Redraw up to 8 times; then take the closest set.
- Exclusions: a perk that moves the same lever as today's twist is not drawn (table below).
- Perk of the week (8c) replaces the card of its family on its days.

**How the choice looks** (under 2 s)
- After the camera pan back to the catapult, three cards rise from the bottom, where the flier portraits sit now. Each card is 104x132 CSS px: a family colour (launch red, flight blue, ground green), a 32-texel icon with a face, two words.
- Tap a card: it flips, flies into the bucket, and a small badge with its icon sits on the PUSH button for the throw. The crank starts.
- The card chosen last time glows. Space or Enter picks it at once. So a returning player spends one tap.
- A long press on a card shows a one-line effect, with numbers. This is the only text.
- Practice: the hand is shown too, and any card can be used. Practice never scores.
- New player: the first scored throw shows no cards. The day's flight card is applied automatically, and after the stop a small card flies in: "You had: Extra Push". From throw 2 the player chooses. This keeps the first throw quiet and not weaker than the others.

**How it is stored and verified**
- `ThrowRecord` gets `perk: PerkId | null`. The compact encoding adds one character.
- `verifyThrow` checks that `perk` is null or in `dailyHand(day, twist)`. The server then replays with the perk's tuning overrides.
- Each perk is a small set of overrides on existing tuning numbers or one flag that the sim reads. No new input kinds. `MAX_INPUTS` is unchanged.
- A change to a perk's numbers after launch needs a new sim version, as any tuning change does.

**Catalogue (18 perks; the nine marked ★ are the minimum version)**

Numbers are starting values (proposal). Measure each with `sim-report`. Target: each perk adds 4 to 8 % to the active bot median, and none adds more than 10 % at p90.

Launch family (red):

| Perk | Effect | Lever |
|---|---|---|
| ★ **Gunpowder Bucket** | The first blast of the throw kicks as a giant bomb (`KEG.giantSpeed`, 1.9x) | first blast |
| ★ **Steady Hands** | The gold power zone starts at 780 instead of 855 (`LAUNCH.goldPowerFrom`) | aim |
| ★ **Oiled Spring** | Launch speed +5 % | launch |
| **Long Arm** | The aim arc preview shows the whole flight to the first bomb, not the first second | aim (client only; score-neutral, but useful) |
| **Tail Flag** | Wind +2 m/s for this throw, inside `WIND.max` | wind |
| **Flat Shot** | Angle minimum 5 degrees, and the first ground contact always counts as shallow | launch |

Flight family (blue):

| Perk | Effect | Lever |
|---|---|---|
| ★ **Extra Push** | Start with 3 charges and hold up to 4 (`TAP.startCharges` 2 to 3, `maxCharges` 3 to 4) | charges |
| ★ **Heavy Boots** | Slam boost 1.25 to 1.45 (`DIVE.slamBoost`) | slam |
| ★ **Hot Head** | Fever starts one combo step earlier (`FEVER.fromCombo` minus 1) | combo |
| **Glider Cape** | Fall gravity 1.2x to 1.05x (`AIR.fallGravity`) | gravity |
| **Long Fuse** | Bomb trigger pad +0.6 m: hanging bombs are easier to hit | hit size |
| **Gem Pouch** | Each gem gives 2 charges | charges |

Ground family (green):

| Perk | Effect | Lever |
|---|---|---|
| ★ **Waxed Armour** | Slide deceleration -30 % (`GROUND.slideDecel` 3.75 to 2.6) | slide |
| ★ **Rubber Seat** | Restitution +0.08 on every ground bounce | bounce |
| ★ **Second Wind** | One ground contact per throw keeps the combo (as fever's save) | combo |
| **Ground Hop** | Once per throw, a push on the ground is a hop: 10 m/s up, 8 m/s forward, one charge | ground |
| **Downhill Racer** | Gravity along downhill slopes 1.3x; uphill unchanged | slope |
| **Crater Surfer** | A crater rim from an earlier throw acts as a ramp: leaving a crater at speed lifts him at 20 degrees | craters |

Twist exclusions (no perk is drawn that stacks with the twist's lever):

| Twist | Excluded perks |
|---|---|
| Low gravity | Glider Cape |
| Tailwind storm | Tail Flag |
| Slippery day | Waxed Armour, Downhill Racer |
| Bouncy day | Rubber Seat |
| Giant day | Gunpowder Bucket |
| Double stars | (none; no perk touches stars) |
| Night with fireworks, bomb rain | (none) |

Effects multiply with twists. The twist retune check in `sim-report` must run with each allowed perk, so no twist-perk pair breaks the time limit (60 s) or makes the field end easy (keep under 1 %).

**What the result card and splash add**
- The result line shows the card: "🃏 Waxed Armour".
- The server counts picks per card: "Today: 54 % picked Waxed Armour; best with it 1,402 m. Best with Heavy Boots 1,388 m." This goes on the result card and the next day's splash. It makes the hand a topic.

### 8c. Meta: unlocks and the perk of the week

**Stars do not unlock power.** If stars added perk cards to a player's own hand, veterans would get more choice, and more choice is more power on a shared leaderboard. So:
- The scored hand is always the shared daily hand.
- Stars unlock **card art**: card backs (8), and foil versions of each perk after 10 uses. Cosmetic.
- The **card album** records each perk the first time the player uses it. Veterans see more variety by collecting, not by winning more.
- **Practice sandbox**: in practice, a player can use any perk from their album, not only today's hand. This is where veterans play with the full set. Practice never scores.
- The catalogue grows for everyone on a schedule: each new perk premieres as a perk of the week.

**Perk of the week**
- Every Monday, one perk is the perk of the week. It replaces its family's card in the hand on Monday, Wednesday, and Friday. On those days the splash shows a ribbon on that card.
- From the second week: the result card on Sunday offers a vote between two perks for next week. One vote per player. The seed breaks a tie.
- New perks enter the catalogue only through this slot, so each one gets a week of attention.

### 8d. Risks and the minimum version

Risks:
- **Clutter**: a pickup bubble, a perk badge, the push gems, the combo, and the effect ring all near the knight. Mitigation: the perk badge sits on the PUSH button, not on the knight; the pickup ring is beside the button; at most one timed effect.
- **First-time confusion**: cards before the first throw would be a menu before play. Mitigation: no cards on throw 1 of a new player; pickups from throw 2.
- **Balance**: a dominant card makes the hand fake. Mitigation: the 4 % constraint on the hand, per-perk lines in `sim-report`, and the public pick stats (a 90 % pick rate is a signal to retune).
- **Distance targets**: perks and pickups add distance. Retune the field so that the active median stays in 700 to 850 m with the average perk.
- **Records**: the record format changes. Do it before launch; then any change needs a sim version.

Minimum version worth building first:
- Pickups: P1 Soap Bubble, P2 Roast Chicken, P3 Spring Boots, P4 Big Stew, P5 Four-leaf Clover, P6 Firework Pack.
- Perks: the nine marked ★ (three per family).
- One hand per day, the card UI, the record field, the server check, the pick stats on the result card. No album, no vote, no perk of the week yet.

---

## Ranked top 20 (delight per build cost)

The ranking puts vein 8 high, at the owner's request. The order to build follows the table.

| Rank | Idea | Cost | Why it ranks here |
|---|---|---|---|
| 1 | Perk cards, minimum version (8b, nine ★ perks) | M | Turns three identical throws into a plan; gives comments a topic every day |
| 2 | Field power-ups, minimum version (8a, P1 to P6) | M | Something to grab and to hope for in every throw; fills the empty high sky |
| 3 | The walk home (59) | S | The funniest cheap thing; gives the day a cast |
| 4 | The Margin board and the Kiss (signature A, 27) | S to M | Uses the title and the best suspense moment; a second board that skill wins |
| 5 | Stamp sheet with five techniques (21 to 25) | S to M | Named tricks to learn and to show; feeds missions, posts, flair |
| 6 | Commander's patience (58) | S | An arc across the session with no text |
| 7 | Imprints and grooves that stay all day (56, signature C) | S | Throw 3 is played in the wreckage of throws 1 and 2 |
| 8 | Hidden Cellar (1) | M | A secret that links throws and that the subreddit hunts |
| 9 | Pick stats per card (8b) | S | "54 % picked Waxed Armour" is a daily conversation |
| 10 | The camp sign (61) | S | A new joke every day for the cost of a text list |
| 11 | Juice on blast, combo, dive (53 to 55) | S | Makes the most repeated moments better |
| 12 | Rival Flag (32) | M | One human target that moves as you climb |
| 13 | Laundry lines (13) | S | A costume gag on the most watched sprite |
| 14 | Guard's Wager (57) | S | A second target on every throw, with a character |
| 15 | Auto titles and the result line (42, 43) | S | Makes posts and comments readable and funny |
| 16 | Idle ladder and oversleep (4, 6) | S | Rewards curiosity; costs a few poses |
| 17 | Hat Bomb and Daily Rumour (7, 33) | S | A daily hunt with a clue |
| 18 | Remaining power-ups P7 to P12 (8a) | M | Variety after the first week |
| 19 | Sticker book and Found Today (37, 38) | M | The long goal for curious players |
| 20 | Perk of the week and the vote (8c) | S to M | Keeps the perk system fresh for weeks |

Suggested order to build (respects the review's rule: fix ranked defects first):
1. Before any of this: review defects 1 to 3, 5, 6 (buttons, combo rate, blast visibility, hit-stop, rollbacks). Perks and pickups sit on top of these levers; tune them after.
2. **Sim batch, one sim version**: pickups P1 to P6, the perk record field and the nine ★ perks, `dailyHand`, `verifyThrow`, `sim-report` lines, the retune. Do this in one batch so the record format changes once.
3. **Card UI and pickup presentation**: the hand, the badge, the effect ring, first-time freezes. Then pick stats (rank 9).
4. **Cheap character work** in one art batch after the commander and knight redraws: the walk home, the commander's patience, the idle ladder, the guard's wager, the camp sign, laundry lines.
5. **Stamps and the Margin**: the stamp sheet, five techniques, the Kiss, the Margin board, auto titles, the result line.
6. **Persistence of the day**: imprints, grooves, then the Hidden Cellar.
7. **Community**: the Rival Flag, the Hat Bomb and Rumour, the sticker book, Found Today.
8. **Week two**: P7 to P12, the album, the perk of the week and the vote.

## Five signature ideas

These belong to this game. None is generic to launchers.

**A. The Margin of the Day.** The game's name is a joke about how close you came. Make it a board. Beside the distance board, the server keeps a second daily board: the smallest gap between the knight's rest position and a bomb he did not touch, in centimetres. "KISS" under 0.5 m, "SMOOCH" under 0.1 m. The slide's "almost!" moment, already the best suspense in the build, becomes something to aim for. A short weak throw can win it, so new players have a real chance. It never changes the distance score. The server computes the gap from its replay (the cosmetics doc already asks for `gapToBomb`). The result line shows "💋 0.04 m". Cost S to M.

**B. Today's Hand.** Three perk cards, the same for the whole subreddit. Every comment thread starts with "which card?". Pick stats on the card and the splash ("54 % picked Waxed Armour, but the top throw used Heavy Boots") make the game a daily puzzle about strategy, not only timing. It is the daily-shared-seed idea applied to choice, and no other launcher on Reddit does it. Cost M.

**C. The Day Remembers.** Craters already stay all day. Extend it: face-plant imprints in the shape of the knight, slide grooves, dropped plumes, the cellar hatch under one crater, flowers where rain fell, and the knights from earlier throws limping home and then sitting on the castle wall. Throw 3 happens in a field full of the player's own history. The craters matter in the sim (Hidden Cellar, Crater Surfer); the rest is presentation. Cost S per piece.

**D. The Commander's Ledger.** A proud, exasperated commander whose state is the player's history. Patience through the three throws; a stool, a cup, and a blanket through practice; a moustache that grows with the streak; medals at 7 and 30 days; oversleeping on some mornings; a role swap on 1 April. He is the face of the game in the feed and the character people will describe. Cost S per stage after the redraw.

**E. The Bombs' Point of View.** The bombs are the audience and the victims. They sleep, wake, sweat at combo 3, try to hop away at fever, sigh with relief when missed, lean over to look at the stopped knight, and one of them wears today's hat. The splash can show a bomb's face reacting to yesterday's best throw. Slapstick with a straight face, from the side of the thing that explodes. Cost S each after the bomb redraw (review defect 20).

---

Not verified: all numbers in vein 8 are starting values and need `sim-report` runs; the effect of perks and pickups on the distance targets is estimated, not measured. I assumed a custom post cannot show a still image in the feed before a tap (idea 44). I did not check whether the app account can set many distinct flairs (idea 48). Captures were made with headless Chromium at 390x700; I did not play on a phone. Some features named as existing (flag knock, PUSH and DIVE buttons) were seen in the live build on 2026-11-13 and may change.
