# Players shape tomorrow

After a scored throw, a player places one object on tomorrow's field. When tomorrow begins, the server freezes the day: it picks a fair, capped selection of the placed objects. The frozen list is part of that day's field forever. Each placed object shows its owner's name on a small tag and counts the knights that it launches.

This document covers the shared rules, the server, and the client API. The scene now builds the field with `fieldForDay`, shows the name tags, and shows the builder counter on the result card (`docs/reddit-wiring.md`). The placement screen is built (`src/client/scene/place.ts`, rules in `src/client/placeRules.ts`): the result card offers it after the three scored throws. The report control on the tags and the builders' leaderboard are not built yet.

## Files
- `src/shared/placements.ts`: the rules. Pure code with no clock and no storage. The server, the local fake, and the scene use it.
- `src/server/core/placements.ts`: storage, freezing, counters, reports, the moderator list, and deletion.
- `src/client/api/client.ts` and `src/client/api/local.ts`: the same five calls on the HTTP client and on the local fake.
- Tests: `src/shared/placements.test.ts`, `src/server/test/placements.test.ts`, and the last two `describe` blocks of `src/client/api/api.test.ts`.

## The rules

### What a player can place
- The catalogue is `PLACEMENT_CATALOGUE`. Each entry has an `id` (the stored name), a `sim` kind, and a `hang` height range (null for a ground object).
- Today the catalogue has `bomb` (the black bomb, sim kind `pot`) and `spring` (the blue spring bomb).
- A kind is on offer only when the simulation accepts it. `kindEnabled` asks the sim's own `validatePlacement`. In this branch the sim accepts only `pot`, so only `bomb` is on offer. The spring turns on by itself when the sim adds it to `PLACEABLE` in `field.ts`.
- Hanging kinds stay off. The sim puts every placed object on the ground: `PlacedObject` has no height. The `hang` range and the `y` checks are ready for the day that the sim takes a height.
- Gems and slick patches are not objects in this sim, so they are not in the catalogue.
- To add a kind, add one entry at the end of the catalogue. Never remove or rename an entry, because frozen fields refer to the ids forever.

### Where
- Only on tomorrow's field, between 120 m (`minX`) and 2750 m (`maxX`).
- At least 12 m (`minGap`) from every generated object. A blast reaches 7 m, so two bombs cannot chain.
- Never inside a reserved span. `reservedSpans(field)` returns none today; it is the hook for the zone landmarks.
- Positions are whole metres. A position with a fraction is refused, so the payload stays small and the field stays exact.
- `blockedSpans(field)` gives every blocked range as an open interval (`from < x < to`), with a reason: `start`, `end`, `object`, or `reserved`. The client shades these ranges on the strip.
- `nearestPermittedX` snaps a position to the nearest permitted whole metre.

### When
- A player can place only after one or more scored throws today (server UTC day).
- The placement is always for tomorrow. One placement per player per day. A new placement replaces the old one, and the same placement sent again gives the same answer.
- The player can change or remove the placement until the day ends at 00:00 UTC.
- After the freeze, a frozen object cannot move or go away. Its owner can remove their name from it: `DELETE /api/placement?day=<day>`. The object then shows "a builder".

