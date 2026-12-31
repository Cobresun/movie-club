---
name: verify
description: Run, start, explore and screenshot the Movie Club app locally, call its API as a signed-in user, and prove a change works in the real app before asking for review. Starts the fully local stack, signs in as the seeded user, drives the changed screens with Playwright, captures screenshots (desktop and phone, 2x) and a screen recording, publishes them to the pr-assets branch and fills in the PR's Verified section. Use for any change a user can see, and whenever CLAUDE.md's definition of done asks for proof.
---

# Verify a change in the real app

Tests prove the code; this proves the product. Skip it for changes nobody can see (backend-only, config, docs, CI): the PR's Verified section then lists the commands run and says why there is no screenshot.

## 1. Start the local stack

```bash
npm run local:up   # CockroachDB in Docker, migrations, mailbox, .env
# Cloud sessions; plain `netlify dev` elsewhere
nohup netlify dev --internal-disable-edge-functions >/tmp/netlify-dev.log 2>&1 &
timeout 90 bash -c 'until curl -sf http://localhost:8888/ >/dev/null; do sleep 1; done'
npm run local:seed
```

`local:up` and `local:seed` are safe to re-run; `netlify dev` is not while one is running. The seed signs up `dev@movie.club` / `movie-club-local` and a second member, and creates one club per club type (`scripts/local/seed.ts`): `local-movie-club`, `local-book-club`, `local-tv-club`, `local-game-club` and `local-album-club`. The database starts empty, so create what the change needs through the UI in your scene (or the API), not with SQL.

`local:up` writes a `.env` only if there is none or it wrote the one there; it never overwrites yours. API keys come from the shell, so set them before `local:up` and `netlify dev`, and re-run both after changing one:

- **TMDB, Google Books and GIPHY**: `TMDB_API_KEY`, `GOOGLE_BOOKS_API_KEY`, `GIPHY_API_KEY`. Title and GIF search run in the browser, so `local:up` copies these to their `VITE_` names; without them search returns nothing.
- **Games**: a Twitch app's `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET`. Search goes through the functions, so nothing is copied.
- **Albums**: Deezer needs no key.

What can't be shown: Google OAuth anywhere locally (sign in with email and password), and from a cloud session book search (Google Books answers cloud egress with a geolocation 403) and album search (`api.deezer.com` is not on the default allowlist).

To stop: `lsof -ti:8888,5173 -sTCP:LISTEN | xargs -r kill`. Both ports: Vite outlives `netlify dev` on 5173, and the next start then fails with "Found another Vite dev process". To start over with an empty database: stop it (it crashes when the database goes away), `docker rm -f movie-club-local-db`, then the commands above again.

If the change can't be shown because of one of these limits, say so in Verified instead of faking it.

## 2. Explore

`drive.mjs` runs one command per line from stdin, signed in as the seeded user. Use it to find your way to a screen, to read off the roles and names a scene needs, and to exercise a backend change with no screen. This adds a movie and scores it (needs the TMDB key):

```bash
node .claude/skills/verify/drive.mjs <<'EOF'
nav /club/local-movie-club/reviews
click button Add review
fill textbox Type to filter or search = Alien
click button Alien 1979
click button Alien
click button Rate this movie
fill spinbutton Score = 8.5
click button Save score
wait 8.5
ss scored
phone
wait Alien
ss scored-phone
errors
api GET /api/club/local-movie-club/list/reviews
EOF
```

- `echo help | node .claude/skills/verify/drive.mjs` lists the commands. `snap` prints every role and name on the page; use it before guessing.
- Names match exactly, because pages repeat them in different cases: an empty reviews page has both "Add review" and "Add Review".
- A piped script stops at the first failure, exits 1 and leaves `failed.png`. Screenshots land in `$TMPDIR/movie-club-proof/drive/`. Run with a terminal on stdin (tmux), it keeps going, so you can try one command at a time.
- Each run is a new browser; what it wrote stays in the database. Running the example twice fails, because the movie is already there.
- A card just added shows a spinner and isn't a button until the server answers. Click it by role (`click button Alien`), which waits; clicking its heading does nothing.
- `api` responses don't count towards `errors`, which reports what the page itself hit.

## 3. Capture

Write a scene script in your scratchpad (not the repo) that imports `capture.mjs` from this folder by absolute path, and run it with `node`. It signs in as the seeded user, runs the scene once per viewport (desktop 1280×800 and phone 390×844, both at deviceScaleFactor 2) and records each run.

```js
import { capture } from "/abs/path/to/repo/.claude/skills/verify/capture.mjs";

await capture("lists-reorder", async ({ page, shot }) => {
  await page.goto("/club/local-movie-club/lists");
  await page.getByRole("heading", { name: "Local Movie Club Lists" }).waitFor();
  await shot("before");
  // ...the interaction the change is about, with role-based locators
  await shot("after");
});
```

- Pass `{ viewports: ["desktop"] }` when layout can't differ (a dialog's copy, a toast), and `{ signedIn: false }` for signed-out screens.
- Desktop and phone navigation differ (the phone shows a bottom bar, e.g. "Stats" for "Statistics"); match both with a regex name.
- Wait for the content, not for time, before each `shot`. End with a short pause so the recording shows the final state.
- Output lands in `$TMPDIR/movie-club-proof/<name>/`: `<viewport>-<shot>.png`, `<viewport>.gif` and `<viewport>.mp4`. Read the PNGs yourself before publishing: if they don't show the change working, the change isn't done.
- Playwright and Chromium are preinstalled in cloud sessions. Elsewhere: `npm i -g playwright && npx playwright install chromium`. Recordings convert with `ffmpeg` (`apt-get install -y ffmpeg` if missing).

**What to publish:** screenshots of every screen the change touches, at both viewports where layout matters. Add the recording (GIF inline, MP4 linked) when the change involves interaction, motion, or a flow across screens.

## 4. Publish

```bash
bash .claude/skills/verify/publish.sh <pr-number> <files...>
```

It commits the files to the orphan `pr-assets` branch under `<pr-number>/<short sha>/` and prints Markdown that renders them in the PR. So open the PR first, then publish, then edit its body. Each file must be under 10 MB; trim a long recording rather than raise that. The branch is public like the repo: nothing from a real account, no secrets. When the PR closes, the Preview cleanup workflow deletes its folder and squashes the branch.

## 5. Fill in Verified

Follow `.github/pull_request_template.md`: the commands you ran with their results, then the published images under a heading per screen, with what each shows in one line. Update it with `gh api -X PATCH repos/{owner}/{repo}/pulls/<n> -f body=...`. Re-run the scene and publish again after a change that alters what's on screen; the new sha folder keeps the earlier proof readable.
