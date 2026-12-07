# Reddit wiring

How the game page talks to its server when it runs as a Devvit Web post, and what it does without one. The server and its endpoints are in `docs/server.md`. The player objects are in `docs/placements.md`.

## Files
- `src/client/api/choose.ts`: the one place that picks the API.
- `src/client/api/guest.ts`: the API for a logged-out player inside Reddit.
- `src/client/api/session.ts`: the session for the scene: start, submit, flags, Comment, Share, Journeys. Pure TypeScript.
- `src/client/api/platform.ts`: the session with the real Devvit client (context, login prompt, navigation, Journeys).
- `src/client/scene/net.ts`: the scene's side: the start state, the server's numbers as the truth, the flags, the quiet notes.
- `src/client/scene/tags.ts`: the name tags on other players' flags (with the player's snoovatar) and on placed objects.
- `src/client/avatar.ts`: the round pixel face: the snoovatar scaled to a 10 px disc in a dark ring, or the knight's helmet.
- `src/client/api/session.test.ts`: the tests, with the local fake and a fake fetch.

## Which API
The game reads `context` from `@devvit/web/client`. That value is `globalThis.devvit?.context`, which the Reddit web view sets. `context.postId` is always set in a post, and `context.userId` is set when the player is logged in.

| Where | API | Scores stored |
| --- | --- | --- |
| Reddit, logged in | the HTTP client (`/api/...` goes to the app server) | on the server |
| Reddit, logged out | the guest API: day, field, leaderboard, and replay from the server; throws in the local fake | on the device only |
| `npm run dev:local`, tests | the local fake, with three sample objects (`SAMPLE_PLACEMENTS`) | on the device only |

`vite.local.config.ts` aliases `@devvit/web/client` to `src/client/splash/devvit-stub.ts`. That context has no `postId`, so local dev always uses the local fake. The stub records `showLoginPrompt` and `navigateTo` in `window.__devvitCalls`.

## What the scene calls, and when
1. Page load (`game.ts`): the session starts `init` at once, before Phaser boots, so that the call runs while the art loads.
2. Scene create: the scene waits for the start state. The canvas stays hidden, so the page's first-paint sky and the pixel loader show. No default numbers show and then change.
3. Start state (`sceneStart`):
   - The day is `init.day`, the post's day. The scene never reads the device clock for the day.
   - The field is `fieldForDay(init.day, init.placements)`.
   - The scored throws are the server's, in order, then the throws that only this device has (see "Pending throws"). The scene replays them for the distances, the craters, the missions, the ghost, and the flags.
   - Best, streak, rank, players, missions, yesterday's best, personal best, the comment and share flags, and the builder counter come from `init`.
   - Local storage is a cache only: practice distances, the crown, yesterday's flag, and the record across days when the server has no larger one.
4. After the scene is built: the pending throws go to `submitThrow` in order, then `leaderboard()` loads the flags.
5. First interactive frame: `telemetry.appReady()` (inside Reddit only).
6. First tap of the session: `telemetry.startJourney()`, only for a logged-in player with no scored throw today. No action fields are sent.
7. Each scored throw, when the knight stops: `submitThrow(record)`. The ticket shows the local result at once. The answer then sets:
   - the throw's distance (the server's; a difference from the local replay is logged in dev),
   - rank, players, streak, best, missions, the crown,
   - the journey ID (`telemetry.setJourneyId`),
   - a new `leaderboard()` call for the flags.
8. Practice throws (after three) never go to the server.
9. Result card, on an explicit tap only. Each action is its own button; none is merged with play (Devvit user action rules):
   - Post my throw (the main, gold button): `comment()` posts the distance as a comment in the player's name, as a reply to the app's pinned comment. After success the button shows "Posted!".
   - Share (secondary): `share()` makes a replay post of the best throw. After success the button shows "Shared!" and a "View post" link opens the post.
   - Practice (secondary): a practice throw.
   - Join r/<subreddit> (secondary, between Share and Practice, "Join" over the subreddit name): `subscribe()`. Hidden when `init.subscribed` is true. After success it shows "Joined!".
   - Set my flair (a link): `setFlair()`. It reads "Update my flair" when `init.flairSet` is true. After success it shows "Flair set!".
   - "already done today" disables the button with "Done today". `init.commented` and `init.shared` disable the buttons at start.
   - Logged out: each of these taps calls `showLoginPrompt()` instead of the request. A login reloads the page.
   - "Copy result" copies the result line with zone squares. It is a small link next to "Set my flair".
   - Under the builder line: "u/name's bomb is on today's field" (or "... and N more are ...") from `init.placements`, without the player's own object and hidden tags (`SceneStart.shapedBy`, for the start screen too).
10. Replay post (`init.postKind === 'replay'`): the session calls `replay()`. The scene plays the shared throw with the demo runner on `fieldForDay(replay.day, replay.placements)`. Then a card offers "Throw today's" (opens `replay.today.url`; without it, the game page without the replay) and "Watch again".

