# Landscape drama: the escalation over the journey

The owner asked: "the whole landscape should get more dramatic as farther away." This file records how the baked backdrop now escalates, what the game developer must know, and my ratings.

Look first at `docs/gba/zones/drama-curve.png`. It shows eight views at one scale, one per zone, with the knight 34 m up.

## Escalation logic

Four things grow together from zone to zone:

- Scale of the landforms: the highest far shape grows from about 100 px (camp) to 760 px (moor, edge). The view at rest shows about 200 px above the ground line.
- Sky: from a clear noon to a sunset, a brooding dusk, a storm wall, and an aurora night.
- Colour and value contrast: the haze toward the horizon falls from 40-55% (camp) to 5-20% (coast, edge). Silhouettes become darker against brighter skies.
- Danger or wonder: friendly hills, then giant trees, a stark fen, jagged peaks, a violent sea, and floating islands.

Detail stays calm everywhere: flat tones, no outlines on the far and mid planes, and few landmarks. Drama comes from size, silhouette, and contrast.

## What changed per zone

| Zone | Far plane | Mid plane | Sky and clouds | Ground |
|---|---|---|---|---|
| Camp | small pale mountains, low hills | rolling hills, round trees | clear blue, pale wisps, small puffs, small sun | meadow (unchanged) |
| Fields | taller pale mountains, long golden swells | long hills with field stripes and hedges | brighter, gold horizon, cumulus towers, high sun | stubble: gold crust, straw stalks |
| Village | snowy mountains (160-240 px), a castle on a crag | terraced hills with lit lips and long shadows | peach horizon, big warm cumulus, a lower sun | cobbles (unchanged) |
| Old Wood | trunks and a canopy in three tiers up to 690 px, light shafts, far glowing mushrooms | giant trunks with root flares and canopies up to 440 px, shafts, fern banks | green-gold glow seen in gaps, light motes, no sun | roots and moss: dark moss crust, root arches |
| Fen | a flat mirror horizon, mist bands, far wisps | stark dead trees on hummocks, reflections, mist | pink into violet, long pink streaks, a huge low striped sun | planks over dark mud with puddles |
| Moor | jagged peaks to 760 px with snow, an orange rim, rock ribs and mist on the slopes, a valley with a far waterfall | dark ridges with standing stones and a trilithon | orange into deep purple, long dark streaks lit from below, stars, a red sun behind the peaks | heather crust over grey and violet rock |
| Storm Coast | a black headland, sea stacks, a lighthouse with a long beam, wrecked masts | big waves (bold faces, foam lips, spray), black rocks, a great wreck | black wall over a bright torn gap, storm scud | wet sand with shine, black rock below |
| The Edge | the sea pouring over the rim of the world, glowing crystal spires, floating islands with waterfalls into nothing | a broken plateau, big spires, nearer islands | deep indigo, stars, two aurora curtains, nebula wisps, a ringed planet with two moons | crystal crust, violet rock, star-dust in the dark; from 2752 m the ground breaks into islands over a sea of stars |
| Ember Foothills (2026-11-18) | crimson volcano cones with glowing craters, lava rivers and ash plumes; rim-lit foothills; a lava sea on the horizon | hexagonal basalt column clusters with pale top facets on a pale warm ash shelf (the band behind the play line stays light) | crimson into orange, ash streaks lit from below, slow ash clouds, a few embers, a big low red sun | pale ash crust over rust and crimson soil with glowing veins; slick patches are obsidian |

Drawn transition pieces stand on each join, in both the far and mid strips:

- camp to fields: a broad hill.
- fields to village: a hill with a lone tree.
- village to wood: the forest's first giant.
- wood to fen: the last giant leans out over the water.
- fen to moor: two crags with a narrow pass between them.
- moor to coast: the high ground ends in a sheer cliff with spray at its foot.
- coast to edge: the last headland crumbles into rocks that lift off into the sky.

## Files and generators

- `art/zones/scenery.ts`: the far and mid painters per zone and the join pieces.
- `art/zones/backdrop.ts`: the strip painter (palette tones with haze, in strip space).
- `art/zones/skies.ts`: sky pictures, cloud sprites, and fixed sky objects.
- `art/zones/strips.ts`: bakes the strips. It also seats the game's landmark props on mid-plane land and breaks the end of the ground into islands.
- `art/zones/view.ts`: the review renderer. It copies `src/client/gba/world.ts`.
- The per-zone `far.png` and `mid.png` are still written for `zones.json`. The game does not draw them.

## Changes for the game developer

No change is required. The game reads every size from `zones.json`. I checked these points in `world.ts`:

