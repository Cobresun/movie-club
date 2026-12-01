// The check `npm run lint` runs after oxlint: a lockfile changes only
// alongside package.json (or, for deno.lock, the edge functions), compared
// with the branch point on origin/main.

import { spawnSync } from "node:child_process";

import { ROOT } from "./review-plugin.mjs";

function git(args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (result.error) throw result.error;
  return result.status === 0 ? result.stdout : undefined;
}

function baseRef() {
  if (process.env.LINT_BASE_REF) return process.env.LINT_BASE_REF;
  return git(["merge-base", "HEAD", "origin/main"])?.trim();
}

function checkLockfiles(errors) {
  const base = baseRef();
  if (base === undefined) {
    const message = "lint/check.mjs: no origin/main to compare with (set LINT_BASE_REF)";
    if (process.env.CI) errors.push(`${message}.`);
    else console.warn(`${message}; skipping the lockfile check.`);
    return;
  }

  const changed = new Set((git(["diff", "--name-only", base]) ?? "").split("\n").filter(Boolean));
  const edgeFunctionsChanged = [...changed].some((file) =>
    file.startsWith("netlify/edge-functions/"),
  );
  for (const lockfile of ["package-lock.json", "deno.lock"]) {
    if (!changed.has(lockfile) || changed.has("package.json")) continue;
    if (lockfile === "deno.lock" && edgeFunctionsChanged) continue;
    errors.push(
      `${lockfile} changed but package.json didn't: revert it with \`git checkout ${base.slice(0, 12)} -- ${lockfile}\`.`,
    );
  }
}

const errors = [];
checkLockfiles(errors);
for (const error of errors) console.error(error);
if (errors.length > 0) process.exit(1);
