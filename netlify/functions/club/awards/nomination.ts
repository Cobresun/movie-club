import { z } from "zod";

import { addNomination, removeNomination } from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import { WorkType } from "../../../../lib/types/generated/db";
import AwardsRepository from "../../repositories/AwardsRepository";
import { parseBody } from "../../utils/parseBody";
import { getProvider } from "../../utils/providers";
import { requireParam } from "../../utils/requireParam";
import { badRequest, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { secured } from "../../utils/session";
import { type ClubAwardRequest } from "./utils";

const router = new Router<ClubAwardRequest>("/api/club/:clubSlug/awards/:year<\\d+>/nomination");

const addNominationSchema = z.object({
  awardTitle: z.string(),
  movieId: z.number(),
});

router.post("/", secured<ClubAwardRequest>, async ({ event, clubId, year, userId }, res) => {
  const body = parseBody(event, addNominationSchema, res);
  if (isRouterResponse(body)) return body;

  const { awardTitle, movieId } = body;

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    addNomination(data, {
      awardTitle,
      userId,
      nominee: { movieId, nominatedBy: [], ranking: {} },
    }),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  // The year describes a nominee from the cache once the club has removed the
  // movie. Caching is best-effort, as when a movie is added to a list.
  try {
    await getProvider(WorkType.MOVIE).fetchAndCacheDetails(String(movieId));
  } catch (error) {
    console.error(`Failed to cache movie details for nominee ${movieId}: ${String(error)}`);
  }

  return res(ok());
});

router.delete(
  "/:movieId",
  secured<ClubAwardRequest>,
  async ({ event, params, clubId, year, userId }, res) => {
    const awardTitle = event.queryStringParameters?.awardTitle;
    const movieIdParam = requireParam(params, "movieId", res);
    if (isRouterResponse(movieIdParam)) return movieIdParam;
    const movieId = Number.parseInt(movieIdParam, 10);

    if (!hasValue(awardTitle)) return res(badRequest("Missing award title in query parameters"));

    const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
      removeNomination(data, { awardTitle, userId, movieId }),
    );
    if (rejection) return res(badRequest(rejection.rejected));

    return res(ok());
  },
);

export default router;