1. The strip heights grew: far 384 to 832 px, mid 288 to 512 px. Widths, origins, baselines (64), and the ground strip (160 px, `topEdge` 14) are unchanged. `drawStrip` and `chunkTexture` use `heightPx`, so they need no change.
2. GPU memory (recommended change): each far chunk texture is now 2050 x 1664 (about 13.6 MB), and each mid chunk is 2050 x 1024 (about 8.4 MB). `World.chunks` and `made` never free a chunk. A full flight makes about 8 far, 13 mid, and 22 ground chunks, about 280 MB in total. Destroy the texture and image of a chunk that has been off screen for a few seconds. Then at most 2 or 3 chunks per strip stay alive.
3. The sky pictures of the fen, moor, coast, and edge are now 768 px tall. The others stay at 512. `drawSky` uses `heightPx`.
4. New optional field `skyHigh` (hex) per zone: a suggested colour for the bands above the sky picture, to use instead of `SKY_DEEP`. With `SKY_DEEP`, the moor and edge still work. The coast high sky turns blue-grey instead of black.
5. Field `drama` (0 to 1) per zone already exists. Use it to scale the run-time effects below.
6. Fixed sky objects: the fen sun, the moor sun, the village sun, and the edge planet are drawn low inside tall transparent canvases, so they sit near the horizon at rest. Because `drawClouds` anchors them at `0.2 * groundY`, they move up relative to the horizon when the camera climbs. A better anchor: `groundY - (sprite height / 2) * k`, clamped to the screen. The wood and the coast have no fixed object.
7. Cloud sprite names: the wood uses `cloud-motes.png`, and the edge uses `cloud-nebula.png` and `cloud-nebula-b.png`. They match the `/cloud|island|stars/` filter. The edge's old `cloud-small.png` is gone. `SKY_TINT` still multiplies them. The coast tint makes the scud very dark; consider a lighter tint there.
8. The end of the field: from 2752 m the ground strip breaks into islands. Each gap shows the star sea and a dotted line of starlight on the walking line. The fill under the strip (bottom row of `edge/ground.png`) is the same dark indigo, so it continues. The `rim` landmark stays at 2824 m. The old note "stop drawing the ground at 2024 m" no longer applies.
9. Lightning on the moor: the strip and sky formats have no frames, so I did not bake a flicker frame. Add it at run time, like the coast (see below).

Suggested run-time effects, one per zone, scaled by `drama`:

- camp: none.
- fields: a few drifting seed puffs.
- village: chimney smoke from the far castle.
- wood: slow falling leaves and a soft shimmer on the light shafts.
- fen: drifting mist, and the far wisps pulse slowly.
- moor: rare far lightning (a 2-frame flash of the upper sky behind the peaks) and embers on the wind.
- coast: rain and lightning (already present), plus spray bursts behind the play line.
- edge: an aurora shimmer (shift the curtain brightness slowly), rare falling stars, and sparkles from the spires.

## Ratings

My own judgement from the review renders, 1 to 10. Calm means not distracting.

| Zone | Drama | Charm | Calm | Weakest point |
|---|---|---|---|---|
| Camp | 3 | 7 | 9 | The sky wisps are thin horizontal lines. |
| Fields | 4 | 7 | 9 | Only a little more intense than the camp. |
| Village | 5 | 8 | 8 | The terraces read best from a distance. Close up they are flat steps. |
| Old Wood | 6 | 6 | 7 | Seen from high up, the canopy blobs float. The far trunks look like thin sticks. |
| Fen | 7 | 8 | 8 | The huge sun rises above the horizon when the camera climbs (game anchor, item 6). |
| Moor | 8 | 6 | 6 | At 20-40 m up on a phone, one mountain face fills the screen. The ribs and mist bands help, but the view stays heavy. |
| Storm Coast | 8 | 6 | 6 | High up, the view is grey rain only. In wide views, the waves repeat as similar fins. |
| The Edge | 9 | 8 | 5 | It is the busiest zone: the aurora and many islands. This is on purpose, but it is near the limit. |
| Ember Foothills | 8 | 7 | 7 | At zoom 1 one cone flank fills the background as a flat surface; high up, the crimson sky is thin streaks only. |

## Checks

- `npx tsx art/zones/build.ts` sweeps the journey every 50 m. It renders phone (390x700) and desktop (1920x1080) views at zoom 1.0 and 0.4, at rest and 30 m up. It warns when one flat colour fills more than 30% of the height across the full width. The worst case now is 28% (camp, phone, zoom 1, 30 m up: open blue sky).
- Strips are painted with seeded non-periodic noise, so they have no tile. The ground tiles are now 2560 px (320 m) wide, so no tile repeats within two desktop screens at the game's zooms.
- The sky pictures are 512 px wide and fixed to the screen. At zoom 0.4 on a desktop they repeat about twice across the screen. The aurora then shows as a repeated wave. At the game's zooms (0.9 to 1.0) a desktop shows 462 to 514 px, so it shows at most one tile.

Not verified: the art in the running game (I did not run Phaser; every judgement comes from `view.ts`, which copies `world.ts` but may drift from it); the terrain profile (the renders use a gentle sine, not the sim's profile); the hazing of the landmark props (the renders blend 45%, without the game's 3-tone flatten); GPU memory on real phones; and how the 150 m sky blend looks between very different skies (moor to coast).
