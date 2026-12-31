import { z } from "zod";

import { hasValue, isDefined } from "../../../lib/checks/checks.js";
import { addCommentSchema, updateCommentSchema } from "../../../lib/comments.js";
import {
  type DiscussionQuestionsResponse,
  FUN_FACT_KINDS,
  funFactSchema,
  type FunFactsResponse,
  type ReviewScores,
  type SharedReviewResponse,
  type WorkCommentDto,
} from "../../../lib/types/lists";
import { type CastMember } from "../../../lib/types/tmdb";
import ListRepository from "../repositories/ListRepository";
import ReviewRepository from "../repositories/ReviewRepository";
import UserRepository from "../repositories/UserRepository";
import WorkCommentRepository from "../repositories/WorkCommentRepository";
import WorkRepository from "../repositories/WorkRepository";
import SharedReviewService from "../services/SharedReviewService";
import { generateJson } from "../utils/gemini";
import { parseBody } from "../utils/parseBody";
import { getProvider } from "../utils/providers";
import { MAX_DISCUSSION_QUESTIONS } from "../utils/providers/discussionPrompt";
import { MAX_FUN_FACTS } from "../utils/providers/funFactsPrompt";
import { requireParam } from "../utils/requireParam";
import { badRequest, notFound, ok, unauthorized } from "../utils/responses";
import { buildReviewScores } from "../utils/reviewScores";
import { isRouterResponse, Router } from "../utils/router";
import { secured } from "../utils/session";
import { type ClubRequest } from "../utils/validation";
import { toWorkCommentDto } from "../utils/workComments";

const router = new Router<ClubRequest>("/api/club/:clubSlug/reviews");

// Cast lists for every reviewed work, keyed by external id. The bulk reviews
// payload deliberately omits casts (they dominated its size); the statistics
// leaderboards fetch this endpoint instead, only when that page is open.
router.get("/cast", async ({ clubId }, res) => {
  const rows = await ReviewRepository.getReviewList(clubId);
  const items = [...new Map(rows.map((row) => [row.id, row])).values()];

  const castByType = await Promise.all(
    [...new Set(items.map((item) => item.type))].map((type) =>
      getProvider(type).getCast(
        items
          .filter((item) => item.type === type)
          .map((item) => item.external_id)
          .filter(hasValue),
      ),
    ),
  );

  const result: Record<string, CastMember[]> = {};
  for (const map of castByType) {
    for (const [externalId, cast] of map) {
      result[externalId] = cast;
    }
  }
  return res(ok<Record<string, CastMember[]>>(result));
});

const addReviewSchema = z.object({
  score: z.number().min(0).max(10),
  workId: z.string(),
  /** Scores the child of `workId` this names instead (a TV episode of its
   * show), which need not be a work yet. Its provider decides whether it
   * exists. */
  childExternalId: z.string().min(1).optional(),
});

router.post("/", secured, async ({ clubId, userId, event }, res) => {
  const body = parseBody(event, addReviewSchema, res);
  if (isRouterResponse(body)) return body;

  const { score, workId, childExternalId } = body;

  const work = await WorkRepository.getById(clubId, workId);
  if (!isDefined(work)) {
    return res(notFound("Work not found"));
  }

  const reviewsListId = await ListRepository.getReviewsListId(clubId);
  if (!(await ListRepository.isOnList(clubId, reviewsListId, workId))) {
    return res(badRequest("This work is not on the reviews list"));
  }

  let scoredWorkId = workId;
  if (hasValue(childExternalId)) {
    const child = await getProvider(work.type).resolveChild(
      { externalId: work.external_id },
      childExternalId,
    );
    if (!isDefined(child)) {
      return res(badRequest("There is nothing to score there"));
    }
    scoredWorkId = (await WorkRepository.insertChild(clubId, workId, child)).id;
  }

  await ReviewRepository.setScore(clubId, reviewsListId, scoredWorkId, userId, score);
  return res(ok());
});

const updateReviewSchema = z.object({
  score: z.number().min(0).max(10),
});

router.put(`/:reviewId`, secured, async ({ clubId, userId, params, event }, res) => {
  const reviewId = requireParam(params, "reviewId", res);
  if (isRouterResponse(reviewId)) return reviewId;
  const body = parseBody(event, updateReviewSchema, res);
  if (isRouterResponse(body)) return body;

  const { score } = body;
  const review = await ReviewRepository.findById(reviewId, clubId);
  if (!isDefined(review)) {
    return res(notFound("Review not found"));
  }
  if (review.user_id !== userId) {
    return res(unauthorized("You are not allowed to edit this review"));
  }
  await ReviewRepository.updateScore(clubId, reviewId, score);
  return res(ok());
});

// Drops the caller's own score only; the work stays on the reviews list.
// Removing the work itself is a separate, club-wide action on the list item.
router.delete(`/:reviewId`, secured, async ({ clubId, userId, params }, res) => {
  const reviewId = requireParam(params, "reviewId", res);
  if (isRouterResponse(reviewId)) return reviewId;

  const review = await ReviewRepository.findById(reviewId, clubId);
  if (!isDefined(review)) {
    return res(notFound("Review not found"));
  }
  if (review.user_id !== userId) {
    return res(unauthorized("You can only delete your own reviews"));
  }

  await ReviewRepository.deleteById(clubId, reviewId);
  return res(ok());
});

// Comment endpoints

