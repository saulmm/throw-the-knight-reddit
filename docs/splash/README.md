# Inline splash

The first screen of the post in the Reddit feed (`src/client/splash.html`, the `default` entrypoint in `devvit.json`). Plain DOM, one small canvas, no Phaser.

## Files
- `src/client/splash.html`, `splash.css`, `splash.ts`: the page, the layout, the stats badges, and the play button.
- `src/client/splash/scene.ts`: the canvas poster and its idle and tap animations: one calm starting tableau (2026-11-16), see below. Small details stay out of the text boxes.
- `src/client/splash/daily.ts`: the look of the day, from the game's seed helpers in `src/shared/sim/`. `daily.test.ts` checks that no two days in a row share a land, a time of day, an operator pose, a bucket, an extra, or (twists aside) a bomb group.
- `src/client/splash/api.ts`: the typed client for `GET /api/splash` (1.5 s timeout, never throws).
- `src/client/avatar.ts`: the leader's face: the allowed image hosts and the hand-typed helmet for a missing picture. The game's name tags use it too.
- `src/client/splash/atlas.ts`: generated sprite rectangles. Do not edit.
- `src/client/splash/pixelify.woff`: Pixelify Sans at weight 600, subset to ASCII (4 KB, inlined in the CSS). Source: `assets/fonts/PixelifySans-wght.ttf`, SIL OFL 1.1, no reserved font name. Made with `fonttools varLib.instancer` and `pyftsubset`.
- `art/splash/build.ts`, `art/splash/glyphs.ts`: the generator. It bakes `assets/sprites/splash/atlas.png` (logo, icons, pennant, frames copied from `assets/sprites/gba/`) and `assets/sprites/splash/bg-<zone>.png` (the zone's sky; the far, mid, and ground planes cut from the game's own baked strips at the middle of the land, with the game's aerial veil; sun, clouds, and one critter). Run `npx tsx art/splash/build.ts` after a change to the game sheets or the zone art. It recompresses the PNGs losslessly with `oxipng` when that tool is installed (`brew install oxipng`); without it the files are about 4 times larger.
- `art/splash/compare.ts`: the splash next to the game's view of the same land (`docs/splash/compare.png`), wide and phone. Run `npx tsx art/splash/compare.ts 2026-11-16:dunes:380 2026-11-18:edge:2300 2026-11-20:camp:0` with the server on port 5191.
- `art/splash/capture.ts`: review captures and layout checks. Run `npx tsx art/splash/capture.ts` with the local server running.
- `art/splash/days.ts`: consecutive days side by side at 390x664 and 1400x1020, in full Chromium (`docs/splash/days-390x664.png`, `days-1400x1020.png`, and the contact sheet `days-contact.png`; with `SPLASH_REF` set to a server of e3f2121, the approved reference sits first in a gold frame). Run `npx tsx art/splash/days.ts 2026-11-16 6` with the server on port 5191 (or set `SPLASH_URL`).

## Local preview
1. `npm run dev:local -- --port 5180`
2. Open `http://localhost:5180/splash.html`.

Query parameters:
- `day=2026-11-14`: the post day.
- `w=360&h=420`: a card of that size on a grey page.
- `data=played|empty|logged-out|new-day|leader|no-face|slow|error`: the answer of the local `/api/splash` stub. `empty` returns 404, so the page shows its fallbacks. `slow` answers after the client timeout. `leader`: the viewer leads today. `no-face`: the leader's picture fails, so the helmet shows. The stub uses `/snoo.png` as a stand-in snoovatar.

`vite.local.config.ts` aliases `@devvit/web/client` to `src/client/splash/devvit-stub.ts`. The stub records each `requestExpandedMode` call in `window.__splashExpanded`.

## The screen
The layout is the same every day (user, 2026-11-16: "more or less always the same, but way different regarding the start land and the arrangement of the characters").
- Above 1400 x 1020 (twice the 700 x 510 feed card) the whole card is drawn at the feed-card size and enlarged by a whole factor, so a big window shows the same proportions as the card on a 2x screen.
- The title: big at the top left on wide cards, centred on tall phone cards, smaller on short cards.
- The day ("Day N" and the date) as outlined text, no box: top right on wide cards, top left beside a centred title.
- One small cream tag: the day's twist.
- The one-line description under the title, on wide cards only.
- One picture, a calm starting tableau like the aim screen (user, 2026-11-16): the castle on the left (whole on wide cards, cut cleanly by the edge on phones, always under the title), the operator at the crank, the catapult with the day's flier sitting in the bucket, a short dotted aim hint, and bombs waiting on the right. Nobody flies until a tap. It is drawn at the game's grain (about 2 CSS px per art pixel on a phone, about 1.5 on the 700 x 510 feed card) with the game's sharp-bilinear method: each sprite is enlarged once by a whole factor with nearest neighbour, then drawn with linear filtering at the fractional scale.
- One challenge line over the THROW button: beat the leader, hold the lead, or be the first today.
- The THROW button hops every 2.4 s, and a pale shine sweeps across its face (inside the button: no ring around it). A tap opens the game: the hammer falls, the arm swings, the flier leaves the bucket to the right, and the castle guards cheer.

## What changes each day
All of it comes from the post day, so the picture paints before any request. None of these repeats on two days in a row (`cycle()` in `daily.ts`; the bucket and the extra rotate in threes).

- The land: one of the eleven named biomes (the Beyond never).
- Time of day: dawn, noon, sunset, or night (a blue dusk with stars and the moon), as a palette shift of the zone art with a sky wash.
- The operator's pose: cranking, the hammer held high, cheering, tapping his foot, or a sneeze now and then. The game sheets have no thumbs-up or yawn pose for him.
- The bucket: the knight on two days in three, one of the day's two guest fliers (`dailyCast`) on the third; on the day after a guest's day, a guest waits beside the catapult with a thumbs up.
- The bombs: a row, a giant, the golden one, a balloon bomb over two, or a sky mine over two. A bomb-rain twist shows the balloon, a giant day the giant.
- One extra on the open ground: the day's pennant, a crater, or the land's animal. The animal stays out when the ground between the cast and the bombs is too small.

## The contract for the server: `GET /api/splash`
The client calls `fetch('/api/splash')` with no query string in production. Answer within 1.5 s; after that the client keeps its fallbacks.

```ts
type SplashData = {
  day: string;          // UTC day of the post, YYYY-MM-DD. Required.
  dayNumber: number;    // 1 for the first daily post. Required.
  dateLabel: string;    // For example "Sat 14 Nov". Required.
  username?: string;    // Absent for a logged-out viewer.
  best?: number;        // This player's best scored distance today, metres. Absent before the first scored throw.
  streak?: number;      // Consecutive days played, today included if played.
  top?: { name: string; distance: number; avatarUrl?: string }; // Today's best throw of all players. name as it should show, e.g. "u/name". avatarUrl: the leader's snoovatar on a Reddit image host.
  yesterday?: { name: string; distance: number; avatarUrl?: string }; // Yesterday's winner, sent only while today has no `top`.
  players?: number;     // Players with a scored throw today. Send 0 on a new day.
};
```

Rules:
- `day` is the day of the post, not the server's today. Take it from the post (post data or creation date in UTC).
- Missing or malformed optional fields are ignored. Missing required fields make the client ignore the whole answer.
- Logged-out viewer: omit `username`, `best`, and `streak`. The client shows "Not played yet" and hides the streak badge.
- Keep it cheap: it runs for every feed impression of the post. Cache `top` and `players` per day.

Also useful, not required:
- Put the day in the post data as `postData.day` when the scheduler creates the post. The client reads `context.postData.day` for the picture, so the look is right before the API answers. Without it, the client uses today's UTC date.
- The attribution reads "a daily game on r/<subreddit>" from `context.subredditName`.

## The challenge row
The first badge takes a whole row and puts a person on the card:
- A leader exists: "Beat u/name · 1,205.4 m" with the leader's snoovatar in a round frame with the dark outline.
- The viewer is the leader: "You lead with 1,205.4 m. Hold on."
- Nobody threw today, but someone won yesterday: "Yesterday: u/name · 1,205 m" (whole metres, to fit a 320 px card) with that player's snoovatar.
- `players: 0`: "No knights thrown yet today. Go first."
- No picture, a picture on another host, or a picture that fails to load: the knight's helmet in the same frame.

The client keeps `avatarUrl` only for `https` URLs on Reddit's image hosts (`redd.it`, `redditmedia.com`, `redditstatic.com`, `reddit.com` and their subdomains), or a same-origin path for the local stub. It uses a plain `<img>`, so the picture needs no CORS header. The image request sends no referrer.

The next badges, in order: your best (when played), "312 knights thrown" (players today), "Not played yet", the streak, and the builder counter.

## Fallbacks
- No answer, an error, or a timeout: "5 throws a day" and "Not played yet".
- Phone cards show three badges: the challenge row, then two. Compact cards (height under 400 px and width under 560 px) show two. Wide cards show four.

## Not verified
- That the post's web view lets `<img>` load from `i.redd.it` or `preview.redd.it`. The Devvit Web overview says client requests other than the web view domain are blocked by CSP; the Devvit client context does hand the web view a `preview.redd.it` snoovatar URL, which suggests images are allowed. If they are blocked, the helmet shows and nothing else breaks.
- The head crop of a full-body snoovatar (`.face-body` in `splash.css`).
- The real inline size inside Reddit. The `devvit.json` schema says inline heights are `short`, `regular`, `tall`, or 72 to 512 px, with `tall` as the default. The widths come from the brief. `devvit.json` has no `height` today, so the post is probably `tall` (512 px).
- How the Reddit apps paint around the web view in dark mode. The schema has `styles.backgroundColor` and a dark variant in the post proto; setting both to the sky colour may help.
- The game entry name `game` in `requestExpandedMode(event, 'game')` is from `devvit.json`; the call was only tested against the local stub.
