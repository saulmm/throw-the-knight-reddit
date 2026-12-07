# Margin of Error

Daily launcher game for Reddit's Game of the Day Hackathon. The full brief is `AGENT_PROMPT.md`. Read it before any work. Its decisions are final.

## Roles
- `reddit-game:a` is the advisor. It plans, reviews, merges, and pushes. It owns this file.
- `reddit-game:b` is the implementer. It writes code on the branch that the advisor names. It does not edit this file. It reports proposed changes to the advisor.

## Git
- The implementer commits on its task branch only. It does not push, merge, or change `main`.
- Small commits. Imperative subject line. One logical change per commit.
- Never commit `node_modules`, build output, or secrets.

## Stack
- Node 24 (`.nvmrc`). Run `source ~/.nvm/nvm.sh && nvm use` in each shell.
- Devvit Web 0.15.3, Phaser 4.2.1, TypeScript 6, Vite 8, Hono, Redis.
- Scaffold: `reddit/devvit-template-phaser`.

## Architecture rules
- `src/shared/sim/` holds the simulation. Pure TypeScript. No Phaser, no DOM, no `Math.random`, no `Date.now`.
- Fixed time step. Seeded PRNG. The same throw record gives the same result on client, server, and tests.
- Use only operations with identical results on all JS engines: `+ - * /`, `Math.sqrt`, `Math.abs`, `Math.floor`, `Math.min`, `Math.max`. Do not use `Math.sin`, `Math.cos`, `Math.pow`, or `Math.exp` in the simulation. Use lookup tables or polynomials.
- A throw record is `{ day, flier, power, angle, tapTick }`. The server replays it. The server never trusts a client distance.
- All tuning constants live in one file: `src/shared/sim/tuning.ts`.

## Quality gates
- `npm run type-check`, `npm run lint`, and `npm test` must pass before each commit.
- Unit tests cover: simulation determinism, field generator, daily seed, score check.
- Everything fits in the viewport. No scroll inside the post.

## Skills to use
- `code-quality`: when you write code.
- `webapp-testing`: to check the grey-box and the game in a local browser.
- `apple-design`: for motion, feedback, and gesture feel.
- `web-design-guidelines`: for UI review of the start screen and the result card.

## Art quality bar (the user's top requirement)
- The art must be stunning and crafted by hand in every detail. Plain or generic art is a failed result, even when the game works.
- Every object has idle motion, an anticipation pose, an impact reaction, and a recovery. Nothing on screen is static.
- Animation is cut-out animation: real painted parts on pivots, with smooth eased motion, squash, anticipation, and overshoot. No tweened whole-sprite slides.
- All sprites match in ink colour, line weight, and paper tone. A sprite that does not match is reworked or removed.
- UI elements belong to the page: ink numerals, real penwork, gold for records. No default buttons, no flat rectangles, no system fonts in the final game.
- Review each art change at phone size as a screenshot before commit. The advisor rejects art that looks like a placeholder.
- Cut scope before you cut polish.

## Art rules
- No AI-generated images. No copied characters, names, or levels from other launcher games.
- Each asset needs a row in `assets/LEDGER.md`: file, source URL, institution, licence, date checked.
- No final art before the grey-box throw is fun and the user approves the static mock.

## Do not
- Do not publish the app. Upload and playtest only.
- Do not run `devvit login`. The user must do it.

