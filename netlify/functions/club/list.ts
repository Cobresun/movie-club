import { z } from "zod";

import { hasValue, isDefined } from "../../../lib/checks/checks.js";
import {
  type StreamingServicesByExternalId,
  streamingRegionSchema,
} from "../../../lib/streamingServices.js";
import { WorkListSystemType } from "../../../lib/types/generated/db.js";
import {
  type CastNamesByExternalId,
  type ClubListSummary,
  type DetailedReviewListItem,
  type DetailedWorkListItem,
  type ImportItem,
  type ImportItemResult,
  type ImportItemsResponse,
  importItemsSchema,
  type UserListItemWithSource,
  listInsertDtoSchema,
} from "../../../lib/types/lists.js";
import ClubRepository from "../repositories/ClubRepository";
import ListRepository from "../repositories/ListRepository";
import ReviewRepository from "../repositories/ReviewRepository";
import UserRepository from "../repositories/UserRepository";
import WorkCommentRepository from "../repositories/WorkCommentRepository";
import WorkRepository from "../repositories/WorkRepository";
import { toDetailedListItem, toUserListItemsWithSource } from "../utils/listItems";
import { parseBody } from "../utils/parseBody";
import {
  getCastNamesForWorks,
  getExternalSummariesForWorks,
  getProvider,
} from "../utils/providers";
import { requireParam } from "../utils/requireParam";
import { badRequest, internalServerError, ok } from "../utils/responses";
import { buildReviewScores } from "../utils/reviewScores";
import { isRouterResponse, Router } from "../utils/router";
import { secured } from "../utils/session";
import { getStreamingServicesForWorks } from "../utils/streamingServices";
import { type ClubRequest, type ListRequest, validListId } from "../utils/validation";
import { BadRequest } from "@/common/errorCodes";

const router = new Router<ClubRequest>("/api/club/:clubSlug/list");

// ---------------------------------------------------------------------------
// System list: reviews
//
// Reviews are kept as a dedicated path because the response shape is richer
// (per-user scores, average) than a regular list and the frontend has a
// dedicated query for it. Internally it resolves the system list ID via
// system_type.
// ---------------------------------------------------------------------------

router.get("/reviews", async ({ clubId }, res) => {
  const workList = await getReviewList(clubId);
  return res(ok<DetailedReviewListItem[]>(workList));
});

// ---------------------------------------------------------------------------
// User lists collection
// ---------------------------------------------------------------------------

router.get("/", async ({ clubId }, res) => {
  const lists = await ListRepository.getListsForClub(clubId);
  return res(
    ok<ClubListSummary[]>(
      lists.map((row) => ({
        id: row.id,
        title: row.title,
        systemType: row.system_type,
        itemCount: Number(row.item_count),
      })),
    ),
  );
});

const createListSchema = z.object({
  title: z.string().min(1).max(100),
});

const reorderListsSchema = z.object({
  listIds: z.array(z.string()).min(1),
});

router.put("/reorder", secured, async ({ clubId, event }, res) => {
  const body = parseBody(event, reorderListsSchema, res);
  if (isRouterResponse(body)) return body;

  await ListRepository.reorderLists(clubId, body.listIds);
  return res(ok());
});

router.post("/", secured, async ({ clubId, event }, res) => {
  const body = parseBody(event, createListSchema, res);
  if (isRouterResponse(body)) return body;

  const created = await ListRepository.createList(clubId, body.title);
  return res(
    ok<ClubListSummary>({
      id: created.id,
      title: created.title,
      systemType: created.system_type,
      itemCount: 0,
    }),
  );
});

// ---------------------------------------------------------------------------
// Single list (operations on :listId)
//
// Each route runs validListId to load the list and verify it belongs to the
// resolved club, then secured for write operations. Routes are declared on
// the main router (rather than a sub-router) so the chain inference can
// thread ListRequest through validListId -> secured -> handler.
// ---------------------------------------------------------------------------

