# Fun roadmap (user decisions, 2026-11-13)

The user chose all of these and added: the game must be hilarious, and more addictive. Build in the order below. Each numbered part is one or more commits, each playable, each with a demo (`?demo=`) and a capture. Apply the "quiet first throw" rule: a new thing appears the first time it matters, one at a time.

Tone: slapstick with a straight face. The knight is brave and unlucky, the commander is proud and exasperated, and the world reacts. A joke is a reaction, a pose, or a surprise, never a wall of text. Nothing cruel.

## 1. Comedy pass (small, first, because it touches what exists)
- The knight has feelings: a determined salute in the bucket, a scream face at launch (mouth pixel open, eyes wide), smug with a combo, panic eyes before a slam, dizzy stars after a face-plant, a thumbs-up from a crater.
- Landing gags by impact: head stuck in the ground with legs kicking (steep), a long belly slide with a grass moustache (shallow), a pancake that pops back with a "boing" (very hard), rolling into a flag and wearing it as a cape.
- The commander: taps his foot while you aim too long, covers his eyes on a weak launch, throws his helmet in the air on a record, and once a day does something silly at random (sneezes and fires early in a demo, dusts the catapult).
- Bombs have faces that react: asleep until the knight is near, then wide awake; they look at each other; a missed bomb looks relieved; the golden bomb looks smug.
- Speech-free callouts stay rare: one word, big, funny ("OOF", "WHEEE", "NOPE") on the extreme moments only, at most one per throw besides the combo words.
- Sound: a tiny scream on launch that drops with distance (synth), a kazoo-like sad note on a short throw, a "ta-da" on a perfect landing in a crater.

## 2. Zone landmarks that act (one per zone, big, seeded position, always the same kind in a zone)
Each is a large object the knight can interact with, visible from far, with a face. Each has a clear rule and a risk or reward.
1. Camp: the practice dummy on a spring pole. Hit it and it whacks the knight forward like a bat (a fixed strong, flat hit). Easy and early, to teach that things react.
2. Mill Fields: the windmill. Its turning sails catch the knight and fling him; the direction depends on the sail's angle at contact (up, forward, or down), so timing a push matters.
3. Village: the bell tower. Flying into the bell rings it (the whole village looks up) and bounces him high and forward; missing low hits the market stall and sends fruit flying (a small forward hop and a lot of mess).
4. Old Wood: the giant mushroom. A big trampoline cap: the higher he falls from, the higher he goes. Spores trail behind him for a second.
5. Fen: the heron. It snaps him out of the air, flaps a few beats carrying him forward and up, then drops him with a squawk. Tap to wriggle free early.
6. Moor: the standing stone gate. A thunderstone: lightning strikes as he passes through the arch and launches him fast and flat with a crackle (hair, or plume, standing on end for the rest of the throw).
7. Storm Coast: the sea serpent. It rises, swallows him (a gulp, a pause, a bulge travelling down its neck), then spits him far along the coast. Rarely it burps first.
8. The Edge: the comet. A ride like the rocket but longer and steerable a little (push lifts it, dive lowers it), ending in a star burst.
Sim: each is one object kind with its own rule, deterministic, part of the field and of the replay. Landmarks sit about two thirds into their zone. Add `sim-report` lines for how often each is hit and what it does to distance; keep the distance targets by thinning bombs near landmarks.

## 3. More special bombs and rides (all clearly bombs or bomb-like, each with a face and one rule)
- Cannon: an open barrel that catches the knight, turns to a seeded angle shown by an arrow on it, and fires after a short fuse. A push fires early.
- Cluster bomb: bursts into a line of five small bombs ahead that pop one after another under him; each is a small kick and a combo step (an easy route to fever).
- Balloon bunch: grabs him and floats him up and forward slowly for up to 3 s; push pops balloons one by one to drop out; birds may pop them.
- Magnet bomb: for 4 s after the blast, stars and gems within 15 m fly to him.
- Ice bomb: no big kick; it freezes the ground ahead into a 60 m slick slide with a ramp at the end.
Mix by zone, keep the spacing rule, and keep black bombs the most common.

## 4. A daily twist (one per day from the seed, same for everyone, shown on the splash and the aim screen as one icon and two words)
Low gravity; tailwind storm (strong wind, clouds race, flags stiff); bomb rain (extra bombs fall slowly on balloons across the sky); giant day (only big and giant bombs, fewer of them); double stars; night with fireworks (dark sky tint, bombs glow, blasts are fireworks); slippery day (the whole ground is slick); bouncy day (higher restitution everywhere). About two days in seven have no twist. Twists change tuning inside safe limits and never the record format. Each has its own retune check in `sim-report` so no twist day breaks the time limit or makes the end trivial.

## 5. Players shape tomorrow (the community feature)
After the three scored throws, the player places one object on tomorrow's field from a fixed list (black bomb, spring bomb, gem, slick patch), in permitted zones, with caps per section; the server picks which placed objects enter when there are too many (a fair seeded choice that favours players with streaks a little). Each placed object carries the player's name on a small tag, counts each knight it launches, and the owner sees "your bomb launched 312 knights" the next day and on the splash. A player can remove their own object; each has a report control; no free text. The server and the shared placement rules are built by a parallel agent (`src/shared/placements.ts`, server endpoints); the client needs: the placement screen after the result card (a zoomed-out strip of tomorrow's field, drag or tap to place, confirm), name tags on placed objects in play, and the counter on the result card and splash.

## 6. Cosmetics to unlock and collect (looks only, never an advantage)
Stars and missions are the currency. Unlocks: knights (helmet shapes, plumes, capes, armour colours), trails (sparks, bubbles, notes, leaves, rainbow), landing flags, catapult skins, and commander outfits. A wardrobe screen from the aim screen; a "new!" badge after a throw that unlocked something; one free daily chest for a completed crown. The unlock rules and the catalogue are built by a parallel agent (`src/shared/unlocks.ts`, sprites in `assets/sprites/gba/cosmetics/`); the client needs the wardrobe UI and applying the chosen look to the knight, trail, flags, and catapult.

## Addiction levers that cost little (do them along the way)
- "One more throw": after each throw the fastest way forward is always one tap to throw again; show how close the throw came to the next flag ("3.2 m short of your best").
- Near-miss feedback everywhere: a bomb missed by under 2 m gets a "so close" wobble and sound.
- A session streak in practice: consecutive throws that beat the previous one light a small flame counter.
- Tomorrow's teaser on the result card: the next day's twist icon and the countdown.

## 7. Perks and power-ups (user request, 2026-11-13: "perks or stuff")
- Power-ups in the field: pickups with a short timed effect (for example a magnet, a bubble shield, a feather fall, giant mode, spring boots). Seeded with the field, part of the simulation, the same for every player.
- Perk cards: before each scored throw the player picks one of three perks for that throw. The three on offer are the same for every player that day, so the leaderboard stays fair. The chosen perk is stored in the throw record and verified by the server.
- The full design with numbers comes from `docs/delights.md` (a design agent is writing it). Build the minimum version first.

## 8. More to enjoy
`docs/delights.md` will hold a ranked list of small delights: secrets and rare events, toys, named skill moves, reasons to return, Reddit-native hooks, extra juice, and running gags. The advisor selects from it.

## Also queued (user requests)
- Polish every transition between moments of the loop.
- Polish high altitude (designed bands up to the edge of space) and very long distances (far zones, performance, a finale at the end of the world).