## Platform facts (researched 2026-11-12, from developers.reddit.com/docs)
- Deadline: 8 December 2026, 18:00 Pacific Time. This is 9 December, 03:00 CET.
- Demo post: a public subreddit with fewer than 200 members.
- Journeys: `permissions.journeys: true` in `devvit.json`. Reddit must allowlist the app. Client import `@devvit/analytics/client/reddit`, server import `@devvit/analytics/server/reddit`. Events: `App.Ready`, `Journey.Start`, `Journey.Progress`, `Journey.Interaction`, `Journey.End`. Send `Journey.Start` only on an explicit player action. Send `Journey.End` with `game.score` from the server. No PII in `action` fields.
- Redis: 100 MB per installation for an unpublished app. Strings, hashes, sorted sets, bitfields only. No sets, no lists, no key scan, no pipelining. `zRange` by score returns 1000 items maximum per call. Do not use `hMGet`.
- Endpoints: 30 s per request, 4 MB payload. `postData` is 2 KB per post.
- Scheduler: declare tasks in `devvit.json` under `scheduler.tasks` with `endpoint` and `cron`. Create the post with `reddit.submitCustomPost`.
- Flair: `reddit.setUserFlair` from `@devvit/web/server`. It replaces the existing flair.
- Inline splash: tap input only, first content in less than 1 second, no audio before interaction. Open the game with `requestExpandedMode` on a user action.

## User content rules (Devvit Rules)
- No free-form text input. Placed objects show the Reddit username and a type from a fixed list only.
- A player can remove their own placed object. Each placed object has a report control.
- Tell the player that their username is visible to others before they place an object or post a score.
- Store data so that one user's records can be deleted fully: key by user ID, and keep an index of each user's keys.

## Art sources
- Permitted: Getty Open Content (CC0), the Met Open Access (`isPublicDomain: true` only), Cleveland Museum of Art (CC0), Art Institute of Chicago (CC0 where labelled).
- Not permitted: Bodleian (CC BY-NC), Walters (not verified), British Library and Morgan (not verified), Beinecke (no licence).
- Fonts, all SIL OFL from `google/fonts`: Texturina or Grenze Gotisch for headings, EB Garamond for numbers and UI. Verify the `OFL.txt` when you add each font.

## Reddit's guidelines, re-read on 2026-11-12 (hackathon page and docs repo)
- Start screen shows only: game name, one-line description, date, attribution, stats. One clear control to play.
- The inline splash must not trap feed scroll. Use `touch-action: pan-y`. Never set `touch-action: none` or `overscroll-behavior: none` on `html`, `body`, or a full-surface canvas in inline mode. No `preventDefault` on wheel or touch there. Taps only.
- The game must look clean on phone and on desktop. Test both.
- Logged-out players can play the full daily throws. `context.userId` is absent for them. Save their state locally, and call `showLoginPrompt` only at the result card, when they want rank, streak, or to place an object.
- One result card, one main next step. Secondary steps on that card: comment, subscribe to the subreddit.
- Bonus features that Reddit names: Journeys, flair, comments, snoovatars, streaks. Use all five.
- Streaks: one Redis bitfield per user per year, one bit per day. The day comes from the post creation date in UTC, never from the client clock.
- A mute control is required when the game has sound.
- The demo needs a dedicated subreddit for the game, not a generic test subreddit.

## Delight requirements (advisor's design decisions)
- Each day is a new folio of one book. The day number is the folio number, drawn as a decorated capital. The splash is today's living page: the monk idles, the top throw of the day shows, and one control opens the game.
- Each day has one visible twist from the seed: wind strength, a dominant creature, or the place of the jackpot creature. The player sees the twist before the first throw, without text.
- The world reacts. Creatures watch the flier pass. The monk reacts to the result. Blasts leave ink splats that stay on the page for the session. Each landing leaves an ink mark.
- Other players are on the page: landing marks with snoovatar and name, and scribe objects with a small signature.
- The community has a shared count: total distance thrown today by all players, shown on the splash and the result card.
- Chains escalate: each blast in a chain is bigger, with more shake and a higher sound pitch. The first blast gets slow motion.
- A record gets gold leaf: personal best and daily first place only.
- The result card is one manuscript page, good as a shared image: distance, rank, streak, replay, reward choice, comment.
- The game needs no reading. Each hint is a drawn hand or a moving object, shown once, in context.
- Sound: a few short medieval instrument sounds. Off until the player turns it on.
- Dark mode: the same parchment page in a dark surround. Do not invert the page.