// All items across the club's user lists in one request, tagged with their
// source list. Replaces the frontend's one-request-per-list fan-out (each of
// which paid its own function invocation + middleware queries).
router.get("/all-items", async ({ clubId }, res) => {
  const items = await ListRepository.getAllUserListItems(clubId);
  return res(ok<UserListItemWithSource[]>(await toUserListItemsWithSource(items)));
});

// Cast names for every work on the club's lists, reviews included. The bulk
// list and review payloads leave them out (they were half of those payloads),
// so the cast filter loads this beside them rather than ahead of first paint.
router.get("/cast-names", async ({ clubId }, res) => {
  const works = await ListRepository.getClubWorks(clubId);
  const castNames = await getCastNamesForWorks(
    works.map((work) => ({ externalId: work.external_id, type: work.type })),
  );
  return res(ok<CastNamesByExternalId>(Object.fromEntries(castNames)));
});

// What the streaming filter offers, read from the details cache: one request
// for the club rather than a TMDB lookup per work from every viewer.
router.get("/streaming-services", async ({ clubId, event }, res) => {
  const region = streamingRegionSchema.safeParse(event.queryStringParameters?.region);
  if (!region.success) return res(badRequest("region must be a two-letter country code"));

  const works = await ListRepository.getClubWorks(clubId);
  const services = await getStreamingServicesForWorks(
    works.map((work) => ({ externalId: work.external_id, type: work.type })),
    region.data,
  );
  return res(ok<StreamingServicesByExternalId>(Object.fromEntries(services)));
});

router.get("/:listId", validListId, async ({ listId }, res) => {
  const items = await ListRepository.getListItems(listId);
  const externalData = await getExternalSummariesForWorks(
    items.map((item) => ({ externalId: item.external_id, type: item.type })),
  );

  const mapped = items.map((item) => toDetailedListItem(item, externalData));
  return res(ok<DetailedWorkListItem[]>(mapped));
});

const renameSchema = z.object({
  title: z.string().min(1).max(100),
});

router.put(
  "/:listId",
  validListId,
  secured<ListRequest>,
  async ({ listId, listSystemType, event }, res) => {
    if (listSystemType !== null) {
      return res(badRequest("Cannot rename a system list"));
    }
    const body = parseBody(event, renameSchema, res);
    if (isRouterResponse(body)) return body;

    await ListRepository.renameList(listId, body.title);
    return res(ok());
  },
);

router.delete(
  "/:listId",
  validListId,
  secured<ListRequest>,
  async ({ listId, listSystemType }, res) => {
    if (listSystemType !== null) {
      return res(badRequest("Cannot delete a system list"));
    }
    await ListRepository.deleteList(listId);
    return res(ok());
  },
);

// -- items on a single list --

router.post(
  "/:listId/items",
  validListId,
  secured<ListRequest>,
  async ({ listId, clubId, userId, event }, res) => {
    const body = parseBody(event, listInsertDtoSchema, res);
    if (isRouterResponse(body)) return body;

    // insert() upserts on (club_id, type, external_id) and always returns the
    // id, so no lookup-then-insert dance is needed.
    const work = await WorkRepository.insert(clubId, body);

    // Caching is best-effort and a no-op when the details are already cached:
    // a provider outage must not fail the add, since the scheduled refresh
    // (movies) or a later add fills the details in.
    if (hasValue(body.externalId)) {
      try {
        await getProvider(body.type).fetchAndCacheDetails(body.externalId);
      } catch (error) {
        console.error(
          `Failed to cache ${body.type} details for ${body.externalId}: ${String(error)}`,
        );
      }
    }

    // Single INSERT ... SELECT computes the position and detects "already in
    // list" via the (list_id, work_id) unique constraint in one round trip.
    const inserted = await ListRepository.insertItemInList(listId, work.id, userId);
    if (!inserted) {
      return res(badRequest(BadRequest.ItemInList));
    }
    return res(ok());
  },
);

