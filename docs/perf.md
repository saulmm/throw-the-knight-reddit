# Performance audit

The game runs in the Reddit app's web view on phones. This file holds the method, the budget, the results of the
audit of 2026-11-16, and what is still open. Re-run `scripts/perf.ts` after each large feature.

## Budget (CLAUDE.md)

At 390x664 in full Chromium on the GPU:
- p95 frame time at most 16.7 ms at 4x CPU throttle (a mid phone), at most 33 ms at 6x (a low phone).
- No steady growth over 15 throws (JS heap, textures, DOM nodes, display objects).
- JS heap under about 300 MB. GPU texture memory under about 400 MB at peak.
- Load to the aim under 3 s on Fast 4G.

## Method

`scripts/perf.ts` drives Playwright's full Chromium (`channel: 'chromium'`, ANGLE on Metal) at 390x664, DPR 3,
touch, mobile. CDP `Emulation.setCPUThrottlingRate` gives 4x and 6x. Every scenario opens a new browser context,
so every load is cold.

Scenarios:
1. `splash`: splash first contentful paint, and a simple time to interactive (the later of DOMContentLoaded and
   the end of the last long task in the first 5 s).
2. `load`: game load to the aim (`moe:ready`) on DevTools' Fast 4G (9 Mbps down, 165 ms latency): time,
   transferred bytes, requests. The median of three cold loads.
3. `aim`: the aim screen idle for 10 s.
4. `throw`: the first throw at fixed inputs, with a push every 1.1 s while charges last.
5. `far`: the `beyond` demo (2982 m, through the far zones into the Beyond loop).
6. `combo`: a throw with `__moe.forceCombo` at 10, 11, and 12, 6 s in all.
7. `leak`: 15 throws in a row (5 scored, then practice); after each, a forced GC and a sample.

Each records: rAF frame interval (median, p95, p99, worst), long tasks over 50 ms, peak JS heap (CDP
`JSHeapUsedSize`, sampled each 500 ms), peak GPU texture memory, live canvas backing memory, and the display
object count (`__moe.perf()`).

GPU texture memory is an estimate: an init script wraps `texImage2D`, `texStorage2D`, and `deleteTexture` and
sums level-0 RGBA bytes of all live textures (mip levels add a third). Canvas memory sums width x height x 4 of
every canvas the page created and still holds (by weak reference).

Run:
```
# dev server (numbers differ from a build; the profile has readable names)
npm run dev:local -- --port 5211
npx tsx scripts/perf.ts --url http://localhost:5211

# production build (VITE_PERF=1 keeps only the window.__moe hook), served gzipped on port 5212
VITE_PERF=1 npx vite build
npx tsx scripts/perf.ts --serve dist/client          # HTTP/1.1
npx tsx scripts/perf.ts --serve dist/client --h2     # HTTP/2 over TLS, as a CDN would serve it
```
Options: `--only splash,load,aim,throw,far,combo,leak,top`, `--rates 4,6`, `--throws 15`, `--load-runs 3`,
`--out results.json`, `--profile` (a CPU profile per window: the top functions, the game functions that cause the
cost, the busy stretches over 50 ms, and the slow frames with their phase). `--only top` lists the largest live
textures and the texture memory by kind at the aim and after the far demo.

### Reading the numbers
- The headless browser runs rAF at 120 Hz here, so frame intervals come in steps of 8.3 ms. A p95 of 16.7 ms
  means fewer than 5% of frames missed two vsyncs.
- The audit machine was shared with other agents' builds and browsers (load average 40 to 360 during the runs).
  Single runs of the frame scenarios varied by up to 8 ms at p95 and showed one-off stalls of 1 to 3 s. Compare
  builds in the same session, run twice, and trust memory and object counts more than one p95.
- First-time stalls of 0.6 to 1.7 s at 4x appeared once per page in some runs, with the main thread in native
  code (`(program)`), not JavaScript. They look like GPU shader compiles (Metal caches compiled shaders across
  runs, so they come and go). Not fixed; see Open.

## Findings and fixes (2026-11-16)

In order of size. Each fix is its own commit with its numbers.

1. **Canvas copies of every baked texture (about 340 to 440 MB).** Phaser's `CanvasTexture` keeps the canvas, a
   full `getImageData` copy, and the WebGL texture. `src/client/gba/bake.ts` now draws once into a plain canvas,
   adds it as a plain texture (one upload, no read back), and cuts the canvas to 1 x 1 px. A WebGL context
   restore draws and uploads every live baked texture again (checked with `WEBGL_lose_context`).
2. **Half-empty sprite sheets enlarged 4 to 6 times.** `bakeSheet` repacks the frames on a shelf layout with one
   empty pixel around each, before the enlargement. The ui sheet went from 59 to 20 MB. `bake.test.ts` checks the
   packing of every sheet.
3. **Never-drawn GPU copies of the raw sheets and landscape files** (Phaser uploads every loaded image). Deleted
   once the baked texture exists (`dropGpuCopy`).
4. **Strip tiles inlined into game.js** (about 1 MB of base64 for every zone order). `vite.config.ts` keeps them
   as files.
5. **Field generation**: `lowBombs` tested every object for each candidate metre (O(n²)); now a binary search,
   identical output, twice as fast. Fields are shared on the page (`src/client/fieldCache.ts`), and the gold
   angle band is kept per field (`sim/aim.ts`), so a scored landing no longer generates and searches again.
6. **Per-frame earcut**: `Graphics.fillCircle` traces 100 points and triangulates them every frame. Aim dots,
   the BOOST ghost path, halos, dust, glows, and the cloud deck now use `fillDisc` (a triangle fan).
7. **A display-list sort every frame**: Phaser sorts the whole list on any depth assignment, even an unchanged
   one. `game.ts` makes the setter skip unchanged values.
8. **Sky cloud images never reused**: one hidden image per slot along the journey (1087 display objects after
   the far demo). Slots now return their image to a pool (639).
9. **Load**: the first view's images now start downloading before Phaser boots, and Phaser loads images as
   image elements (no XHR plus blob copy); only the day's flier sheets load before the first frame (6 of 22),
   the others when first drawn, with the knight's sheet in their place meanwhile.
10. **Smaller ones**: the sky cloud grids were rebuilt every frame; the canvas rectangle was read from the layout
   every frame (a forced layout after the HUD's DOM writes).

## Results

Production build (`VITE_PERF=1`), 390x664. Before: `270cc04`. After: the head of the `perf` branch.

The two builds were measured interleaved, scenario by scenario, in one session on a machine whose load average
was 60 to 590 (other agents' builds and browsers): both columns are slower than on a quiet machine, and the
comparison is the useful part. Frame times are rAF intervals, 4x then 6x.

| Scenario | Before | After | Budget |
| --- | --- | --- | --- |
| Splash FCP / TTI, 4x | 116 / 766 ms | 96 / 558 ms | first content under 1 s: met |
| Load to aim, Fast 4G, HTTP/2, 4x / 6x | 6.8 / 10.8 s | 4.3 / 8.2 s | 3 s: **not met** |
| Load to aim, Fast 4G, HTTP/1.1, 4x / 6x | 8.3 / 9.1 s | 4.6 / 6.8 s | 3 s: **not met** |
| Bytes / requests to the aim | 2599 KB / 216 | 1607 KB / 165 | |
| Aim idle p95, 4x / 6x | 16.7 / 33.5 ms | 17.4 / 26.0 ms | 16.7 / 33: about met |
| Throw p95, 4x / 6x | 48.6 / 83.4 ms | 23.5 / 32.9 ms | 16.7 / 33: 6x met |
| Throw worst frame, 4x / 6x | 1176 / 1425 ms | 91 / 107 ms | |
| Beyond demo p95, 4x / 6x | 42.4 / 81.5 ms | 26.3 / 42.5 ms | 16.7 / 33: not met here |
| x12 combo p95, 4x / 6x | 66.0 / 82.6 ms | 26.6 / 66.5 ms | 16.7 / 33: not met here |
| GPU textures at the aim | 354 MB | 230 MB | |
| GPU textures, peak (beyond demo) | 465-523 MB | 359-390 MB | 400 MB: met |
| Canvas backing stores | 307-389 MB | 5 MB | |
| JS heap, peak | 47 MB | 44 MB | 300 MB: met |
| Display objects after the beyond demo | 1081 | 638 | |
| 15 throws: heap / textures / objects | flat 14-15 MB / flat 404 MB / plateau 520 | flat 13-15 MB / flat 250-256 MB / plateau 429 | no growth: met |

An earlier run of the after build in a calmer moment (load average about 40) gave throw p95 16.7 / 17.4 ms,
beyond demo 17.5 / 24.9 ms, and x12 combo 25.7 ms at 6x: within or near the budget. The frame budget at 4x is
therefore about met on this hardware when the machine is quiet; a real mid phone was not measured.

Memory without the canvas copies: before, about 354 MB of textures plus 307 MB of canvases plus the same again
in getImageData copies (outside the JS heap figure) at the aim; after, 230 MB of textures and 5 MB of canvases.

## Re-check (2026-11-17)

Since the first audit: creatures, music, lava, the dragon, the tutorial, the toasts, FRENZY, the mythic rings, and
three more biomes. Production build (`VITE_PERF=1`), 390x664, HTTP/1.1. Before: `f996fa0`. After: the `perf3`
branch. The machine was shared again; the load average was 80 to 186 in the first runs and 10 to 35 in the last.

Fixes:
1. **Raw GPU copies waited for their bake** (about 40 MB at the aim, more after the far zones). Sheets and landscape
   files that load ahead are only read as images to bake from, but Phaser uploaded each one and the copy stayed on
   the GPU until the first draw baked it. `GameScene.preload` now drops the GPU copy of every `gbaraw:` and
   `landraw:` file as it loads (`dropGpuCopy`); the image stays for the bake.
2. **A forced layout every landed frame**: the landed camera read the end card's `offsetTop` each frame
   (`result.ts endTop`); it is now measured at most every 300 ms, or when the card or the window changes.
3. **The ending's HUD dim wrote every HUD element each frame** (`finale.ts applyHud`); it now skips a frame whose dim
   (to two decimals) and child count did not change.

| Scenario | Before | After | Budget |
| --- | --- | --- | --- |
| GPU textures at the aim | 280 MB | 249 MB | |
| GPU textures, throw peak | 403 MB | 361-370 MB | 400 MB: met |
| GPU textures, beyond demo peak | 382 MB | 302-346 MB | 400 MB: met |
| GPU textures, x12 combo | 324 MB | 296 MB | |
| JS heap, peak | 42 MB | 41 MB | 300 MB: met |
| Throw p95, 4x / 6x (load 80-150) | 17.4 / 33.4 ms | | |
| Throw p95, 4x (load 10, with --profile) | | 9.3 ms, 1 long task of 54 ms | 16.7: met |
| Throw p95, 4x / 6x (load 10-30) | | 24.6 / 33.4 ms | 4x: not met in this run |
| Beyond demo p95, 4x / 6x (load 10-30) | 16.8 / 25.7 ms | 17.0 / 17.1 ms | met |
| x12 combo p95, 4x / 6x (load 10-30) | 17.3 / 58.3 ms | 24.9 / 25.0 ms | 6x met; 4x not met in this run |
| 15 throws: heap / textures / DOM nodes / objects | 15-17 MB / plateau 378 MB / plateau 808 / plateau 611 | 15-17 MB / plateau 333 MB / plateau 810 / plateau 591 | no growth: met |
| Load to the aim, Fast 4G, 4x / 6x | 5.5 / 6.3 s | not changed | 3 s: **not met** |

Reading: memory is clearly lower and within the budget everywhere. The frame numbers move by 8 to 15 ms at p95
between runs on this shared machine (the same build gave throw p95 9.3 and 24.6 ms at 4x within minutes), so they
are about at the budget, not clearly over it. Load to the aim got slower than in the first audit (4.3 to 4.6 s then,
5.5 s now; about 2 MB and 200 requests before the aim): the new features added sheets to the first view. The plan
under Open still applies.

## Load to the aim (2026-11-17)

Production build, 390x664, Fast 4G, three cold loads each, base and new measured back to back on a quiet machine
(load average 3 to 5). Base: the `qasweep` head. New: the `loadfast` branch.

What changed:
1. **Sheets the first aim never shows wait for the first frame**: blasts, lava, the dragon, rides, forms, creatures,
   craters, sky bombs, and the golden and giant bombs (`gba/art.ts` DEFER). They were in the preload, and the scene's
   create() also asked for some (hidden images), which started their download before the first frame. Now the
   preload leaves them out, `GbaArt` holds their requests until the first frame, and `loadDeferred()` asks for all of
   them then; a sheet not loaded yet draws as Phaser's blank texture (the fallback flier's sheet for fliers).
2. **Only the first zones' skies before the aim** (`gba/world.ts`): the other skies load after it (the sky waits for
   its file, as before).

