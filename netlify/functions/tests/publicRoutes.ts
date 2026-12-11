/**
 * The only routes that answer a caller without a session. `authorization.test.ts`
 * requires every other route to return 401 to an anonymous caller, and every
 * other route under a club to return 401 to a signed-in non-member.
 *
 * This file is code-owned: opening a route to the public needs a human.
 */

const CLUB_PAGES = "Club pages are public to read; only members write.";
const DAILY_GAME = "The daily game is played signed out, keyed by a browser id.";

export const PUBLIC_ROUTES: Readonly<Record<string, string>> = {
  "GET /api/club/:clubSlug": CLUB_PAGES,
  "GET /api/club/:clubSlug/work/:workId/details": CLUB_PAGES,
  "GET /api/club/:clubSlug/nextWork": CLUB_PAGES,
  "GET /api/club/:clubSlug/list/": CLUB_PAGES,
  "GET /api/club/:clubSlug/list/reviews": CLUB_PAGES,
  "GET /api/club/:clubSlug/list/all-items": CLUB_PAGES,
  "GET /api/club/:clubSlug/list/cast-names": CLUB_PAGES,
  "GET /api/club/:clubSlug/list/streaming-services": CLUB_PAGES,
  "GET /api/club/:clubSlug/list/:listId": CLUB_PAGES,
  "GET /api/club/:clubSlug/reviews/cast": CLUB_PAGES,
  "GET /api/club/:clubSlug/reviews/:workId/shared": CLUB_PAGES,
  "GET /api/club/:clubSlug/members/": CLUB_PAGES,
  "GET /api/club/:clubSlug/awards/:year<\\d+>": CLUB_PAGES,
  "GET /api/club/:clubSlug/awards/available-years": CLUB_PAGES,
  "GET /api/club/:clubSlug/awards/years": CLUB_PAGES,
  "GET /api/club/joinInfo/:token": "An invite link names its club before the visitor signs in.",
  "GET /api/og-image/": "Link-preview crawlers fetch it without a session.",
  "GET /api/daily-game/:clubType/archive": DAILY_GAME,
  "GET /api/daily-game/:clubType/:date": DAILY_GAME,
  "POST /api/daily-game/:clubType/:date/result": DAILY_GAME,
  "POST /api/daily-game/:clubType/:date/cta-click": DAILY_GAME,
  "GET /api/video-game/browse/:tab/:page":
    "The game browse tabs read the same for everyone and the CDN caches them.",
  "GET /api/work-search/:workType/browse/:tab":
    "Browse tabs read the same for everyone and the CDN caches them.",
};

/** Functions that answer HTTP without the typed router, so have no route table. */
export const ROUTERLESS_FUNCTIONS: Readonly<Record<string, string>> = {
  "auth.ts": "BetterAuth serves /api/auth/* and checks its own sessions.",
  "account-delete.ts": "BetterAuth serves /api/auth/delete-user and checks its own session.",
};
