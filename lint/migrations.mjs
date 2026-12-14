// Run by `npm run lint`: the branch has every migration origin/main has.
// Deploy previews migrate the shared dev database, which runs every migration
// on main, and Kysely refuses a database that has run one the checkout lacks.
// CI checks out the PR merged with main, so it names the PR's own commit in
// LINT_HEAD_REF.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function schemaMigrations(ref) {
  const result = spawnSync("git", ["ls-tree", "--name-only", `${ref}:migrations/schema`], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result.status === 0 ? new Set(result.stdout.split("\n").filter(Boolean)) : undefined;
}

const head = process.env.LINT_HEAD_REF || "HEAD";
const onMain = schemaMigrations("origin/main");
const onBranch = schemaMigrations(head);

if (onMain === undefined || onBranch === undefined) {
  const message = `lint/migrations.mjs: can't read migrations/schema on origin/main or ${head}`;
  if (process.env.CI) {
    console.error(`${message}.`);
    process.exit(1);
  }
  console.warn(`${message}; skipping the check.`);
} else {
  const missing = [...onMain].filter((file) => !onBranch.has(file));
  if (missing.length > 0) {
    console.error(
      `The branch lacks migrations already on origin/main (${missing.join(", ")}), so its deploy preview fails against the shared dev database: merge origin/main.`,
    );
    process.exit(1);
  }
}