| | Base | New | Target |
| --- | --- | --- | --- |
| Requests started before the aim (resource timing) | 67 | 30 | under 100: met |
| Bytes before the aim (uncompressed) | 3.9 MB | 3.1 MB | |
| Load to the aim, Fast 4G, HTTP/1.1, 4x / 6x | 4.75 / 5.39 s | 3.32 / 3.94 s | about 3 s at 4x |
| Load to the aim, Fast 4G, HTTP/2, 4x | 3.77 s | 2.99 s | about 3 s at 4x: met |

`perf.ts` counts "requests to ready" from finished responses up to the moment it sees the mark, so it still lists
about 215 (the deferred sheets finish within that gap); the resource-timing count above uses start times.

Tried and dropped: serving every landscape file as a file instead of inlining the small ones (game.js 730 to 651 KB
gzipped) made the load slower (3.90 s at 4x over HTTP/1.1): about 30 more small requests at 165 ms latency cost more
than the bytes saved. What is left before the aim is mostly game.js (about 650 to 730 KB gzipped, half of it
Phaser) and its evaluation.

## Open

- **Load to the aim is over 3 s on Fast 4G** (4.1 to 4.6 s at 4x with a quiet start, more on the busy machine).
  The time goes to the game.js download (about 1 MB gzipped, done at 1.1 s), its evaluation (about 1 s at 4x),
  and about 1 MB of sprite sheets and landscape files. Next steps, in order of size: split Phaser and the game
  into a small entry that starts the image downloads and a lazy chunk; pack the 50 or so small sheets into a few
  atlases (fewer requests, less PNG overhead); defer sheets not seen before the first launch (blasts, rides,
  specials) to the idle loader with a fallback, as the flier sheets now do.
- **One-off native stalls** (likely shader compiles) of 0.6 to 1.7 s at 4x on the first frames of a new kind of
  drawing. A warm-up that draws each pipeline once behind the loader could hide them; not tried.
- **Pixel-art drawn with one `fillRect` per pixel every frame**: at an x12 combo about 2500 rectangles per frame
  (the combo meter flame, the mythic sky and rings, the star lines). Baked textures would cut this; those files
  (`hudFlight.ts`, `mythic.ts`, `celebrate.ts`) are being changed on other branches, so they were left alone. The
  fever glow and the x10 aura still use `fillCircle`.
- **Far strip chunks** are enlarged 2x like the mid plane (13 MB each). `world.ts` has a path that draws the
  far tile as it is (`sp === this.file.strips.far`), but the comparison is always false (the day's strips are
  copies), so it never runs. Enabling it saves memory and upload time but softens the far plane under bilinear
  filtering: a look decision, not taken here.
- **Field objects keep one image each once seen** (`objImages`): about 30 bombs and 37 balloons after the far
  demo. Bounded by the field, so no leak, but a pool would keep the list shorter.
- Not measured on a real phone. Safari (iOS web view) was not tested; shader compile times, image decoding, and
  memory limits differ there. Loading images as image elements assumes the assets are served from the page's own
  origin (true for the Devvit build: relative URLs); from another origin without CORS the canvas reads would fail.

## Re-check after signs, sign tabs, creatures, the BOOST row and the hints (2026-11-17, perf4)

Production build (`VITE_PERF=1`), 390x664, 4x CPU, HTTP/1.1. Base: `892ca73`.

| scenario | p95 ms | p99 ms | worst ms | heap MB | tex MB | objects |
| --- | --- | --- | --- | --- | --- | --- |
| throw | 9.2 | 9.3 to 9.4 | 33 to 42 | 32 | 338 | 332 |
| combo x12, before | 17.2 | 25.8 | 67 | 40 | 302 | 412 |
| combo x12, after | 9.3 to 9.4 | 17.2 | 41 to 50 | 42 to 50 | 302 | 405 |

- **Fixed: the tutorial label forced a layout every frame.** Every perf scenario is a fresh profile, so its first
  throw is the tutorial; its label (`tutorial.ts` say) read `offsetWidth` and `offsetHeight` after its style writes
  each frame. Now it measures once per text and side and skips unchanged writes. The x12 combo's p95 fell from
  17.2 to 9.3 ms (three runs). A real player sees the tutorial on the first throw only.
- **Leak (15 throws): no growth.** Heap 15.6 to 17.1 MB; textures 315 to 347 MB; display objects rise from 328 to
  500 by throw 11 and stay there (field objects and sign images that are kept once seen: bounded by the field).
- All within the budget. Not re-measured: load, far, splash, and 6x.

## perf3: long tasks, growth, texture memory (2026-11-19)

Production build (`VITE_PERF=1`), 390x664 at 3x density, 4x CPU, today's field. Base: `b0fec29`.

| scenario | tex MB before | tex MB after | long tasks before | long tasks after | p95 ms |
| --- | --- | --- | --- | --- | --- |
| aim | 300 | 230 | 0 | 0 | 9.2 |
| throw | 403 | 329 | 1 to 2 (57 to 64 ms) | 0 | 9.2 |
| rideplay (natural rooster ride) | - | 319 | - | 0 | 9.2 |
| far demo | 424 | 340 | 0 | 0 | 9.3 |

- **The stop frame replayed the whole throw** (`dayStore.addScored` called `simulate`). It takes the live throw's
  result now (`resultOf`); the server post runs in its own task; the DEV replay check runs in idle time.
- **The forecast ran in one go** (`runner.lookAhead`, 59 ms at the release and after each push). It runs in 2.5 ms
  slices per frame now (`pumpForecast`), with the same result; the ending and the settle wait for it to finish.
- **Growth over 15 throws** was the celebrate particle pool (hidden sprites kept up to 220). It trims to 16 idle
  sprites at each aim and launch. Display objects plateau; heap +1 MB.
- **Texture memory:** `gba` sheets 221 MB, strip chunks 50 to 78 MB, zone land (skies, clouds, props) 9 to 51 MB,
  UI 20 MB. Three changes:
  - Zone land textures unused for 4 s are freed, outside the first two zones (`world.ts` freeLand). A new zone adds
    nothing to the peak. Strip chunks unused for 1.2 s are freed (was 3 s).
  - Sheets are enlarged to the device: ceil(device px per art texel at zoom 1 x 1.15), from 3 to 5 (`art.ts`
    UPSCALE; was 6 everywhere). A 3x phone at 664 px gets 5: at zoom 1 a texel spans 1.5 screen pixels (0.5 CSS px of
    edge softness); side-by-side crops at 3x density showed no visible difference. A 1x window gets 3.
- Not measured: load, splash, leak after the texture change, 6x, a real phone.

## Re-check after the Ember Foothills (2026-11-18, zones3)

Production build (`VITE_PERF=1`), 390x664, 4x CPU, HTTP/1.1, `--port` set so the audit can run beside another one.
Base: `58d173d` built from a clean copy in the same session.

| scenario | p95 ms | p99 ms | worst ms | heap MB | tex MB | objects |
| --- | --- | --- | --- | --- | --- | --- |
| aim | 9.2 | 9.3 | 9.4 | 28 | 271 | 173 |
| throw | 9.3 | 16.6 | 250 (one stall) | 34 | 377 | 387 |
| far (beyond demo), base | 16.0 | 17.3 | 41 | 48 | 415 | 621 |
| far (beyond demo), Ember | 15.7 | 17.1 | 41 | 44 | 420 | 620 |

- The far demo's texture peak is over the 400 MB budget on the base too (415 MB): the new zone does not cause it.
  The demo's day (2026-11-12) has no Ember Foothills in either order, so its difference (+5 MB) comes from the new
  daily walk (other zones on that day). Open: the far peak needs its own fix.
- The Ember Foothills' own sheets are small: `creature-salamander` and `vent` at 4x. Not measured: a throw through an
  Ember day, load, leak, splash, 6x.

