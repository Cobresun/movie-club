import { z } from "zod";

import {
  addNomination,
  makeBaseNomination,
  reject,
  removeNomination,
} from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import { AwardNomineeType } from "../../../../lib/types/awards";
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
  nomineeId: z.number(),
});

router.post("/", secured<ClubAwardRequest>, async ({ event, clubId, year, userId }, res) => {
  const body = parseBody(event, addNominationSchema, res);
  if (isRouterResponse(body)) return body;

  const { awardTitle, nomineeId } = body;

  let nomineeType: AwardNomineeType | undefined;
  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) => {
    const category = data.awards.find((award) => award.title === awardTitle);
    if (!category) return reject(`"${awardTitle}" is not a category`);
    nomineeType = category.nomineeType;
    return addNomination(data, {
      awardTitle,
      userId,
      nominee: makeBaseNomination(category.nomineeType, nomineeId),
    });
  });
  if (rejection) return res(badRequest(rejection.rejected));

  // The year describes a movie nominee from the cache once the club has removed
  // the movie. Caching is best-effort, as when a movie is added to a list.
  if (nomineeType === AwardNomineeType.Movie) {
    try {
      await getProvider(WorkType.MOVIE).fetchAndCacheDetails(String(nomineeId));
    } catch (error) {
      console.error(`Failed to cache movie details for nominee ${nomineeId}: ${String(error)}`);
    }
  }

  return res(ok());
});

router.delete(
  "/:nomineeId",
  secured<ClubAwardRequest>,
  async ({ event, params, clubId, year, userId }, res) => {
    const awardTitle = event.queryStringParameters?.awardTitle;
    const nomineeIdParam = requireParam(params, "nomineeId", res);
    if (isRouterResponse(nomineeIdParam)) return nomineeIdParam;
    const nomineeId = Number.parseInt(nomineeIdParam, 10);

    if (!hasValue(awardTitle)) return res(badRequest("Missing award title in query parameters"));

    const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
      removeNomination(data, { awardTitle, userId, nomineeId }),
    );
    if (rejection) return res(badRequest(rejection.rejected));

    return res(ok());
  },
);

export default router;