router.get("/:workId/comments", secured, async ({ clubId, params }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;
  const comments = await WorkCommentRepository.getByWorkAndClub(workId, clubId);
  return res(ok<WorkCommentDto[]>(comments.map(toWorkCommentDto)));
});

router.post("/:workId/comments", secured, async ({ clubId, userId, params, event }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;
  const body = parseBody(event, addCommentSchema, res);
  if (isRouterResponse(body)) return body;

  if (!isDefined(await WorkRepository.getById(clubId, workId))) {
    return res(notFound("Work not found"));
  }

  await WorkCommentRepository.insert(
    workId,
    clubId,
    userId,
    body.content,
    body.gifId,
    body.spoiler,
  );
  return res(ok());
});

router.put(
  "/:workId/comments/:commentId",
  secured,
  async ({ clubId, userId, params, event }, res) => {
    const workId = requireParam(params, "workId", res);
    if (isRouterResponse(workId)) return workId;
    const commentId = requireParam(params, "commentId", res);
    if (isRouterResponse(commentId)) return commentId;
    const body = parseBody(event, updateCommentSchema, res);
    if (isRouterResponse(body)) return body;

    const comment = await WorkCommentRepository.getById(clubId, commentId);
    if (!comment) {
      return res(badRequest("Comment not found"));
    }
    if (comment.user_id !== userId) {
      return res(unauthorized("You can only edit your own comments"));
    }

    await WorkCommentRepository.updateContent(
      clubId,
      commentId,
      userId,
      body.content,
      body.gifId,
      body.spoiler,
    );
    return res(ok());
  },
);

router.delete("/:workId/comments/:commentId", secured, async ({ clubId, userId, params }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;
  const commentId = requireParam(params, "commentId", res);
  if (isRouterResponse(commentId)) return commentId;
  const comment = await WorkCommentRepository.getById(clubId, commentId);
  if (!comment) {
    return res(badRequest("Comment not found"));
  }
  if (comment.user_id !== userId) {
    return res(unauthorized("You can only delete your own comments"));
  }
  await WorkCommentRepository.deleteById(clubId, commentId, userId);
  return res(ok());
});

const discussionQuestionsSchema = z.object({
  questions: z.array(z.string().min(1)).max(MAX_DISCUSSION_QUESTIONS),
});

router.post("/:workId/discussion-questions", secured, async ({ clubId, params }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;

  // Resolve the work server-side from the workId so the prompt can't be
  // poisoned by client-supplied input. The work's provider owns the
  // type-specific metadata lookup and prompt wording.
  const work = await WorkRepository.getById(clubId, workId);
  if (!work) {
    return res(badRequest("Work not found"));
  }

  const prompt = await getProvider(work.type).getDiscussionPrompt({
    title: work.title,
    externalId: work.external_id,
  });

  const { questions } = await generateJson({
    prompt,
    schema: discussionQuestionsSchema,
    responseSchema: {
      type: "object",
      properties: {
        questions: {
          type: "array",
          items: { type: "string" },
          maxItems: MAX_DISCUSSION_QUESTIONS,
        },
      },
      required: ["questions"],
    },
  });
  return res(ok<DiscussionQuestionsResponse>({ questions }));
});

const funFactsSchema = z.object({
  facts: z.array(funFactSchema).max(MAX_FUN_FACTS),
});

router.post("/:workId/fun-facts", secured, async ({ clubId, params }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;

  const work = await WorkRepository.getById(clubId, workId);
  if (!work) {
    return res(badRequest("Work not found"));
  }

  const prompt = await getProvider(work.type).getFunFactsPrompt({
    title: work.title,
    externalId: work.external_id,
  });

  const { facts } = await generateJson({
    prompt,
    schema: funFactsSchema,
    responseSchema: {
      type: "object",
      properties: {
        facts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: [...FUN_FACT_KINDS] },
              text: { type: "string" },
            },
            required: ["kind", "text"],
          },
          maxItems: MAX_FUN_FACTS,
        },
      },
      required: ["facts"],
    },
  });
  return res(ok<FunFactsResponse>({ facts }));
});

// Lightweight per-work scores endpoint. Returns only the `scores` map (one entry
// per member plus a synthetic `average`) for a single work, so clients can poll
// it cheaply to pick up other members' scores during a synchronized scoring
// session without refetching the whole reviews list (posters, metadata, etc.).
router.get("/:workId/scores", secured, async ({ clubId, params }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;
  const scores = await buildWorkScores(clubId, workId);
  return res(ok<ReviewScores>(scores));
});

// Loads the raw per-work review rows plus the current member set and hands them
// to the shared `buildReviewScores` helper (the same map `club/list.ts` builds
// per work), scoped to a single work.
async function buildWorkScores(clubId: string, workId: string): Promise<ReviewScores> {
  const [reviews, members] = await Promise.all([
    ReviewRepository.getReviewsByWorkId(clubId, workId),
    UserRepository.getMembersByClubId(clubId),
  ]);
  const memberIds = new Set(members.map((member) => member.id));

  return buildReviewScores(reviews, memberIds);
}

router.get("/:workId/shared", async ({ clubId, params }, res) => {
  const workId = requireParam(params, "workId", res);
  if (isRouterResponse(workId)) return workId;

  const sharedReviewData = await SharedReviewService.getSharedReviewData(clubId, workId);

  if (!sharedReviewData) {
    return res(badRequest("Work not found"));
  }

  return res(ok<SharedReviewResponse>(sharedReviewData));
});

export default router;