## Re-check after the Ember rework, on perf3 (2026-11-19, zones3)

Production build (`VITE_PERF=1`), 390x664, 4x CPU, `--serve` on port 5231. The machine was loaded (load average
11 to 35, other agents running), so the frame times are high for both builds; base `b44e70b` was measured beside it.

| scenario | p95 ms | p99 ms | worst ms | long tasks | heap MB | tex MB | objects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| aim | 9.2 | 9.3 | 17.4 | 0 | 27 | 233 | 173 |
| throw (base, same load) | 17.0 | 25.0 | 75 | 1 | 37 | 326 | 423 |
| throw | 16.6 to 17.5 | 24.5 to 32.6 | 50 to 83 | 1 to 2 | 34 | 324 to 326 | 404 to 430 |
| far (beyond demo) | 16.7 to 17.5 | 17.5 to 25.9 | 50 to 84 | 1 to 2 | 48 | 342 | 599 |

- Texture peak 342 MB (budget 400): perf3's freeing holds. The rework keeps every Ember texture at its old size.
- The p95 and long tasks match the base under the same load: they come from the load, not the rework. Re-measure on
  an idle machine. Today's field (2026-11-19) has no Ember zone, so these runs do not draw it; not measured: a throw
  through an Ember day.

## perf5: re-check after rides, sky bands, Ember and the glide; long tasks, load, low-end guard (2026-11-19)

Production build (`VITE_PERF=1`), full Chromium on the GPU, `--serve`, HTTP/1.1 unless noted. Two profiles: 390x664 at
DPR 3 and 4x CPU, and a phone at 412x915, DPR 3 and 6x CPU (`--view 412x915 --rates 6`). Every timing run started
with a 1-minute load average under 8 (5 to 8; the runs log it). "Before" is `ff1bdcf` (main at the start), "perf3" is
`77ffa2c` built and measured in the same session, "after" is the head of `perf5`.

New in `scripts/perf.ts`: scenarios `sky` (the `sky-stream` demo: geese and a tail-wind stream), `ember` (a throw on
2026-11-22, whose fifth zone is the Ember Foothills; `?day=` now works in a VITE_PERF build), `glide` (the slide, the
ending and the stop alone), `stop` (the stop alone, for `--profile`); `--dpr`, `--query` (added to every game URL),
`--incl` (the profile's inclusive table, readable with `vite build --minify false`); the load timeline (script end,
first and last image, `PERF_LOAD_DETAIL=1` for every request); a `low`/`upscale` column from the guard; per slow frame
and long task, the functions inside it (a marker spin aligns the profile to page time). `--profile` now starts the
profiler 1.5 s before the window: starting it stalled the page for 0.4 to 0.9 s, which earlier runs counted as a frame.

### 390x664, 4x

| scenario | p95 ms perf3 / before / after | worst ms before / after | long tasks before / after | heap MB before / after | tex MB perf3 / before / after |
| --- | --- | --- | --- | --- | --- |
| aim | 9.2 / 9.2 / 9.2 | 9.4 / 9.4 | 0 / 0 | 28 / 29 | 243 / 256 / 239 |
| launch | - / 9.3 / 9.2 | 25 / 25 | 0 / 0 | 56 / 48 | - / 302 / 285 |
| throw | 9.2 / 9.2 / 9.3 | 34 / 33 | 0 / 0 | 46 / 46 | 329 / 356 / 336 |
| rideplay (bear) | 9.2 / 9.2 / 9.2 | 33 / 25 | 0 / 0 | 30 / 39 | 319 / 335 / 318 |
| sky (sky-stream) | - / 9.2 / 9.3 | 41 / 25 | 0 / 0 | 45 / 48 | - / 360 / 330 |
| ember (2026-11-22) | - / 9.2 / 9.2 | 26 / 26 | 0 / 0 | 35 / 35 | - / 335 / 322 |
| glide | - / 9.2 / 9.2 | 41 / 26 | 0 / 0 | 41 / 46 | - / 346 / 329 |
| far (beyond demo, 2288 m) | 9.3 / 16.6 / 16.6 | 42 / 42 | 0 / 0 | 50 / 49 | 340 / 367 / 351 |

### 412x915, 6x (phone)

| scenario | p95 ms before / after | worst ms before / after | long tasks before / after | tex MB before / after |
| --- | --- | --- | --- | --- |
| launch | 17.4 / 17.4 | 41 / 34 | 0 / 0 | 303 / 286 |
| throw | 15.8 / 9.3 | 49 / 42 | 0 / 0 | 356 / 337 |
| rideplay | 16.6 / 9.4 | 50 / 42 | 1 (51 ms) / 0 | 329 / 312 |
| sky | 16.7 / 16.7 | 42 / 42 | 0 / 0 | 360 / 330 |
| ember | 9.4 / 9.4 | 51 / 42 | 0 / 0 | 335 / 322 |
| glide | 9.2 / 9.2 | 50 / 33 | 0 / 0 | 345 / 325 |
| combo x10 to x12 | 25.9 to 33.3 / 24.7 to 33.2 | 117 / 75 to 150 | 1 (87 to 92 ms) / 1 (62 to 116 ms) | 306 to 310 / 292 |

Leak, 15 throws at 390x664 and 4x: no growth before or after. After: heap 15.7 to 17.7 MB after a forced GC, textures
270 to 321 MB with no trend, display objects level at 384 to 466 (before: 15.9 to 17.6 MB, 287 to 336 MB, 374 to 449).
Before, at 6x on the phone profile: heap 15.9 to 18.0 MB, flat. The p95 of throws 9 to 13 rose to 17 to 33 ms in both
builds while the machine load rose to 13 to 17; it fell back to 9.2 ms after.

All frame numbers were inside the budget before; the regressions were texture memory (+27 MB on a throw and on the far
demo against perf3) and long tasks at 6x. Fixes, each measured with an unminified build and `--profile` at 6x:
- **Creature and ride sheets of creatures not on today's field** were loaded and warmed every day (each kind about
  5 MB). Now only today's kinds (`art.ts` today()). Texture peak -17 to -30 MB per scenario (table).
- **Raw sheets and landscape files skipped the GPU** (`gameMain.ts` skipRawUploads): Phaser uploaded every loaded
  image, and the scene dropped it again; a strip tile or a sheet arriving mid-throw cost a 20 ms upload at 6x.
- **Sheets that arrive after the first frame** are decoded as plain images and enlarged in idle time as they come
  (`art.ts` request, buildSoon), instead of on their first draw, often mid-throw.
- **The launch frame** (51 ms task at 6x): the verdict text was redrawn and uploaded twice (setText, setColor); now
  one text per verdict, made in idle time. The wind's noise buffer is made once per audio context (4 ms).
- **The stop frame** (49 to 68 ms at 6x): the end card, the stop party and the reactions come one frame later
  (`day.ts`, `throwEnded`); the local stand-in's replay runs in idle time, like a network answer.
- **Banners** (a ride, a record): two new Phaser texts per banner, 22 to 28 ms at 6x. Banner texts are kept and
  reused, and the day's likely ones are drawn in idle time (`celebrate.ts` bannerText, warmBanners).
- **Signs**: a board baked in the frame it came on screen (18 to 25 ms at 6x); the next sign ahead is now baked in
  idle time (`signs.ts` bakeAhead). The sign tabs measured their text on every frame (5 to 8 ms); now memoised.
- **The x10 word** (UNREAL, MYTHIC, LEGEND): its rainbow letters were redrawn at every colour step, 84 text redraws a second;
  now white glyphs with a tint, made in idle time. Side-by-side captures at x12 show the same colours. Two alternating
  pairs of runs showed no frame time difference.

### First load (Fast 4G, cold cache, median of 3)

| | before | after |
| --- | --- | --- |
| load to the aim, 4x, HTTP/1.1 | 3336 ms (3334 to 3345) | 2641 ms (2616 to 2716) |
| load to the aim, 4x, HTTP/2 | 3205 ms (3111 to 3471) | 2729 ms (2707 to 2754) |
| load to the aim, 6x, HTTP/1.1 | 4105 ms (4077 to 4166) | 3180 ms (3167 to 3390) |
| JS on the wire (gzip) | game.js 743 KB + format.js 34 KB | game.js 1 KB + gameMain.js 745 KB + format.js 34 KB + worker 26 KB |
| images before the aim | 26, 434 KB, first at 1945 ms | 26, 434 KB, first at 184 ms |

What changed:
1. `<link rel="preload">` in game.html for the 11 sheets every first aim draws and the 6 strip tiles every zone order
   shares (`vite.config.ts`, from `gba/sheetRules.ts`): they download while the script does. -210 ms at 4x.
2. Phaser's audio off (`audio.noAudio`; the game synthesises its own): its AudioContext cost 160 ms at boot.
3. The gold angle band (160 ms at 4x) and the verdict texts wait for idle time after the first frame.
4. game.js is a 1 KB entry: it asks for init and starts the day's field in a worker (`fieldEarly.ts`,
   `fieldWorker.ts`), then imports `gameMain.js`, which the page already preloads. generateField was about 800 ms at
   4x on the main thread before the first frame; with init's placements the worker builds the same field (same
   key, structured clone keeps every number) while gameMain.js downloads.

Still over the 2.5 s target at 4x (2.64 s here). What is left: gameMain.js download (to 1.53 s) and evaluation (about
0.75 s at 4x, half of it Phaser), then 0.3 s of setup and baking. On this local page the server is absent, so the local
stand-in still builds yesterday's field and a field with sample placements on the main thread (about 680 ms at 4x);
on Reddit the server does that work, so the real load should be shorter, but that was not measured. Next: a Phaser
build without physics and tilemaps (about 300 KB less script), and lazy imports for the result, place and how-to
screens.

### Low-end guard (`src/client/quality.ts`)

When 80% of the last second's frames take over 20 ms at the aim or in flight (after a 2 s start-up grace; stalls
over 250 ms and other phases do not count), the game steps down once and never back up in the session:
- half the optional particles (celebrate's sparkles, coins, confetti, mythic stars) and half the smoke puffs (rocket,
  lava, forms);
- no backdrop wisps, high streaks or thin-air wind lines;
- `moe:quality = low` in localStorage: on the next load the sheets are enlarged one step less (5 to 4 on a phone).

