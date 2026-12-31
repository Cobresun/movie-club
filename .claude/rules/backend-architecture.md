---
paths:
  - "netlify/**"
---

# Backend (Netlify Functions)

## Request pipeline

A handler is middleware, a Zod body schema, a repository call and a helper from `utils/responses.ts`. Routes use the typed router in `utils/router.ts`; middleware widens the handler's first argument. Read `club/index.ts`, `member.ts` and `member-avatar.ts` for the route surface.

- `loggedIn` is any authenticated user. `secured` is a member of the resolved club. `validClubSlug` resolves `:clubSlug`. `validListId` loads `:listId`, checks it belongs to the club, and exposes `listSystemType`.
- **Responses name their contract: `ok<T>(data)`**, where `T` is the `lib/types/` type the frontend service reads. The type argument is required. A shape the frontend reads belongs in `lib/types/`, not in a repository or `src/service/`.
- **Path parameters carry ids, slugs and dates, never free text.** Production Netlify decodes the path before routing, and a param rejects a space, `(` or `!`, so `/category/Best%20Villain` is a 404 there while `netlify dev` matches it. Send a title or name in the query string (`?awardTitle=`) or the body. The integration requester decodes the path the same way.
- **Bodies go through `parseBody(event, schema, res)`.**
- An error thrown in a handler becomes a 500. Return `badRequest`, `notFound` or `unauthorized` for expected failures.
- **Keep each function's import graph to what its routes use.** Every import is evaluated on a cold start, so a heavy dependency that only a rare route needs gets a function of its own, redirected in `netlify.toml` above `/api/*` (as the avatar routes are, to keep Cloudinary out of `member`). Use static imports, not `import()` inside a route. Repositories don't import `utils/providers`, which loads every provider and its HTTP client; a handler that needs both calls the provider itself.

## Repositories own the database

Only `repositories/` import `utils/database` or `kysely`. Handlers, providers and `utils/` are the service layer: they call repository methods and never build a query, open a transaction or name a table.

- A repository owns its tables, reads and writes alike. Each type's cached metadata has one (`MovieDetailsRepository`), called only by that type's provider (and `utils/streamingServices.ts`).
- A repository method takes ids and domain data (a TMDB response, parsed book data) and returns plain rows. It decodes its own storage format (two collection columns into one `collection`), but mapping rows to a `lib/types/` shape belongs to the caller.
- A write that spans tables runs in a transaction inside the repository method; callers never pass a transaction in.
- Policy stays in the service layer: when to re-read TMDB, which ids are stale enough to refresh, how a list is filtered for a region.

## Authorization

- **Routes are default-deny.** `tests/authorization.test.ts` walks every router's `routeTable()` and requires each route to answer 401 to an anonymous caller, and each route under `:clubSlug` to answer 401 to a signed-in non-member. A route meant to be open goes in `tests/publicRoutes.ts` with its reason; that file is code-owned, so opening a route needs a human. A new function built on the router exports `router` next to `handler`.
- **Check ownership on every mutation of a user-owned row** (comment edit, score delete) and return `unauthorized(…)`. `secured` proves club membership, not that the row is the caller's.
- **Repository methods on club-scoped rows take `clubId` and filter on it.** Scope the query itself; don't resolve an id in one layer and trust the next to have checked.
- **The acting user comes from the session** (`sessionUserId` in `utils/session.ts`, or `secured`), never from the body, including on endpoints anonymous callers can also use.
- **Take ids and look the rest up.** A body carrying `title` next to `workId` is redundant, and an injection vector wherever those fields reach a prompt.

## Keep shared code type-agnostic

The backend half of the registry rule in `code-quality.md`: adding a club type should touch a provider, nothing else.

- Shared repositories, route handlers and shared utilities never branch on club or work type, import a provider-specific type, or parse a provider's address format. `utils/gemini.ts` is an LLM interface; prompts belong to the provider.
- Reach a provider from the work: `getProvider(work.type)`. `providerForClub(clubType)` is only for cases with no work to ask (a new club's default list, a club type's daily game).
- A per-type constant is a field on `MediaProvider` (`defaultListTitle`). A per-type feature is an optional interface on it (`dailyGame`).
- A lookup only some types have, serving one endpoint, stays off `MediaProvider`: it is a `Partial<Record<WorkType, …>>` in its own module (`utils/streamingServices.ts`, `utils/catalogSearch.ts`).
- Search runs in the browser where the source allows it (TMDB, Google Books). A source that sends no CORS headers (Deezer) is searched through `work-search.ts`, which serves the work types in `utils/catalogSearch.ts`.
- Names that every club type passes through are media-agnostic: "work", not "movie".
- Stale-metadata refresh is per provider (`refreshStaleDetails`), swept by `scheduled-work-refresh.ts`. The provider decides what to fetch; its details repository picks the stalest rows and writes the result.

