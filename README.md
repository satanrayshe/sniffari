# Sniffari

**The daily dog-walk puzzle for Reddit.** Every day a new neighbourhood appears in the community. Plan one loop from your front door, walk your dog past the best smells, and get home before the leash runs out.

Sniffari is an interactive post built with Reddit's Developer Platform (Devvit Web). One finished walk a day counts. Your score goes on the day's leaderboard, your streak grows, and when you finish you see the paw prints of every other dog who walked the same map that day.

## How to play

1. **Walk.** Your dog starts on the doormat. Tap a square next to the dog, or drag. Tapping a square further away walks the shortest way there.
2. **Sniff.** Walking *beside* a thing sniffs it once. Each thing has a badge with its points:

   | Thing | Points |
   |---|---|
   | Lamp post, bench | 1 |
   | Tree, flower bed | 2 |
   | Hydrant, bin | 3 |
   | Another dog | 4 |
   | Food cart | 5 |

3. **Mind the leash.** Each day has a step limit. Mud costs 2 steps. Squares that would leave you unable to get home in time fade out, so you can never strand your dog. **Walk home** takes the shortest way back.
4. **Get home.** End on the doormat and press **Finish walk**. The best possible score is shown from the start, so you always know what a perfect walk is worth.

You can plan, undo and restart as much as you like before you finish. The leash never reaches everything, so every day is about choosing what to leave out.

Keyboard: arrow keys walk, Backspace undoes, H walks home, Enter finishes.

## A week of walks

The map is generated from the date, so everyone in the community walks the same neighbourhood. The week has a shape:

| Day | Walk | Map |
|---|---|---|
| Monday | Park stroll | 7x7, gentle |
| Tuesday | Rainy streets | 7x7, muddy |
| Wednesday | Market day | 8x8, food carts |
| Thursday | By the river | 8x8, bridges |
| Friday | Evening walk | 8x8, lamp light |
| Saturday | The big park | 9x9, a pond |
| Sunday | Long Sunday walk | 9x9, the tightest leash |

A new walk is posted automatically every day at 00:00 UTC. Earlier posts stay playable; finishing one counts for that day's leaderboard but not for your streak.

## Name tomorrow's dog

Every day's dog has a name, and the community picks it. Leave a top-level comment on today's post that is just a name (one to three words, letters only). At 00:00 UTC the top-voted name becomes the dog for the next walk, shown in the game as "named by u/you". Days without a usable name get one from a built-in list. If the winning comment is deleted or removed by a moderator, the name goes with it.

## After your walk

- **Your result:** score against the perfect walk, steps used, time, rank and how many walkers you out-sniffed.
- **Crowd map:** every dog's route that day as one paw-print heat map, the most-sniffed thing and the one most people missed.
- **Top dogs:** the day's leaderboard (score, then fewer steps, then faster).
- **Perfect walk:** one perfect route drawn over yours, shown only after you finish.
- **Comment my result:** replies to the post's pinned results thread with a spoiler-free line such as `Sniffari #7 (Monday): 13 of 13 sniff points, 18/20 steps. Perfect walk 🐾🐾🐾🐾🐾 · 3-day streak`. It is posted from your account only when you tap it, and you see the exact text first.
- **Streaks:** finish each day's walk on its day to build a streak. You can choose to show it as user flair in the community (off unless you turn it on).

You can play without logging in. Log in to save the walk, join the leaderboard and keep a streak; a walk finished as a guest is saved when you log in.

## For moderators

- Install the app on a subreddit. It posts today's walk straight away and then one walk every day at 00:00 UTC. Each post gets a pinned results comment from the app.
- Dog names come from the top-voted top-level comment that is just a name. Removing that comment (or the author deleting it) removes the name.
- Subreddit menu: **Sniffari: open today's walk** (posts it now if needed) and **Sniffari: post today's walk again** (a second post for the same map and leaderboard).
- Setting **Post a new walk every day at 00:00 UTC** turns the daily post off or on.
- The app sets user flair only for players who switch it on, and needs its usual moderator permissions for that.
- The app stores scores and streaks in the subreddit's Redis. Per-player data and daily results expire 30 days after the last write. It makes no outside network requests.

## How it is built

- **Client:** React and hand-drawn SVG in two entry points: a light launch screen in the feed (`splash.html`, tap only, no scrolling inside the post) and the game in expanded view (`game.html`).
- **Server:** Hono on Devvit's Node runtime, Redis for results, leaderboards, crowd heat and streaks, the scheduler for the daily post, and user actions for the opt-in result comment and the community join button. Devvit Journeys events mark ready, first step, sniffs and finish.
- **Daily maps:** `src/shared/generator.ts` builds each map from a seeded random generator. An exact solver (`src/shared/solver.ts`) searches every square and set of sniffed things to find the perfect score and route, then the leash is set so the perfect walk leaves part of the map out. Maps that are too easy or have too many equally good answers are rejected and rebuilt.

```
src/shared   rules, generator, solver, walk checks, dates, streaks (used by client and server)
src/server   Devvit routes and the game core (core/ has no Devvit imports)
src/client   launch screen, game, result screens
tests        node:test suites: rules, solver vs brute force, a year of maps, server core on an in-memory Redis
tools        walk-report.ts (prints maps) and a local preview page
```

### Run it

Requires Node 24.18 or newer.

```bash
npm install
npm run check      # types, lint, unit tests
npm run walks -- 2026-12-07 7 --maps   # print a week of maps with their perfect routes
npx devvit login
npm run dev        # playtest on your test subreddit
```

## Licence

BSD-3-Clause. See `LICENSE`.