Measured with the level forced (`?lowend=fx`: effects only; `?lowend=1`: everything from the start), 412x915 at 6x:

| scenario | full | effects only | effects + sheets one step lower |
| --- | --- | --- | --- |
| combo x12: objects / tex MB | 436 / 292 | 385 / 292 | 385 / 229 |
| sky: objects / tex MB | 460 / 330 | 415 / 330 | 415 / 271 |
| aim: tex MB | 239 | - | 176 |

The sheet step saves about 60 MB of textures everywhere (and the matching upload time on each enlargement). The effect
step cuts display objects by 10 to 12% but showed no frame time difference on this machine (p95 within noise); it is
meant for GPUs where fill rate is the limit. In the plain 6x runs the guard never tripped, except in the x12 combo (median 17 ms, many frames over 20 ms), where
it tripped in some runs; it also tripped in runs on a loaded machine (load 13).

Fixed in r9small (below). Was open: the x10 combo moment at 6x still held one long task (62 to 116 ms): the first use of the glow and aura
drawing (shader program setup, `getProgramParameter`) and a texture upload. A warm-up that draws those pipelines once
behind the loader could hide it; not tried. Combo runs at 6x varied a lot on this shared machine (GPU load from other
agents does not show in the load average).

Not measured: a real phone or Safari; the production load path with a server init (the worker's main gain); the
guard's trip on a real low-end device.

## Re-check after the Crystal Canyon (2026-11-19, crystal)

Production build (`VITE_PERF=1`), 390x664, 4x CPU, `--serve` on port 5237, the machine shared with other agents.
Today's field (2026-11-19) holds the Crystal Canyon on slot 6, so its zone sheets load (ZONE_SHEETS). Base: main
`ff1bdcf` the same hour; its order for today has no canyon, and its throw went 865 m against 1580 m.

| scenario | p95 ms | p99 ms | worst ms | long tasks | heap MB | tex MB | objects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| aim (base) | 9.2 | 9.3 | 17.2 | 0 | 26 | 256 | 178 |
| aim | 9.2 | 9.3 | 9.4 | 0 | 28 | 269 | 180 |
| throw (base) | 16.5 | 17.5 | 51 | 1 | 39 | 337 | 357 |
| throw | 17.0 | 25.2 | 76 | 1 | 50 | 369 | 462 |

- Texture peak 369 MB, at the 370 MB line: the canyon adds its sheets (mirror, mole, ride, prism bomb and blasts) on
  its days, about 13 MB at the aim. Not measured: the far demo, a throw through the canyon on an idle machine.
- After the art pass (same day, same port): aim 270 MB, throw 370 MB at 1500 m, p95 9.2 ms, no long tasks. The pass
  changes pixels only; every texture keeps its size.

## Re-check after the rebase of crystal on perf5 (2026-11-19, crystal)

Production build (`VITE_PERF=1`), 390x664, DPR 3, 4x CPU, `--serve`, today's field (the Crystal Canyon on slot 6).
Before the rebase on perf5 the throw peak was 391 to 397 MB: the zone specials' sheets (windmill, bell tower, hay
and bell bombs) and the canyon's sheets stayed built for the whole throw.

- Zone-only sheets (`sheetRules.ts` ZONE_SHEETS, now with the Fields and Village specials) are built in idle time
  once the view is 300 m before their zone, and freed 3 s after their last use away from it (`GbaArt.tendZones`).
  A late-decoded zone sheet keeps its source image so it can be built again in a later loop.
- Throw: 348.6 MB peak (two runs; base `835bb94e` 348.7 to 369.5 MB the same session), 0 long tasks at load 16.
  The remaining peak is the zone join (four strip chunks of each layer and three zone skies), not zone sheets.
- Not measured: far demo, leak and 6x after the rebase.

## r9small: the first x10 without its long task (2026-11-19)

The x10 frame's long task at 412x915, 6x had three parts (`--profile`): the scene's combo word redrawn and uploaded
three times (`setText`, `setColor`, `setStroke` at a 48-unit font with a 10 px stroke, about 25 ms), new letter glyphs
(texImage2D, canvas `save`), and a shader program set up for the first batch with that many textures
(`getProgramParameter`). Fixes (`mythic.ts`, `hudFlight.ts`):
- The x10+ words (UNREAL!, MYTHIC!, LEGEND!) have their own box texts, drawn once in idle time; `gs.comboWord` points
  at them for those rungs (`mythicWordBox`), and back at the scene's word below x10. The scene's word no longer
  changes its stroke, so a lower rung is one redraw less.
- Each x10+ word has its own letter texts with their glyphs drawn once (21 small texts, about 0.7 MB of textures).
- After those, one invisible warm-up at the aim: the letters, the boxes and the five effect layers draw for one frame
  at alpha 0.01, so the uploads and the batch setup happen before the first x10.

Production build (`VITE_PERF=1`, unminified), `--only combo --view 412x915 --rates 6 --profile`, before (the base
`step-7-cutout-game` at 69ab899) and after in alternating pairs, load average 7.5 to 9:

| run | x10 task before | x10 task after | long tasks before / after | worst frame ms before / after |
| --- | --- | --- | --- | --- |
| 1 | 82 ms | 50 ms | 2 / 1 | 100 / 75 |
| 2 | 119 ms | 56 ms | 8 / 3 | 142 / 75 |
| 3 | 89 ms | none | 2 / 0 | 101 / 75 |

What is left in the x10 frame (50 to 56 ms when it shows): native GPU work (`(program)`) and the Graphics paths'
triangulation (`earcutLinked`) for the rings and the aura; no texture upload and no program setup. Texture peak
343.2 to 343.9 MB.


## fontload: the boot's font wait (2026-11-19)

The glyphs branch made Phaser wait (up to 1.5 s) for the text fonts, so no canvas text keeps a fallback glyph. Now the
wait is at most 600 ms, Pixelify (79 KB, the only font file on the network; the patch faces are data URLs in game.css)
is preloaded from the page head, and fonts that come after the boot redraw every Phaser Text once
(`gameMain.ts` redrawTexts, mark `moe:fonts-late`); the signs bake again on their own (`signs.ts` fontReady).

Load to the aim, Fast 4G, cold cache, 4x, 390x664, production build, median of 3 (load average 5 to 14):

| build | ready ms (min to max) |
| --- | --- |
| before the glyphs wait (0d97f6d) | 2731 (2730 to 2743) |
| glyphs, 1.5 s cap (dd266b9) | 2720 (2709 to 2733); 2748 and 2747 in alternating runs |
| fontload, 600 ms cap + preload | 2750 and 2751 in alternating runs |

The wait never held the boot on this link: the loader screen's own text already asks for Pixelify, and the fonts are
in before gameMain.js has run. The 2.5 s target is still missed by about 0.25 s, for the reasons in perf5.
Fonts held back 2.5 s (Playwright route): before, "BOOST to climb!" stayed in the fallback monospace face for the
whole session; now it redraws in Pixelify with the patched c once the fonts arrive.

## perf6: land textures made ahead in idle slices; idle queues that never ran (2026-11-20)

Question: one check saw 3 long tasks (up to 81 ms) in a throw at 412x915, DPR 3, 6x CPU. Production build
(`VITE_PERF=1 npx vite build --minify false`), full Chromium on the GPU, `--serve`, `--profile`. Every run started
with a 1-minute load under 6 and peaked under 10 (runs that did not are left out). Base is `a444851`, with only the
bake measures added; runs alternate base and perf6.

Causes found (from `--profile` and the new bake measures):
- Mid-plane landmarks were baked on their first draw, inside the frame. The windmill's haze recolour alone (pixel
  reads) took 15 to 29 ms at 6x: base frames of 50 to 72 ms with `recolour` on top.
- The idle queues for land textures and strip chunks never ran in flight. At 120 Hz the browser calls back after each
  frame with 1 to 5 ms left, so a test for 8 ms always failed, and the timeout never fired.
- The other long tasks are the same in both builds: the first flight frame (about 0.7 s), a GC at about 5 s, a shader
  compile (`getProgramParameter`) at about 1.2 s, a text upload at the throw's end (`texImage2D` and `measureText`),
  and the end card (`showEnd` with `getBoundingClientRect`, 50 to 83 ms).

Fixes (`gba/world.ts`):
- The next zone's sky, sun and clouds are made 60 m before its sky blend, and each landmark 60 m before its draw
  margin, one per idle slice.
- An idle queue runs its next job when a slot has 8 ms, or once it has waited 120 ms (`IDLE_WAIT_MS`). The job then
  runs as its own task between two frames, never inside one.
- A hazed landmark takes three slices: the pixel read and tone stats, the band colours and haze, then the enlarge and
  upload. The recolour reads each pixel's brightness once; its output is the same to the byte, in half the time.
- The chunk pump builds one chunk past the right edge, not two. With the queue working, two kept about 50 MB more
  texture memory alive.
- `bake.ts` measures each bake (paint and upload); `perf.ts` prints bakes over 8 ms and long tasks with start times.

412x915, 6x, three alternating runs each (loads 4.6 to 5.9 at the start, peaks 6.3 to 8.5):

| scenario | p95 ms base / perf6 | worst ms base / perf6 | long tasks per run base / perf6 | tex MB base / perf6 |
| --- | --- | --- | --- | --- |
| throw | 17.2 to 24.2 / 17.4 to 17.7 | 92 to 117 / 116 to 126 | 8, 3, 6 / 3, 4, 3 | 344 / 367 |
| rideplay | 17.5 to 17.9 / 17.3 to 17.8 | 100 to 125 / 84 to 95 | 1, 2, 4 / 0, 2, 2 | 338 / 361 |
| sky | 16.5 to 17.2 / 16.6 to 16.7 | 88 to 103 / 83 to 106 | 3, 1, 1 / 1, 1, 1 | 359 / 378 |
| ember | 16.9 to 17.5 / 17.0 to 17.3 | 108 to 116 / 98 to 99 | 5, 3, 4 / 2, 2, 3 | 333 to 344 / 357 |
| glide | 10.1 to 16.8 / 9.9 to 16.0 | 51 to 84 / 58 to 85 | 1, 1, 1 / 1, 2, 1 | 319 to 340 / 354 to 363 |

