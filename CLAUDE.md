# CLAUDE.md

Movie Club: a Vue 3 app for movie, book, TV, video game and album clubs, and one-person diaries — reviews, lists, awards. Netlify Functions API, CockroachDB via Kysely, BetterAuth. Path-scoped rules are in `.claude/rules/`.

## Setup

- Run the app with `netlify dev`, not `npm run dev`; the functions backend doesn't exist otherwise.
- Sign in locally as `cobresunofficial@gmail.com`. The dev `.env` contents are in the Cobresun Notion.
- `GEMINI_API_KEY`, `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` and `ADMIN_USER_EMAILS` are set only in the Netlify console, not in local `.env`. The IGDB pair is a Twitch app's client id and secret; without them game search, browse and metadata fail. `ADMIN_USER_EMAILS` (comma-separated) is the entire authorization for `/api/admin/*` and fails closed: unset hides `/admin` from everyone.
- Lint and format are oxlint and oxfmt, plus `lint/templates.mjs` for the `<template>` blocks oxlint doesn't read. Hooks format each file you edit and, when a turn ends, run `type-check`, oxlint and the unit tests related to changed files (`vitest related`, stopped after ~95 s). Run `npm run lint` and `npm test` yourself before pushing.
- `npm test` needs Docker running (the integration project starts CockroachDB). `npm run test:unit` skips it.

## Database

- A new migration is `migrations/schema/<Description>.ts` (no date), default-exports `{ name, up, down }`, and is appended to `migrations/orderedMigrations.ts`. Data rewrites go in schema migrations; `migrations/data/` is legacy.
- Never run `migrate:dev` against shared `dev`. Spawn a copy first with `npm run db:spawn <name>` (underscores, no hyphens); `db:snapshot`, `db:list` and `db:cleanup` go with it. Details in `database.md`.

## Fully local stack

- `npm run local:up` starts a single-node CockroachDB in Docker, migrates it from scratch, starts `scripts/local/mailbox.ts` (a Resend stand-in on `:8025`, via `RESEND_BASE_URL`) and writes a `.env` if there is none; it never overwrites yours. Then `netlify dev`, then `npm run local:seed`, which signs up `dev@movie.club` / `movie-club-local` and a second member through the real verification flow and creates one club per type. Both are safe to re-run.
- The database starts empty. TMDB / Google Books need real `TMDB_API_KEY` / `GOOGLE_BOOKS_API_KEY` in the shell; title search runs in the browser and reads `VITE_TMDB_API_KEY` / `VITE_GOOGLE_BOOKS_API_KEY`, which `local:up` copies into the `.env` it manages, so re-run it after a key changes. Games need a Twitch app's `IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET` in the shell; game search goes through the functions, so nothing is copied for the browser. Comment GIF search is the same: `GIPHY_API_KEY` in the shell becomes `VITE_GIPHY_API_KEY`. Albums come from Deezer, which needs no key; their search goes through `/api/work-search` because Deezer sends no CORS headers. Google OAuth does not work locally.
- Cloud sessions: images come from `mirror.gcr.io` (set `TESTCONTAINERS_HUB_IMAGE_NAME_PREFIX=mirror.gcr.io/` for `npm test`), `local:up` starts `dockerd` if needed, and `netlify dev` needs `--internal-disable-edge-functions` (drops only `/share/...` link previews). Google Books answers cloud egress with a geolocation 403, so book search does not work there, and `api.deezer.com` is not on the default allowlist, so neither does album search.

## What review sends back

These account for most review comments. Each has come back after being written down, usually in a form the rule had not named.

1. **Raw SQL.** Every query is typed Kysely, including existing raw SQL in code you are editing.
2. **Club-type branches.** Variation lives in the registry (frontend) or the `MediaProvider` (backend), never inline. A default type while the club loads, a type guard choosing a widget, and TV logic in a shared handler are all branches.
3. **Tests that don't act like a user.** No CSS selectors, assertions on outgoing requests, clipboard spies, database reads, or hand-rolled harnesses.
4. **Casts.** `as`, `!`, `as never`: narrow or parse instead.
5. **Leftovers.** Fields nothing reads, unreachable branches and stale comments from the PR's own first design; stray endpoints, lockfile churn, drive-by reformatting.
6. **Hand-written checks and helpers** where `lib/checks/checks.ts` or an existing helper already does the job.

Where a correction can be checked mechanically, `npm run lint` checks it: the `review/*` rules in `lint/review-plugin.mjs`, `lint/templates.mjs` for Vue templates, and `lint/migrations.mjs` for a branch missing `main`'s migrations. There is no baseline: a new rule lands in the same PR as the fixes that bring the whole codebase under it.

## Definition of done

A change is done, and ready for review, when:

- `npm run format:check`, `npm run lint`, `npm run type-check` and `npm test` pass on the branch with `main` merged in.
- Anything a user can see has been seen working in the real app, on the local stack, with screenshots (and a recording for interaction, motion or a flow) in the PR. The `verify` skill (`.claude/skills/verify/`) does this.
- The PR's Verified section (`.github/pull_request_template.md`) lists the commands run, their results and that proof, or says why there is no visible change.

CI's required `checks` job gates the same commands, plus the coverage thresholds in `vite.config.ts` over unit and integration tests together.

## Pull requests

- To update a PR (review comments, CI), push to that PR's branch. Never open a new one.
- `Claude Code Review` reviews every push and fails on a finding marked "Blocking:". Fix it, or answer the thread with a reason that holds; the next run reads the replies and resolves the threads it no longer counts. Resolving one yourself does not clear the finding. `.github/CODEOWNERS` says which paths still need a human.
- Before asking for review, merge `main` and resolve conflicts (see Definition of done). Reviews stop when the diff shows code `main` has already rewritten.
- Read `git diff --stat origin/main...` for files that don't belong, and `gh pr list` for overlapping work. Don't ship an intermediate step on its own, or tests for code another open PR is rewriting.
- These files are reviewed like code. When a change makes a sentence here wrong, or a correction arrives a second time, fix the files in the same PR. Grep `.claude/rules/` for the old term: rules are path-scoped, so the stale sentence is often in a file that wasn't loaded.
