# Cosmetics

Looks only. No cosmetic changes play: nothing in `src/shared/sim/` reads a loadout, and the server scores a throw without it.

- Rules and catalogue: `src/shared/unlocks.ts` (pure, tested in `src/shared/unlocks.test.ts`).
- Art generators: `art/cosmetics/`. Bake with `npx tsx art/cosmetics/build.ts`.
- Baked sheets: `assets/sprites/gba/cosmetics/` (about 300 KB, indexed PNG).
- Review sheets: `docs/gba/cosmetics/`.

## Catalogue

60 items: 11 helmets, 8 plumes, 9 capes, 6 armour sets, 9 trails, 6 landing flags, 5 catapult skins, 6 commander outfits. One default per slot; together the defaults are today's look (the balanced knight, the wooden catapult, the red flag, the commander in red).

| id | slot | name | rarity | how to unlock |
|---|---|---|---|---|
| `helmet-tin` | helmet | Tin Lid | common | Default |
| `helmet-bucket` | helmet | Mop Bucket | common | Buy: 60 stars (also in the chest) |
| `helmet-pot` | helmet | Soup Pot | common | Reach The Mill Fields |
| `helmet-colander` | helmet | Colander | rare | Buy: 300 stars (also in the chest) |
| `helmet-horned` | helmet | Big Horns | rare | Make a combo of 5 |
| `helmet-jester` | helmet | Jester Cap | rare | Buy: 350 stars (also in the chest) |
| `helmet-fishbowl` | helmet | Fishbowl | epic | Reach The Fen |
| `helmet-crown` | helmet | Huge Crown | legendary | Play 30 days in a row |
| `helmet-box` | helmet | Box Knight | common | Buy: 80 stars (also in the chest) |
| `helmet-beehive` | helmet | Beehive | epic | Buy: 1500 stars |
| `helmet-winged` | helmet | Wing Helm | epic | Travel 500 km in total |
| `plume-red` | plume | Red Plume | common | Default |
| `plume-quill` | plume | Big Quill | common | Crown chest only |
| `plume-daisy` | plume | Daisy | common | Play 3 days in a row |
| `plume-carrot` | plume | Carrot | common | Buy: 90 stars (also in the chest) |
| `plume-pennant` | plume | Tiny Flag | rare | Reach The Village |
| `plume-propeller` | plume | Propeller | epic | Ride a rocket |
| `plume-candle` | plume | Candle | rare | Secret: Make a combo of 10 (hint: "Keep the fire burning.") |
| `plume-fish` | plume | Fish | epic | Buy: 1500 stars |
| `cape-blue` | cape | Blue Cape | common | Default |
| `cape-candy` | cape | Candy Stripe | common | Buy: 70 stars (also in the chest) |
| `cape-royal` | cape | Very Royal | rare | Buy: 400 stars (also in the chest) |
| `cape-towel` | cape | Beach Towel | common | Make a PERFECT launch |
| `cape-checks` | cape | Tablecloth | common | Buy: 80 stars (also in the chest) |
| `cape-kite` | cape | Kite Tail | rare | Reach The Old Wood |
| `cape-bat` | cape | Bat Wings | epic | Secret: Travel 66,666 m in total (hint: "A spooky number of metres.") |
| `cape-leaf` | cape | Big Leaf | rare | Crown chest only |
| `cape-bunting` | cape | Bunting | rare | Play 7 days in a row |
| `armour-silver` | armour | Silver | common | Default |
| `armour-gold` | armour | Pure Gold | legendary | Hit the golden bomb |
| `armour-rose` | armour | Rose | rare | Buy: 400 stars (also in the chest) |
| `armour-mint` | armour | Mint | rare | Buy: 400 stars (also in the chest) |
| `armour-coal` | armour | Coal | epic | Slam 200 bombs |
| `armour-leftovers` | armour | Leftovers | common | Buy: 40 stars (also in the chest) |
| `trail-dash` | trail | Speed Dashes | common | Default |
| `trail-sparks` | trail | Sparks | common | Make a combo of 3 |
| `trail-bubbles` | trail | Bubbles | common | Buy: 70 stars (also in the chest) |
| `trail-notes` | trail | Kazoo Solo | rare | Buy: 350 stars (also in the chest) |
| `trail-leaves` | trail | Leaves | common | Buy: 80 stars (also in the chest) |
| `trail-hearts` | trail | Hearts | rare | Play on 10 days |
| `trail-soot` | trail | Soot Puffs | common | Slam 10 bombs |
| `trail-rainbow` | trail | Rainbow | legendary | Make a combo of 8 |
| `trail-feathers` | trail | Feathers | rare | Crown chest only |
| `flag-red` | flag | Red Pennant | common | Default |
| `flag-checker` | flag | Finish Line | rare | Reach The Moor |
| `flag-white` | flag | I Surrender | common | Secret: Make a throw of 15 m or less (hint: "Sometimes less is more.") |
| `flag-sock` | flag | Lucky Sock | rare | Stop within 1 m of a bomb |
| `flag-carp` | flag | Wind Carp | rare | Buy: 350 stars (also in the chest) |
| `flag-gold` | flag | Gold Banner | legendary | Reach The Edge of the World |
| `catapult-wood` | catapult | Plain Wood | common | Default |
| `catapult-stripes` | catapult | Circus Paint | epic | Buy: 1200 stars |
| `catapult-royal` | catapult | Royal Blue | epic | Reach The Storm Coast |
| `catapult-wreck` | catapult | Total Wreck | common | Secret: Throw 500 times (hint: "Every catapult has its limits.") |
| `catapult-spoon` | catapult | Giant Spoon | legendary | Buy: 5000 stars |
| `commander-red` | commander | Old Red | common | Default |
| `commander-blue` | commander | Dress Blues | rare | Buy: 400 stars (also in the chest) |
| `commander-night` | commander | Bedtime | rare | Play 14 days in a row |
| `commander-chef` | commander | Head Chef | epic | Buy: 1800 stars |
| `commander-bandage` | commander | Rough Day | common | Secret: Throw 100 times (hint: "He has launched you a hundred times.") |
| `commander-tache` | commander | Spare Tache | epic | Crown chest only |

