// Drives the local stack one command per line from stdin, signed in as the
// seeded user: for finding your way to a screen and its locators, and for
// calling the API. Pipe it a script, or type at it. Commands are in `help`.
//
// Exits 1 if a piped command fails, and stops there with a screenshot: later
// commands would act on the wrong screen.

import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";

import { APP_URL, loadPlaywright, signIn, VIEWPORTS } from "./capture.mjs";

const HELP = `nav <path>                    open a page of the app
snap                          print the page's accessibility tree: roles and names to click
click <role> <name>           e.g. click button Add review
fill <role> <name> = <text>   e.g. fill textbox Search reviews = alien
press <key>                   e.g. press Enter
wait <text>                   wait until the text is visible
ss <name>                     screenshot, once images on screen have loaded
api <METHOD> <path> [json]    call the API with the session cookie; prints status and body
desktop | phone               switch viewport, in a fresh page at the same URL
errors                        print and clear console errors, uncaught errors and API responses >= 400
quit
<name> matches exactly, or as a regex when written /like this/i.`;

const interactive = process.stdin.isTTY === true;
const outDir = join(process.env.PROOF_DIR ?? join(tmpdir(), "movie-club-proof"), "drive");
mkdirSync(outDir, { recursive: true });

const browser = await loadPlaywright().chromium.launch();
const errors = [];
let context;
let page;

async function open(viewport, signedIn) {
  const previous = context;
  context = await browser.newContext({
    ...VIEWPORTS[viewport],
    deviceScaleFactor: 2,
    baseURL: APP_URL,
    storageState: await previous?.storageState(),
  });
  context.setDefaultTimeout(5_000);
  context.setDefaultNavigationTimeout(30_000);
  if (signedIn) await signIn(context);
  const url = page?.url();
  page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 400) {
      errors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
  if (url !== undefined) await page.goto(url);
  await previous?.close();
}

function locate(role, name) {
  const regex = /^\/(.*)\/([a-z]*)$/u.exec(name);
  return page.getByRole(role, {
    name: regex === null ? name : new RegExp(regex[1], regex[2]),
    exact: true,
  });
}

/** Waits for the posters on screen; one that never loads is worth seeing, so it is not an error. */
async function imagesLoaded() {
  await page
    .waitForFunction(
      () =>
        [...document.images].every((image) => {
          const { top, bottom } = image.getBoundingClientRect();
          return image.complete || bottom < 0 || top > window.innerHeight;
        }),
      undefined,
      { timeout: 3_000 },
    )
    .catch(() => undefined);
}

/** Splits off the first word, keeping the rest verbatim. */
function shift(input) {
  const [, first, rest] = /^(\S*)\s*(.*)$/su.exec(input.trim());
  return [first, rest];
}

async function run(line) {
  const [command, rest] = shift(line);
  switch (command) {
    case "nav":
      await page.goto(rest);
      return;
    case "snap":
      console.log(page.url());
      console.log(await page.locator("body").ariaSnapshot());
      return;
    case "click":
      await locate(...shift(rest)).click();
      return;
    case "fill": {
      const [role, target] = shift(rest);
      const split = target.indexOf(" = ");
      if (split === -1) throw new Error("Usage: fill <role> <name> = <text>");
      await locate(role, target.slice(0, split)).fill(target.slice(split + 3));
      return;
    }
    case "press":
      await page.keyboard.press(rest);
      return;
    case "wait":
      await page.getByText(rest).filter({ visible: true }).first().waitFor();
      return;
    case "ss": {
      const path = join(outDir, `${rest || "screenshot"}.png`);
      await imagesLoaded();
      await page.screenshot({ path, animations: "disabled" });
      console.log(path);
      return;
    }
    case "api": {
      const [method, target] = shift(rest);
      const [path, body] = shift(target);
      const response = await context.request.fetch(path, {
        method,
        headers: { origin: APP_URL, "content-type": "application/json" },
        data: body === "" ? undefined : body,
      });
      console.log(response.status(), await response.text());
      return;
    }
    case "desktop":
    case "phone":
      await open(command, false);
      return;
    case "errors":
      console.log(errors.length === 0 ? "no errors" : errors.splice(0).join("\n"));
      return;
    case "help":
      console.log(HELP);
      return;
    default:
      throw new Error(`Unknown command "${command}"; try help`);
  }
}

try {
  await open("desktop", true);
  const input = createInterface({ input: process.stdin, output: process.stdout, prompt: "> ", terminal: interactive });
  if (interactive) input.prompt();
  for await (const raw of input) {
    const line = raw.trim();
    if (line === "quit") break;
    if (line !== "" && !line.startsWith("#")) {
      if (!interactive) console.log(`> ${line}`);
      try {
        await run(line);
      } catch (error) {
        console.log(`FAILED: ${stripVTControlCharacters(error.message)}`);
        if (!interactive) {
          await run("ss failed");
          process.exitCode = 1;
          break;
        }
      }
    }
    if (interactive) input.prompt();
  }
} catch (error) {
  console.log(`FAILED: ${stripVTControlCharacters(error.message).split("\n")[0]}`);
  console.log(`Is \`netlify dev\` serving ${APP_URL}?`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
// An open terminal on stdin would otherwise keep the process alive after `quit`.
process.exit();
