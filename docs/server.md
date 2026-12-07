# Server

The Devvit Web server of the daily game: Hono endpoints, Redis, the scheduler, Reddit calls, and Journeys telemetry. The server replays each throw record with the shared simulation. It never accepts a distance from the client.

## Files
- `src/shared/api.ts`: the contract. Request and response types, error codes, strict record parsing, the compact record encoding for post data, and `checkThrow` (the throw check that the server and the local fake share).
- `src/shared/missions.ts`: the mission list, the daily pick, the evaluation, the facts of one throw (`summarizeThrow`), and the PERFECT judge.
- `src/shared/days.ts`: UTC day helpers and the pure streak counter.
- `src/server/app.ts`: the Hono app. `src/server/index.ts` starts it with the real platform.
- `src/server/core/game.ts`: one function per endpoint.
- `src/server/core/leaderboard.ts`, `streak.ts`, `posts.ts`, `users.ts`, `keys.ts`: the parts.
- `src/server/core/community.ts`: snoovatars, Join, score flair, the pinned how-to comment, and the daily recap.
- `src/server/core/ports.ts`: the interfaces to Redis, Reddit, telemetry, and the request context.
- `src/server/core/platform.ts`: the real Devvit calls. Each Reddit call is one small function.
- `src/server/test/`: the in-memory Redis fake, the test harness, and the route tests.
- `src/client/api/client.ts`: the typed HTTP client. `src/client/api/local.ts`: the localStorage fake with the same interface.

## Endpoints

All answers are JSON. An error is `{ error: { code, message } }` with an HTTP status. The codes are `ApiErrorCode` in `src/shared/api.ts`.

| Endpoint | Who | Answer | Main errors |
| --- | --- | --- | --- |
| `GET /api/init` | anyone | `InitResponse`: day, day number, date label, user, today's scored throws with results, throws left, best, streak, rank, players, top 10, missions, yesterday's best, personal best, comment and share flags, server time | none |
| `POST /api/throw` `{ record }` | logged in | `ThrowResponse`: result (distance, zone, stars, best combo, slams, rockets, golden, perfect), throws left, best, rank, players, top 10, streak, missions, `isNewBest`, `journeyId`, `wardrobe` and `unlocked` (the cosmetics after the throw) | 401 `logged_out`, 400 `wrong_day` / `replay_post` / `day_closed` / `invalid_throw`, 409 `no_throws_left` / `busy`, 422 `invalid_throw` |
| `GET /api/leaderboard?day=` | anyone | top 50 with each best record, the caller's own row and rank | 400 bad or future day |
| `GET /api/splash` | anyone | `SplashData`, exactly as in `docs/splash/README.md` | none |
| `POST /api/comment` | logged in | `{ commentId, text }` | 401, 409 `not_played` / `already_done`, 502 `platform` |
| `POST /api/share` `{ throwIndex? }` | logged in | `{ postId, url }` | 401, 400, 409 `not_played` / `already_done`, 413 `too_large`, 502 `platform` |
| `GET /api/replay` | anyone, on a replay post | `{ day, record, name, distance }` | 404 `not_found` |
| `POST /api/subscribe` | logged in | `{ subscribed: true }` | 401, 502 `platform` |
| `POST /api/flair` | logged in | `{ text }`: the flair the server set | 401, 400 `no_post`, 409 `not_played`, 502 `platform` |
| `POST /api/practice` `{ record }` | logged in | `{ wardrobe, unlocked }`: the server replays the practice throw after the day's scored throws and counts it for stars and totals (never the score); a record sent again counts once | 401, 400 `wrong_day` / `invalid_throw`, 422 |
| `POST /api/wardrobe/buy` `{ id }` | logged in | `{ wardrobe }` after buying the item for stars | 401, 400, 409 cannot buy |
| `POST /api/wardrobe/equip` `{ loadout }` | logged in | `{ wardrobe }`: slots with items not owned keep what is worn | 401, 400 |
| `POST /api/thanks` `{ day, placementId }` | logged in | `{ thanked, thanks }`: a fixed "Thanks!" to the owner of a placed object of that day; `thanked` false for a repeat; `thanks` the object's count now. Details in `docs/placements.md`. | 401, 400 (bad body, future day, own object), 404 (no object, or its owner deleted their data), 409 `not_played` |
| `POST /api/wardrobe/chest` | logged in | `{ wardrobe, item, stars }`: today's crown chest, once, after all three missions (`item` null and `stars` 150 when all chest items are owned) | 401, 409 no crown / already opened |

