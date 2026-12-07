# What wins Reddit game hackathons: UX and UI research

Date: 2026-11-14. Scope: the rules of Reddit's Game of the Day Hackathon, the winners of seven earlier Reddit hackathons, Reddit's own design guidance, and a comparison with Throw the Knight. It points to `REVIEW.md`, `delights.md` and the other research files instead of repeating them.

Method: Devpost rules, galleries and project pages, Phaser news, the `reddit/devvit-docs` blog and guides, their screenshots, and a Playwright capture of our splash and game at 390x700. Reddit itself could not be opened.

## 1. Rules that constrain us

Quotes from https://redditgameofday2026.devpost.com/rules and the overview page.

- Submissions close "Tuesday, December 8, 2026 (6:00 pm Pacific Time)". Judging 9 to 16 December.
- Judging: Stage One is pass/fail on theme and use of the platform. Stage Two uses "equally weighted criteria": Delightful UX, Polish, Reddit-y, Daily Content.
- **Tie-break order: "the highest score in the first applicable criterion"**, which is Delightful UX. UX decides close calls.
- Delightful UX: "easy and fun to uncover what the app has to offer." Polish: "as close to publishable as possible".
- Reddit-y: "own identity, be community-minded"; it "does not mean the game is about Reddit". Daily Content: "recurring content, challenges, and intrigue".
- **How judges play: "Judging will score your game based on the demo link, so make sure to make the experience as self explanatory as possible."** Also: "Judges are not required to test the Project and may choose to judge based solely on the text description, images, and video". The images and video are a second scoring surface.
- Demo post: "a public subreddit with less than 200 members", or a private one with the `dr-admin-approve` app installed.
- Video: optional, "less than one (1) minute", public on YouTube or Vimeo, filmed on the target device.
- **README: "Include a detailed README.md in the root directory of your app that describes the game and how to play."** Devvit Rules reject a "missing, empty, default template README, or vague README".
- Pre-existing work must be "significantly updated"; earlier Reddit winners are ineligible. Not verified: our first commit date is after 11 November.
- AI is allowed, but "it shouldn't be obvious the moment we open your app". Work must be "original work product".
- Publishing: "Please do not submit your app for publishing ... you should be uploading and playtesting your app".
- The overview's "stand out" list: contextual hints, not text walls; "legible text, un-cluttered controls"; a start screen with "game name, description, date, attribution, stats"; "a clear result card that offers a meaningful next step ... Don't overwhelm players with multiple end screens"; Journeys.
- "Common ideas" score lower. Launchers are not on Reddit's list, but the genre is old: the identity must be our own.

### Submission checklist
1. App uploaded; listing link `developers.reddit.com/apps/throw-the-knight` works when logged out (not verified).
2. r/ThrowTheKnight public, under 200 members, discovery state chosen deliberately.
3. One demo post link: today's daily post, pinned, playable, with throws from several accounts on its leaderboard.
4. Detailed `README.md` at the app root (ours is three lines today).
5. Devpost text: what it is, how to play in three steps, the daily loop, the Reddit features (Journeys, flair, comments, snoovatars, streaks), and the identity.
6. Video under 60 s, recorded on a phone, first frame meaningful.
7. 4 to 6 gallery images at phone size; the first one is the feed card.
8. No `devvit publish`; upload and playtest only with the user's OK.
9. One name everywhere: the README still says "Margin of Error".

## 2. Past winners and notable games

Prize names are from Devpost. "GP" = Games and Puzzles (Nov to Dec 2024), "HR" = Hack Reddit (Feb to Mar 2025), "FG" = Fun and Games with Devvit Web (Aug to Sep 2025), "DG" = Daily Games (Jan to Feb 2026), "Hook" = Games with a Hook (Jun to Jul 2026, 708 entries).