`defaultLoadout()` gives the default ids. The flier choice (balanced, heavy, light) stays a play choice. The loadout replaces only the look of the knight.

## Ways to unlock

All are earned by play. Nothing costs money.

| Kind | Rule | Stored by the server |
|---|---|---|
| default | Owned from the start. | Nothing. |
| buy | `canBuy(wallet, item, owned)`, then `buy()` takes the cost from the wallet. | The wallet and the list of bought ids. |
| milestone | `evaluateUnlocks(progress)` returns it when its rule holds. | The `Progress` record. |
| secret | A milestone that the wardrobe shows as "?" with its hint until earned. | The `Progress` record. |
| chest | Only from the daily crown chest. | The list of won ids, and the days on which the chest opened. |

Owned items: `ownedItems(progress, boughtOrWon)` = defaults + earned milestones and secrets + stored bought and won ids. Milestones are never stored; they are computed again from `Progress`, so a threshold change applies to everyone.

## Progress (what the server stores per player)

All totals and bests. The server fills them with `recordThrow(progress, facts)` after each verified throw and `recordDay(progress, streak)` after the first scored throw of a day.

| Field | Meaning | Source |
|---|---|---|
| `starsCollected` | Stars on all throws, ever. | `ThrowSummary.stars` |
| `throws` | Throws completed, scored and practice. | count |
| `daysPlayed` | Days with a scored throw. | `recordDay` |
| `bestStreak` | Longest streak of played days. | `countStreak` in `days.ts` |
| `bestZone` | Furthest zone index, 0 to 7. | `ThrowSummary.zone` |
| `bestCombo` | Largest combo. | `ThrowSummary.bestCombo` |
| `distanceTotal` | Metres over all throws. | `ThrowSummary.distance` |
| `slams` | Slams, total. | `ThrowSummary.slams` |
| `rockets` | Rocket rides, total. | `ThrowSummary.rockets` |
| `perfects` | PERFECT launches. | `ThrowSummary.perfect` |
| `goldens` | Golden bombs hit. | `ThrowSummary.golden` |
| `closeStops` | Throws that stopped 1 m or less short of a bomb. | new: `ThrowFacts.gapToBomb` |
| `shortestThrow` | Shortest throw in metres, or null. | `ThrowSummary.distance` |

Two gaps for the server developer:
- `ThrowSummary` has no gap to the next bomb. The server must add it from its replay (the sim knows where the knight came to rest and where the next bomb is). Until then, pass `gapToBomb: null`, and the Lucky Sock stays locked.
- The server replays scored throws. Practice throws count for stars, `throws`, and totals only if the server also verifies them. If it does not, count scored throws only and lower the wallet numbers below by about a third.

The wallet is `{ stars }`: stars collected minus stars spent. Store it beside `Progress`.