Rules:
- The day comes from the post: `postData.day`. A post without post data uses the server's UTC day. The server never reads a client clock.
- A throw must be for the post's day. Throws on posts older than 30 days are closed (`day_closed`).
- A per-user lock (an `incrBy` counter with a 10 s expiry) and a `WATCH`/`MULTI` transaction on the player's day hash make sure that two fast submissions cannot both become throw 3. Each guard alone passes the concurrency test.
- The same record sent again gets the stored result with `isNewBest: false`. A client can retry a throw after a lost answer.
- Ranks are competition ranks: equal distances share a rank (1, 1, 3). The board score is the distance in decimetres, an integer.
- Names are Reddit usernames. The splash shows `u/<name>`.
- The comment text is built by the server from stored data. The client sends no text; the server ignores any body.
- The share post data holds the record in a compact string (`encodeRecord`). A record with 60 inputs gives post data under 1 KB. The server refuses post data over 2048 bytes.

Internal endpoints (`devvit.json`):

| Endpoint | Source | What it does |
| --- | --- | --- |
| `/internal/scheduler/daily-post` | cron `5 0 * * *` | Creates today's post and pins the app's how-to comment. Safe to run twice. |
| `/internal/scheduler/daily-recap` | cron `50 23 * * *` | Posts the app's recap comment on today's post. Once per day; skipped when nobody played. |
| `/internal/triggers/on-app-install` | `onAppInstall` | Creates today's post. |
| `/internal/menu/post-create` | moderator menu, subreddit | Opens today's post; creates it if it is missing. |
| `/internal/menu/delete-user` | moderator menu, subreddit | Shows a form for a username. |
| `/internal/forms/delete-user` | form `deleteUserForm` | Deletes that player's data. |
| `/internal/menu/delete-me` | any user, on the app's posts | Deletes the caller's own data. |

## What the game scene must call, and when

The scene is wired; `docs/reddit-wiring.md` describes what it calls and when. The list below is the original contract:

1. Choose the API once at start: `createApiClient()` when `context.userId` is set; `createLocalApi({ day: context.postData?.day })` for a logged-out player and for the local dev build (`npm run dev:local` has no server).
2. At start: `api.init()`. Use `day` for the field, `throws` to rebuild the craters (replay the records in order), `throwsLeft` (0 means practice only), `best` for the best-flag, `top` for the landing markers, `missions` for the mission list, and `streak`. If `postKind` is `'replay'`, call `api.replay()` and play that record instead.
3. After each scored throw lands: `api.submitThrow(record)`. Show the local result at once; then show the server's `result`, `rank`, `missions`, and `isNewBest`. Practice throws (after three) are not sent.
   - `ApiError` with `code: 'busy'`: send the same record again after about 500 ms.
   - `kind: 'network'` or `'timeout'`: keep the record and send it again later. The server answers a repeat with the stored result.
   - `code: 'no_throws_left'`: switch to practice.
   - When the answer has `journeyId`, pass it to `telemetry.setJourneyId()` from `@devvit/analytics/client/reddit` if the client sends its own Journeys events.
4. For the markers of other players and "watch this throw": `api.leaderboard()` after `init`. Each row has `record`; replay it with the shared simulation. Refresh it after the player's own throws if the markers must update.
5. On the result card, for a logged-in player only:
   - Comment button: `api.comment()`. Hide it when `init.commented` is true or after success.
   - Share button: `api.share(throwIndex)`. Hide it when `init.shared` is true or after success. Without an index the server shares the best throw.
6. On the result card, for a logged-out player: call `showLoginPrompt()` from `@devvit/web/client`. The login reloads the page. After the reload, send the local throws of the day (`createLocalApi().throwsOf(day)`) in order with `submitThrow`; the server verifies each one.

## Redis keys

`<uid>` is the Reddit user ID (`t2_...`). Sizes are raw bytes of key plus fields for one typical player. Redis adds overhead per key and per field, so count about twice the raw size.

