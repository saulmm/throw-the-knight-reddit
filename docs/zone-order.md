# Daily zone order

Goal (user): each day shows the zones in a different order, and very skilled players never reach the end.

## Model
- Difficulty and scenery are separate.
- A **tier** is a fixed stretch of distance. Tiers set bomb size, spacing, kegs, specials, and the distance targets. They never move.
- A **biome** is a look: backdrop, ground, slick colour, zone name, landmarks, sky, weather, and haze.
- Each day puts one biome on each named slot. `zoneOrder(day)` in `src/shared/sim/zones.ts` walks the 200 orders one step per day, from a seeded start. It uses no `Math.random` and no `Date.now`.
- Each step moves both bands to their next order, so both bands change their first biome every day, and 200 days show every order.

## Slots
- Slot 1 (0 m): the Siege Camp, always.
- Slots 2 to 4 (205, 320, 440 m): band A, three of Mill Fields, Village, Old Wood, Dune Sea, Vine Temple.
- Slots 5 to 7 (650, 880, 1300 m): band B, three of Fen, Moor, Storm Coast, Mushroom Grove, Frost Ridge, Ember Foothills, Crystal Canyon, Sunken Reef, Clockwork Forge, Giant's Banquet.
- Slot 8 (1800 m): the Edge of the World, always. The finale (gate, end sign, the islands) stays at its end.
- Slot 9 (2800 m on): the Beyond. It continues to the field end at 4800 m. Its tiers start each 400 m (2800, 3200, 3600, 4000, 4400), and each tier is harder than the last.

## Band orders (2026-11-26, zones6: the Sunken Reef, the Clockwork Forge, the Vine Temple, the Giant's Banquet)
- Band A (5 biomes, the Vine Temple added) uses steps 1 and 2: 10 orders. Band B (10 biomes: the Sunken Reef, the Clockwork Forge and the Giant's Banquet added) uses steps 1 and 3: 20 orders.
- The walk: order i takes band A's order i mod 10 and band B's order (i + 3q) mod 20, q = floor(i / 20) (20 is the least common multiple of 10 and 20): 200 orders, 200 bakes.
- Each run of 20 orders meets the pairs whose indices agree modulo the gcd (10). The shift of 3 per run is coprime with 10, so the ten runs meet every residue, and the walk meets every pair once.
- The Vine Temple is daylight jungle (a lime glow): band A. The Reef (deep water), the Forge (smoky iron) and the Banquet (a hall at night) are band B.

## Band orders (2026-11-16, three new biomes; superseded by zones6 above for the counts)
- A band's orders are cyclic: for a step r and a start j, the biomes j, j + r, j + 2r (modulo the band size).
- Band A (4 biomes) uses steps 1 and 3: 8 orders. Band B (9 biomes: the Ember Foothills added 2026-11-18, the Crystal Canyon 2026-11-19, the Sunken Reef and the Clockwork Forge 2026-11-26) uses steps 1 and 2: 18 orders. Step 3 repeats a biome in an order when the band size is a multiple of 3, as with 9.
- Each step puts every biome once on every slot. So each biome shows equally often on each slot of its band (a test checks it).
- Order i of the walk takes band A's order i mod 8 and band B's order (i + 3q) mod 18, with q = floor(i / 72) (72 is the least common multiple of 8 and 18). Each run of 72 orders meets the pairs whose indices agree modulo 2; q shifts band B by three per run (odd, so the second run meets the other residue), so the 144 orders meet all 144 pairs. A shift of one would give the last and the first order the same band B order, and so two days in a row the same first biome.
- Why not every permutation (24 x 60 = 1440): each order is a bake with its own strip tiles and a row in `zones.json`, which is in the client bundle. 96 orders keep the bake, the tile count, and the file small.

## Why this band split
- The drama values of the art rise in this order: fields 0.12, village 0.25, dunes 0.30, wood 0.40, fen 0.55, grove 0.60, ember 0.60, reef 0.60, crystal 0.62, forge 0.64, ridge 0.65, moor 0.70, coast 0.85.
- Band A is the green, daylight land. Band B is the dusk, water, and storm land. The sky tints, the haze, and the soil colours change between the bands, so the calm-to-wild rise holds on every day.
- Any other split puts a dark biome before a bright one, and the drama curve breaks.
- The Dune Sea is daylight land, so it joins band A. The Mushroom Grove (candy twilight) and the Frost Ridge (a cold evening) join band B.

## Simulation
- The terrain profile shape stays with the tier (`TERRAIN.zones` in `tuning.ts`), not with the biome. The terrain is part of the difficulty.
- Reason: a test of 72 days (every order twice) with the biome terrain dropped the bot median from 820 to 804 m and zone 8 reach from 8.6% to 6.3%. The per-tier tuning (lone sections, thin specials) suits the old terrain order.
- Result: a biome on another slot gets that slot's hills. For example, a Fen in slot 6 gets the big hills of tier 5.
- Slick friction is the same in every biome, so only the colour changes. The colour is client only.
- So no sim number depends on the day's order. The server replay needs nothing new. The order is still a pure function of the day for the names, the art, and the UI.
- The field grows from 28 to 48 sections (4800 m). Sections after 28 only add draws at the end of each seeded stream, so the first 2800 m of every day are unchanged.
- Tier tables that end before tier 8 give no extra (lone sections, thin specials). The per-tier multipliers keep rising.

## Backdrop
- The far, mid, and ground strips are baked once per order (200 bakes). Each tile is stored once, named by a hash of its pixels. Most tiles are shared between orders.
- Tiles are indexed PNGs (a palette of 256 colours or fewer, lossless). They are about a fifth of the size of RGBA PNGs. The browser decodes them to the same RGBA, so texture memory does not change.
- `zones.json` holds the biomes (with their props as a share of the biome's length), the list of tile files once (`tiles`), and, per order, the tiles of each strip as indices into that list.
- Joins: one table keyed by pair (`'wood>fen'`). A pair with no drawn piece uses the entry piece of the new biome. The two existing pair pieces that only fit one pair (the leaning giant, the moor cliff) stay as pair pieces.
- The baked signposts name the next biome of the first order. The game draws only the mid-plane landmarks, not the signposts, so no sign shows a wrong name.
- Tall mid shapes (wood canopies, moor spires) are lower, so they do not fill the frame at height.

## Client
- `World` takes the day's order. Every lookup by zone index goes through the order: sky, props, clouds, weather, haze, soil.
- The HUD banner, the gates, the slick colours, the result card, and the comment text use the day's names and icons.
- The splash and the start screen show a row of today's biome icons.

## Checks
- `npm run sim-report` with `CONTROL_N=2000`, before and after.
- Captures at 390 x 844 at the joins of three days, in full Chromium on the GPU.
