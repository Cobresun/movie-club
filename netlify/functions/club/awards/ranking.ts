import { z } from "zod";

import { castBallot } from "../../../../lib/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { parseBody } from "../../utils/parseBody";
import { badRequest, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { secured } from "../../utils/session";
import { type ClubAwardRequest } from "./utils";

const router = new Router<ClubAwardRequest>("/api/club/:clubSlug/awards/:year<\\d+>/ranking");

const addRankingSchema = z.object({
  awardTitle: z.string(),
  nominees: z.array(z.number()),
});

router.post("/", secured<ClubAwardRequest>, async ({ event, clubId, year, userId }, res) => {
  const body = parseBody(event, addRankingSchema, res);
  if (isRouterResponse(body)) return body;

  const { awardTitle, nominees } = body;

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    castBallot(data, { awardTitle, userId, nominees }),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

export default router;
