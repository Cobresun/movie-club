---
paths:
  - "src/**"
  - "netlify/**"
  - "lib/**"
  - "migrations/**"
  - "scripts/**"
---

# Code Quality

## Comments

- Default to none. Write one only for a _why_ the code can't show: a non-obvious rule, an ordering constraint, a deliberate deviation someone would otherwise "fix".
- Never refer to a previous implementation or to the review (`// now uses the registry`, `// changed per feedback`), and delete commented-out code.
- After a mid-PR design change, re-read every comment on what you touched against the final code.
- In shared code, describe works and child works, not one club type.

## Types and checks

- Presence checks use `lib/checks/checks.ts` (`isDefined`, `hasValue`, `hasElements`, `isString`, `isRecord`, `ensure`). Lint misses two forms: "missing or empty" is `!hasElements(…)`, and a string's truthiness is `hasValue`. Truthiness is fine on an object or a boolean, and `.length === 0` on an array that is always there.
- No casts: narrow with `instanceof` or a check above, and parse anything from outside with Zod (`localStorage`, query strings, responses) or `parseBody` (request bodies). The one assertion is in `src/common/http.ts`, where a response takes the type its handler passes to `ok<T>()`.
- An absent value is `undefined`, and an absent field in our own request and response shapes is optional. Convert `null` where the database or an external API hands it over. It stays only where something else dictates it: a column, an external payload, the DOM, a library's contract, and a query result or whole JSON body that is absent, since neither can be `undefined`.
- Compare entities by id, never by display name.

## Reactivity

- Pass query data down as props and key the child on its identity (`<ClubDetails v-if="club" :key="club.id" :club="club" />`) rather than `watch()`-ing a query result.
- A watcher that derives state is a `computed`; one that mirrors a prop is `v-model`; one that redirects is a route guard. Keep `watch` for real side effects: localStorage, browser APIs, animation. The one copy of query data it may keep is a drag-and-drop list, which the library reorders before the cache does.

## Club-type variation goes in a registry

Anything that varies by club or work type (copy, icons, tabs, widgets, behavior, data construction) is a registry entry. Adding a club type should mean adding entries, not hunting conditionals.

- **Cross-feature values** go in `CLUB_TYPE_CONFIG` (`src/common/clubType/`): add the field to `ClubTypeConfig` in `types.ts`, fill it in each type's folder, read it with `clubTypeConfig(type)`. An icon field also needs `icons.test.ts`'s registry check extended.
- **Values that depend on a feature's own types** go in a feature-local `Record<Enum, …>` (`WORK_STATS_BUILDERS`, `REVIEW_LAYOUTS`), so `src/common` never imports from a feature and a new type fails to compile until every registry covers it. Logic too involved for an entry goes in a sibling file, and the function is registered.
- **In the backend** the registry is the `MediaProvider` (`backend-architecture.md`).

Lint rejects comparing with, or defaulting to, a `ClubType` or `WorkType` member. These are branches too:

- A type guard or type-specific field read in a shared component (`asMovie(…)`, `externalData.runtime`).
- A default hidden in a schema or a parameter (`.default(ClubType.MOVIE)`). Require the type, or wait for the club to load.
- One club type importing from another (`tv/` from `movie/`). Shared code goes in a neutral module with a neutral name.
- A type-specific component among shared ones. Put it in a folder named for its type, like `reviews/components/tv/`.

## Scope

A PR contains the change it says it contains.

- **No unrequested surface area**: an endpoint that duplicates an existing one, a parameter no caller passes, a behavior change inside a refactor.
- **Search before adding a helper.** Grep for the existing URL builder, mapper or aggregate and extend it. TMDB images: `src/common/tmdbImages.ts`, `src/common/workDisplay.ts`, `netlify/functions/utils/tmdb.ts`.
- **Delete dead code completely**: the column, the repository method, the type and the branch together. Before pushing, check that everything the PR adds is still read after any redesign.
- **No drive-by diffs**: a lockfile (`package-lock.json`, `deno.lock`) whose manifest didn't change, reformatting of untouched files, stray local files.
- A follow-up is a fair answer to a concern larger than the PR, if it is stated rather than silently deferred.