Long tasks in all: 44 in base (longest 72 ms), 28 in perf6 (longest 83 ms, an end card). An earlier quiet pair
(loads 3.6 to 5.4) had 0 or 1 per scenario in both builds. In perf6 no landmark or sky bake inside a frame went
over 8 ms. At 4x, the windmill's two recolour halves took 13 and 9 ms in one run, under 8 ms in the others, and
21 and 14 ms at 6x. Texture memory rose by 20 to 24 MB, because textures are now made ahead (budget 400).

Low-end guard, 390x664, 4x, plain throw, three runs: it did not trip (`low: no`). p95 9.8 to 10.2 ms, worst 34 to
39 ms, 0 long tasks.

Open: the end card's layout (`showEnd`, `getBoundingClientRect`, 50 to 83 ms at 6x) is now the largest repeated long
task. Strip chunk uploads take 8 to 13 ms each at 6x, and one took 24 ms.

## perf20: the 20 daily themes (2026-11-20)

Question: do the theme days (docs/themes.md; batch 4 added the night veil, the herd, the geese, the shooting star,
the firework crate, the giant spring and the crown) stay inside the budget? Production build (`VITE_PERF=1`), full
Chromium on the GPU, 390x664, DPR 3, 4x CPU, `--serve`, base `8bda3d4e`. New scenario `themes`: one throw on each of
`--days` (fixed aim, a push each 1.1 s, the stop and the end card); its `heroes` column counts the theme's hero
touches in the throw's forecast. `npx tsx scripts/perf.ts --serve dist/client --only themes --rates 4 --days ...`

| day | theme | p95 ms | p99 ms | worst ms | long tasks | heap MB | tex MB | objects | distance m | heroes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-20 | none (baseline, legacy twist) | 10.1 | 10.3 | 35 | 0 | 46 | 376 | 442 | 1531 | 0 |
| 2026-11-21 | Giant Bomb Day (two runs) | 10.0 to 10.1 | 10.3 to 10.4 | 26 to 35 | 0 | 46 to 48 | 393 | 418 | 1115 | 2 |
| 2026-11-23 | Stampede Day | 10.1 | 10.3 | 33 | 0 | 49 | 377 | 448 | 1642 | 3 |
| 2026-11-27 | Red Dragon Day (batch 3) | 10.1 | 10.3 | 26 | 0 | 48 | 370 | 474 | 1449 | 1 |
| 2026-11-28 | Goose Day | 10.1 | 10.3 | 25 | 0 | 46 | 379 | 421 | 962 | 2 |
| 2026-12-02 | Star Shower (two runs) | 10.1 | 10.3 to 15.0 | 32 to 34 | 0 | 46 to 47 | 359 to 369 | 429 | 867 | 0 |
| 2026-12-03 | Firework Night | 10.1 | 16.6 | 25 | 0 | 56 | 366 | 413 | 649 | 2 |
| 2026-12-05 | Spring Day | 10.1 | 10.3 | 32 | 0 | 47 | 376 | 418 | 1498 | 2 |
| 2026-12-09 | Lava Day (batch 3) | 10.1 | 10.4 | 25 | 0 | 48 | 373 | 422 | 978 | 2 |
| 2026-12-10 | King's Day | 10.0 | 10.3 | 33 | 0 | 49 | 374 | 409 | 1153 | 3 |

Leak, 15 throws on Firework Night (`--only leak --query day=2026-12-03`): heap after GC 17.3 to 19.5 MB (level from
throw 6), textures 278 to 360 MB with no trend, DOM nodes level at 884 to 891 and display objects at 459 to 460 from
throw 9. p95 9.9 to 10.1 ms on every throw.

- Every theme is inside the budget: p95 10.1 ms (budget 16.7), no long task, heap under 60 MB, no growth.
- The closest number is Giant Bomb Day's texture peak, 393 MB (budget 400; the baseline throw 376 MB): the giant kegs
  at twice the size and their blasts. Watch it when a theme or zone adds sheets.
- The load average was 9 to 26 during the theme runs and 5 to 9 during the leak, so the frame numbers have the usual
  noise; memory and long tasks are the stronger signal. Star Shower's fixed aim met no shooting star (heroes 0), so its
  hero burst was not measured; Moon, Super Bounce, Ice, Tail Wind, Balloon, Golden, Rocket, Cannon, Meteor, Bell and
  Boost Day were not measured, nor 6x, the phone view, or a real phone.

## load2: a smaller main script (2026-11-20)

Goal: the load to the aim on Fast 4G, cold cache, 4x CPU, 390x664, about 2.75 s, target 2.5 s. Production build
(`VITE_PERF=1 npx vite build`), full Chromium on the GPU, `--serve`, HTTP/1.1. Base is `0fd3602`. Runs alternate base
and load2, one cold load each, and each starts only with a 1-minute load under 6 (4.9 to 6.0 at the starts).

What changed:
1. **A trimmed Phaser in the build** (`src/client/phaserLite.cjs`, `vite.config.ts` phaserLite). Phaser's own
   sources without physics, tilemaps, the namespaces the game never reads, and the game object kinds it never makes.
   The build flags get the values of Phaser's dist build (both renderers, sound on). Phaser went from 1.37 MB to
   about 0.88 MB of minified script. The dev server keeps the full bundle. A new game object kind (a new
   `scene.add.x`) must be added to `phaserLite.cjs`; until then the build has no such factory.
2. **On demand** (`src/client/lazy.ts`, `scene/lazyModules.ts`): How to play (`startHowTo.ts`), the wardrobe, and the
   cosmetic art data (`cosmetics/compose.ts`, 229 KB) are their own chunks. How to play loads in idle time after the
   first frame; a tap before that fills the sheet when the chunk arrives. The wardrobe (off) loads on first use.
   The stored demos (`demos.json`) load only with `?demo=`.
3. Two marks on the load timeline: `moe:main` (the main chunk evaluated) and `moe:session` (init asked for).

Kept in the main chunk on purpose: the result card and the placing invite (a finished day opens on the result card
at the first frame), and every module the flight draws (they are called each frame from `GameScene.update`; a late
load would show as a missing effect in a throw). The sprite sheet data of the deferred sheets also stays: the aim
can draw creatures, lava and vents, and their draw code reads the frames at once.

| | base | load2 |
| --- | --- | --- |
| JS before the aim, raw | gameMain 2,756 KB + format 131 KB | gameMain 1,979 KB + format 97 KB + field 34 KB |
| JS before the aim, gzip | 837 KB | 649 KB (-22%) |
| script downloaded (js end), median of 5 | 1,607 ms | 1,415 ms |
| load to the aim, 4x, median of 5 | 2,994 ms (2,921 to 3,040) | 2,702 ms (2,683 to 2,806) |
| splash first contentful paint, 4x, median of 5 | 84 ms | 72 ms |
| one throw, 4x: p95 / worst, median of 5 | 9.4 / 33.7 ms | 9.3 / 25.9 ms |

The base took 2.99 s here, not 2.64 s as in perf5: the game grew since then. Two base throw runs had a load spike
(to 15 and 29) during the run; they are the base's 13.7 and 17.5 ms p95.

Still over 2.5 s. The new marks show where the rest goes (load2, median run): the script arrives at 1.42 s and is
evaluated at 1.53 s (about 110 ms at 4x, no longer large). Init is asked for at 1.63 s. Then the boot waits for
the fonts until 2.13 s, the scene's setup runs until 2.53 s, and the first frame is at 2.70 s. On this local page
/api answers 404, so the offline stand-in (`api/local.ts`) builds today's field and a field with sample
placements on the main thread in that wait. The font wait then runs to its 600 ms cap (`GLYPH_WAIT_MS`). Inside
Reddit the server sends init, the field worker builds the field, and that work is absent. That should take a few
hundred ms off the load, but it was not measured: no local server path exists.

Next, by size: a load measure with a canned init answer (the Reddit path); the deferred sheets' frame data in its
own chunk, once every draw of a deferred sheet before its data arrives is safe; a flight chunk that loads before the
hammer hits, which needs every flight draw call behind a check.

## perf7: the big-word lane, the commander's bubble, the gate banner search (2026-11-23)

Question: do the client changes after `764bba8b` (the big-word lane, the commander's speech bubble, the trimmed
Phaser, the ballista, and the zone gate banner that searches for a clear height each frame) cost frame time?
Production build (`VITE_PERF=1`), full Chromium on the GPU, 390x664, DPR 3, 4x CPU, `--serve`, scenarios aim,
throw and themes on 2026-11-21 and 2026-12-10. A is `764bba8b`, B is `e3aec10e`. Runs alternate A, B, A, B.
`npx tsx scripts/perf.ts --serve dist/client --only aim,throw,themes --rates 4 --days 2026-11-21,2026-12-10`

The machine was very loaded by other work: the 1-minute load average was 347 at the first run and 172 at the last
(16 cores). The load fell during the session, so each later run had less load than the one before it.

| scenario | build | p95 ms (two runs) | long tasks | heap MB | tex MB | objects |
| --- | --- | --- | --- | --- | --- | --- |
| aim | A | 17.3, 16.7 | 0, 0 | 33, 34 | 289 | 224 |
| aim | B | 17.2, 17.0 | 0, 0 | 32, 29 | 289 | 225 |
| throw | A | 41.8, 25.0 | 26, 12 | 47, 53 | 375, 378 | 442, 474 |
| throw | B | 25.1, 25.4 | 11, 12 | 50, 48 | 377, 381 | 468, 471 |
| 2026-11-21 Giant Bomb Day | A | 33.9, 24.9 | 12, 4 | 50, 50 | 372, 377 | 413 |
| 2026-11-21 Giant Bomb Day | B | 25.0, 17.2 | 6, 2 | 41, 49 | 372, 377 | 416, 431 |
| 2026-12-10 King's Day | A | 25.7, 25.0 | 11, 16 | 50, 45 | 374, 383 | 396, 414 |
| 2026-12-10 King's Day | B | 25.0, 17.3 | 5, 3 | 49, 51 | 383, 381 | 422, 408 |

- No regression shows. B is equal to or better than the A run before it in every pair; the falling load explains
  most of that. Memory and texture peaks are the same (texture peak 383 MB, budget 400).
- The frame numbers are far above perf20's 10.1 ms because of the load, not the game: the low-quality mode turned on
  in most runs of both builds.