| Game | Event, prize | One line | Standout UX and UI | Link |
|---|---|---|---|---|
| BridgeDit! | DG, **Best Daily Game** | 3D bridge-building puzzles; daily levels and a level builder | Bold 3D islands; title format "[HARD] Spirals Galore (Daily Challenge #4)"; Post Level button; earthquakes as a twist; theme skins; tutorial video | devpost.com/software/bridgedit-cosy-bridge-building |
| Hexaword | FG, **Best Daily Game** | Arrange 6 syllable tiles into a target polyhex | One-screen "How to play" with a diagram and one Play button; timer; stats screen ranks you among all solvers | devpost.com/software/hexaword |
| SerpenTiles | DG, Best Mobile Game Play | Daily hex tiles, four scoring modes | Feed card "SerpenTiles #21", "31x plays", mode tag, one Play Now; result shared as a post or comment with a snapshot; creations counter as flair; colour-blind tile sets | devpost.com/software/serpentiles |
| Sketchy Solutions | Hook, Best App with a Hook | Draw insane inventions for a player's problem | All entries in one post; top-voted board; 10,000-sticker library so nobody leaves the game | devpost.com/software/sketchy-solutions |
| TinTen | Hook, Best User Contributions | One-tap rhythm game, playable inline | Single tap in the feed; safe and hard modes; drawing tool with a fixed style | devpost.com/software/tinten |
| Cattack! | Hook, Best Use of Phaser | Collect cats in space; poker-style duels | Hand-drawn cards and maps; a new pack every day | devpost.com/software/cattack |
| Hearthvale | Hook, Honorable Mention | One shared village per subreddit | Tutorial rebuilt three times; one big castle shows the shared goal; "every retention hook worked better shown than explained" | devpost.com/software/hearthvale |
| Delta-V Racing | Hook, Honorable Mention | Turn-based racetrack in neon; race ghosts | Locked future tracks show their unlock dates; season table; "has anybody beaten your ghost?" | devpost.com/software/delta-v-racing |
| Gradient Descent | Hook, Honorable Mention | Write an equation, the ship flies its curve | Daily level for streaks; share your solution as an animation of the flight path | devpost.com/software/gradient-descent-1hjez6 |
| Soul Thieves | $15,000 grand prize (event not verified) | Pixel platformer: climb a trap tower | Other players' climbers visible live; beat the owner to steal souls; 5,000 players in one day | reddit.com/r/SoulThieves |
| Totalled | DG, Honorable Mention | Drag numbers to hit three targets | Under 20 s per game; timer starts on first drag; leaderboard with snoovatars, "Total players: 180", your row pinned | devpost.com/software/totalled |
| Just Golf It | DG, Honorable Mention | Procedural daily mini golf | One shot-based action game among puzzles; one course per day for all | devpost.com/software/just-golf-it |
| Oneline | FG, Best UGC | Draw a word in one stroke; others guess | Constraint levels skill ("everyone starts on equal footing") | devpost.com/software/oneline-nr4l1c |
| chook | HR, First Place | Can Reddit keep a chicken alive together? | One button, shared health bar; the chicken walks for distance; author later made Honk | devpost.com/software/hivemind-l0vmfr |
| Daily Dungeon | GP, Best Tabletop 1st | Top comment decides the hero's action | Comment section is the controller; daily dice roll posted as a comment | devpost.com/software/daily-dungeon |
| 575 | GP, UGC Award | Daily word bank, write a haiku | Poem posts as a comment | devpost.com/software/575 |
| Honk (live) | Grew from the HR winner's work | Flappy goose with player levels | Live leaderboard; level builder "took off"; 300,000+ subscribers | developers.reddit.com/docs/blog/honk |
| Pixelary (live, Reddit) | Reddit's own | Draw and guess | Feed card is the drawing plus "12499 have guessed" | github.com/reddit/devvit (packages/apps/pixelary) |
| Hot and Cold, Syllo, Quiz Planet (live) | Named by Reddit | Semantic guess; syllable puzzle; daily quiz | Hot and Cold: input in the feed card, snoovatar progress bar. Syllo: "syllo #204 - January 29th, 2026", Me/Friends/Everyone board with snoovatars. Quiz Planet: first question in the card, "263 players · 35% nailed it", Subscribe and Create buttons | devvit-docs community_games guide |

## 3. Patterns

### What winners share
- **A complete, small loop.** Phaser on the Hook winners: "Thirty seconds is the unit of design", "Something new every day".
- **One numbered daily object.** "Daily Challenge #4", "SerpenTiles #21", "syllo #204", "Hexaword #1". The number is the identity of the day.
- **Social proof on the first screen.** Play counts and success rates sit on the card: Pixelary, Quiz Planet, SerpenTiles.
- **Other players are visible as people.** Snoovatars on boards (Syllo, Totalled), on progress bars (Hot and Cold), live climbers (Soul Thieves), ghosts (Delta-V).
- **The comment section is part of play.** 575, Daily Dungeon, krawlings, SerpenTiles post results as comments; Reddictionary uses votes.
- **Players make tomorrow.** Many winners are built on user content (BridgeDit, Sketchy Solutions, TinTen, Oneline, 575, Reddictionary). Honk's author: "once I added the level builder, things really took off".
- **Show, do not tell.** Hexaword has one diagram; Hearthvale's lesson is "shown than explained".
- **Distinct look.** BridgeDit (3D), Cattack (hand-drawn). Plain apps won only with a strong puzzle idea.
- **Puzzles win more often than action games** (exceptions: Soul Thieves, chook, Just Golf It, TinTen). A launcher must be as clear as a puzzle: one rule, one number, one comparison.