## Fallbacks
- `init` fails or takes more than 1.5 s: the game starts on the local fake. Inside Reddit the fake has no sample objects and uses the post's day from `context.postData.day`. The session then retries `init` quietly after 2, 5, 12, and 30 s.
- A late `init` with the same day and the same objects: the session goes online, sends the throws played meanwhile, and loads the flags. A late `init` with another field: the session stays local and logs it in dev. The throws go with the next page load.
- `busy`: the same record again after 500 ms, up to four times.
- No answer, a timeout, or a 5xx: the same record again after 2, 5, and 12 s. After that a quiet note says "No connection · saved on this device". The record stays in the device cache and goes with the next start. The server answers a repeated record with the stored result.
- A refusal (`no_throws_left`, `wrong_day`, `day_closed`, `replay_post`, `invalid_throw`, `logged_out`): the local result stays on screen and a small note shows at the top for 3 s.
- `leaderboard()` fails: no flags. Comment or Share fails: the button shows a short reason, then becomes active again.

## Pending throws
At start the session compares the server's throws with the device's records for the day: the scene cache (`moe:day:<day>`) and the logged-out store (`moe:local:v1`). A device record that the server does not have becomes pending, up to three throws in total. This covers a lost answer and a login after logged-out play (the throws of the day go to the server, which verifies each one).

## Server changes in this branch
- `POST /api/telemetry/journey/app-ready` and `POST /api/telemetry/journey/start` (Hono, in `src/server/routes/api.ts`). The first scored throw continues a journey that the client started.
- `GET /api/replay` has an optional `today: { postId, url }` with today's daily post.
- `TelemetryPort.appReady()`.

## Local preview
- `npm run dev:local -- --port 5183`, then `http://localhost:5183/game.html`.
- Watch mode: `http://localhost:5183/game.html?replay=slam` (any name in `src/client/demos.json`).
- The local fake shows the sample objects with name tags (`u/sample_ann` and others). It has no other players, so no other flags show.
- `?flags=sample` (dev only): two other players' flags near the catapult, one with a stand-in snoovatar (`/snoo.png`) and one with the helmet.

## Only verifiable inside Reddit
Each call below was tested only against the local fake, a fake fetch, or the server's route tests:
- `context` from `@devvit/web/client` is set before `game.js` runs, with `postId`, `userId`, and `postData`.
- `fetch('/api/init')` from the game entry point reaches the app server, in the expanded web view.
- `GET /api/init`: the time on a warm server (target under 300 ms).
- `POST /api/throw`: the answer, the journey ID, and the flair at a streak milestone.
- `GET /api/leaderboard`: flags for other players.
- `POST /api/comment`: the comment in the player's name (`runAs: 'USER'`).
- `POST /api/share`: the replay post in the player's name, and its URL.
- `GET /api/replay` on a replay post, with `today`.
- `showLoginPrompt()` on the result card, and the page reload after a login.
- `navigateTo(url)` for "View post" and "Throw today's".
- `telemetry.appReady()` and `telemetry.startJourney()` through `/api/telemetry/journey/*`; the receipt in the logs.
- The size and the look of the name tags on a real phone.
- The snoovatar on a flag's tag: the game draws it into a canvas, so the image host must send a CORS header. Without one the helmet shows.
- `POST /api/subscribe` and `POST /api/flair` from the result card.

## First playtest on a phone
Use a phone with the Reddit app, and a second browser that is logged out.

Logged in:
1. Open today's post. The game opens on the aim screen with no number that jumps after the start.
2. Throw once. The ticket shows the distance, then a rank (#1 for the first player).
3. Throw twice more. The result card shows the rank, the streak, and the missions.
4. Reload the post. The result card opens at once with the same three throws, the same craters, and the same best.
5. Tap Comment. "Posted!" shows. The comment is on the post in your name. Tap Comment again after a reload: the button shows "Posted".
6. Tap Share. "Shared!" and "View post" show. "View post" opens the new post.
7. On the new replay post: the shared throw plays by itself. Then the card shows "Throw today's" and "Watch again". "Throw today's" opens today's post.
8. With a second account: throw on the same post. The first account's best shows as a flag with `u/<name>` on a small tag.
9. Check the playtest logs for `journeys:` lines (a denied receipt means the calls work).

Logged out:
1. Open the post. The game plays fully, on the same field as the logged-in player.
2. Throw three times. The result card has no rank. Nothing is in Redis for this player.
3. Tap Comment or Share. The Reddit login prompt opens.
4. Log in. After the reload, the three throws from the logged-out play are on the server (rank on the card).

Mid-day and next day:
1. Turn on flight mode after the first throw and throw again. A quiet note says the throw is saved on the device. Turn flight mode off and reload: the throw is on the server.
2. The next day, open the new post. The field is new, three throws are open, yesterday's best shows as a faded flag, and the streak is 2.
3. Open yesterday's post. It shows yesterday's field and your results. Throws left on that post still count for that day; the server closes a post after 30 days.