// A member's history from elsewhere, back-dated to when it happened there.
// Only a diary imports: in a shared club it would fill everyone's lists with
// one member's past. A work already on the list is left exactly as it is, so
// running the same import again changes nothing.
router.post(
  "/:listId/import",
  validListId,
  secured<ListRequest>,
  async ({ listId, listSystemType, clubId, clubPersonal, userId, event }, res) => {
    if (!clubPersonal) {
      return res(badRequest("Only a diary can import history"));
    }
    const body = parseBody(event, importItemsSchema, res);
    if (isRouterResponse(body)) return body;

    const isReviews = listSystemType === WorkListSystemType.REVIEWS;
    if (!isReviews && body.items.some((item) => isDefined(item.score) || hasValue(item.note))) {
      return res(badRequest("Scores and notes go on the reviews list"));
    }

    await cacheImportedDetails(body.items);

    // One item at a time, in the order sent, so positions follow that order.
    const results: ImportItemResult[] = [];
    for (const item of body.items) {
      const addedDate = new Date(item.addedDate);
      const work = await WorkRepository.insert(clubId, item.work);
      const added = await ListRepository.insertItemInList(listId, work.id, userId, addedDate);
      if (!added) {
        results.push("existing");
        continue;
      }
      if (isDefined(item.score)) {
        await ReviewRepository.setScore(listId, work.id, userId, item.score, addedDate);
      }
      if (hasValue(item.note)) {
        await WorkCommentRepository.insert(
          work.id,
          clubId,
          userId,
          item.note,
          undefined,
          false,
          addedDate,
        );
      }
      results.push("added");
    }
    return res(ok<ImportItemsResponse>({ results }));
  },
);

router.delete(
  "/:listId/items/:workId",
  validListId,
  secured<ListRequest>,
  async ({ listId, clubId, params }, res) => {
    const workId = requireParam(params, "workId", res);
    if (isRouterResponse(workId)) return workId;
    const exists = await ListRepository.isItemInList(listId, workId);
    if (!exists) {
      // A child work (a TV episode) is on the list only through its parent:
      // taking it off the list deletes it, and with it every score it has.
      if (await ListRepository.isOnList(listId, workId)) {
        await WorkRepository.delete(clubId, workId);
        return res(ok());
      }
      return res(badRequest("This movie does not exist in the list"));
    }
    await ListRepository.deleteItemFromList(listId, workId);
    try {
      await WorkRepository.delete(clubId, workId);
    } catch (e) {
      if (
        typeof e !== "object" ||
        e === null ||
        !("constraint" in e) ||
        e.constraint !== "fk_work_list_item_work_id"
      ) {
        return res(internalServerError("Failed to delete work"));
      }
    }
    return res(ok());
  },
);

const reorderSchema = z.object({
  workIds: z.array(z.string()).min(1),
});

router.put(
  "/:listId/reorder",
  validListId,
  secured<ListRequest>,
  async ({ listId, event }, res) => {
    const body = parseBody(event, reorderSchema, res);
    if (isRouterResponse(body)) return body;

    await ListRepository.reorderList(listId, body.workIds);
    return res(ok());
  },
);

const updateAddedDateSchema = z.object({
  addedDate: z.iso.datetime({ offset: true }),
});

router.put(
  "/:listId/items/:workId/added-date",
  validListId,
  secured<ListRequest>,
  async ({ listId, params, event }, res) => {
    const workId = requireParam(params, "workId", res);
    if (isRouterResponse(workId)) return workId;
    const body = parseBody(event, updateAddedDateSchema, res);
    if (isRouterResponse(body)) return body;

    const exists = await ListRepository.isItemInList(listId, workId);
    if (!exists) {
      return res(badRequest("This work does not exist in the list"));
    }
    await ListRepository.updateAddedDate(listId, workId, new Date(body.addedDate));
    return res(ok());
  },
);

// Omitting userId clears the attribution, for a work nobody in particular picked.
const updateAddedBySchema = z.object({
  userId: z.string().min(1).optional(),
});

router.put(
  "/:listId/items/:workId/added-by",
  validListId,
  secured<ListRequest>,
  async ({ listId, clubId, params, event }, res) => {
    const workId = requireParam(params, "workId", res);
    if (isRouterResponse(workId)) return workId;
    const body = parseBody(event, updateAddedBySchema, res);
    if (isRouterResponse(body)) return body;

    const { userId } = body;
    const [exists, isMember] = await Promise.all([
      ListRepository.isItemInList(listId, workId),
      userId === undefined || ClubRepository.isUserInClub(clubId, userId),
    ]);
    if (!exists) {
      return res(badRequest("This work does not exist in the list"));
    }
    if (!isMember) {
      return res(badRequest("That user is not a member of this club"));
    }
    await ListRepository.updateAddedBy(listId, workId, userId);
    return res(ok());
  },
);