## Lessons from Reddit's own blog and past winners (read 2026-11-12)
- Content flywheel: the games that grow make each play produce Reddit content. Our flywheel: the comment button posts the player's distance as a comment in their name, and "share this throw" creates a replay post. A throw record fits in `postData` (2 KB).
- Distinctive first screen: a post that looks the same each time reads as a repost. The splash of each daily post shows that day's folio, twist, and top throw. A replay post shows its own throw.
- Few, clear calls to action. Ask for a comment or a subscription only after the result, never during play.
- Asynchronous play for any number of players. Nothing needs two players online together.
- Usernames next to each player action. This is Reddit's stated moderation approach.
- Phone first: tap targets 44x44 px minimum, main controls in the lower part of the screen.
- No comment spam. The app never posts for a player without an explicit tap.
- Keep source art small and scale it in the engine, for fast load on phones.
- Past winners cut finished features after playtests and rebuilt the tutorial. Show each retention feature, do not explain it.

## Superseded: manuscript vector direction (2026-11-12, before the user chose pixel art)
Keep this section as a record. The mock is in `docs/mock/`. Do not build on it.
- Style base: the Ruskin Hours (Getty Ms. Ludwig IX 3, about 1300, CC0). Flat fills inside a black outline, white hairlines on top, no ground line. Figures stand on a gold and blue cusped bar with ivy leaves.
- Palette from the scans: parchment `#cec19f`, outline ink `#1a110b`, orange-red `#c7560e`, blue `#1b508b`, rose-brown `#956b58`, gold `#c2a65d`, green `#608456`, lead white `#f3e8ca`.
- Real scans supply the page: parchment, border bars and ivy, decorated capitals, script blocks. The ground of the field is the border bar.
- Characters and objects are vector art drawn to match that hand, as separate hinged parts. The scans have no catapult, no knight in a shell, no drum rabbit, and no ink pot, and the marginal figures are only 100 to 250 px tall.
- Large creatures (dragon, giant snail) take their shapes from the Northumberland Bestiary (Getty Ms. 100), redrawn in the Ruskin palette.
- Raw scans are in `assets/source/` and are not in git. `assets/LEDGER.md` lists each one.
- Check each scan by eye before use. The file `getty_ludwig-ix-3_detail-view_hares-boxing-detail.jpg` shows two men who carry apes, not hares.

## Superseded: 32-bit pixel art (tried and rejected by the user on 2026-11-12)
The pipeline in `art/` and the branch `step-6-pixel-in-game` are a record only. Do not build on them.
- The user chose high-fidelity 32-bit pixel art, in the spirit of Metal Slug and Blasphemous. The agents are the artists. No human artist, no AI image generator, no asset packs.
- The theme stays: a medieval siege told with humour. The monk, the catapult, the knight in a snail shell, the drum hare, the dragon, ink pots, the bog, the giant snail.
- All art comes from code and data in `art/`: palette, part shapes, hand-typed pixel details, rigs, effect simulations. A build script bakes them to sprite sheets in `assets/sprites/`. The repo holds the sources and the baked sheets.
- One fixed palette with hue-shifted ramps. One light direction for the whole game: upper left.
- The game renders at one low internal resolution and scales up by an integer factor with nearest-neighbour sampling. One screen pixel grid for everything, the UI included. No mixed pixel sizes.
- Each sprite sheet gets a review as an enlarged contact sheet before commit. The advisor rejects pillow shading, banding, jagged outlines, and rotated-sprite artefacts.
- Technique notes: `docs/pixel-art-research.md`.
- The real scans and the fonts from the manuscript mock stay in the repo as reference. The game does not ship them unless a later decision says so.

## Superseded: real medieval art as cut-out animation (rejected by the user on 2026-11-12 as 'paperish')
The mechanics decisions in this section still hold: smooth camera, no spinning flier, angle by crank then power by hammer, blast direction, landscape journey. The art source does not. `assets/cutouts/` is a record only.
The user played the pixel build and rejected it: poor graphics, camera not smooth, the spinning knight, an unclear power bar, the monk not using the hammer, and worse mechanics than the grey-box. The user then gave the advisor full freedom of judgement on style and assets. The game must win. This section overrides every earlier art section.

