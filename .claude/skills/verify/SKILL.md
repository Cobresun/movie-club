---
name: verify
description: Prove a change works in the real app before asking for review. Starts the fully local stack, signs in as the seeded user, drives the changed screens with Playwright, captures screenshots (desktop and phone, 2x) and a screen recording, publishes them to the pr-assets branch and fills in the PR's Verified section. Use for any change a user can see, and whenever CLAUDE.md's definition of done asks for proof.
---

# Verify a change in the real app

Tests prove the code; this proves the product. Skip it for changes nobody can see (backend-only, config, docs, CI): the PR's Verified section then lists the commands run and says why there is no screenshot.

## 1. Start the local stack

```bash
npm run local:up                                   # CockroachDB in Docker, migrations, mailbox, .env
netlify dev --internal-disable-edge-functions &   # cloud sessions; plain `netlify dev` elsewhere
npm run local:seed                                 # once :8888 answers
```

All three are safe to re-run. The seed signs up `dev@movie.club` / `movie-club-local` and a second member, and creates `local-movie-club`, `local-book-club` and `local-tv-club`. The database starts empty, so create what the change needs through the UI in your scene (or the API), not with SQL.

Known limits, from CLAUDE.md:

- **TMDB and GIPHY** need `TMDB_API_KEY` / `GIPHY_API_KEY` in the shell before `local:up` (it copies them to the `VITE_` names). Without them title and GIF search return nothing.
- **Google Books** answers cloud egress with a geolocation 403, so book search can't be shown from a cloud session.
- **Google OAuth** doesn't work locally. Sign in with email and password.

If the change can't be shown because of one of these, say so in Verified instead of faking it.

## 2. Capture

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

## 3. Publish

```bash
bash .claude/skills/verify/publish.sh <pr-number> <files...>
```

It commits the files to the orphan `pr-assets` branch under `<pr-number>/<short sha>/` and prints Markdown that renders them in the PR. So open the PR first, then publish, then edit its body. Each file must be under 10 MB; trim a long recording rather than raise that. The branch is public like the repo: nothing from a real account, no secrets. When the PR closes, the Preview cleanup workflow deletes its folder and squashes the branch.

## 4. Fill in Verified

Follow `.github/pull_request_template.md`: the commands you ran with their results, then the published images under a heading per screen, with what each shows in one line. Update it with `gh api -X PATCH repos/{owner}/{repo}/pulls/<n> -f body=...`. Re-run the scene and publish again after a change that alters what's on screen; the new sha folder keeps the earlier proof readable.