const moveSchema = z.object({
  destinationListId: z.string(),
});

router.post(
  "/:listId/items/:workId/move",
  validListId,
  secured<ListRequest>,
  async ({ listId, clubId, params, event }, res) => {
    const workId = requireParam(params, "workId", res);
    if (isRouterResponse(workId)) return workId;
    const body = parseBody(event, moveSchema, res);
    if (isRouterResponse(body)) return body;

    // Destination ownership is validated inside the move transaction (the
    // destination row is fetched there anyway), saving a separate round trip.
    const moved = await ListRepository.moveItem(listId, body.destinationListId, workId, clubId);
    if (!moved) {
      return res(badRequest("Destination list not found"));
    }
    return res(ok());
  },
);

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** How many works' details an import fetches from their source at once. */
const IMPORT_CACHE_CONCURRENCY = 10;

/**
 * Cache the details of every imported work. Best-effort, as for a single add:
 * a work whose source fails is still imported, and a later refresh fills it in.
 */
async function cacheImportedDetails(items: ImportItem[]) {
  const works = [
    ...new Map(
      items
        .map((item) => item.work)
        .filter((work) => hasValue(work.externalId))
        .map((work) => [`${work.type}:${work.externalId}`, work]),
    ).values(),
  ];
  for (let i = 0; i < works.length; i += IMPORT_CACHE_CONCURRENCY) {
    const batch = works.slice(i, i + IMPORT_CACHE_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((work) => getProvider(work.type).fetchAndCacheDetails(work.externalId ?? "")),
    );
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        const work = batch[index];
        console.error(
          `Failed to cache ${work.type} details for ${work.externalId}: ${String(result.reason)}`,
        );
      }
    });
  }
}

/**
 * When a work joined the reviews: when it was put on the list, or, for a child
 * work (which is on the list only through its parent), when it was first
 * scored.
 */
function reviewedDate(
  rows: { parent_work_id: string | null; time_added: Date; created_date: Date | null }[],
): Date {
  const [first] = rows;
  if (!hasValue(first.parent_work_id)) return first.time_added;
  const scored = rows.map((row) => row.created_date).filter(isDefined);
  return scored.length > 0
    ? new Date(Math.min(...scored.map((date) => date.getTime())))
    : first.time_added;
}

async function getReviewList(clubId: string): Promise<DetailedReviewListItem[]> {
  const [reviews, members] = await Promise.all([
    ReviewRepository.getReviewList(clubId),
    UserRepository.getMembersByClubId(clubId),
  ]);
  const memberIds = new Set(members.map((m) => m.id));

  const externalData = await getExternalSummariesForWorks(
    reviews.map((review) => ({
      externalId: review.external_id,
      type: review.type,
    })),
  );

  const groupedReviews = reviews.reduce((acc, review) => {
    const key = review.id;
    let arr = acc.get(key);
    if (!arr) {
      arr = [];
      acc.set(key, arr);
    }
    arr.push(review);
    return acc;
  }, new Map<string, (typeof reviews)[0][]>());

  return Array.from(groupedReviews.entries())
    .map(([key, items]) => {
      const review = items[0];

      const scores = buildReviewScores(items, memberIds);

      return {
        id: key,
        parentId: review.parent_work_id ?? undefined,
        title: review.title,
        createdDate: reviewedDate(items).toISOString(),
        type: review.type,
        imageUrl: review.image_url ?? undefined,
        externalId: review.external_id ?? undefined,
        addedBy: review.added_by_user_id ?? undefined,
        scores,
        externalData: hasValue(review.external_id)
          ? externalData.get(review.external_id)
          : undefined,
      };
    })
    .sort((a, b) => b.createdDate.localeCompare(a.createdDate));
}

export default router;