| Key | Type | Contents | Raw size | Expiry |
| --- | --- | --- | --- | --- |
| `app` | hash | `firstDay` (day 1 for `dayNumber`) | 25 B | none |
| `post:<day>` | string | the day's post ID | 25 B | 30 days |
| `post:<day>:claim` | string | creation claim counter | 20 B | 1 hour |
| `day:<day>:lb` | sorted set | member `<uid>`, score distance × 10 | 30 B per player | 30 days after the last write |
| `day:<day>:best` | hash | `<uid>` → `{ n, d, f, r }`: name, distance, flier, encoded record | 100 to 300 B per player | 30 days after the last write |
| `day:<day>:sum` | hash | `topName`, `topDist`, `players` (splash cache) | 60 B per day | 30 days |
| `u:<uid>:d:<day>` | hash | `t` (throws: encoded records and results), `best`, `crown`, `cm` (comment ID), `sh` (share post ID), `j` (journey ID) | 500 to 1600 B | 30 days |
| `u:<uid>:p` | hash | `name`, `pb` (personal best), `stars` (total), `flair` (highest milestone given) | 50 B | 800 days |
| `u:<uid>:w` | hash | `v`: the cosmetics state as JSON (progress totals, wallet stars, bought and chest items, chest days, loadout, last scored day); `pr`: the last 20 practice records counted | 1 KB | 800 days |
| `u:<uid>:s:<year>` | bitfield | one bit per day of the year | 15 to 60 B | 800 days |
| `u:<uid>:idx` | hash | `d:<day>` and `y:<year>` fields: the index for deletion | 15 B per day | 800 days; day fields pruned after 75 days |
| `u:<uid>:lock` | string | throw lock counter | 20 B | 10 s |
| `u:<uid>:th` | hash | `<day>\|<objectId>` → `1`: the placed objects this player thanked (one thanks each) | 20 B per thanks | 800 days; fields older than 40 days are pruned on each thanks |
| `day:<day>:pc` | hash | `<objectId>` → launches; `t:<objectId>` → thanks | 20 B per object | 30 days after the last write |
| `av` | hash | lower-case username → `{ u, t }`: snoovatar URL (or `''`) and fetch time | 120 B per named player | 2 days after the last write; each entry is fetched again after 24 h |
| `day:<day>:st` | hash | `throws`, `combo`, `cu` (user ID of the longest combo), `zone`: the recap facts | 60 B per day | 40 days |
| `day:<day>:app` | hash | `pin` (pinned how-to comment ID), `recap` (recap comment ID); `pending` while a call runs | 40 B per day | 40 days |

`u:<uid>:p` has two new fields: `sub` (`1` after the player joined from the game) and `fs` (`1` after the player set their score flair).

Storage estimate: one player-day is about 750 B raw with a few inputs per throw and about 1.6 KB raw with 60 inputs per throw. With Redis overhead, count 1.5 KB to 3 KB per player-day. Per-day keys expire after 40 days. At 3 KB, 200 daily players use 200 × 40 × 3 KB = 24 MB. The 100 MB limit of an unpublished app holds about 800 daily players at the worst case and about 1600 at the typical case. Published apps have 5 GB.

## Data rules
- Nothing is written for a logged-out player. The tests check that the fake Redis stays empty.
- Every key with player data has the user ID in it. The index `u:<uid>:idx` lists the days, so `deleteUser(userId)` in `src/server/core/users.ts` also removes the player's members from the shared day keys and rebuilds the splash cache.
- Thanks: `deleteUser` deletes `u:<uid>:th` (the thanks the player gave). For the player's own placed objects it deletes `<id>` and `t:<id>` in `day:<day>:pc` (the launches and thanks they got). Counts the player gave to other players' objects stay: they hold no user ID.
- Devvit has no trigger for account deletion (the trigger list in the `devvit.json` schema has none). Deletion runs from the moderator form ("Delete a player's game data") and from the player's own menu item ("Delete my game data").
- Per-day keys expire after 40 days. The Devvit rules recommend deletion of stored user data within 30 days; the 40 days come from the brief. Change `DAY_TTL_S` in `src/server/core/keys.ts` to 30 days if the review asks.

## Scheduler
- `devvit.json` declares the task `daily-post` with cron `5 0 * * *` and the endpoint `/internal/scheduler/daily-post`.
- The endpoint calls `ensureDailyPost` (`src/server/core/posts.ts`). The key `post:<day>` holds the post ID. The counter `post:<day>:claim` makes sure that only one caller creates the post; a failed call gives the claim back.
- The first daily post stores its day as `app.firstDay`. The day number counts from it. Before that the server uses `FIRST_DAY` (`2026-11-13`, the same as the splash).
- The title is `Margin of Error · Day <n> · <Sat 14 Nov>`. The post data is `{ kind: 'daily', day }`.