## Works, lists and reviews

The data model is in `database.md`.

- `POST /reviews` scores `workId`, or the child that `MediaProvider.resolveChild(parent, childExternalId)` resolves, upserted on its first score. An unresolvable child is a 400. There is no per-level score endpoint.
- Children are never `work_list_item` rows. Queries reach them through the parent's item.
- A review references its work and its list separately, so taking a work off a list deletes that list's reviews of it and its children explicitly (`ListRepository`). Nothing cascades from the item.
- The reviews list is a system list: excluded from the list-collection endpoint (its id is on the club preview, `ClubPreview.reviewsListId`), and rename and delete are rejected.
- Reuse the generic list-item endpoints. Moving an item into the reviews list is the move endpoint with that list's id.
- `POST /list/:listId/import` brings a member's history from another service into a diary, and only a diary. A work already on the list is left as it was. The client parses the export and matches each title (`ClubTypeConfig.importSource`), so the endpoint only takes works.
- The TV provider re-reads TMDB for an episode its cache lacks only when the cached listing is over 15 minutes old. A season TMDB 404s is refused, not a 500.

## Awards

- A club's awards year is one JSON document in `awards_temp`, rewritten through `AwardsRepository.updateByYear` under `SELECT … FOR UPDATE`.
- For anything the current state forbids, return `reject(message)` from the updater (a 400). Throwing is a 500.
- Steps move one at a time (`stepChangeError` in `lib/awards.ts`): forward only once every member has finished the current one, and back from nominations or voting (`canStepBack`) without losing work. The ceremony is the one step that can't be undone. Each write is gated on its phase.
- A ballot ranks a category's whole slate, so a nomination change that adds or drops a nominee clears that category's ballots.
- Rules the client also shows (limits, scoring) live in `lib/awards.ts`.

## External calls and aggregates

- IGDB is server-only: `video-game.ts` serves the client, and all IGDB HTTP is in `providers/igdb.ts`. A batch of ids is one query (`where id = (…)`), and ids are checked numeric before they reach one. A public CDN-cached route caps its `page` (`MAX_BROWSE_PAGE`), so a caller can't miss the cache on every page.
- A loop over an external API runs in bounded batches with `Promise.allSettled` and logs failures (`utils/dailyGame.ts`).
- A response identical for every caller sets `Netlify-CDN-Cache-Control` (`PUZZLE_CACHE_CONTROL` and `ARCHIVE_CACHE_CONTROL` in `daily-game.ts`).
- A date in a path is `z.string().date()` (`puzzleDateSchema`). A regex or `new Date()` accepts `2026-02-31`.
- Summary tiles use the same key and date range as the table under them. Never silently cap a listed result.

## Auth

`utils/auth.ts` is the BetterAuth config behind `/api/auth/*`; see the `better-auth-best-practices` skill. Two others keep heavy imports out of cold starts, and what all must agree on to read the same cookies (base URL, database, session and cookie cache, ID strategy) lives in `utils/authOptions.ts`:

- `utils/session.ts` (`sessionUserId`, `loggedIn`, `secured`, `siteAdmin`) checks sessions in every other function, without hashing, OAuth, email or signup hooks.
- `account-delete.ts` alone serves `/api/auth/delete-user`, because its hook loads Cloudinary to remove the avatar. Enable a BetterAuth endpoint with a heavy hook the same way, never in `auth.ts`.
- **Set-Cookie:** `Headers.forEach` folds repeated `Set-Cookie` values into one malformed header. Use `getSetCookie()` and return them through `multiValueHeaders`.
- **Only the auth endpoint renews sessions.** `loggedIn` reads with `disableRefresh`, because `getSession` called from a handler has nowhere to send a Set-Cookie.
