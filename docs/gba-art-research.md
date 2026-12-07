# GBA handheld look: craft research

Date: 2026-11-12. Supplements `pixel-art-research.md` (ramps, clusters, simulated explosions, Phaser basics); does not repeat it. "nv" = not verified. Numbers without a source are proposals.

## 1. What defines the look

**Hardware (verified, [Tonc](https://www.coranac.com/tonc/text/regobj.htm)).** Screen 240 x 160. 15-bit colour (5 bits per channel). Sprites use 4bpp tiles: 16 sub-palettes of 16 colours, index 0 transparent, so 15 visible colours per sprite. 128 sprite entries. Cells: 8x8, 16x16, 32x32, 64x64, 16x8, 32x8, 32x16, 64x32, 8x16, 8x32, 16x32, 32x64. Backgrounds: 8x8 tiles, 4 layers, 16 palettes of 16.

**The unlit screen.** The original GBA had no backlight, so palettes were made for it ([codewitch](https://codewitchgamedev.blogspot.com/2015/08/emulating-gbas-display-with-gamma.html)). Measured screen gamma is about R 4.0, G 3.0, B 1.4: darks and mid-tones collapse toward black. Artists pushed all values up. On a modern screen this reads as bright, soft and pastel-saturated. Rule for us: nothing in the playfield below V 30 except outlines.

**Targets (proposal):**
- Base tones V 75 to 95, S 45 to 75. Lights V 95 to 100, S 15 to 45. Shadows V 50 to 70. Outlines V 18 to 45, never pure black.
- Hue shift 10 to 25 degrees per step: lights toward yellow (50 to 60 degrees), shadows toward blue or magenta.
- 4 tones per material: outline, shadow, base, light. A white specular pixel only on eyes, metal, wet things.

**Sprite sizes.** Pokemon Gen 3 trainers: 16 x 32 frame (verified, [PokeCommunity](https://www.pokecommunity.com/threads/confused-on-overworld-sprite-sizes-are-they-16-or-17-wide.534434)). Estimates from memory, nv: Minish Cap Link about 16 x 24; Golden Sun field heroes 16 x 24 to 24 x 32; Mother 3 Lucas about 16 x 24; Advance Wars units one 16 x 16 tile; Kirby about 24 x 24; props 8 x 8 to 16 x 16; bosses 32 to 64 px from several hardware sprites. Hero height is 1/7 to 1/10 of screen height. Head to body 1:1.5 to 1:2; the head is 40 to 55 percent of height.

**Outlines.** Mother 3 and Minish Cap put a dark outline on the outer silhouette only; interior edges use a highlight or a flat colour change, because interior dark lines "look really messy" at low resolution ([Ikenfell art article](https://gamedeveloper.com/design/the-art-visual-language-of-ikenfell)). Outline colour is the darkest step of the fill ramp. Pure black or darkest navy only at pupils, mouth interior, and foot contact. On the lit top-left side, step the outline one tone lighter.

**Shading.** 2 to 3 tones plus outline. Large flat base areas. Shadow band on the lower-right 25 to 35 percent of each form. 1 to 3 px highlights top-left on round forms: these give the "soft, rounded" read. Anti-alias: one mid-tone pixel at inner curve steps of 2 px or longer, inside the outline, never on the transparent edge.

**Backgrounds versus sprites.** Minish Cap uses "huge bodies of flat colour"; grass is "mostly flat" with a few tufts; flat areas are walkable, textured ones solid (Ikenfell article). Rules: ground uses 2 to 3 tones with a value spread under 20 points and no outline; sprites use the full ramp, outline, the highest saturation in the scene. Detail density: background 10 to 20 percent of pixels, sprites 40 to 60 percent.

## 2. Character design at 16 to 32 px

**Silhouette.** One big round mass (head or shell) plus one accessory that breaks the outline (plume, hammer, ears). Filled with one colour, it must read at 1x. Ikenfell makes every character asymmetric and varies body width.

**Sizes (proposal, larger and rounder than the rejected set):** monk 24 x 32 (head 14 x 13); knight in shell 20 x 18; hare 16 x 20; dragon 32 x 28; giant snail 48 x 32; ink pot 10 x 12; keg 12 x 14; jackpot creature 20 x 20.

**Eyes.** Low on the head (55 to 65 percent down), 2 to 4 px apart. Bigger reads younger. `K` darkest, `w` white, `.` skin:

```
dot     tall     sparkle   happy     blink    angry
K..K    K...K    KK..KK    .K..K.    ....     K....K
        K...K    Kw..Kw    K.KK.K    KK.KK    .K..K.
                 KK..KK                       .K..K.
```
- `tall` (1 x 2) is the default at 24 px. Add a white top-left pixel only from 2 x 2.
- Blush: one pink pixel under each outer eye corner. Large charm for one colour.
- Mouth: none at rest under 24 px; 1 to 2 outline pixels when open; 2 x 2 "o" for surprise.

**Emotion in 2 to 4 px.** Happy: arch eyes, head up 1 px. Surprise: eyes 1 px taller, body stretch 1 px, "!" above. Pain: `>` `<` eyes. Sad: eyes down 1 px, one blue tear. Determined: one diagonal brow pixel per eye.

**Hands and feet.** Hands: 2 x 2 mittens, no fingers below 32 px. Feet: 3 x 2 ovals, darker than clothes, over a 1 px contact shadow.

**Tonsured monk.** Cues: bald crown with a 2 px highlight, brown hair ring, bell-shaped robe, gold rope belt, hands in sleeves or on the crank. Colours: skin 3, robe 3, hair 2, rope 2, outline 2 = 12.

```
.....oooo.....   o outline (dark brown), l scalp light
...oollllo....   s skin, h hair ring, K eye, b blush
..olsssssso...
..ohhsssshho..
..ohsKsKssho..
...osssbsso...
```

**Knight in a snail shell.** The shell is the body (60 percent of area): warm orange spiral in 3 tones with a 1 px light spiral line. A round steel helmet comes out the front: visor slit with 2 eye pixels, red 3 px plume, two tiny feet. Colours: shell 4, steel 3, plume 2, outline shared = 11.

```
.......oooooo.......   1 shell light, 2 base, 3 shadow
.....oo1222211o.....   S steel, K eyes, r plume, f feet
....o12233332211o...
...o1233111133211o..
.rr.o23312213321o...
.oSSo2331113321o....
oSKKSo233333321o....
oSSSSoo22222oo......
.oooo.ff....ff......
```
(Layout sketches; check at 8x before use.)

**Amateur signs.** Black outlines everywhere; pillow shading; high eyes; 1 px limbs; over 15 colours; perfect symmetry; adult 1:5 proportions.

## 3. Animation

Timing in ticks (1/60 s). Typical counts for the class; per-game counts nv.

- Idle: 2 to 4 frames, 20 to 30 ticks each. Head bob 1 px, body 1 px wider on the low frame.
- Blink: 1 frame, 4 to 6 ticks, every 120 to 240 ticks at random; a double blink 1 time in 4.
- Walk: 4 frames (contact, pass, contact, pass), 8 ticks each; head 1 px down on contact. Pokemon Gen 3 moves 1 px per tick over a 16 px tile (nv).
- Attack: 5 frames, holds 10, 3, 2, 6, 10 (anticipation, smear, impact, hold, recover).
- Hit: white flash 2 ticks, pain pose 10 ticks, knockback 2 to 4 px, 1 px shake 3 times.
- Celebrate: 4 frames, 6, 6, 6, 12 ticks; jump 4 px, arms up, arch eyes.

**Squash.** Landing: 1 frame 2 px wider and 2 px shorter, 1 frame normal, 1 frame 1 px taller. Eyes keep their place on the face.

**Secondary motion.** Plume, ears, rope ends lag the body by 1 frame and move 1 px, maximum 2. Use 3 shapes: up, mid, down.

**Monk crank and hammer (frame, pose, ticks):**
```
1  stand, hands on crank                              12
2  lean back 1 px, crank up (anticipation)             6
3  crank forward, body squash 1 px                     4
4  crank down, body stretch 1 px                       4
5  repeat 2-4 three times, holds 4,3,3
6  hammer behind head, head down 1 px, eyes shut      14
7  smear: 3 px light crescent along the arc            2
8  impact: hammer down, squash 2 px, 7x7 white star    3
9  hold, dust puffs left and right                     8
10 overshoot up 1 px, then stand                     6,10
```

**Smears.** One frame. The moving part becomes a crescent in its light colour, as long as the distance moved, no outline on the trailing edge.

**Why Minish Cap and Mario & Luigi feel alive (observation, nv).** Long key holds, 2 to 3 tick in-betweens. Faces change on every action. Effects (dust, sweat, "!") carry the acting. Something always moves.

## 4. Cartoon effects

Flat colour, round puffs, coloured dark outline, 5 to 8 frames, no dithering; Metal Slug instead uses long, detailed, dithered smoke. Saint11 has image tutorials "Explosion", "Impact", "SmokeSheet", "Stars", "Cuteness" ([list](https://saint11.art/blog/pixel-art-tutorials/)); content not read.

**Explosion, 48 x 48, 8 frames (ticks: shape; colours):**
```
1  2  white disc r6, 4 rays of 4 px; white
2  2  star burst r14, 8 points; white core, yellow rim
3  3  5 outlined puffs r7-10 in a ring; yellow, orange, red edge
4  3  puffs r+2, core gone; orange, red
5  4  puffs rise 3 px; red bottoms, grey tops
6  4  4 grey puffs, holes open; grey 3 tones
7  5  3 puffs r3-4; light grey
8  5  2 rings r2; then gone
```
Frame 2 also throws 4 to 6 debris bits (3 x 3). Shake 2 px for 6 ticks, then 1 px for 6. Ink pot: same timing in blue-purple; frame 3 throws 6 drops (3 x 3 with a white pixel); splats stay as a ground decal.

**Dust puff:** 8 x 6, 4 frames of 4 ticks: outlined circle r2, r3, r3 with hole, 2 px dot. Spawn 2, moving apart 1 px per frame.

**Star (5 x 5, 7 x 7) and sparkle:**
```
..w..     ...w...
.wyw.     ..wyw..
wyyyw     wwyyyww
.wyw.     ..wyw..
..w..     ...w...
```
Sparkle: 4 frames of 3 ticks: dot, plus, 7 x 7 cross, plus. Speed lines: 1 px tall, 6 to 16 px long, white and pale sky, 2 frames each, behind the projectile. Splash 16 x 16, 5 frames: crown of 5 drops rises 6 px, falls, then a 16 x 3 ripple. Hit flash: white 2 ticks, normal 2, white 2.

## 5. Backgrounds and tiles

GBA scenes are 8 x 8 tiles grouped into 16 x 16 metatiles. Lushness comes from many small authored props on flat ground, not from noise texture.

- Grass: flat base, 4 to 6 tuft tiles and 2 flower tiles on about 15 percent of cells.
- Trees: canopy of 3 to 5 overlapping outlined circles, light top-left, shadow band bottom; trunk 4 to 6 px, darker at the base.
- Cliffs: one light lip row, face in 2-tone vertical stripes, dark 1 px base line.
- Water: 2 to 3 blues, white dashes 3 to 5 px, 4 frames of 8 ticks, dashes shift 1 px.
- Clouds: flat bottom, round puffs on top, white plus a pale blue lower band.
- Mountains: lit left half, shadow right half, snow caps, hue pulled toward the sky.

**Parallax.** GBA has 4 background layers. Proposal: sky 0, clouds 0.1, mountains 0.25, hills 0.5, ground 1.0.

**No empty banded sky.** 2 to 3 sky tones, bands at least 40 px tall, filled with big clouds, 2 px birds, a sun. A horizon landmark every 120 to 200 px.

**Readability.** Background saturation at least 15 points below sprites. The ground strip behind sprites stays plain.

**Eight zones cheaply.** One tile set, eight palettes, 2 to 3 unique tiles and one landmark per screen. Camp: tents, banners. Fields: haystack. Village: windmill. Forest: giant mushroom. Mountains: snowy pines. Shore: lighthouse. Sea: ship, whale tail. Edge: purple sky, waterfall off the rim.

**Procedural placement that looks designed.**
1. Ground height per screen, slopes quantised to flat, 1:2, 1:1.
2. Place the landmark first, one per screen, jitter ±20 percent.
3. Place props in clusters of 2 to 5 (Poisson disk in a cluster radius), never uniform.
4. Tile variant by position hash; never the same variant twice in a row.
5. Keep 40 percent of the ground free of props.
6. Auto-tile with 4-neighbour masks so every transition has a drawn edge.

## 6. Palette: original, 48 colours, 12 ramps of 4

Rules: dark to light, V about 35-45, 55-70, 80-95, 95-100; S peaks at step 2 or 3; hue shift 10 to 25 degrees per step, lights toward yellow, darks toward blue or magenta. Step 1 is the outline of that material. Generated from these rules for this file and checked as a swatch. Licence: our own.

```
grass   1d6150 389447 75c74c d7f073
sky     4662b8 77aee6 afe3fa e0faff
earth   662e3c 9e5942 d1945e f2d08d
stone   504b6b 7a7d99 afb7c7 dde5eb   (also smoke)
wood    522534 854032 b87240 e0b365
skin    9e474e d98271 fac3a2 ffecd1
red     731d48 b2243c eb493b ffa273
blue    261a66 323ba6 5584e0 99d4ff   (also sea)
purple  411f59 804394 cc76cc f5b0e4
gold    943b1e d97d21 fac832 fff58c
fire    cc1f3c fa5119 ffb726 fff9b2
ink     1b192e 363247 ffffff fffae6   (outline darks, white, cream)
extras: steel 3f3f61 6f7894 adbdcc f0f7fa; leaf 1b484c 2e735c 479e5d 74c763
```

## 7. UI

**Fonts.** Tiny5, Stefan Schmidt, OFL ([METADATA](https://raw.githubusercontent.com/google/fonts/main/ofl/tiny5/METADATA.pb)), 5 px caps for labels. monogram, datagoblin, CC0 ([itch](https://datagoblin.itch.io/monogram)), monospace 5 px wide, for numbers. Pixelify Sans, OFL (earlier study). Silkscreen, Press Start 2P: OFL nv. Bake as bitmap fonts; integer scale only.

**Panels.** GBA dialogue frames: 9-slice with 8 x 8 corners, 2 px border (dark outline plus light inner line), cream or semi-dark blue fill, corners cut 1 to 2 px.

**Buttons.** Up: 2 px dark bottom lip. Pressed: face moves down 1 px, lip gone. Text has a 1 px dark shadow down-right.

**Numerals.** Custom 6 x 8 digits, 2 px strokes, gold fill, dark outline. Count up every 2 ticks with a 1 px pop.

**Gauges.** Dark inset, 2-tone fill, notch every 4 px.

**Result screen.** Panel slides in (8 ticks, 2 px overshoot); stats appear every 10 ticks; rank stamp last with a squash and star burst.

## 8. Method for LLM agents

**Representation.** One character per pixel, fixed-width rows, `.` transparent, a legend from character to ramp and step (`g2` = grass base). Declare width and height per sprite.

**Grid sizes.** Up to 24 x 24 is reliable; 32 x 32 is workable. Larger: split into parts (head, body, prop) and composite with offsets. Slynyrd also splits large characters into layered parts ([Pixelblog 47](https://www.slynyrd.com/blog/2023/11/26/pixelblog-47-tiny-pixels)); he notes each frame must move at least 1 px to show motion.

**Iteration loop.**
1. Silhouette in one colour. Render at 8x with grid, plus 1x and 2x on the real background.
2. Mirror symmetric halves, then break symmetry with 2 to 4 pixels.
3. Tones: base, shadow, light, outline, then 1 to 3 highlights.
4. Face last, on a separate 8 x 8 overlay.
5. Describe what the render shows before editing it. Compare with approved sprites at the same scale.

**Frame consistency.** Base frame plus per-frame diffs: part offsets, part swaps, small pixel patches. Never retype a whole frame. Review frames side by side and as onion skin.

**Automated checks.**
- Row length equals width; legend covers every character.
- Palette membership; at most 15 colours per sprite.
- Outline continuity: opaque pixels next to transparency use an outline tone (except declared lit-side gaps).
- Orphans: pixels without a same-colour 4-neighbour, except highlights and eyes.
- Limbs at least 2 px thick.
- Silhouette mask at 1x compared with the last approved version.
- Neighbour frames differ in 5 to 30 percent of pixels; more is jitter, less is no motion.
- Mean sprite value above 55.

**Failure modes and fixes.** Uneven rows: lint. Stray pixels: orphan check. Pillow shading: state the light; shadows lower-right. Too dark, too small: section 2 sizes, value check. Generic proportions: chibi template, 45 percent head. Misreading own art: view at 8x. Over-detail: 3 materials maximum. Frame drift: diffs, locked foot row.

## 9. Crisp rendering with a smooth camera and zoom

**A, static integer scale** (earlier study): `pixelArt: true`, integer device scale, zoom 1. Sharpest; zoom and scroll step by whole pixels.

**B, sharp bilinear.** Render at native size to a render texture. Upscale by integer `p = ceil(screen / native)` with nearest filtering, then to the screen with linear filtering. Pixels keep equal size in motion; edges blend over at most one screen pixel ([rsn8887](https://www.GitHub.com/rsn8887/Sharp-Bilinear-Shaders), after Themaister). Under 2x it behaves like plain bilinear. Cost: one extra pass.

**C, texel snapping in the sprite shader.** Linear sampling with the UV pulled to the texel centre: `seam = floor(pixel + 0.5); pixel = seam + clamp((pixel - seam) / fwidth(pixel), -0.5, 0.5);` (Inigo Quilez variant; others in [jorenjoestar](https://jorenjoestar.github.io/post/pixel_art_filtering)). Allows rotation, any zoom and sub-pixel scroll. Phaser 4 `smoothPixelArt: true` works this way ("concentrates on the middle of the texture pixel"), needs scaled-up art, disables `pixelArt`, and is batch-wide ([guide](https://cdn.jsdelivr.net/npm/phaser@4.2.0/docs/Phaser%204%20Pixel%20Art%20Guide/Phaser%204%20Pixel%20Art%20Guide.md)).

B and C allow smooth zoom with 1 px soft edges. Do not mix A and C.

**Atlas with linear filtering.** Padding 2 px, extrusion 2 px, no mipmaps, no rotation, premultiplied alpha (else dark halos).

**Text.** UI camera at zoom 1, integer positions, origin 0, bitmap fonts.

## 10. Reviewer checklist and first test

Contact sheet at 1x, 3x and on the game background:
1. Hero reads at 1x, eyes visible.
2. Head 40 to 55 percent of height.
3. Coloured outlines; black only in pupils.
4. One light direction; 3 tones plus outline per material; 1 to 3 highlights.
5. Sprites more saturated and contrasted than the ground behind them.
6. No area over 20 percent of the screen darker than V 40.
7. Each screen has a landmark, prop clusters and rest areas; no empty sky band.
8. Idle never freezes: blink, bob or sway.
9. Unequal holds; anticipation and a smear on hits.
10. Effects round, outlined, 5 to 8 frames, white first.
11. UI shares one 9-slice style and one font.
12. Nothing resembles a specific sprite from a reference game.

**First test.** One fields screen at 195 x 350: sky, 2 parallax layers, grass with tufts; monk 24 x 32 with a 3-frame idle and blink; knight in shell 20 x 18 with a squash landing; one 8-frame ink-pot explosion. Pass: items 1 to 10, automated checks clean, owner calls it bright and lively on a phone.

Not verified: sprite sizes and frame counts for Minish Cap, Golden Sun, Mother 3, Mario & Luigi, Kirby; content of Saint11, AdamCYounis and Brandon James Greer tutorials; the Lospec outline tutorial URL; Silkscreen and Press Start 2P licences; Option B in Phaser 4.
