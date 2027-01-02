import { z } from "zod";

import {
  addNomination,
  makeBaseNomination,
  reject,
  removeNomination,
} from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import AwardsRepository from "../../repositories/AwardsRepository";
import { parseBody } from "../../utils/parseBody";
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

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) => {
    const category = data.awards.find((award) => award.title === awardTitle);
    if (!category) return reject(`"${awardTitle}" is not a category`);
    return addNomination(data, {
      awardTitle,
      userId,
      nominee: makeBaseNomination(category.nomineeType, nomineeId),
    });
  });
  if (rejection) return res(badRequest(rejection.rejected));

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