## Permissions in `devvit.json`
- `redis: true`: storage.
- `reddit: { enable: true, scope: "user" }`: daily posts, the comment and the replay post in the player's name, flair, and the username lookup for the delete form. The schema says that `scope: "user"` is the setting for posts and comments as the user.
- `journeys: true`: Journeys telemetry. Reddit must also allowlist the app.

## Journeys
- The server sends all events with `telemetry` from `@devvit/analytics/server/reddit` (added to `package.json`, version 0.15.3).
- The first scored throw of the day starts the journey. Each scored throw sends `Journey.Progress` with progress 1/3, 2/3, 1 and action `scored_throw`. The third throw sends `Journey.End` with `complete: true`, `game.win: true`, and `game.score` = the best distance in decimetres (the proto field is an integer).
- `GET /api/init` does not start a journey.
- A denied receipt (`JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED`, `..._PLAYTEST`) is logged once at info level. Telemetry never fails a throw.
- `createTelemetryRouter()` is not mounted (it is an Express router, not a Hono one). Two Hono routes take its place for the calls the client makes:
  - `POST /api/telemetry/journey/app-ready`: `App.Ready` from the client's first interactive frame.
  - `POST /api/telemetry/journey/start`: the client's first tap of the day. A logged-in player's journey ID goes into the day hash (`j`), so the first scored throw continues that journey instead of a new one. A logged-out player gets `journeyId: ''` and nothing is written.
  - The other client calls (`progress`, `interaction`, `end`) are not routed: the server sends progress and the end itself.

## Flair
- A streak of 3, 7, 14, or 30 days sets the user flair `🔥 <n>-day streak` once per milestone. A flair failure is logged and never fails the throw; the next throw tries again.

## Community
- Snoovatars: `avatarsFor` reads the `av` cache with one `hGet` per name and looks up at most 12 missing or old names per request (`reddit.getSnoovatarUrl`). It keeps only `https` URLs on Reddit's image hosts (`isRedditImageUrl` in `src/shared/api.ts`). A failed lookup leaves the name without `avatarUrl`; the request never fails. `init.top`, the leaderboard rows and `me`, and `splash.top` carry `avatarUrl` when known.
- Join: `POST /api/subscribe` calls `reddit.subscribeToCurrentSubreddit()` and sets `sub` in the profile. Reddit has no API to ask whether a user is subscribed (Devvit "User Actions" docs), so `init.subscribed` means "joined from the game" and only hides the button. Nothing else subscribes a player.
- Score flair: `POST /api/flair` sets the user flair to `Threw a knight 1,205.4 m · 6-day streak` (personal best on any day, streak when 2 or more). The client sends no text. After the opt-in, a streak milestone keeps the distance in the flair instead of the plain milestone text.
- Pinned how-to: when the day's post exists (scheduler, install trigger, moderator menu), the app comments the two how-to lines plus "Post your throw below" and pins it (`distinguish(true)`). A failure gives the claim back. Score comments then reply to it, as the Devvit rules ask ("For generic score comments, reply to a sticky comment").
- Recap: at 23:50 UTC the app comments on the day's post: the top three with distances, the throw and player counts, the longest combo and who threw it, the furthest zone, and one deadpan line picked from the day. The throw counter starts with this feature, so the text never shows fewer throws than players. A Reddit failure gives the claim back and the task answers 500.
- Account deletion also removes the player's `av` entry and their user ID from `day:<day>:st`.

## Streaks
- One bitfield per user per year (`u:<uid>:s:<year>`), one bit per day, 0 is 1 January. The day is the post's day.
- The first scored throw of a day sets the bit. A throw counts for the streak when the post's day is today (server UTC), or yesterday during the first hour of the new day. Throws on older posts do not change the streak.
- The count starts today if today is played, else yesterday, and walks back across years.

## Missions
- Three per day from the seed (`dailyMissions(day)`): one easy, one medium, one hard, three different kinds.
- Kinds: reach a zone (3, 4, 5), a combo of N (3, 5, 7), slam N bombs over the day (1, 3, 5), collect N stars over the day (8, 15, 25), ride a rocket, hit the golden bomb (hard only), a PERFECT launch (easy and medium only).
- Only scored throws count. All three done sets `crown` in the player's day hash and `missions.crown` in the answers.
- PERFECT uses a copy of two client aim numbers (`PERFECT_AIM`). A client test checks that they match `AIM` and that the band equals the client's `perfectAngleBand`.
- The targets come from a passive-throw sample (median 2 stars and combo 1 per throw). Tune them after playtests.