### Selection (the freeze)
`selectPlacements(day, candidates, baseField)`:
1. Keep one candidate per owner. Sort the candidates by user ID, so that the order of submission has no effect.
2. Give each candidate a weight: 1, plus 0.05 for each streak day after the first, with a maximum of 1.5 (reached at an 11-day streak). The streak is read when the player places.
3. Draw one random number per candidate from the day's seed (`dailyRng(day, 'placements/select')`). The key is `-ln(u) / weight`. Take the candidates in key order. This is weighted sampling without replacement (Efraimidis and Spirakis).
4. Skip a candidate when it is no longer valid, when its 100 m section has 2 objects already (`FIELD.placedPerSection`, the field's own cap), when 40 objects are taken (`total`), or when it is less than 12 m from an object already taken.
5. The taken objects get ids `p1`, `p2`, and so on, in the order taken.

The result is fair and the same for every run with the same day and the same candidates. `Math.log` can differ in the last bit between JavaScript engines. This has no effect because the server freezes once and stores the result. Every player then reads the stored list.

### The field of a day
- `fieldForDay(day, frozen)` is the field. The server scores throws on it and the client must play on it. It calls the sim's `generateField(day, placed)` with each object's `owner` set to its id (`p1`), not to a name.
- Names do not go into the field. A hidden name tag or an anonymised owner never changes a replay.
- Placed objects also change the star lines and the gems after them, because the generator walks all objects in order. This is the sim's existing behaviour and is the same for everyone.

### Counting launches
- The events `blast`, `bounce`, `lift`, `spring`, `rocketStart`, and `jackpot` mean that an object launched the knight. `launchedPlacements(field, events)` gives the placed object ids in one throw, each one once.
- The server counts only new scored throws: not practice, and not a retry of a stored record.
- The server never counts the owner's own throws (`countableLaunches`).
- Each count adds 1 to the object's counter for that day and 1 to the owner's all-time total.

### Thanks
- After a throw, the end card shows one row when another player's named bomb launched the knight: the owner's snoovatar (or the helmet), "u/name's bomb launched you!", and one button "Thanks!". On a tap it becomes "Thanked ✓". No text, a fixed reaction.
- Several bombs: the row shows the one with the biggest kick, plus "+N more". The sim events have no kick strength, so the kick is the forward travel from the launch to the next launch, ground hit, or stop (`src/client/thanks.ts`).
- The player's own bomb and bombs with a hidden name ("a builder") get no row.
- The day's last scored throw has no end card: its row takes the place of the "built today's field" line on the result card.
- `POST /api/thanks { day, placementId }`: one thanks per player per object (`thanked: false` for a repeat). The player must have scored a throw that day. A logged-out player gets the login prompt. A player cannot thank their own object, or an object whose owner deleted their data.
- The server does not check that the object launched the player: thanking without a launch gives one count, and only once per object.
- The owner sees the count on the counter line: "Your bomb launched 12 knights yesterday · 3 thanks" (start screen, result card). `BuilderStats.today` and `.yesterday` carry `thanks`; the splash data carries `yesterdayThanks` and `todayThanks`.
- `GET /api/init` adds `avatarUrl` to each named placement (snoovatar cache, Reddit hosts only).

## Endpoints

All need a login except the leaderboard of builders. Errors use the codes of `src/shared/api.ts`. The new code is `invalid_placement`.

| Endpoint | Answer | Main errors |
| --- | --- | --- |
| `GET /api/placement` | `PlacementView`: target day (tomorrow), `open`, `closesAt`, `mine`, the kinds on offer, the rules, the blocked spans, and tomorrow's generated objects (kind, x, y) for the strip | 401 |
| `POST /api/placement` `{ kind, x, y? }` | `PlacementView` | 401, 400 `bad_request` (other keys, wrong types), 409 `not_played`, 422 `invalid_placement`, 400 `day_closed` (the request crossed midnight) |
| `DELETE /api/placement` | `PlacementView` without the placement for tomorrow | 401 |
| `DELETE /api/placement?day=` | Removes the caller's name from their frozen object of that day | 401, 404 |
| `POST /api/placement/report` `{ day, objectId }` | `{ reported }`: false when this player reported the object already | 401, 400 (own object, bad body, future day), 404 |
| `GET /api/builders?day=` | The top 10 objects of the day by launches, with names; competition ranks | 400 |
| `POST /api/thanks` `{ day, placementId }` | `{ thanked, thanks }` | 401, 400 (own object, bad body, future day), 404, 409 `not_played` |

Changes to existing answers (all additive):
- `GET /api/init`: `placements` (the day's frozen list with name tags, never user IDs) and, when logged in, `builder`: `{ today, yesterday, total }`. `today` and `yesterday` are `{ id, launches }` or null.
- `GET /api/splash`: optional `builder: { yesterday, total, today? }`, only when the player has an object today, had one yesterday, or has a total above 0. `today` (launches so far) is present only when the player has an object on today's frozen field. `parseSplash` ignores it, so the old shape stays valid.
- `GET /api/leaderboard` and `GET /api/replay`: `placements` for the day, so that a replay of another player's throw uses the same field.
- `POST /api/throw`: no change in the answer. It now scores on `fieldForDay(day, frozen)` and counts launches.
- `checkThrow` in `src/shared/api.ts` also returns the `SimResult` (`result`), so the server can read the events without a second replay.

## Redis keys

Sizes are raw bytes. Count about twice for Redis overhead.

| Key | Type | Contents | Raw size | Expiry |
| --- | --- | --- | --- | --- |
| `day:<day>:pl` | hash | `<uid>` → `{ k, x, y?, n, s }`: kind, position, name, streak | 60 B per placing player | 40 days |
| `day:<day>:fz` | hash | `v`: the frozen list (JSON, at most 40 objects); `h:<id>`: name tag hidden | 3 KB per day at most | 800 days from the freeze |
| `day:<day>:pc` | hash | `<id>` → launches; `t:<id>` → thanks | 800 B per day at most | 40 days after the last count |
| `u:<uid>:th` | hash | `<day>\|<id>` → `1`: the objects this player thanked | 20 B per thanks | 800 days; fields older than 40 days pruned on each thanks |
| `day:<day>:rp` | hash | `n:<id>` → report count; `u:<id>:<uid>` → one report per reporter | 30 B per report | 40 days |
| `mod:pl` | hash | `<day>\|<id>` → `{ d, i, u, n, r }`: reported objects for moderators | 100 B per reported object | entries older than 30 days are pruned on each report |
| `u:<uid>:p` | hash | new field `pl`: all-time launches by the player's objects | 8 B | as before |
| `u:<uid>:idx` | hash | new fields `p:<day>` (placed for that day) and `r:<day>` (reported on that day) | 12 B per field | as before; these fields are not pruned |

The frozen list lives 800 days, longer than other day keys, because shared-throw posts can ask for a replay of an old day. The worst case is 800 days × 3 KB = 2.4 MB.

`deleteUser` reads the `p:` and `r:` fields of the index. For each one it:
- deletes the player's candidate,
- sets `owner` and `name` to null on the player's frozen objects (the objects stay, so scored throws stay valid; they show "a builder"),
- deletes the counters of those objects (launches and thanks),
- deletes the player's reporter fields,
- sets the user ID and name to null in their moderator entries.

The profile delete removes the all-time total. `deleteUser` also deletes `u:<uid>:th`, the thanks the player gave.

## The freeze procedure
1. `ensureFrozen(deps, day)` reads `day:<day>:fz`. If the list is there, it returns it.
2. It never freezes a future day.
3. With no candidates, it returns an empty list and writes nothing. Nothing is written for a logged-out visit to a day without placements.
4. Otherwise it reads the candidates, drops owners flagged by reports (see below), runs `selectPlacements` against the day's generated field, and writes the list with `hSetNX`. Only the first writer wins; every caller returns the stored list.
5. Callers: the scheduler task `daily-post` (cron `5 0 * * *`, before it creates the post), the first `GET /api/init` of the day, and every scored throw (through `loadField`).
6. Midnight race: a `POST /api/placement` that started before midnight and wrote after it checks the clock and the frozen key again after its write. If the day began, it deletes its own write and answers `day_closed`.

## Moderation limits
- No free text. A player sends only a kind and a position. The only text on an object is the Reddit username at placement time.
- A frozen field never changes, because scored throws depend on it. A report or a moderator cannot remove an object from a frozen day. They can only hide its name tag.
- At 3 distinct reports (`reportThreshold`), the name tag is hidden for everyone ("a builder"). The owner is also left out of new selections for 14 days (`FLAG_DAYS`).
- Every reported object appears in the moderator menu item "Review reported player objects". The form has one select with these actions:
  - "Hide name" on a reported object (any day).
  - "Dismiss reports": deletes the entry and shows the name again. The owner can then enter selections again.
  - "Remove placement" for a reported owner's placement for tomorrow (not frozen yet). On a frozen day the action is refused with a toast.
- A player can report each object once. A player cannot report their own object.

## What the game scene must build
1. Build the field with `fieldForDay(init.day, init.placements)` instead of `generateField(day)`. Do the same for leaderboard and replay records with the `placements` of those answers. Without this, the client and the server disagree on any day with player objects.
2. The placement screen after the result card, for a logged-in player when `api.placement()` gives `open: true`:
   - a zoomed-out strip of tomorrow's field from `objects`, with `blocked` spans shaded,
   - drag or tap to place, snapped with `nearestPermittedX`, with a kind picker from `kinds`,
   - confirm sends `api.place({ kind, x })`; a remove control sends `api.removePlacement()`,
   - show `closesAt` as a countdown from the server time.
3. Name tags in play: for each field object whose `owner` is not null, find the placement with that id in `init.placements` and draw `u/<name>` on a small tag (or the plain `name` when it is "a builder"). Add a report control on the tag that calls `api.report(day, id)`; hide it on the player's own object.
4. The counter on the result card and the splash: "your bomb launched N knights" from `init.builder.yesterday` (and the live `today`), the all-time `total`, and `splash.builder` on the splash. The splash parser (`src/client/splash/api.ts`) must keep the new optional field.
5. The leaderboard of builders: `api.builders(day)`.

## Changes to existing files
- `src/shared/api.ts`: new error code `invalid_placement`; new types `PlacementView`, `BuilderStats`, `BuilderRow`, `BuildersResponse`, `ReportRequest`, `ReportResponse`; new fields `InitResponse.placements` and `builder`, `SplashData.builder`, `LeaderboardResponse.placements`, `ReplayResponse.placements`; five new `GameApi` methods; `checkThrow` also returns `result` (the `SimResult`).
- `src/server/core/game.ts`: `fieldFor` is removed; scoring uses `loadField`; `init`, `splash`, `leaderboard`, and `replay` add the new fields; `scoreLocked` counts launches after the commit; `replay` is now async.
- `src/server/core/keys.ts`: the keys `placements`, `frozen`, `launches`, `reports`, `modPlacements`.
- `src/server/core/users.ts`: `deleteUser` calls `deletePlacementData`.
- `src/server/routes/api.ts`: the routes `/placement` (GET, POST, DELETE), `/placement/report`, `/builders`.
- `src/server/routes/menu.ts`: the menu `/placement-reports` and the form `/placement-mod`.
- `src/server/routes/triggers.ts`: the scheduler task freezes the day before it creates the post.
- `devvit.json`: the menu item "Review reported player objects" and the form `placementModForm`.
- `src/client/api/client.ts`: the five calls; `once` accepts `DELETE`.
- `src/client/api/local.ts`: the five calls; each day freezes from `SAMPLE_PLACEMENTS` and the player's own placement; scored throws count launches.
- `src/server/test/server.test.ts`: the replay answer now has `placements: []`.
- `src/client/api/api.test.ts`: the local scoring test builds its expected distance on `fieldForDay` with the samples.
- `src/shared/sim/`: no change.

## Not verified
- The Devvit form `select` field and its submit body. The handler accepts `{ action }` and `{ values: { action } }`, and a string or a list of strings.
- `DELETE` requests through the Devvit Web proxy. If the proxy refuses `DELETE`, add a `POST /api/placement/remove` route.
- The real cost of the freeze on Devvit with many candidates. The selection is O(n log n); the base field is generated once and cached.