Profile (`--profile`, unminified builds, throw at 4x, B against the fix below, two runs each): `drawRuler` (posts,
gates, signs and flags together) is 0.5 to 0.66 ms per frame inclusive and 0.13 ms self in both builds. The gate
search (`gateLift`) never reached the profile's top 400 functions: under about 0.01 ms per frame. Its real cost was
garbage: each frame made a box and a bounds rectangle for every bomb on screen, a filtered array and two closures
per gate, also on frames with no gate in view.

What changed (branch perf7):
1. The gate search builds its bomb boxes only when a gate is on screen, into a pool, with one reused bounds
   rectangle; `gateLift` takes the box count and loops with no filter. The result is unchanged.
2. The commander's bubble reads its size once when it shows (its text never changes), and writes its place only
   when a rounded value moves. Before, each aim frame read `offsetWidth` after the last frame's style writes, which
   forces a layout.
3. The aim screen measures where a mission chip may sit under the Today card at most every 200 ms
   (`Hud.aimToastTop`), not each frame. It reads `getBoundingClientRect` and `getComputedStyle` while a chip shows.

Not measured: the bubble and the chip under the Today card cost (neither shows in the aim scenario, which is the first
aim of a day), 6x, the leak run, a real phone, and a quiet machine.

## perf8: the release candidate on a quiet machine (2026-11-23)

Question: does `f3f9ba40` (armed gold trail, FULL POWER word, TAP prompt, rival row, quips, word lane) stay inside
the budget? Production build (`VITE_PERF=1`), full Chromium on the GPU, 390x664, DPR 3, 4x CPU, `--serve`. The
1-minute load average was 4 to 9 during every run (16 cores), so these frame numbers are trustworthy.
`npx tsx scripts/perf.ts --serve dist/client --only aim,throw,themes --rates 4 --days 2026-11-24,2026-11-21,2026-12-10`

Found: the release candidate broke the budget. Throw p95 17.5 to 24.1 ms (one run turned on the low-quality mode),
theme days 17.1 to 17.4 ms; `764bba8b` (v0.0.10) in the same session: throw 15.8, Giant Bomb Day 10.4. Profile
(unminified): Graphics rendering 8.0 s inclusive in 33 s against 3.2 s on `764bba8b`, earcut 1.8 s against 0.4 s.
The cause is the armed trail of `f3f9ba40` and the armed aim line (`armed.ts`): two `fillCircle` per dot, for up to
about a hundred dots a frame. Phaser's `fillCircle` traces 100 points and triangulates them with earcut each frame.

Fix: those dots use `fillDisc` (shared.ts) with 8 sides at least; `fillDisc` now fans from a rim point (n - 2
triangles, not n). The look is the same at these sizes. After the fix, Graphics is 4.5 s inclusive, earcut is gone.

| scenario | p95 ms before | p95 ms after | p99 ms | long tasks | heap MB | tex MB | objects | distance m |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| aim | 9.2 | 9.2 | 9.3 | 0 | 27 | 289 | 226 | |
| throw | 17.5 to 24.1 | 9.2 to 16.4 | 16.7 | 0 | 54 | 376 | 454 | 1553 |
| 2026-11-24 | 17.1 | 9.2 | 9.4 | 0 | 52 | 361 | 452 | 1224 |
| 2026-11-21 Giant Bomb Day | 17.3 to 17.4 | 9.2 to 9.8 | 16.2 | 0 | 56 | 390 | 419 | 1127 |
| 2026-12-10 King's Day | 17.4 | 9.2 | 9.4 | 0 | 54 | 374 | 428 | 1225 |

Leak, 15 throws on 2026-11-24 (`--only leak --query day=2026-11-24`): p95 9.2 to 9.4 ms on every throw; heap after GC
16.1 to 18.8 MB (level from throw 6); textures 280 to 347 MB with no trend; DOM nodes 877 to 883 and display objects
512 to 532 from throw 6 (the jump at throw 6 is the first practice throw).

- Inside the budget after the fix. The closest number is still the Giant Bomb Day texture peak, 390 MB (budget 400).
- The throw scenario's p95 varies most (9.2, 12.4, 16.4 in three runs): its pushes come at real-time intervals, so
  each run flies a different throw (distances 1553 to 1842 m).

Not measured: 6x, the phone view, a real phone, the far and combo scenarios, the FULL POWER word and the TAP prompt on
their own (they are DOM and did not show in the profile).

## perf9: tonight's candidate under load, A/B against perf8 (2026-11-23)

Question: do the client changes since perf8 (`a683427e`) stay inside the budget? Candidate: `e4dfb72a`, then
`29893639` (the robin on the 100 m posts) plus the fixes below. Production build (`VITE_PERF=1 npx vite build`),
full Chromium on the GPU, 390x664, DPR 3, 4x CPU, `--serve`. The 1-minute load average was 106 at the start and 10 to
85 during the runs (other agents), so base and candidate ran interleaved, scenario set by scenario set, three rounds
on `e4dfb72a` and one on the final build. Read the columns against each other, not against the budget.
`npx tsx scripts/perf.ts --serve <dist> --port 5291 --only aim,throw,themes --rates 4 --days 2026-11-24,2026-11-21,2026-12-10`

| scenario | base p95 ms (3 rounds, final round) | e4dfb72a p95 ms (3 rounds) | final p95 ms | heap MB | tex MB peak |
| --- | --- | --- | --- | --- | --- |
| aim | 16.9, 10.3, 10.1; 10.2 | 10.2, 10.1, 10.3 | 10.1 | 30 to 32 | 289 |
| throw | 25.0, 25.6, 25.0; 24.2 | 25.2, 24.3, 25.2 | 17.7 | 48 to 58 | 378 |
| 2026-11-24 Balloon Day | 24.3, 24.6, 24.3; 18.2 | 16.9, 24.3, 18.4 | 17.2 | 45 to 54 | 361 |
| 2026-11-21 Giant Bomb Day | 23.7, 24.4, 17.9; 18.1 | 17.1, 18.1, 17.9 | 24.9 | 46 to 56 | 381 |
| 2026-12-10 King's Day | 25.2, 23.6, 26.4; 16.6 | 18.3, 24.3, 18.3 | 17.7 | 49 to 58 | 383 |

Leak, 15 throws on 2026-11-24 (`--only leak --query day=2026-11-24`), final build: heap after GC 16.1 to 18.3 MB,
textures 280 to 347 MB with no trend, DOM nodes 885 and display objects 492 from throw 8. p95 10.1 to 17.7 ms, with
42 ms on throw 2 at load 40. A first run peaked at 84 ms on throws 10 and 11 while the load rose from 17 to 41; heap,
textures and objects stayed level in it, and the rerun had no such rise. `e4dfb72a` alone: heap 16.0 to 18.2 MB,
textures 320 to 347 MB, objects level from throw 6.

Splash, 2026-11-24 (Balloon Day: the sky hero with its halo and ink edge), `--only splash --query day=2026-11-24`
(`--query` now reaches the splash): idle p95 9.9 to 10.2 ms on `e4dfb72a` and on the final build, three rounds each.

Found and fixed (no change to the look; the splash before and after is pixel-identical, still and animated):
1. **The splash sky hero read its pixels back on every redraw** (`splash/scene.ts` drawSkyHero, about 20 redraws a
   second): `getImageData` and `putImageData` on a canvas of up to 300x300, an edge scan, and a nearest-neighbour
   upscale, with a new ImageData of up to 360 KB each time. The art has few frames (whole pixels, a rounded bob), so
   the outlined, enlarged frame is now kept with a hash of its plot calls and reused while the hash is the same.
   Profile, 4.6 s window: `getImageData` 132 ms down to 52 ms (the rest is the bake), busy time about 190 ms less.
2. **"+1 BOOST" words** (`pickups.ts`): the per-frame `gemWords.filter` made a new array each frame; now compacted in
   place.
3. **The top-edge chip check** (`hudFlight.ts` drawBanner): `sKnight.getBounds()` made a new Rectangle each flight
   frame; it now fills a module rectangle.

Checked, no per-frame cost: the seven new sounds play on events only (`sounds.ts`; the delayed `boostFull` uses one
`setTimeout` per gem); the robin (`perch.ts`) makes no objects per frame, about 70 `fillRect` per robin in view; the
grass blades that were removed cut a per-frame loop.

- The final build is as fast as perf8 in every scenario under the same load. Nothing new crosses the budget.
- Closest number: King's Day texture peak 383 MB (budget 400), as in perf8.

Not verified: absolute frame numbers on a quiet machine (load stayed above 8), 6x, a real phone, the far and combo
scenarios, a base leak run in the same session.

## perf10: texture memory headroom (2026-11-23)

Question: the texture peak was 383 MB on King's Day and 381 to 390 MB on Giant Bomb Day (budget 400). Phones with less
memory can lose the WebGL context. Goal: a peak under about 330 MB with no visible change. Production build
(`VITE_PERF=1`), full Chromium on the GPU, 390x664, DPR 3, 4x CPU, `--serve`. Base: `0cea6508`.
`npx tsx scripts/perf.ts --serve <dist> --only texpeak --rates 4 --days 2026-12-10,2026-11-21,2026-11-24` (new: it
samples GPU MB by kind and the largest textures each 250 ms of a throw and prints the sample at the peak).

What held the peak (King's Day, 383 MB): `gba` sheets 215 MB, strip chunks 120 MB (five far chunks of 13 MB, five mid
chunks of 8 MB, ground), UI 14 MB, zone land 30 MB. The largest single sheets: lava 15, castle 14, gold and fire
blasts 8 each, the dragon 7, the creatures and rides 1.5 to 5.5 each.

Cuts (no art changed):
1. **Far strip chunks at 1x again** (`world.ts` stripUpscale). Since the daily zone order, `dayWorld` copies the strip
   specs, and the test `sp === this.file.strips.far` never matched: every far chunk was enlarged 2x (13 MB, not
   3.3 MB). About 50 MB at the peak. The 1x chunk is a copy, because a loaded tile has no GPU copy (GameScene preload
   drops it); drawing the raw tile, as the old code meant to, crashed (`batchUnit` of null).
2. **Zone creatures' sheets stream by zone** (`art.ts` zoneOf): `creature-<kind>` and `ride-<kind>` are built within
   300 m before their biome's zones and freed 3 s after the view left them, like the zone-only sheets. Stampede Day's
   herd stays loaded. About 15 to 25 MB.