## The crown chest

`chestFor(userId, day, owned, streak)` returns one item id, or null.
- It runs once per day, when the player completes all three daily missions (the crown).
- The pool: chest-only items, and items for sale up to `CHEST_MAX_COST` (1000 stars). The expensive epics and the Giant Spoon are long goals and never drop.
- First a rarity, drawn with `chestWeights(streak)` over the rarities that still have locked items. At streak 0 the weights are common 60, rare 28, epic 10, legendary 2. At streak 30 or more they are 25, 38, 27, 10.
- Then one locked item of that rarity, uniform.
- The seed is `chest/<userId>/<day>` with the shared sfc32 PRNG. The same inputs always give the same item, so the client can show the result and the server can check it.
- Call it with the items owned before the chest opens. Store the day as opened, so a second call cannot give a second item.
- When the pool is all owned, it returns null. Give `CHEST_STARS` (150) instead.

## Cost maths

Assumptions from the brief: an active player collects 15 to 20 stars per throw, with three scored throws per day plus practice.

| Player | Throws per day | Stars per throw | Stars per day | Crown |
|---|---|---|---|---|
| Casual | 3 scored + 1 practice | 12 | 48 | 1 day in 3 |
| Keen | 3 scored + 10 practice | 17.5 | 230 | 2 days in 3 |

Prices by rarity: common 40 to 90, rare 300 to 400, epic 1,200 to 1,800, legendary 5,000 (the Giant Spoon). All 21 items for sale cost 14,520 stars in total.

Casual player, first two weeks: 48 stars a day buys a common item every one or two days (the six cheapest cost 40 to 90). Milestones fall in the same weeks: zones 2 to 5, combos of 3 and 5, streaks of 3 and 7, the first PERFECT, the first rocket, 10 slams. A chest comes about every third day. The model in `unlocks.test.ts` gives new items on 12 of the first 14 days (35 of 60 items on day 14). On day 30 the casual player owns 45, and still has epics and legendaries to work towards.

Keen player, first month: 230 stars a day, 20 chests, and most milestones in week one. On day 30 the model gives 54 of 60. Six goals remain: the Giant Spoon (5,000 stars), the Head Chef (1,800), 500 km travelled, 200 slams, 500 throws, and the secret short throw. The 30-day streak crown comes on day 30 itself.

The test `balance` checks both claims, so a price change that breaks them fails the gates.

## Layer scheme for the knight

The knight is six sprites drawn at the same position, back to front. Every sprite uses the same frame box, so the layers register in every frame without offsets (one exception: the plume).

- Frame box: 48 x 48 px. The knight's own 24 x 24 frame sits at (12, 12) inside it. The body centre, the point the game puts on the simulated position, is at (24, 25) (`points.centre` in each atlas).
- Frames: the same animation names, frame counts, and holds as `knight-balanced.json` (`points.knightAnims`: loaded, launch, fly 0 to 4, flap, boost, bonk, dizzy, land-face, land-belly, land-back, ride, clamp, squish, cheer). 37 frames.

| Order | Atlas | Frame name | Contents |
|---|---|---|---|
| 1 | `knight-armour` | `shadow/<frame>` | The ground shadow (empty when seated or in the air). |
| 2 | `knight-cape` | `<cape>/<frame>` | The cape. |
| 3 | `knight-armour` | `<armour>/body/<frame>` | Breastplate, tabard, boots. |
| 4 | `knight-helmet` | `<helmet>/<frame>`, or `<helmet>@<armour>/<frame>` for tinted helmets | The head with the eyes. |
| 5 | `knight-plume` | `<plume>/<frame>`, moved by `[dx, dy]` | Whatever sticks out of the hat. |
| 6 | `knight-armour` | `<armour>/hands/<frame>` | The mitten hand and the dizzy stars. |

`<frame>` is `<anim>-<i>`, for example `fly-2`.
- Tinted helmets (the metal ones: Tin Lid, Big Horns, Fishbowl, Huge Crown, Wing Helm) are baked once per armour set in its metal. `points.tinted` in `knight-helmet.json` lists them.
- Each helmet has its own plume root (a beehive is taller than a tin lid). `points.plumeOffset[<helmet>][<frame>]` in `knight-helmet.json` is the whole-pixel offset for the plume sprite in that frame.

The compose function, in full (`knightDrawList` in `art/cosmetics/compose.ts`, no image code, safe to copy into the client):

