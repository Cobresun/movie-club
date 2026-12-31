import { type Handler, type HandlerContext, type HandlerEvent } from "@netlify/functions";
import { z } from "zod";

import { hasValue } from "../../lib/checks/checks.js";
import { type ClubPreview } from "../../lib/types/club";
import { type MemberScoredWork } from "../../lib/types/lists";
import ClubRepository from "./repositories/ClubRepository";
import ReviewRepository from "./repositories/ReviewRepository";
import UserRepository from "./repositories/UserRepository";
import { toClubPreview } from "./utils/clubPreview";
import { parseBody } from "./utils/parseBody";
import { getExternalSummariesForWorks } from "./utils/providers";
import { badRequest, ok } from "./utils/responses";
import { isRouterResponse, Router } from "./utils/router";
import { loggedIn } from "./utils/session";

const router = new Router("/api/member");

const updateNameSchema = z.object({ name: z.string() });

/** Checked apart from the body, so a refusal can say what is wrong with the name. */
const nameSchema = z.string().trim().min(1, "Name cannot be empty").max(100, "Name is too long");

router.get("/clubs", loggedIn, async (req, res) => {
  const previews = await ClubRepository.getPreviewsByUserId(req.userId);
  return res(ok<ClubPreview[]>(previews.map(toClubPreview)));
});

// Every work the member has scored, in any club they belong to. Score Assist
// draws its comparison pool from here so a member reviewing in one club can be
// asked about works they only ever scored in another.
router.get("/scores", loggedIn, async (req, res) => {
  const rows = await ReviewRepository.getScoredWorksByUser(req.userId);
  const externalData = await getExternalSummariesForWorks(
    rows.map((row) => ({ externalId: row.external_id, type: row.type })),
  );

  const result: MemberScoredWork[] = rows.map((row) => ({
    workId: row.work_id,
    clubId: row.club_id,
    clubName: row.club_name,
    clubSlug: row.club_slug,
    type: row.type,
    title: row.title,
    imageUrl: row.image_url ?? undefined,
    externalId: row.external_id ?? undefined,
    externalData: hasValue(row.external_id) ? externalData.get(row.external_id) : undefined,
    score: parseFloat(row.score),
    scoredDate: row.created_date.toISOString(),
  }));
  return res(ok<MemberScoredWork[]>(result));
});

router.put("/name", loggedIn, async (req, res) => {
  const body = parseBody(req.event, updateNameSchema, res);
  if (isRouterResponse(body)) return body;

  const name = nameSchema.safeParse(body.name);
  if (!name.success) {
    return res(badRequest(name.error.issues[0].message));
  }

  await UserRepository.updateName(req.userId, name.data);

  return res(ok());
});

const handler: Handler = (event: HandlerEvent, context: HandlerContext) =>
  router.route({ event, context, params: {} });

export { handler, router };