3. **Lava and the golden bomb's blasts stream by place** (`art.ts` streamAt, set in GameScene create): the lava sheet
   near the day's pools (none on King's Day, which built it anyway), `blast-gold-1` and `-2` near the golden bomb (not
   on Golden Day). `blast-gold-0` and `-3` are never drawn (the golden bomb blows at size 1, or 2 when slammed): they
   are off the warm-up and built only on a draw. About 25 to 35 MB.
4. The zone sheet queue builds its next sheet once it has waited 120 ms for an idle slot (as `world.ts` IDLE_WAIT_MS):
   at 120 Hz a flight has idle slots of 1 to 5 ms, so a queue that waited for 6 ms built the sheet inside a frame.

| scenario | tex MB peak base | tex MB peak perf10 |
| --- | --- | --- |
| aim | 289 | 219 |
| throw (today) | 376 to 378 | 319 |
| 2026-12-10 King's Day | 374 to 383 | 279 to 282 |
| 2026-11-21 Giant Bomb Day | 372 to 381 | 313 to 329 |
| 2026-11-24 Balloon Day | 345 to 363 | 291 to 303 |

Look: before/after captures at 390x664, DPR 3 (`scripts/tex-shots.ts`, dev servers): the aim, three zones near and in
flight, the wood's bear, the Ember Foothills, a lava pool, a mole ride on rebuilt sheets (`zone-free-check.ts`). The
same at phone size. At 1:1 device pixels the far plane's pixel steps are a little softer (1x under linear filtering);
it is the pale, hazed back plane.

Hitches: the machine was loaded (1-minute load 35 to 230; the low-quality guard tripped in every throw, base and
perf10 alike), so frame numbers only compare. Two interleaved rounds: throw p95 25 to 34 ms base, 34 to 42 ms perf10;
theme days 34 to 50 ms base, 26 to 42 ms perf10; long tasks 7 to 33 per run in both, longest 97 to 171 ms base, 82 to
125 ms perf10. The streamed sheets build in idle tasks: the lava upload 11 to 23 ms, the gold blasts 9 to 17 ms, none
over 50 ms; a far chunk upload is 9 to 17 ms (was 11 to 24 ms at 2x).

Leak, 10 throws on Giant Bomb Day (`--only leak --throws 10 --query day=2026-11-21`): textures after each throw 247 to
263 MB with no trend (base perf9: 280 to 347 MB), heap after GC 15.9 to 18.3 MB, display objects level from throw 6.

Not verified: frame numbers on a quiet machine, 6x, a real phone, the far and combo scenarios, a full 15-throw leak run,
a base leak run in the same session.

## load3: the Reddit load path, a lighter splash, Phaser in its own chunk (2026-11-26)

Production build (`VITE_PERF=1 npx vite build`), full Chromium on the GPU, 390x664, DPR 3, cold cache, 4x CPU, Fast 4G,
`--serve` over HTTP/1.1. Base is `0c4f2fa1`. Runs alternate base and load3, one cold load each. The machine was very
busy: a 1-minute load average of 100 to 140 during the A/B runs (300 to 780 earlier in the session).

New in `scripts/perf.ts`:
- `--reddit`: the page gets a Devvit context with a post and a user, so the game picks the server api, and the static
  server answers `/api/init` with a canned answer (today's field with the crew's bombs, no throws). The field is then
  built in the worker, as inside Reddit. Without it, the local stand-in builds fields and frozen placements on the main
  thread (1.3 to 2.6 s long tasks at 4x), work that a real load never does. Use `--reddit` for load numbers.
- The splash scenario runs on Fast 4G and reports `drawn ms` (mark `moe:splash-drawn`, the first full picture).
- The load scenario lists the long tasks before the aim and those in the 5 s after it. `PERF_PROFILE_OUT=file.json`
  keeps the raw load profile.

What changed:
1. **The splash no longer generates the day's field** (`splash/daily.ts` dayWind): it ran generateField (a few hundred
   sample throws) for the wind only. The wind is now the generator's first draw plus the twist's wind; `daily.test.ts`
   checks it against generateField over 45 days. The splash atlas is preloaded from the page head.
2. **Late images are no longer inlined in the main script** (`vite.config.ts` inlineOk): the clouds, props and
   landmarks of biomes that are never among a day's first two (band B, the Edge, the Beyond), and the deferred sheets
   (`sheetRules.ts` deferred). They load as files after the first frame, as before. Skies stay inlined: the World asks
   for every sky of the day's order at its start. gameMain went from 612 KB to 556 KB gzipped.
3. **Phaser is its own chunk, evaluated before the game** (`game.ts`): one evaluation task of about 400 ms at 4x became
   two (about 120 and 180 ms). The page modulepreloads Phaser, the main chunk and all their chunks and stylesheet, so
   the order adds no round trip. Both download in parallel.
4. **The gold angle band comes from the field worker** (`fieldWorker.ts`, `fieldCache.ts` earlyBandOf, `arc.ts`): after
   the field, the worker finds the band of the day's first flier and sends it in a second message. The scene ran this
   search in idle time after the first frame: a 400 to 700 ms task at 4x while the start screen waited for a tap.

| | base | load3 | target |
| --- | --- | --- | --- |
| splash first contentful paint, Fast 4G (3 runs) | 468 to 552 ms | 480 to 676 ms | under 1 s: met |
| splash fully drawn, Fast 4G (3 runs) | 2,031 to 2,933 ms | 818 to 1,064 ms | |
| splash long tasks (TTI) | 1,758 to 2,622 ms | 543 to 773 ms | |
| aim interactive (`moe:ready`), `--reddit`, median of 5 | 2,680 ms (2,400 to 2,944) | 2,258 ms (2,184 to 2,408) | under 2.5 s: met |
| JS downloaded (js end), median | 1,439 ms | 1,149 ms | |
| JS before the aim, gzip on the wire | 685 KB | 623 KB | |
| all bytes before the aim | 1,224 KB | 1,162 KB | |
| images before the aim | 27, 454 KB | 27, 454 KB | |
| requests finished before the aim | 96 | 87 | |
| long tasks before the aim (ms) | 370-480 / 260-520 / 330-700 | 115-145 / 170-210 / 270-475 / 320-690 | none over 200: not met |
| long tasks in the 5 s after the aim | 390 to 710 ms (the band search) | none over 90 ms | |

What is left over 200 ms before the aim, both one task each (load3 profile): the scene's setup (about 330 ms at 4x:
the start screen's first layout, forced by `start.ts` fit(), about 25%; 20 or so Phaser Texts, each measured, drawn
and uploaded; the actor sheets' bakes) and the first frame (about 400 ms: the first `draw()` makes the land chunks,
the sign tags and the lazily made HUD texts of armed, frenzy, climb hint, bomb laugh and surprise, even while hidden;
then the first render with its shader setup). Tried and dropped: setup in two tasks plus one draw in its own task
before the first frame. Each task was under 200 ms in the profile, but the first real frame stayed at 250 to 470 ms
and the aim came 300 to 800 ms later (the yields let Phaser render the half-built scene in between). Next: make those
hidden HUD texts only when first shown, and a smaller first view of texts.

Smoke on the load3 build: the splash and a game load, one full throw on the local path (871 m) and one on `--reddit`
(1,203 m), no page errors; the only console errors are the 404s of `/api` on the static server, as on the base. Start,
aim and splash captures at 390x664 match the base (the only differences are the arm's sweep and the tap ring's phase).

Not verified: a quiet machine (all numbers come from a load average of 100 to 140); HTTP/2; 6x; a real phone or
Safari; the real Devvit server's init time (the canned answer comes after 30 ms); the far-zone landmarks and deferred
sheets arriving in time on a slow link now that they are files (they load after the first frame, seconds before a
throw reaches them); throw frame numbers (the low-end guard tripped on this machine in both builds' runs).

## perf11: next12's client changes, the end card's re-simulations (2026-11-26)

Question: do the client changes since perf10 (BOOST guard and refill, empty-tap dim, the ending label, PERFECT!, best
boost, the share card, Ice Day's crust, the ending camera's lead-in, first-run hints, the loader fade, desktop key words,
Pixelify without ligatures, Done for today, Journeys end) stay inside the budget? Candidate `3930a7a0` (next12), base
`84def6d1` (release11). Production build (`VITE_PERF=1`), full Chromium on the GPU, 390x664, DPR 3, 4x CPU, `--serve`.
The 1-minute load average was 4 to 32 (mostly 8 to 13), so the A/B rounds were interleaved anyway.

| scenario | release11 | perf11 | budget |
| --- | --- | --- | --- |
| aim, p95 | | 9.2 ms, no long task, heap 30 MB, tex 203 MB | 16.7 ms |
| throw, p95 (3 runs) | 9.3, 9.3 ms | 9.3, 9.3, 9.4 ms; worst 33 ms; no long task | 16.7 ms |
| 2026-11-30 Ice Day, p95 (3 runs) | 9.3, 9.4 ms | 9.2, 9.3, 9.3 ms; no long task | 16.7 ms |
| 2026-12-04, p95 | | 9.3 ms, no long task | 16.7 ms |
| texture peak, Ice Day / 2026-12-04 | | 292 / 303 MB | 400 MB |
| load to the aim, `--reddit`, median of 5 | | 2,021 ms (2,015 to 2,051), longest task before 238 ms | 3 s |
| leak, 15 throws: heap after GC | 16.4 to 18.4 MB (8 throws) | 16.3 to 18.9 MB, level from throw 4 | no trend |
| leak: textures, display objects | 211 to 275 MB, 400 to 535 | 249 to 276 MB, 410 to 517 | no trend |

**Best boost** (`result.ts` bestBoostLine): after each tapped throw the end card ran the throw again without its taps
("Your boosts"), then once without each boost (up to 24), each run whole in one idle callback. Measured before the
fix: one run took 8 to 36 ms at 4x (16 to 36 ms for a 1.5 km throw), 5 to 9 runs per card, 60 to 160 ms in all. No
run crossed 50 ms, but `requestIdleCallback` does not cut a task: a 36 ms run in a frame of 8.3 ms dropped 4 frames
of the card's animation (worst frame 42 ms), and a 3 km throw with frenzy boosts would cross 50 ms.

Fix: `ThrowRunner.untapped()` and `without(i)` return a re-run that steps a slice per call (`Resim.pump`, the same
loop as `simulate`), and the card pumps it for at most `RESIM_SLICE_MS` (3 ms) per idle slot. After: slices of 4 to
6 ms at most, 70 ms in 23 slices over 0.3 s (816 m), 170 ms in 55 slices over 0.6 s (Ice Day, 1,543 m); the lines
show at the same time to the eye. `runner.test.ts` checks that a re-run in slices of any size gives `simulate`'s
distance. The measures (`moe:resim`) print as "end card re-sims" in `scripts/perf.ts`; the leak rows now also show the
worst frame, the long tasks and the low-end guard.

Seen in both builds, not new: on the local path, each scored throw after the first has one long task of 260 to 470 ms
between throws (the local stand-in server replays the day's throws in the page, perf3; it grows with the throw count
and is absent on practice throws). On Reddit the server does this work. One perf11 throw run tripped the low-end guard
(load rose to 12 during it) with five long tasks of 51 to 59 ms; the two runs after it and the release11 runs had none.

Not verified: 6x; a real phone or Safari; a 3 km throw with 20 or more boosts (the slices hold, the total time grows to
an estimated 1 to 2 s before the "best" word shows); the far and combo scenarios; the leak on `--reddit`.

## perf12: release13, a gold band per throw field off the main thread (2026-11-27)

Question: do release13's changes (a traded field for every throw, the first included from EARLY_SINCE 2026-11-29;
early-zone creatures with catch leaps; Ice Day lures; the four zones from release12) stay inside the budget? Candidate
`dbc65cbe` (release13), production build (`VITE_PERF=1 npx vite build`), full Chromium on the GPU, 390x664, DPR 3, 4x
CPU, `--serve`. The 1-minute load average went from 3 to 97 during the session (other agents), so release13 and perf12
ran one after the other for each scenario (A/B), and the numbers below say which ran quiet.

