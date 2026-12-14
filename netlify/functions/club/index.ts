import { type Handler, type HandlerContext, type HandlerEvent } from "@netlify/functions";
import { z } from "zod";

import { hasElements, hasValue, isDefined } from "../../../lib/checks/checks.js";
import {
  type ClubPreview,
  type ClubSlugResponse,
  type CreatedClubResponse,
} from "../../../lib/types/club";
import { ClubType } from "../../../lib/types/generated/db.js";
import { type DetailedWorkData, type NextWorkResponse } from "../../../lib/types/lists";
import ClubRepository from "../repositories/ClubRepository";
import ListRepository from "../repositories/ListRepository";
import SettingsRepository from "../repositories/SettingsRepository";
import UserRepository from "../repositories/UserRepository";
import WorkRepository from "../repositories/WorkRepository";
import { db } from "../utils/database";
import { toUserListItemsWithSource } from "../utils/listItems";
import { parseBody } from "../utils/parseBody";
import { getProvider, providerForClub } from "../utils/providers";
import { ok, badRequest, notFound } from "../utils/responses";
import { isRouterResponse, Router } from "../utils/router";
import { loggedIn, secured } from "../utils/session";
import { validateSlug } from "../utils/slug";
import { validClubSlug } from "../utils/validation";
import awardsRouter from "./awards";
import inviteRouter from "./invite";
import listRouter from "./list";
import membersRouter from "./members";
import joinRouter from "./members/join";
import recommendationsRouter from "./recommendations";
import reviewsRouter from "./reviews";
import settingsRouter from "./settings";

const router = new Router("/api/club");
router.use("/:clubSlug/list", validClubSlug, listRouter);
router.use("/:clubSlug/reviews", validClubSlug, reviewsRouter);
router.use("/:clubSlug/members", validClubSlug, membersRouter);
router.use("/:clubSlug/awards", validClubSlug, awardsRouter);
router.use("/:clubSlug/invite", validClubSlug, inviteRouter);
router.use("/:clubSlug/settings", validClubSlug, settingsRouter);
router.use("/:clubSlug/recommendations", validClubSlug, recommendationsRouter);
router.get("/:clubSlug", validClubSlug, async ({ clubId }, res) => {
  const preview = await ClubRepository.getPreview(clubId);
  if (!isDefined(preview)) return res(notFound("Club not found"));
  return res(ok<ClubPreview>(preview));
});

// Full external metadata (including the cast list) for a single work. Bulk
// list/review payloads carry only summaries; the detail drawer fetches this
// on demand.
router.get("/:clubSlug/work/:workId/details", validClubSlug, async ({ clubId, params }, res) => {
  if (!hasValue(params.workId)) return res(notFound("Work not found"));
  const work = await WorkRepository.getById(clubId, params.workId);
  if (!work) return res(notFound("Work not found"));

  const externalData = hasValue(work.external_id)
    ? (await getProvider(work.type).getExternalData([work.external_id])).get(work.external_id)
    : undefined;
  return res(ok<DetailedWorkData | null>(externalData ?? null));
});

const clubNameUpdateSchema = z.object({
  name: z.string().min(1).max(100),
});

router.put("/:clubSlug/name", validClubSlug, secured, async ({ event, clubId }, res) => {
  const body = parseBody(event, clubNameUpdateSchema, res);
  if (isRouterResponse(body)) return body;

  const { name } = body;
  await ClubRepository.updateName(clubId, name);

  return res(ok());
});

router.use("/join", joinRouter);
router.use("/joinInfo/:token", joinRouter);

const clubCreateSchema = z
  .object({
    name: z.string(),
    members: z.array(z.string()),
    type: z.enum(ClubType).default(ClubType.MOVIE),
    personal: z.boolean().default(false),
  })
  // A diary's one member is whoever creates it, taken from the session.
  .refine(({ personal, members }) => !personal || !hasElements(members), {
    message: "A diary has no members to add",
  });

router.post("/", loggedIn, async ({ event, userId }, res) => {
  const body = parseBody(event, clubCreateSchema, res);
  if (isRouterResponse(body)) return body;
  const { name, members, type, personal } = body;

  // Create Club
  const newClub = await ClubRepository.insert(name, type, personal);

  if (!newClub) {
    return res(badRequest("Failed to create club in database"));
  }

  // Create the default user list (named per media type) + Reviews system list
  await ListRepository.createListsForClub(newClub.id, providerForClub(type).defaultListTitle);

  // Create default settings
  await SettingsRepository.createDefaultSettings(newClub.id);

  if (personal) {
    await db
      .insertInto("club_member")
      .values({ club_id: newClub.id, user_id: userId, role: "admin" })
      .execute();
    return res(ok<CreatedClubResponse>({ clubId: newClub.id, slug: newClub.slug }));
  }

  // Create club_member entries for members
  let hasErrors = false;
  const memberPromises = members.map(async (email, index) => {
    try {
      const user = await UserRepository.getByEmail(email);
      await db
        .insertInto("club_member")
        .values({
          club_id: newClub.id,
          user_id: user.id,
          role: index === 0 ? "admin" : "member", // until better roles this makes the first member an admin
        })
        .execute();
    } catch (error) {
      hasErrors = true;
      console.log(`Failed to add member ${email}: ${String(error)}`);
    }
  });
  await Promise.all(memberPromises);

  return res(
    hasErrors
      ? badRequest("Error creating club")
      : ok<CreatedClubResponse>({ clubId: newClub.id, slug: newClub.slug }),
  );
});

router.get("/:clubSlug/nextWork", validClubSlug, async ({ clubId }, res) => {
  const [nextWork, item] = await Promise.all([
    WorkRepository.getNextWork(clubId),
    ListRepository.getNextWorkItem(clubId),
  ]);
  const [work] = isDefined(item) ? await toUserListItemsWithSource([item]) : [];
  return res(ok<NextWorkResponse>({ workId: nextWork?.work_id, work }));
});

const nextWorkSchema = z.object({
  workId: z.string(),
});

router.put("/:clubSlug/nextWork", validClubSlug, secured, async ({ event, clubId }, res) => {
  const body = parseBody(event, nextWorkSchema, res);
  if (isRouterResponse(body)) return body;
  const { workId } = body;

  await WorkRepository.deleteNextWork(clubId);
  await WorkRepository.setNextWork(clubId, workId);

  return res(ok());
});

router.delete("/:clubSlug/nextWork", validClubSlug, secured, async ({ clubId }, res) => {
  await WorkRepository.deleteNextWork(clubId);
  return res(ok());
});

const updateSlugSchema = z.object({
  slug: z.string(),
});

router.put("/:clubSlug/slug", validClubSlug, secured, async ({ clubId, event }, res) => {
  const body = parseBody(event, updateSlugSchema, res);
  if (isRouterResponse(body)) return body;

  const { slug: newSlug } = body;

  const validationError = validateSlug(newSlug);
  if (hasValue(validationError)) {
    return res(badRequest(validationError));
  }

  const slugTaken = await ClubRepository.slugExists(newSlug, clubId);
  if (slugTaken) {
    return res(badRequest("This url is already in use by another club"));
  }

  await ClubRepository.updateSlug(clubId, newSlug);

  return res(ok<ClubSlugResponse>({ slug: newSlug }));
});

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) =>
  router.route({ event, context, params: {} });

export { handler, router };
