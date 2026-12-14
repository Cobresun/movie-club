/**
 * Default-deny for every function built on the typed router. A route is either
 * on `PUBLIC_ROUTES` or rejects an anonymous caller, and a route under a club
 * also rejects a signed-in non-member. A new route that does neither fails
 * here, whichever function it is added to.
 */

import { type Handler } from "@netlify/functions";
import { readdirSync } from "node:fs";
import path from "node:path";

import { isRecord } from "../../../lib/checks/checks";
import { type RouteEntry, Router } from "../utils/router";
import { FIXTURE_USERS, signIn, type TestSession } from "./helpers/auth";
import { createAwardsYear, createClub, type SeededClub } from "./helpers/factories";
import { makeEvent, send } from "./helpers/http";
import { PUBLIC_ROUTES, ROUTERLESS_FUNCTIONS } from "./publicRoutes";

const FUNCTIONS_DIR = path.resolve(import.meta.dirname, "..");
const AWARDS_YEAR = 2024;
const ANY_ID = "00000000-0000-4000-8000-000000000000";

/** Each Netlify function: a top-level file, or a folder's `index.ts`. */
const functionFiles = readdirSync(FUNCTIONS_DIR, { withFileTypes: true }).flatMap((entry) => {
  if (entry.isFile() && entry.name.endsWith(".ts")) return [entry.name];
  const index = path.join(entry.name, "index.ts");
  return entry.isDirectory() &&
    readdirSync(path.join(FUNCTIONS_DIR, entry.name)).includes("index.ts")
    ? [index]
    : [];
});

const functionModules = await Promise.all(
  functionFiles.map(async (file) => {
    const module: unknown = await import(path.join(FUNCTIONS_DIR, file));
    return { file, module };
  }),
);

const routers = functionModules.flatMap(({ module }) =>
  isRecord(module) && module.router instanceof Router ? [module.router] : [],
);

const routes = routers.flatMap((router) => {
  const handler: Handler = (event, context) => router.route({ event, context, params: {} });
  return router.routeTable().map((route) => ({ ...route, handler }));
});

const routeKey = (route: RouteEntry) => `${route.method} ${route.path.path}`;

const guardedRoutes = routes.filter((route) => !(routeKey(route) in PUBLIC_ROUTES));

/** The route's path with every parameter filled so the guard, not a 404, answers. */
function concretePath(route: RouteEntry, club: SeededClub) {
  const known: Record<string, string> = {
    clubSlug: club.slug,
    listId: club.listId,
    year: String(AWARDS_YEAR),
  };
  return route.path.build(
    Object.fromEntries(route.path.urlParams.map((name) => [name, known[name] ?? ANY_ID])),
  );
}

/** Each guarded route, as "METHOD /pattern → status", that did not answer 401. */
async function routesNotRejecting(
  candidates: typeof guardedRoutes,
  club: SeededClub,
  as?: TestSession,
) {
  const answers = await Promise.all(
    candidates.map(async (route) => {
      const res = await send(
        route.handler,
        makeEvent({ path: concretePath(route, club), httpMethod: route.method, as }),
      );
      return { key: routeKey(route), status: res.statusCode };
    }),
  );
  return answers
    .filter(({ status }) => status !== 401)
    .map(({ key, status }) => `${key} → ${status}`);
}

/**
 * A v1 function exports `handler`; a v2 function exports `default` and answers
 * HTTP unless it is a scheduled function. Only `scheduled-*.ts` files count as
 * scheduled, so CODEOWNERS can name them by that pattern.
 */
function answersHttp(file: string, module: unknown): module is Record<string, unknown> {
  if (!isRecord(module)) return false;
  const scheduled =
    path.basename(file).startsWith("scheduled-") &&
    isRecord(module.config) &&
    typeof module.config.schedule === "string";
  return "handler" in module || ("default" in module && !scheduled);
}

async function clubWithAwards() {
  const alice = await signIn("alice");
  const club = await createClub(alice);
  await createAwardsYear(club, alice, AWARDS_YEAR);
  return club;
}

describe("route authorization", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("covers every function that answers HTTP", () => {
    const uncovered = functionModules
      .filter(({ file, module }) => answersHttp(file, module) && !("router" in module))
      .map(({ file }) => file)
      .filter((file) => !(file in ROUTERLESS_FUNCTIONS));

    expect(uncovered).toStrictEqual([]);
  });

  it("lists only routes that exist as public", () => {
    const keys = new Set(routes.map(routeKey));

    expect(Object.keys(PUBLIC_ROUTES).filter((key) => !keys.has(key))).toStrictEqual([]);
  });

  it("rejects a caller without a session on every route not listed as public", async () => {
    const club = await clubWithAwards();

    expect(await routesNotRejecting(guardedRoutes, club)).toStrictEqual([]);
  });

  it("rejects a signed-in non-member on every club route not listed as public", async () => {
    const club = await clubWithAwards();
    const bob = await signIn("bob");
    const clubRoutes = guardedRoutes.filter((route) => route.path.urlParams.includes("clubSlug"));

    expect(await routesNotRejecting(clubRoutes, club, bob)).toStrictEqual([]);
  });

  it("rejects a signed-in non-admin on every admin route", async () => {
    vi.stubEnv("ADMIN_USER_EMAILS", FIXTURE_USERS.alice.email);
    const club = await clubWithAwards();
    const bob = await signIn("bob");
    const adminRoutes = guardedRoutes.filter((route) => route.path.path.startsWith("/api/admin/"));

    expect(adminRoutes).not.toStrictEqual([]);
    expect(await routesNotRejecting(adminRoutes, club, bob)).toStrictEqual([]);
  });
});