New in `scripts/perf.ts`: `--reddit-day YYYY-MM-DD` (the canned init's day, for a day from EARLY_SINCE); the load rows
show `field worker ms`, `early band ms`, `band worker ms` (marks `moe:field-worker`, `moe:band-early`, `moe:band`);
the leak rows show `again ms` (Throw again to the second frame after it) and `again long tasks` (the 2 s after it);
`--profile` profiles that window when it holds a task over 200 ms.

**Field generation.** The client generates a day's field once, in the worker (290 ms on 2026-11-29, 220 ms on
2026-11-26; the CDP throttle does not reach workers, so these are about 1x, about 1.2 s on a 4x phone, off the main
thread, before the aim on 2026-11-29 in every run). A throw's field is `throwField(base, i)`: about 1 ms at 1x, on the
main thread. What each new throw field cost was its **gold angle band** (a few hundred short throws, 50 to 60 ms at 1x,
200 to 300 ms at 4x), found on the main thread:
1. at the load on days from EARLY_SINCE: the field worker's band was for the base field, throw 1 now flies a traded
   one, so the scene searched in idle time: one long task of 216 to 218 ms after the aim (release13, `--reddit-day
   2026-11-29`);
2. on the Throw again tap when the day's next flier took over (`startThrow`): a search on the last throw's field,
   thrown away a moment later;
3. again in idle time after each Throw again (`prepareThrow`), on the new field;
4. on the local stand-in (the local page and the guest path on Reddit): `checkThrow` searched once more after each
   throw (340 to 534 ms at the stop). Before EARLY_SINCE throw 1 hid this behind the scene's cached band.

Fix: `scene/band.ts` keeps bands per field object and flier and finds a new one in `bandWorker.ts` (the field by
structured clone; `band.test.ts` checks the same band on a clone). `GameScene.findBand` takes a known band at once,
else the early worker's, else the band worker's; the release still searches at once if none came yet. The field
worker now searches the coming throw's own field (`throwField(field, n)`, n = init's throws, that throw's flier).
`checkThrow`/`checkPractice` take an optional band; the local stand-in finds it in the worker first (the server is
unchanged). No sim code changed.

| scenario | release13 | perf12 | budget |
| --- | --- | --- | --- |
| load to the aim, `--reddit`, 2026-11-29, 2 x 3 runs (load 5 to 10) | 2,072 / 2,077 ms, longest before 180 / 194 ms, 216 / 218 ms task after the aim | 2,053 / 2,046 ms, longest before 167 / 168 ms, none after | 3 s |
| load, 5 runs, 2026-11-29 (load 8) | | 2,080 ms, longest before 224 ms (setup and first frame, load3), none after | 3 s |
| load, `--reddit`, 2026-11-26, 2 x 3 runs | 2,073 / 2,039 ms | 2,041 / 2,063 ms | 3 s |
| aim, p95 (load 5) | 9.2 ms, no long task | 9.2 ms; 10.1 ms at load 12 | 16.7 ms |
| throw, p95 (load 5 / 12) | 9.3 ms, no long task | 10.4 ms, no long task | 16.7 ms |
| 2026-11-29 / 2026-12-02 (leaps, new zones), p95 | 9.3 / 9.3 ms, no long task | 10.4 / 10.3 ms, no long task | 16.7 ms |
| texture peak 2026-11-29 / 2026-12-02 | 305.7 / 304.6 MB | 305.8 / 304.6 MB | 400 MB |
| leak, 15 throws, local path (load 36 / 74): heap after GC | 16.5 to 19.4 MB | 16.7 to 19.3 MB, level | no trend |
| leak: textures, display objects | 243 to 275 MB, 402 to 557 | 212 to 274 MB, 385 to 468 | no trend |
| leak: worst frame, scored throws 2 to 5 | 500 to 592 ms (the stand-in's replay and band) | 58 to 141 ms | |
| Throw again to the aim, scored throws | 596 to 799 ms, long tasks 300 to 428 ms | 62 to 195 ms, none over 54 ms | |
| Throw again, practice throws | 46 to 74 ms, then a 323 to 536 ms task | 31 to 58 ms, no long task | |

The perf12 leak ran on the low-end guard from throw 1 (load 74); release13's from throw 11. A ?day= leak (both builds,
load 36 and 23) agreed: Throw again 290 to 630 ms with 212 to 328 ms tasks before, 131 to 159 ms with none over 77 ms
after.

Seen in both builds, not new: after the day's fifth throw, the result card's tap on the local path makes a 0.9 to 1.3 s
task: `placementView` generates tomorrow's field on the main thread (`local.ts` baseField). The local page only: on
Reddit the server answers, and a guest's card asks only on a tap. The stand-in's replay of the earlier throws stays
(51 to 141 ms at the stop, perf11).

Not verified: 6x; a real phone or Safari, and the Devvit webview's workers (a failed band worker falls back to the idle
search, logged once); a returning player's load (the DayStore replays each scored throw's band on the main thread, as
before); a quiet machine for the A/B rows marked with a high load.

### perf12, second pass: release13 tip, the theme hero word (2026-11-28)

Candidate: perf12 merged with the release13 tip `cbdcb66d` (the splash's day-field land, the streak party hat). Base for
the A/B rows: `16d578e0` (perf12 before that merge). Production build (`VITE_PERF=1`), full Chromium on the GPU,
390x664, DPR 3, 4x CPU, `--serve`. The 1-minute load average went from 5 to 280 during the session. The rows below give
the load of each run.

| scenario | result | budget |
| --- | --- | --- |
| load to the aim, `--reddit --reddit-day 2026-11-29`, median of 5 (load 7) | 2,070 ms (2,062 to 2,082), longest task before 186 ms, none in the 5 s after | 3 s |
| load to the aim, `--reddit`, today, median of 3 (load 5) | 2,058 ms, longest task before 190 ms | 3 s |
| field worker / early band, 2026-11-29 (1x) | 291 / 396 ms after the ask | |
| aim, p95 (load 5) | 9.2 ms, no long task, heap 30 MB, tex 214 MB | 16.7 ms |
| throw, p95 (load 5) | 9.2 ms, worst 51 ms, no long task | 16.7 ms |
| 2026-11-29, p95 (load 5) | 9.3 ms, no long task | 16.7 ms |
| 2026-12-02, p95, 5 runs (load 5 to 15) | 16.0 to 17.1 ms; base 16.4 to 17.0 ms | 16.7 ms: at the line, both builds |
| texture peak 2026-11-29 / 2026-12-02 | 305.8 / 304.7 MB | 400 MB |
| leak, 15 throws, `?day=2026-11-29` (load 15 to 45): heap after GC | 17.0 to 19.8 MB, level from throw 6 | no trend |
| leak: textures, display objects | 230 to 257 MB, 407 to 529 | no trend |
| Throw again to the aim, throws 1 to 4 / practice | 77 to 89 ms / 31 to 59 ms, no long task over 63 ms | |
| band worker per throw (1x) | 36 to 75 ms | |

**The theme hero word** (`heroes.ts` onHero): the first touch of the day's hero thing made its big word Text (54 px
times the scale, stroke 11) in flight, then called setText, setColor and setStroke. Each call measures, draws and
uploads the Text again. Result: one task of 52 to 66 ms at 4x about 3.6 s into each throw on 2026-12-02, in every base
run. Fix: the word is made once in idle time when the aim starts, with its text and colours in the constructor (one
draw). The touch only shows it. Another theme in the same scene restyles it once. After: no long task on 2026-12-02 in
4 runs. The p95 did not change.

**Worker time at 4x.** Chromium refuses CPU throttling on dedicated workers ("Operation is only supported for pages,
not workers", tried with an auto-attached worker session). So all worker numbers are at about 1x. Estimate for a 4x
phone: four times as long. That gives about 1.2 s for the day's field and 150 to 300 ms per throw band. Both run off
the main thread. The aim does not wait for a throw's band: the band shows when the worker answers.

Seen, not new: on the local path, the tap after the day's fifth throw makes one task of 0.9 s (`placementView` builds
tomorrow's field on the main thread, perf12 first pass). Reddit's server does this work. The 2026-12-02 throw (1.5 to
1.9 km, two hero touches) sits at p95 16 to 17 ms in both builds. Earlier perf12 rows gave 10.3 ms at load 12.
The cause is not found: it is the next item.

Gates: type-check, lint and vite build are clean. The full test run timed out 12 heavy tests at load 40 to 80. These
files pass alone at lower load. The diff touches no shared or sim code.

Not verified: 6x; a real phone or Safari; worker times at 4x (estimated); the cause of the 2026-12-02 p95; the hero
word's look after the change (the same style object, made earlier).
