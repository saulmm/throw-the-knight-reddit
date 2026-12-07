# Pixel art research: code-authored 32-bit sprites

Date: 2026-11-12. "nv" = not verified in this research. Numbers without a source are proposals.

## 1. Rules of professional pixel art

**Ramps and hue shift.** Slynyrd uses 9 swatches per ramp with +20 degrees of hue per step toward the light; 20 is his upper limit. Saturation peaks mid-ramp and never reaches 0 or 100. Brightness steps shrink near the top ([Pixelblog 1](https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes)).

Example, computed from the Apollo wood ramp as hex (H, S, V): `341c27` (332, 46, 20); `602c2c` (0, 54, 38); `884b2b` (21, 68, 53); `be772b` (31, 77, 75); `de9e41` (36, 71, 87); `e8c170` (41, 52, 91). Shadows go toward purple, lights toward yellow. Value steps: 18, 15, 22, 12, 4. Never change value only.

**Light.** One key light for all assets: upper left, 45 degrees. One weak cool rim light opposite. Bake both.

**Pillow shading, banding.** Shading that follows the outline inward makes forms blurry ([Derek Yu](https://www.derekyu.com/makegames/pixelart2.html)). Shade simple volumes from the light direction. Banding: colour bands that run parallel. Offset the band edges.

**Clusters.** Each pixel belongs to a group of its colour. Remove orphan pixels, except highlights. Minimum part thickness is 2 px (Derek Yu).

**Colour count.** A Neo Geo palette has 15 colours plus transparent ([neogeodev](https://wiki.neogeodev.org/index.php?title=Palettes)). Target 12 to 20 per character from 3 to 4 ramps.

**Manual anti-aliasing.** One mid-tone pixel at stair steps of inner curves. None on the outer edge.

**Selective outline.** Use the darkest ramp colour of the adjacent fill, not black. Lighten or remove it on the lit side.

**Dithering.** Only for smoke fade, sky gradients and rough ground. Not on characters under 64 px.

**Silhouette.** The sprite filled with one colour must stay readable. Test this at 1x.

**Sub-pixel animation.** Change pixel colours, not positions, for motion under 1 px. Fio's Metal Slug idle is 34 px tall and breathes this way ([analysis](https://someanimatorwannabe.substack.com/p/animator-techniques-sub-pixel-animation)).

**Smears.** Replace 1 to 2 fast frames with a stretched shape in the light colour. Length equals the distance moved.

**Timing.** Dead Cells poses keyframes first, then adds interpolation "before or after the key frames. Never in-between" ([Game Developer](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-)). Proposal at 60 Hz: idle 8 fps, actions 12 to 15 fps with unequal holds, effects 20 to 30 fps. Anticipation 6 to 10 ticks; hit frames 2 ticks.

**Squash and stretch.** 1 to 3 px only. Keep the area constant. Saint11 has "Squash", "Subpixel", "Outlines", "Motion Blur", "Easings" tutorials ([list](https://saint11.art/blog/pixel-art-tutorials/)).

## 2. Reference sizes and recommendation

- Metal Slug: 320 x 224 active ([neogeodev](https://wiki.neogeodev.org/index.php?title=Display_timing)); 304 visible nv. Fio 34 px. Frame counts nv.
- Symphony of the Night: 256 x 240 nv; Alucard about 45 to 50 px nv.
- Blasphemous: 640 x 360 (Steam forum post, low authority). Character height nv.
- Dead Cells: character 50 px (verified). Resolution nv.

**Recommendation.** Scale by an integer in device pixels. Let the internal width vary.

- `k = floor(deviceWidthPx / 180)`, `W = floor(deviceWidthPx / k)`, `H = floor(deviceHeightPx / k)`.
- Canvas CSS size is `W*k/dpr` by `H*k/dpr`, centred.
- 320 CSS at dpr 2: k=3, W=213. 360 at dpr 3: k=6, W=180. 390 at dpr 3: k=6, 195 x 350. 430 at dpr 3: k=7, W=184.
- Safe design area: 180 x 300. Extra pixels show more field.
- Desktop: `k = floor(min(width/180, height/300))`.
- Fractional dpr (2.625) can cause resampling. Not verified on devices.

Sizes in px: knight in shell 18 to 20. Monk 44. Catapult 72 x 56. Drum hare 28. Dragon 104 x 64. Giant snail 80 x 56. Ink pot 12 x 14. Explosion cell 96 x 96. Tiles 16.

## 3. Procedural pipelines

**Dead Cells** (verified, Game Developer article):
1. Draw a basic pixel model sheet. Model character and skeleton in 3ds Max; export FBX.
2. Pose on keyframes. Retime by moving keys; no redraw.
3. A custom program "renders the mesh in a very small size and without antialiasing".
4. Export each frame as PNG plus normal map. A basic toon shader gives volume.
5. Weapons and armour attach to the rig.
6. Known defect: flickering pixels. The team did not clean them, for speed.

Shader study: [Broxxar/PixelArtPipeline](https://github.com/Broxxar/PixelArtPipeline) via [80.lv](https://80.lv/articles/case-study-dead-cells-character-art-pipeline).

**2D equivalent for agents.**
1. Define each part as an SDF or polygon in sprite pixels, with a height function (dome, cylinder, flat). The normal is the height gradient.
2. Pose parts with a skeleton. Evaluate the SDF at each target pixel centre in the posed frame. This redraws per pose; no bitmap rotates.
3. Light with `n dot l` plus rim. Quantise to the ramp at fixed thresholds (0.15, 0.35, 0.6, 0.85). Add hand-set offsets per part so bands do not align.
4. Composite back to front. Keep an ID buffer (part, depth).
5. Outline pass: silhouette pixels get the dark ramp colour. Interior lines only where the part ID changes.
6. Cleanup pass: remove orphans, fill 1 px holes, break staircases of more than 3 equal steps.
7. Overlay hand-typed grids for face, hands, heraldry. Use 4 to 8 pre-drawn angles.
8. Temporal pass: where the pose moved under 0.5 px, keep the previous pixel. This reduces flicker.

**Bitmap rotation.** Avoid it. If necessary, use RotSprite: enlarge 8x with a Scale2x-type filter, rotate with nearest neighbour, reduce by point sample ([description](https://info.sonicretro.org/RotSprite)). Write Scale2x in TypeScript (about 30 lines). Bake 16 or 32 angles, then run cleanup.

**Manual cleanup needed:** faces, hands, foot contact, smear frames, loop joins, anything under 6 px.

**Normal maps** made automatically from pixel art are unreliable ([survey](https://ar5iv.labs.arxiv.org/html/2212.09692)). Use authored height.

**Tools and licences.**
- pngjs: PNG read and write in Node. MIT nv.
- sharp: resize with `kernel: 'nearest'`. Apache-2.0 nv.
- node-canvas: vector raster. MIT nv.
- Pillow: Python alternative. MIT-CMU nv.
- free-tex-packer-core: atlas packer. MIT ([README](https://cdn.jsdelivr.net/npm/free-tex-packer-core@0.3.8/README.md)).
- spriterot: CLI rotation, RotSprite default, Nim. MIT ([repo](https://github.com/samdze/spriterot)).
- rotsprite Rust crate: AGPL-3.0. Do not link.
- Aseprite: proprietary EULA since v1.1.8; personal compile permitted, no redistribution ([blog](https://dev.aseprite.org/2016/09/01/new-source-code-license/)). Do not depend on it.
- LibreSprite: fork of the GPL version. GPLv2 nv.

Recommendation: pngjs plus an own TypeScript rasteriser, run with `tsx`.

## 4. Explosions, fire, smoke, debris, ink

No frame-level Metal Slug source was found; its counts are nv. Saint11 has "Explosion", "Smoke Sheet", "Fire", "Impact", "Goo" tutorials (images; content not read). The structure below is common practice.

**Structure: 16 frames, about 0.9 s, 96 x 96 cell.**
- Frame 1, 2 ticks: flash. Near-white disc, 60 percent of final radius.
- Frames 2 to 4, 2 ticks each: core expands to 100 percent. White centre, yellow and orange lobes, ragged edge.
- Frames 5 to 8, 3 ticks: core cools from the edge inward. Red and brown crust. Lobes roll upward.
- Frames 9 to 12, 4 ticks: smoke only. Holes open from inside. Mass rises 8 to 12 px.
- Frames 13 to 16, 5 ticks: 3 to 5 smoke clusters shrink to 2 to 4 px puffs.

**Ramp (Resurrect 64):** fire `ffffff fbff86 f9c22b fb6b1d e83b3b ae2334 6e2727`; smoke `625565 3e3546 2e222f`. Ink: `8fd3ff 4d65b4 484a77 323353 2e222f`.

**Bake recipe.**
1. Simulate at 4x (384 x 384) with a fixed seed. 50 blobs start within 6 px of centre.
2. Radial speed 60 to 140 px/s. Drag 4 per second. Buoyancy 30 px/s² upward.
3. Radius 5 to 13 px. Grow 40 percent in 0.15 s, then shrink to 0 at end of life (0.5 to 1.0 s).
4. Temperature `T = exp(-t / 0.25)` per blob.
5. Field `f = sum(r² / d²)` plus 2 octaves of value noise (periods 12 and 5 px, amplitude 0.25) that scroll upward at 20 px/s.
6. Inside where `f > 1`. From frame 9, raise the threshold 0.12 per frame. Holes open.
7. Colour by mean T: bands at 0.85, 0.65, 0.45, 0.30, 0.20, 0.12. Below 0.12 is smoke, shaded by the field normal against the key light.
8. Reduce 4x to 1x by majority vote per 4 x 4 block. Never average. Alpha is 0 or 1.
9. Cleanup: remove clusters under 3 px. Add a 1 px dark rim on the lower right of smoke.
10. Optional 2 x 2 Bayer pattern on smoke in frames 14 to 16 only.
11. Bake 3 seeds per effect. Mirror at random at run time.

**Debris.** Run-time, not baked. 6 to 12 shards of 2 to 5 px with 4 rotation frames. Speed 80 to 200 px/s, angle 30 to 150 degrees, gravity 500 px/s², one bounce at 35 percent.

**Ink.** Same field. No buoyancy; gravity 300 px/s²; 30 blobs; 3 bands; one white pixel per large drop. Add a 5-frame ground decal that stays.

**Layers.** Flash, core, smoke are separate sheets. Offset starts by 2 to 4 ticks. Shake the screen 2 px for 6 ticks.

## 5. Palettes

No Lospec palette page states a formal licence. A colour list is probably not protected by copyright (not legal advice). Credit the author in the ledger.

- [Apollo](https://lospec.com/palette-list/apollo), 46, AdamCYounis. Best fit: six-step ramps, warm earths, muted greens.
- [Resurrect 64](https://lospec.com/palette-list/resurrect-64), Kerrie Lake. The author answered "Absolutely!" to commercial use. Strong fire ramp.
- [AAP-64](https://lospec.com/palette-list/aap-64), Adigun Polack. Good browns and parchment. Terms nv.
- [Endesga 32](https://lospec.com/palette-list/endesga-32), ENDESGA. More saturated. Terms nv.

**Apollo:** `172038 253a5e 3c5e8b 4f8fba 73bed3 a4dddb 19332d 25562e 468232 75a743 a8ca58 d0da91 4d2b32 7a4841 ad7757 c09473 d7b594 e7d5b3 341c27 602c2c 884b2b be772b de9e41 e8c170 241527 411d31 752438 a53030 cf573c da863e 1e1d39 402751 7a367b a23e8c c65197 df84a5 090a14 10141f 151d28 202e37 394a50 577277 819796 a8b5b2 c7cfcc ebede9`

**Resurrect 64:** `2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff 6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b fb6b1d f79617 f9c22b 7a3045 9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86 165a4c 239063 1ebc73 91db69 cddf6c 313638 374e4a 547e64 92a984 b2ba90 0b5e65 0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 8fd3ff 45293f 6b3e75 905ea9 a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454 f04f78 f68181 fca790 fdcbb0`

Proposal: Apollo for world and characters; the Resurrect fire ramp for effects only. Sprites refer to ramp and step, never to hex.

## 6. Backgrounds and parallax

Layer counts of the reference games are nv. Proposal, with scroll factor:
- Sky, 0: banded gradient of 4 to 5 colours with dither rows.
- Clouds, 0.05: 3 colours.
- Far hills and castle, 0.15: 3-colour silhouettes, shifted toward the sky colour.
- Mid field, trees, walls, 0.4: 6 colours, no outlines.
- Play ground, 1.0: full palette, 16 px tiles, outlined props.
- Foreground grass and posts, 1.3: 3 dark colours, sparse.

Depth: with distance, lower the contrast and saturation, shift hue toward the sky, remove outlines.

To avoid a machine look:
- Hills: sum 2 to 3 noise octaves, then quantise slopes to 1:1, 2:1, 3:1 and flat.
- Clouds: union of 5 to 9 hand-placed circles with a flat base.
- Castle: a kit of typed modules. Add 3 to 5 defects: a broken merlon, a 1 px lean, a flag.
- Grass: 6 to 8 hand-typed tufts, placed with blue noise.
- Tiles: 4 variants, selected by position hash. Add a unique set piece each 2 to 3 screens.
- Layer widths: 384, 448, 544 px, so repeats do not align.

Saint11 has "Parallax", "Clouds", "Vegetation", "Tiles", "Ruins" tutorials.

## 7. Phaser 4.2.1

Source: [Phaser 4 Pixel Art Guide](https://cdn.jsdelivr.net/npm/phaser@4.2.0/docs/Phaser%204%20Pixel%20Art%20Guide/Phaser%204%20Pixel%20Art%20Guide.md).

- `render: { pixelArt: true }` disables anti-aliasing and enables rounding. The guide says to avoid scale, rotation and zoom in this mode.
- `smoothPixelArt` is for scaled or rotated sprites and disables `pixelArt`. Do not use it.
- Rounding occurs at render time. Positions stay fractional.
- `vertexRoundMode` default `safeAuto` rounds only when the object has no scale or rotation and the camera has no zoom. Keep camera zoom at 1.
- Game size equals the internal resolution. Scale the canvas with CSS and `image-rendering: pixelated`. Use `Phaser.Scale.NONE` and a resize handler. Behaviour in Phaser 4 nv.
- Blur causes: fractional physics motion, odd sprite sizes with origin 0.5, non-integer scale. Use even sizes or origin 0.
- A canvas with odd dimensions caused camera jitter in one report ([forum](https://phaser.discourse.group/t/roundpixels-is-causing-jittering-with-cameras-main-startfollow/11880)). Keep W and H even.
- Parallax shimmer: compute each layer offset as `floor(scrollX * factor)`.
- Atlas: `extrude: 1`, `padding: 2`, `allowRotation: false`, exporter `Phaser3`. Defaults are 0, 0, true.
- Text: bitmap font (`load.bitmapFont`, `add.bitmapText`), origin 0, integer positions. Bake at the native pixel size with a 50 percent alpha threshold. Baker tool nv.
- Fonts (project rule: SIL OFL from `google/fonts`): Jacquard 12, pixel blackletter, OFL ([metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/jacquard12/METADATA.pb)), for headings. Pixelify Sans, OFL 1.1 ([Fontsource](https://fontsource.org/fonts/pixelify-sans/about)), for numbers. Jacquard 24, Jersey 10, Silkscreen: OFL nv. Alagard: terms unclear; do not use.

## 8. Honest limits

- Specialists drew Metal Slug by hand. Its faces, hands, cloth and acting are beyond a rig. Expect good Dead Cells-type quality, not SNK quality.
- Reachable: consistent light and palette, clean clusters, fluid rig motion, strong effects. Effects are the best area for code.
- Machine-made signs and measures:
  - Smooth blobs with equal bands: threshold offsets, typed overlays, hard planes on armour.
  - Even motion: pose-to-pose keys, unequal holds, overshoot, smears.
  - Flicker pixels: temporal pass and review of frame differences.
  - Perfect symmetry and circles: break each by 1 to 2 px.
  - Noise textures: quantised slopes, authored motifs.
  - Uniform detail: put detail at face and hands; leave rest areas.
  - Parts that slide like paper: redraw per pose, contact shadows, 2 to 3 alternate shapes per limb.
- Agent vision is weak at 1x. Review at 6x to 8x with a grid, and at 1x in a contact sheet.

## 9. Recommended pipeline

1. Freeze the palette: Apollo ramps plus the fire ramp, as ramp and step indices.
2. Freeze light, outline rules and resolution in one style file.
3. Write the rasteriser: SDF parts, height to normal, stepped lighting, ID buffer, pngjs output.
4. Write the passes: outline, rim, cleanup, temporal, silhouette test.
5. Write the rig format: bones, keys, holds in ticks, part swaps, overlay grids.
6. Write the effect simulator (section 4).
7. Author each asset as data. Render a 6x contact sheet. The agent reads it and edits data. After 5 loops, hand-type the bad pixels.
8. Run checks: colour count, palette membership, orphans, banding, flicker count.
9. Pack the atlas with extrusion. Write animation JSON with holds per frame.
10. Load in Phaser: `pixelArt: true`, zoom 1, device-pixel integer scale.
11. Review on a phone. Compare with a Metal Slug screenshot at the same scale.
12. Record each sheet, source and seed in `assets/LEDGER.md`.

**First test.**
- Monk, 44 px: idle of 6 frames (sub-pixel breath, sleeve sway); "pull lever" of 9 frames with anticipation, smear, overshoot.
- Ink-pot explosion: 96 x 96, 16 frames, 3 seeds, separate flash sheet.
- Pass criteria: 20 colours maximum; zero orphans outside highlights; flicker under 2 percent of sprite area per frame pair; readable silhouette; no resampling at 390 x 700, dpr 3.
