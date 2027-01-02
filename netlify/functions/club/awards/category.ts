import { z } from "zod";

import {
  addCategory,
  awardNomineeTypeSchema,
  awardTitleSchema,
  removeCategory,
  renameCategory,
  reorderCategories,
} from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import { AwardNomineeType } from "../../../../lib/types/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { parseBody } from "../../utils/parseBody";
import { badRequest, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { secured } from "../../utils/session";
import { type ClubAwardRequest } from "./utils";

const router = new Router<ClubAwardRequest>("/api/club/:clubSlug/awards/:year<\\d+>/category");

const addCategorySchema = z.object({
  title: awardTitleSchema,
  nomineeType: awardNomineeTypeSchema.default(AwardNomineeType.Movie),
});

router.post("/", secured<ClubAwardRequest>, async ({ event, clubId, year }, res) => {
  const body = parseBody(event, addCategorySchema, res);
  if (isRouterResponse(body)) return body;

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    addCategory(data, body.title, body.nomineeType),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

const updateCategorySchema = z.object({
  categories: z.array(z.string()),
});

router.put("/", secured<ClubAwardRequest>, async ({ event, clubId, year }, res) => {
  const body = parseBody(event, updateCategorySchema, res);
  if (isRouterResponse(body)) return body;

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    reorderCategories(data, body.categories),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

const renameCategorySchema = z.object({
  awardTitle: z.string(),
  title: awardTitleSchema,
  nomineeType: awardNomineeTypeSchema.optional(),
});

router.put("/name", secured<ClubAwardRequest>, async ({ event, clubId, year }, res) => {
  const body = parseBody(event, renameCategorySchema, res);
  if (isRouterResponse(body)) return body;

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    renameCategory(data, body),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

// The title is free text, so it travels in the query string: Netlify decodes
// the path before routing, and a space, "/" or "(" no longer matches a segment.
router.delete("/", secured<ClubAwardRequest>, async ({ event, clubId, year }, res) => {
  const awardTitle = event.queryStringParameters?.awardTitle;
  if (!hasValue(awardTitle)) return res(badRequest("Missing award title in query parameters"));

  const rejection = await AwardsRepository.updateByYear(clubId, year, (data) =>
    removeCategory(data, awardTitle),
  );
  if (rejection) return res(badRequest(rejection.rejected));

  return res(ok());
});

export default router;
