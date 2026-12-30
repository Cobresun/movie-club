// Drives the local stack with Playwright and records proof of a change:
// screenshots at deviceScaleFactor 2 and a screen recording, at a desktop and a
// phone viewport. Import it from a scene script and call `capture`:
//
//   import { capture } from "/abs/path/to/.claude/skills/verify/capture.mjs";
//   await capture("club-page", async ({ page, shot }) => {
//     await page.goto("/club/local-movie-club");
//     await shot("reviews");
//   });
//
// Run the scene with `node scene.mjs`. Output goes to $PROOF_DIR (default
// <tmp>/movie-club-proof/<name>/): <viewport>-<shot>.png, and <viewport>.mp4 and
// <viewport>.gif converted with ffmpeg from Playwright's .webm.
//
// Playwright is not a project dependency. Cloud sessions have it preinstalled
// (NODE_PATH); elsewhere install it globally: `npm i -g playwright && npx
// playwright install chromium`.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const APP_URL = process.env.LOCAL_APP_URL ?? "http://localhost:8888";
// The user `npm run local:seed` creates.
const USER = { email: "dev@movie.club", password: "movie-club-local" };

export const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

export function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require("playwright");
  } catch {
    const globalRoot = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
    try {
      return createRequire(join(globalRoot, "noop.js"))("playwright");
    } catch {
      throw new Error(
        "Playwright is not installed. Run `npm i -g playwright && npx playwright install chromium`.",
      );
    }
  }
}

/** Signs the seeded user in on a browser context: the API sets the session cookie, as the form would. */
export async function signIn(context) {
  const response = await context.request.post("/api/auth/sign-in/email", {
    data: USER,
    headers: { origin: APP_URL },
  });
  if (!response.ok()) {
    throw new Error(
      `Signing in ${USER.email} failed (${response.status()}). Is \`netlify dev\` up, and has \`npm run local:seed\` run?`,
    );
  }
}

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function convert(webm, base) {
  // H.264 MP4 plays in every browser; the GIF renders inline in a PR body.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${base}.mp4`]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-vf",
    "fps=8,scale='min(800,iw)':-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse",
    `${base}.gif`]);
  rmSync(webm);
}

/**
 * @param {string} name folder name for this proof run
 * @param {(scene: { page: import("playwright").Page, viewport: "desktop" | "phone",
 *   shot: (name: string, options?: { fullPage?: boolean }) => Promise<void> }) => Promise<void>} scene
 * @param {{ viewports?: Array<"desktop" | "phone">, signedIn?: boolean }} [options]
 */
export async function capture(name, scene, options = {}) {
  const { viewports = ["desktop", "phone"], signedIn = true } = options;
  const outDir = join(process.env.PROOF_DIR ?? join(tmpdir(), "movie-club-proof"), name);
  mkdirSync(outDir, { recursive: true });
  const ffmpeg = hasFfmpeg();
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const files = [];

  try {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        ...VIEWPORTS[viewport],
        deviceScaleFactor: 2,
        baseURL: APP_URL,
        recordVideo: { dir: outDir, size: VIEWPORTS[viewport].viewport },
      });
      if (signedIn) await signIn(context);
      const page = await context.newPage();
      const shot = async (shotName, shotOptions = {}) => {
        const file = join(outDir, `${viewport}-${shotName}.png`);
        await page.screenshot({ path: file, ...shotOptions });
        files.push(file);
      };
      let sceneFailed = false;
      try {
        await scene({ page, viewport, shot });
      } catch (error) {
        sceneFailed = true;
        throw error;
      } finally {
        // Save the recording even when the scene failed, but never let a video
        // or ffmpeg error replace the scene's own.
        try {
          const video = page.video();
          await context.close();
          const webm = join(outDir, `${viewport}.webm`);
          await video?.saveAs(webm);
          await video?.delete();
          if (ffmpeg) {
            convert(webm, join(outDir, viewport));
            files.push(join(outDir, `${viewport}.gif`), join(outDir, `${viewport}.mp4`));
          } else {
            files.push(webm);
          }
        } catch (error) {
          if (!sceneFailed) throw error;
          console.error(`Saving the ${viewport} recording failed too: ${error.message}`);
        }
      }
    }
  } finally {
    await browser.close();
  }

  if (!ffmpeg) console.log("ffmpeg not found, so recordings stay .webm (apt-get install -y ffmpeg).");
  for (const file of files) {
    if (existsSync(file)) console.log(`${file}  ${(statSync(file).size / 1024).toFixed(0)} KB`);
  }
  return files;
}
