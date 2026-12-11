import { type Handler, type HandlerContext, type HandlerEvent } from "@netlify/functions";
import { z } from "zod";

import { isDefined } from "../../lib/checks/checks.js";
import { WorkType } from "../../lib/types/generated/db.js";
import {
  type BrowsePage,
  WORK_SEARCH_QUERY_MAX_LENGTH,
  type WorkSearchResult,
} from "../../lib/types/search";
import { getProvider } from "./utils/providers";
import { badRequest, notFound, ok } from "./utils/responses";
import { Router } from "./utils/router";
import { loggedIn } from "./utils/session";

const router = new Router("/api/work-search");

/**
 * A browse page reads the same for everyone and changes slowly, so the CDN
 * answers repeats and refreshes them in the background.
 */
const BROWSE_CACHE_CONTROL = "public, durable, s-maxage=3600, stale-while-revalidate=86400";

const workTypeSchema = z.object({ workType: z.enum(WorkType) });
const browseParamsSchema = workTypeSchema.extend({ tab: z.string().min(1) });
const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(WORK_SEARCH_QUERY_MAX_LENGTH),
});
const browseQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(50).default(1) });

function catalogSearchFor(workType: WorkType) {
  return getProvider(workType).catalogSearch;
}

// Public: the response is the same for every caller and the CDN answers
// repeats, so a session check would guard nothing.
router.get("/:workType/browse/:tab", async ({ params, event }, res) => {
  const parsedParams = browseParamsSchema.safeParse(params);
  if (!parsedParams.success) return res(badRequest("Expected a work type and a browse tab"));
  const parsedQuery = browseQuerySchema.safeParse(event.queryStringParameters ?? {});
  if (!parsedQuery.success) return res(badRequest("Expected a page number from 1 to 50"));

  const catalogSearch = catalogSearchFor(parsedParams.data.workType);
  if (!isDefined(catalogSearch)) return res(notFound("This work type is not searched here"));

  const page = await catalogSearch.browse(parsedParams.data.tab, parsedQuery.data.page);
  if (!isDefined(page)) return res(notFound("No such browse tab"));
  const response = ok<BrowsePage>(page);
  return res({
    ...response,
    headers: { ...response.headers, "Netlify-CDN-Cache-Control": BROWSE_CACHE_CONTROL },
  });
});

// Signed in, like the add modal it serves: every query spends a request of
// the source's rate limit, and free text would make the CDN miss anyway.
router.get("/:workType", loggedIn, async ({ params, event }, res) => {
  const parsedParams = workTypeSchema.safeParse(params);
  if (!parsedParams.success) return res(badRequest("Expected a work type"));
  const parsedQuery = searchQuerySchema.safeParse(event.queryStringParameters ?? {});
  if (!parsedQuery.success) return res(badRequest("Expected a search query"));

  const catalogSearch = catalogSearchFor(parsedParams.data.workType);
  if (!isDefined(catalogSearch)) return res(notFound("This work type is not searched here"));

  return res(ok<WorkSearchResult[]>(await catalogSearch.search(parsedQuery.data.q)));
});

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) =>
  router.route({ event, context, params: {} });

export { handler };
