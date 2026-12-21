import { z } from "zod";

import { revealCategory } from "../../../../lib/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { parseBody } from "../../utils/parseBody";
import { badRequest, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { secured } from "../../utils/session";
import { type ClubAwardRequest } from "./utils";

const router = new Router<ClubAwardRequest>("/api/club/:clubSlug/awards/:year<\\d+>/reveal");

const revealSchema = z.object({
  awardTitle: z.string(),
});

router.post("/", secured<ClubAwardRequest>, async ({ event, clubId, year }, res) => {
  const body = parseBody(event, revealSchema, res);
  if (isRouterResponse(body)) return body;

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    revealCategory(data, body.awardTitle),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

export default router;
