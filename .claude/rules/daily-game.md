---
paths:
  - "**/*dailyGame*"
  - "**/*DailyGame*"
  - "**/*daily-game*"
  - "**/dailyGame/**"
  - "**/daily-game/**"
---

# Daily game

One handler and one pair of tables keyed by `work_type` serve every club type. What varies is the provider's `dailyGame`.

## Ranking

- **It is not Score Assist's scorer.** It lives in `lib/dailyGame.ts`, with each type's rules in `lib/movie/dailyGame.ts` and `lib/tv/dailyGame.ts`; a clue helper both types use goes in the shared file.
- **A guess ranks only by the clues it is shown**, so the chips always explain the order: first by what it shares, then by the genres it has that the answer lacks, so a miss never sinks a guess below one that shares nothing. Don't fold in a signal (a Jaccard ratio, an unshown field) that has no clue. A tie goes to the work released nearer the answer.
- The year chip's arrow is worked out in the client and never ranks; only the era clue under it (`DailyGameClue.era`) does.

## Puzzles

- Any catalogued work can be guessed, but only what the provider's `answerCandidates` returns can be the answer. It is read fresh at draw time, so a work that slips down TMDB's rankings stops being drawn.
- Only a date that is somebody's today draws an answer or records a result. An earlier date serves its recorded answer or a 404. The archive listing never includes answers.
- **Netlify runs scheduled functions only on the production deploy**, so the endpoint seeds a too-small catalog itself, with only 20 works. `npm run daily-game:fill <club type>` fills it against `.env`'s database: shared `dev` for previews, or production when a new game launches.

## Results and history

- The server decides from the posted guesses whether a puzzle was solved.
- `daily_game_result` is the site's stats: one row per player per day, keyed by a browser id plus the session's user id when signed in. A click on the finished game's call to start a club is recorded the same way, for today's puzzle only.
- `daily_game_history` is a signed-in player's own: one row per account per day finished, archive days included, holding the best game (`mergeFinishes` in `lib/dailyGame.ts`). A day counts for a streak if any game of it was solved on the day.
- A browser is taken to belong to one player, so whoever signs in on it gets the days finished there: the board `PUT`s each one the account lacks or holds a worse game of.
- `GET /:clubType/history` is per account: never CDN-cached, and dropped with the rest of the `["user", …]` queries on sign-out.
- Signups are credited to a game by the provider's `dailyGame.tag`, which must match the `utm_source` the client builds from the game's path.
