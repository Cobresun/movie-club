# CLAUDE.md

Movie Club: a Vue 3 app for movie, book, TV, video game and album clubs, and one-person diaries — reviews, lists, awards. Netlify Functions API, CockroachDB via Kysely, BetterAuth. Path-scoped rules are in `.claude/rules/`.

## Setup

- Run the app with `netlify dev`, not `npm run dev`; the functions backend doesn't exist otherwise.
- Sign in locally as `cobresunofficial@gmail.com`. The dev `.env` contents are in the Cobresun Notion.
- `GEMINI_API_KEY`, `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` and `ADMIN_USER_EMAILS` are set only in the Netlify console, not in local `.env`. The IGDB pair is a Twitch app's client id and secret; without them game search, browse and metadata fail. `ADMIN_USER_EMAILS` (comma-separated) is the entire authorization for `/api/admin/*` and fails closed: unset hides `/admin` from everyone.
- Without the shared `.env`, run the fully local stack: `npm run local:up`, `netlify dev`, `npm run local:seed`. The `verify` skill has the sign-in, the API keys and what can't work locally.
- `npm test` needs Docker running (the integration project starts CockroachDB). `npm run test:unit` skips it.
- Cloud sessions: set `TESTCONTAINERS_HUB_IMAGE_NAME_PREFIX=mirror.gcr.io/` for `npm test`, and pass `--internal-disable-edge-functions` to `netlify dev` (drops only `/share/...` link previews).
- Hooks format each file you edit and, when a turn ends, run `type-check`, oxlint and the related unit tests. They don't replace the full commands under Definition of done.

## Database

- A new migration is `migrations/schema/<Description>.ts` (no date), default-exports `{ name, up, down }`, and is appended to `migrations/orderedMigrations.ts`. Data rewrites go in schema migrations; `migrations/data/` is legacy.
- Never run `migrate:dev` against shared `dev`. Spawn a copy first with `npm run db:spawn <name>` (underscores, no hyphens); `db:snapshot`, `db:list` and `db:cleanup` go with it. Details in `database.md`.

## What review sends back

`npm run lint` checks what a machine can: `review/*` in `lint/review-plugin.mjs`, `lint/templates.mjs` for Vue templates, `lint/migrations.mjs` for a branch missing `main`'s migrations. Its messages say what to write instead, so the rules files don't repeat them. There is no baseline: a new lint rule lands in the same PR as the fixes that bring the whole codebase under it.

These get past lint, and account for most review comments:

1. **Raw SQL in a fragment.** An aggregate or expression inside `` sql`…` `` that Kysely has a builder for.
2. **Club-type branches in disguise.** Variation lives in the registry (frontend) or the `MediaProvider` (backend). A default type while the club loads, a type guard choosing a widget, and TV logic in a shared handler are all branches.
3. **Tests that don't act like a user.** Assertions on outgoing requests, database reads, hand-rolled harnesses.
4. **Leftovers.** Fields nothing reads, unreachable branches and stale comments from the PR's own first design; stray endpoints, lockfile churn, drive-by reformatting.
5. **Hand-written helpers** where one already exists.

## Definition of done

A change is done, and ready for review, when:

- `npm run format:check`, `npm run lint`, `npm run type-check` and `npm test` pass on the branch with `main` merged in.
- Anything a user can see has been seen working in the real app, on the local stack, with screenshots (and a recording for interaction, motion or a flow) in the PR. The `verify` skill does this.
- The PR's Verified section (`.github/pull_request_template.md`) lists the commands run, their results and that proof, or says why there is no visible change.

CI's required `checks` job gates the same commands, plus the coverage thresholds in `vite.config.ts` over unit and integration tests together.

## Pull requests

- To update a PR (review comments, CI), push to that PR's branch. Never open a new one.
- `Claude Code Review` reviews every push and fails on a finding marked "Blocking:". Fix it, or answer the thread with a reason that holds; the next run reads the replies and resolves the threads it no longer counts. Resolving one yourself does not clear the finding. `.github/CODEOWNERS` says which paths still need a human.
- Read `git diff --stat origin/main...` for files that don't belong, and check open PRs for overlapping work. Don't ship an intermediate step on its own, or tests for code another open PR is rewriting.
- These files are reviewed like code. When a change makes a sentence here wrong, or a correction arrives a second time, fix the files in the same PR, or add a lint rule if a machine can check it. Grep `.claude/rules/` for the old term: rules are path-scoped, so the stale sentence is often in a file that wasn't loaded.