```ts
function knightDrawList(l, frame, helmetPoints) {
  const helmetKey = helmetPoints.tinted.includes(l.helmet) ? `${l.helmet}@${l.armour}` : l.helmet;
  const [dx, dy] = helmetPoints.plumeOffset[l.helmet]?.[frame] ?? [0, 0];
  return [
    { atlas: 'knight-armour', frame: `shadow/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-cape', frame: `${l.cape}/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-armour', frame: `${l.armour}/body/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-helmet', frame: `${helmetKey}/${frame}`, dx: 0, dy: 0 },
    { atlas: 'knight-plume', frame: `${l.plume}/${frame}`, dx, dy },
    { atlas: 'knight-armour', frame: `${l.armour}/hands/${frame}`, dx: 0, dy: 0 },
  ];
}
```

Use it in the client like this:
1. Load the four knight atlases at 1x as plain images, not as upscaled textures. The atlases are wide (about 1,800 px), and the game's `GbaArt` loader enlarges every sheet 6 times, so they must not go through it.
2. When the loadout changes, draw a 48 x 48 canvas per frame from the draw list, at 1x, with `imageSmoothingEnabled = false`.
3. Pack the 37 frames into one sheet with the `knight-balanced.json` layout, then enlarge it 6 times and register it like any other sheet. At 48 x 48 per frame this sheet is 252 x 702 px at 1x and about 1,512 x 4,212 px (25 MB of canvas) at 6x, against 7 MB for today's knight sheet. To cut it, crop all 37 composed frames to the smallest box that holds every opaque pixel of that loadout (most loadouts fit in about 34 x 38), and move `centre` by the same crop.
4. Draw the knight with origin `centre` (24, 25) instead of (12, 13).

The reference compositor `composeKnight(loadout, atlases)` in `art/cosmetics/compose.ts` does steps 2 and 3 with the art pipeline's image class. The review sheets use it. The build checks that the default loadout matches the baked `knight-balanced` sheet: 203 pixels differ over 37 frames, all at seams where a layer now outlines against the layer behind it.

## The other cosmetics

| Atlas | Content | How the game uses it |
|---|---|---|
| `trails` | One animation per trail id, 12 x 12, 5 frames, about 0.35 s. Centre (6, 6). | Spawn one particle every few metres of flight; play once; remove. The dash and the rainbow may turn along the velocity; the others stay upright. |
| `flags` | One animation per flag id, 20 x 36, a 4-frame wave loop. Foot at (3, 35). | Plant at each throw's landing point, foot on the ground. The best throw keeps the gold record flag. |
| `catapult-<id>` | A full launcher sheet: `base` 4, `arm` 9, `front` 9 frames. | Same frames, size, and points as `launcher.json`; swap the sheet name. `catapult-wood` equals the baked launcher pixel for pixel. |
| `commander-<id>` | A full commander sheet: idle, crank, take, raise, strike, celebrate, facepalm. | Same frames as `monk.json`, but 32 x 42: 10 rows more on top for hats. Read `points.feet` (13, 41), not (13, 31). |

## What the wardrobe screen needs

- Entry from the aim screen; one tap back to aiming.
- A large knight preview with the current loadout, playing `loaded` then `cheer`, and the catapult, commander, flag, and a trail sample beside it.
- Eight slot tabs. In each, a grid of every item in the slot:
  - owned: the icon (frame `loaded-0` of the knight with that item, or the item's own first frame), tap to wear;
  - for sale: the icon dimmed, the star price, a buy button only when `canBuy` is true;
  - milestone: the icon dimmed, the unlock label, and progress where it is a count (for example "slams 37 / 200");
  - secret: a "?" tile with the hint only;
  - chest-only: a chest icon and "From the crown chest".
- The wallet balance at the top.
- Rarity as a tile border colour (common, rare, epic, legendary).
- A "new!" badge on items unlocked since the last visit, and on the wardrobe button after a throw that unlocked something (compare `ownedItems` before and after the throw).
- The chest: after the crown, one tap opens it; show the item drawn by `chestFor` and offer "wear it now".
- The server validates every saved loadout with `validateLoadout(loadout, owned)` and falls back to `defaultLoadout()` for any slot that fails.

Not verified:
- The client composition was not run in Phaser. It was run only in the art pipeline (Node).
- The star rates per throw are the brief's numbers, not measured from play. The balance model is a simple schedule, not a simulation of real throws.
- Whether the server verifies practice throws is not decided. It changes the wallet numbers.
- The art was judged at 8x and 6x in review sheets. It was not judged in the running game at phone size.