### What Reddit praises
From the Pixelary post by Reddit's design lead: "Create a distinctive first screen ... If your post looks the same every time, it risks being ignored as a repost"; "Make calls to action clear and focused"; "Build for N players"; a "content flywheel". From the hackathon blog: judges also look at "How well the game might work in Reddit feeds". Featuring guide: "A compelling first screen", "Self-explanatory design", no inline scrolling. Community-games guide: a Join button, streak freezes, flair, "highlight top contributors".

### What Reddit criticises
"AI slop", "unstyled generic components", "wall-of-text instructions", "multiple end screens", "clutter or secondary actions during active play", games about Reddit itself, games that do not run on Reddit.

### "Reddit-y" in practice
- Human-first: real usernames and snoovatars next to scores, not a global anonymous number.
- Community: the day's thread becomes the place where players compare and joke (Daily Dungeon, 575).
- Meritocracy: one shared field, a fair board (Syllo times, our same-seed field).
- Creativity: players add content with a fixed vocabulary (Sketchy stickers, our placements).
- Native features: flair as status, Join from the result, comments posted on a tap, replay posts as feed content.

## 4. Screen-by-screen comparison

Evidence for "us" is the capture of 2026-11-14 at 390x700 unless marked.

| Screen | Winners | Us | Verdict |
|---|---|---|---|
| Feed card | Changes per post; number and date; count of players; one big CTA; sometimes the first action inline | Day number, date, title logo, tagline, castle and catapult scene, chips (your best, top today, streak, players), red Launch. At 390x260 the title shrinks to a small logo and two chips remain | **Ahead** on craft and identity. **Behind**: no human face on it (no top player name or snoovatar), no challenge line, the scene does not change visibly per day (not verified across days; `docs/splash/` shows day variants) |
| Start | One rule shown as a picture; one Play | No start screen; the aim screen opens directly with a hand hint. Flier portraits sit at the bottom with no label; a bare "0.5" wind number with a flag | **Ahead** on time to play. **Behind** on the unexplained flier choice and wind number (REVIEW 24) |
| Flight | Feedback per action | Large readout "139.3m", 50 m posts, DIVE and PUSH buttons in the thumb zone (REVIEW defect 1 looks fixed in this build; not verified by touch) | Blast moment, faces, combo rate still open (REVIEW 2 to 9) |
| Result | One card, stats, streak, one next step, comment | Rich card: day, best with count-up, record claim, rank, three bars, combo, height, stars, missions, streak, Tomorrow. Buttons: Share (main), Comment, Practice, link Copy result | **Ahead** on content. **Behind**: four actions, no Join, no names of other players, no countdown |
| Leaderboard | A board with snoovatars, tabs Me/Friends/Everyone, own row pinned, total players | Only a rank line and other players' flags with `u/name` tags in the field | **Behind**. Judges look for a visible board |
| Comment and share | Result as a comment, snapshot | Fixed comment with zone squares; replay post | Level; the replay title is plain (`delights.md` 42) |
| Subreddit | Pinned how-to post, post flair, icon and banner, steady daily posts | r/ThrowTheKnight exists; contents not verified from here | Unknown; see section 6 |
| Demo post | Self-explanatory in one tap | Daily post title "Throw the Knight · Day N · Sat 14 Nov" | Good base; the judge also sees the post body, comments and vote count around it |

## 5. The 15 changes most likely to raise our score

Ranked first by what a judge sees in the first 30 seconds, then by points per effort. Effort: S under a day, M one to three days, L more.

