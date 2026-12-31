import { z } from "zod";

import { stepChangeError } from "../../../../lib/awards";
import { isDefined } from "../../../../lib/checks/checks";
import { AwardsStep } from "../../../../lib/types/awards";
import AwardsRepository, { reject } from "../../repositories/AwardsRepository";
import UserRepository from "../../repositories/UserRepository";
import { parseBody } from "../../utils/parseBody";
import { badRequest, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { secured } from "../../utils/session";
import { type ClubAwardRequest } from "./utils";

const router = new Router<ClubAwardRequest>("/api/club/:clubSlug/awards/:year<\\d+>/step");

const updateStepSchema = z.object({
  step: z.enum(AwardsStep),
});

router.put("/", secured<ClubAwardRequest>, async ({ event, clubId, year }, res) => {
  const body = parseBody(event, updateStepSchema, res);
  if (isRouterResponse(body)) return body;

  const { step } = body;

  const members = await UserRepository.getMembersByClubId(clubId);
  const memberIds = members.map((member) => member.id);

  const rejection = await AwardsRepository.updateByYear(clubId, year, (currentData) => {
    const error = stepChangeError(currentData, step, memberIds);
    return isDefined(error) ? reject(error) : { ...currentData, step };
  });
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

export default router;