- The art is real medieval painting from CC0 scans, cut into parts and animated as puppets at full resolution, in the manner of cut-out animation films. Code-drawn figures have a quality ceiling that does not win; real paintings do not.
- Figures live in `assets/cutouts/<figure>/` as part PNGs with alpha and a `figure.json` with pivots. Composed figures (knight in a snail shell, hare with a drum, monk with a hammer) use real parts from manuscripts with a matching hand.
- The world is a landscape, not a book page (user decision, 2026-11-12). It is a collage of real public-domain paintings and miniatures in parallax layers, in `assets/landscape/` with `zones.json`. It changes with distance as a journey: castle and siege camp, fields, village, forest, mountains, marsh or shore, open sea with monsters, the edge of the world. The daily seed sets the light: dawn, noon, golden hour, dusk, night.
- Effects are ink: bursts with ragged edges, flying drops, splats that stay on the page in multiply blend, a pen-line trail.
- Mechanics and feel come from the grey-box: smooth continuous camera, no pixel grid, no stepped zoom. The flier never spins; it points along its velocity.
- Aim control without words (user decision): angle first, then power. The monk turns a crank and the arm sweeps; tap locks the angle. The monk raises the hammer and a gauge next to him fills; tap makes him strike the launcher. A dotted aim arc from the true first second of flight shows both.
- The opening view is wide: the monk, the launcher, and 60 to 80 m of field.
- A blast pushes the flier along a direction that comes from its incoming angle, like a strong bounce. A steep dive gives a high pop; a shallow skim gives a long flat shot.
- Agents may draw only what code draws well: ink effects, lines, gauges, type. Agents do not draw characters.
- Fonts: Texturina for headings, EB Garamond for numerals.
- The licence rules stay: only open-access sources with the status checked on each object's record, each in `assets/LEDGER.md`. Permitted for landscapes in addition to the list above: National Gallery of Art, Washington (Open Access, CC0) and the Rijksmuseum (public domain works).

## Field design decisions by the user (2026-11-12)
- Pots are single objects spread along the field, never in sets. No pot ignites a neighbour. A combo counts consecutive boosts with no ground roll between them.
- Drama rises with distance. The field has tiers that match the landscape zones. In each tier the boosts are stronger, the hazards are worse, and the presentation is bigger. Powder kegs appear from tier 3, giant kegs from tier 5.
- The zone boundaries live in one shared table. The generator, the landscape, and the HUD all read it.
- The result shows the zone that the player reached.

## CURRENT art direction: GBA-era handheld pixel art (user decision, 2026-11-12)
This section overrides every earlier art section. Earlier sections stay as a record of what was tried.
- The user wants playful art like old handheld games: bright, soft, rounded pixel art with lively small animations. The user rejected, in order: the manuscript vector mock, the 32-bit Metal Slug attempt (tiny sombre sprites, stepped camera), and the real-painting cut-outs ("paperish").
- Original art only. Copy no game's characters, tiles, or palette.
- Style sheet: `art/gba/style.ts` and `docs/gba/style.png`. Bright saturated palette in ramps of 4 with hue shift. Characters have big heads, round shapes, large eyes, a coloured dark outline, soft 3-tone shading, light from the upper left.
- Characters are large on screen: internal view about 160 px wide, knight 24 px, monk 32 px.
- Renderer: sharp bilinear. Sprites are upscaled by an integer factor with nearest neighbour, then drawn with linear filtering under the smooth continuous camera. No position rounding, no stepped zoom.
- Characters and faces are hand-typed pixel grids, frame by frame. Procedural shapes only for large objects and effects.
- The world is the landscape journey through the eight zones of `src/shared/sim/zones.ts`, as bright pixel backdrops with no empty bands, in `assets/landscape/zones.json`.
- The agents make all art. No AI image generator, no asset packs.
- Font: Pixelify Sans (OFL).