1. **Make the demo post look alive.** Criterion: Reddit-y, Polish. Evidence: judges score "based on the demo link". Effort S. First step: on submission day, post today's game, pin it, add 6 to 10 real throws from test accounts, and add an app comment with the day's top 3 (see 10).
2. **Put a person and a challenge on the feed card.** Criterion: Reddit-y, UX. Evidence: Pixelary "12499 have guessed", Quiz Planet "263 players · 35% nailed it", Hot and Cold snoovatars. Effort S. First step: replace the "Top today" chip with "Beat u/name · 1,205.4 m" plus that player's snoovatar (`reddit.getSnoovatarUrl`, not verified in 0.15.3), and keep the player count.
3. **Prove the first frame on a real phone in the production build.** Criterion: Polish. Evidence: REVIEW logged `texImage2D ... out of range` for 28,080 px strips and measured only a dev build. Effort S to M. First step: `npm run build`, playtest on a mid-range Android and an iPhone, record time to first aim frame and any missing backdrop.
4. **Clean the first aim screen.** Criterion: UX. Evidence: Hexaword's single picture; the rules' "un-cluttered controls"; REVIEW 24 and 25. Effort S. First step: hide the flier portraits and the wind number on a player's first throw; label the portraits with one icon each afterwards.
5. **Fix the blast moment.** Criterion: UX, Polish. Evidence: REVIEW 3 and 4; it is the peak of a judge's first throw. Effort M. First step: draw the knight above the boom and hold the camera 120 ms, then redraw the fireball frames.
6. **Faces and the launch hit.** Criterion: UX, identity. Evidence: REVIEW 8, 9, 11; Cattack and Myndrot won on charm. Effort M to L. First step: knight face frames for launch, fly, and land, then the commander's reaction to the result.
7. **A real leaderboard view.** Criterion: Reddit-y, UX. Evidence: Syllo, Totalled, Hexaword. Effort M. First step: a Board button on the result card and the aim HUD; top 10 with snoovatars, your row pinned, "Total players"; Today and All-time tabs.
8. **One main next step on the result card, plus Join.** Criterion: UX, Reddit-y. Evidence: "one meaningful next step"; Quiz Planet's Subscribe; the community-games guide's Join button. Effort S. First step: make "Post my throw" (Comment) the gold button; put Share, Board, Join and Practice in one secondary row; hide Join for subscribers.
9. **Snoovatars on the field flags.** Criterion: Reddit-y. Evidence: Hot and Cold progress bar; Soul Thieves visible rivals. Effort S. First step: draw a small round snoovatar in the flag's name tag, with a pixel frame so it fits the art.
10. **A daily recap by the app.** Criterion: Reddit-y, Daily Content. Evidence: Daily Dungeon, 575 (comments as content); Pixelary's flywheel. Effort S to M. First step: a scheduler task at day close that comments on the old post and the new post: "Yesterday: 1. u/a 1,412.3 m, 2. ..., closest call 0.04 m".
11. **A visible daily twist in title and card.** Criterion: Daily Content. Evidence: BridgeDit's "[HARD] Spirals Galore", earthquakes; Delta-V's locked dates. Effort M (depends on `fun-roadmap.md` twists). First step: one twist field in the day seed, shown in the post title, on the card, and as a banner on the aim screen.
12. **Show that players shaped today.** Criterion: Reddit-y, Daily Content. Evidence: UGC winners; Honk. Placements exist. Effort M. First step: on the card and aim screen, "u/name's barrel is on today's field"; on the result card, "your object helped 12 throws".
13. **The Margin of the Day board.** Criterion: identity, Daily Content. Evidence: "common ideas" score lower; `delights.md` signature A. Effort M. First step: the server computes the gap to the nearest untouched bomb from the replay and stores a second sorted set.
14. **Reachable combos.** Criterion: UX. Evidence: REVIEW 2; a judge plays three throws. Effort M. First step: the bounce-keeps-combo rule and the `sim-report` target.
15. **Submission package.** Criterion: Polish (and Stage One). Evidence: README required; judges may score from text, images and video only. Effort S. First step: a full README and a 50 s phone video: feed card, tap, aim, blast, NEW BEST, result, comment, board.

## 6. Demo subreddit setup

What winners did (from their links and Reddit's guides; subreddit contents not verified): a subreddit named for the game (r/hexaword, r/SerpenTiles) or a `_dev` test subreddit (r/gradient_desc_dev); a pinned post that plays the game (Emoji Charades: "find the pinned post"); numbered, dated daily posts by the app; post flair ("Official Quiz"); Cabbage Systems seeded an active community from a closed beta before discovery.

What r/ThrowTheKnight needs on 8 December:
1. Pixel-style icon and banner; the card's tagline as the description.
2. Today's daily post pinned, plus the two days before it, so a judge sees a series and the "yesterday's flag" feature.
3. At least one replay post made with Share, so the judge sees player content in the feed.
4. Several real accounts with throws on each of the three days, so the board, flags, rank and recap are full. Keep total members under 200.
5. Post flairs: Daily, Replay, Feedback. User flair for streaks shows on the test accounts.
6. A short pinned text post "How to play" with one GIF, for judges who open the subreddit first.
7. Public subreddit, or `dr-admin-approve` installed if it must stay private.
8. Check the demo link logged out: card, game, login prompt on Comment.

## Sources
Devpost rules, overview and galleries (redditgamesandpuzzles, hackreddit, redditfunandgames, redditdailygames2026, redditgameswithahook); Phaser news 2026-05 and 2026-08; `reddit/devvit-docs` blog, feature guide, launch guide, in-app assets, community games guide, Devvit Rules.

Not verified: which hackathon Soul Thieves won; the current contents of r/ThrowTheKnight and of the winners' subreddits; whether `getSnoovatarUrl` and a subscribe call exist under those names in Devvit 0.15.3; whether REVIEW defects 1 and the texture error are fixed in the build that ships; whether the feed card art changes enough from day to day; judges' actual play habits beyond the rules' wording.
