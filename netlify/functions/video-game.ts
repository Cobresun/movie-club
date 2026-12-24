import { type Handler, type HandlerContext, type HandlerEvent } from "@netlify/functions";
import { z } from "zod";

import {
  VIDEO_GAME_BROWSE_TABS,
  type VideoGameBrowsePage,
  type VideoGameSearchResult,
  videoGameSearchQuerySchema,
} from "../../lib/types/videoGame";
import { browseIgdbGames, MAX_BROWSE_PAGE, searchIgdbGames } from "./utils/providers/igdb";
import { badRequest, cdnCached, ok } from "./utils/responses";
import { Router } from "./utils/router";
import { loggedIn } from "./utils/session";

/**
 * The add modal's game search and browse. IGDB sends no CORS headers and needs
 * the client secret, so unlike TMDB and Google Books the browser can't call it
 * itself.
 */
const router = new Router("/api/video-game");

/**
 * A tab reads the same for everyone, and its "recent" and "upcoming" windows
 * move by the day, so an hour is fresh enough. Past that the CDN still
 * answers at once and refetches behind the response.
 */
const BROWSE_CACHE_CONTROL = "public, durable, s-maxage=3600, stale-while-revalidate=86400";

const searchQuerySchema = z.object({ q: videoGameSearchQuerySchema });

// Signed in, like the add modal it serves: every search spends a request of
// the app's IGDB rate limit.
router.get("/search", loggedIn, async ({ event }, res) => {
  const parsed = searchQuerySchema.safeParse(event.queryStringParameters ?? {});
  if (!parsed.success) return res(badRequest("Expected a search query in q"));
  return res(ok<VideoGameSearchResult[]>(await searchIgdbGames(parsed.data.q)));
});

const browseParamsSchema = z.object({
  tab: z.enum(VIDEO_GAME_BROWSE_TABS),
  page: z.coerce.number().int().positive().max(MAX_BROWSE_PAGE),
});

// Public: the response is the same for every caller and the CDN answers
// repeats, so a session check would guard nothing.
router.get("/browse/:tab/:page", async ({ params }, res) => {
  const parsed = browseParamsSchema.safeParse(params);
  if (!parsed.success) {
    return res(
      badRequest(
        `Expected a tab (${VIDEO_GAME_BROWSE_TABS.join(", ")}) and a page from 1 to ${MAX_BROWSE_PAGE}`,
      ),
    );
  }
  const page = await browseIgdbGames(parsed.data.tab, parsed.data.page);
  return res(cdnCached(ok<VideoGameBrowsePage>(page), BROWSE_CACHE_CONTROL));
});

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) =>
  router.route({ event, context, params: {} });

export { handler, router };