## Not verified against real Reddit
- `submitUserComment` in `src/server/core/platform.ts`: `reddit.submitComment({ runAs: 'USER' })`. The types and the docs show the option. Whether Reddit needs extra review for it is not known.
- `submitReplayPost` in `src/server/core/platform.ts`: `reddit.submitCustomPost({ runAs: 'USER', userGeneratedContent })`. From the type docs only.
- `setUserFlair` in `src/server/core/platform.ts`: the app account probably needs moderator rights with the flair permission. This covers the milestone flair and `POST /api/flair`.
- `submitAppComment` in `src/server/core/platform.ts`: `reddit.submitComment({ runAs: 'APP' })` and `Comment.distinguish(true)` for the pin. From the types only; the pin needs the app account to be a moderator.
- `submitUserComment` with `replyTo`: the score comment as a reply to the pinned comment. From the types only.
- `snoovatarUrl`: `reddit.getSnoovatarUrl(username)`, from the types and the docs FAQ. The URL host it returns is not confirmed; any host other than Reddit's image hosts is dropped.
- `subscribeUser`: `reddit.subscribeToCurrentSubreddit()` with `permissions.reddit.asUser: ["SUBSCRIBE_TO_SUBREDDIT"]` in `devvit.json`. The docs say it runs as the app account until Reddit approves the app. The config schema calls `asUser` "not currently in use"; the User Actions docs ask for it, so both `scope` and `asUser` are set.
- The recap cron `50 23 * * *` assumes UTC, like the daily post. In another time zone the recap goes to the post of the server's UTC day at that time.
- Username mentions: the recap writes `u/<name>` for the top three and the combo holder. Reddit may notify those players.
- The form submit body in `src/server/routes/menu.ts` (`createForms`): the handler accepts `{ username }` and `{ values: { username } }`.
- The cron time zone. The docs do not name one; the task assumes UTC. If it runs in another zone, the post still gets the correct UTC day, only later.
- `zRange(key, 0, n - 1, { by: 'rank', reverse: true })` in `src/server/core/leaderboard.ts` (`topRows`): from the types; the fake implements Redis `ZRANGE ... REV`.
- `zRange(key, score + 1, 1e9, { by: 'score', limit })` in `rankOfScore`: inclusive numeric bounds, as in Redis.
- `exec()` returns `null` when a watched key changed (from the Redis docs example).
- The post URL format in `postUrl` (`src/server/routes/menu.ts`).
- Journeys from the server (`devvitTelemetry` in `src/server/core/platform.ts`): from the package types and the docs; not run against Reddit.

## Go live on a test subreddit (the owner does these steps)
1. `source ~/.nvm/nvm.sh && nvm use && npm ci`.
2. `npm run login`. A browser window opens; log in with the Reddit account that will own the app.
3. Choose the app name: `name` in `devvit.json` (now `margin-of-error`). It is the app account name and must be unique on Reddit: 3 to 20 characters, lower case letters, digits, and hyphens, starting with a letter. If the name is taken, change it.
4. Create a small public subreddit on reddit.com for the game (fewer than 200 members, for example r/MarginOfErrorGame). You are its moderator.
5. Put its name in `devvit.json` as `"dev": { "subreddit": "<name without r/>" }`, or set `DEVVIT_SUBREDDIT`.
6. `npm run dev`. It runs `devvit playtest`: it builds, uploads a playtest version, and installs it on the subreddit. The install trigger creates today's post.
7. On the subreddit, open the moderator menu and check "Create today's Margin of Error post". Play a throw while logged in, and check the leaderboard, the comment button, and the share button.
8. Check the logs in the playtest output for `journeys: JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED`. That receipt means that the calls work and the app needs the allowlist.
9. Request the Journeys allowlist from the Devvit team with the app name. The docs say to "reach out to the Devvit team" and do not name a channel; use r/Devvit or the Reddit developer Discord.
10. Do not publish the app. Upload and playtest only.

## Tests
`npm test` runs the route tests (`src/server/test/server.test.ts`) against the real Hono handlers with the in-memory Redis fake, plus unit tests for the contract, the days, the missions, the client, and the local fake. The fake follows the Devvit limits: no lists, no sets, no `hMGet`, and `zRange` by score refuses more than 1000 items.
