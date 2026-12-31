import { http, HttpResponse } from "msw";
import { z } from "zod";

import { hasElements } from "../../lib/checks/checks";
import { type DetailedReviewListItem, type ReviewScores } from "../../lib/types/lists";
import { withMemberScore } from "../features/reviews/reviewScores";

const createBodySchema = z.object({ workId: z.string(), score: z.number() });
const updateBodySchema = z.object({ score: z.number() });

/** `scores` without the review `reviewId`, its average recomputed. */
const withoutReview = (scores: ReviewScores, reviewId: string): ReviewScores =>
  Object.entries(scores)
    .filter(([memberId, review]) => memberId !== "average" && review.id !== reviewId)
    .reduce<ReviewScores>(
      (kept, [memberId, review]) => withMemberScore(kept, memberId, review.score, review.id),
      {},
    );

/**
 * A club's reviews list that keeps the scores it is sent, so a test can save,
 * change or remove `userId`'s score and read the result back off the screen
 * after the refetch. Saving leaves the club average to the server, so an
 * average that includes the new score shows the save arrived.
 */
export const scoredReviewsApi = ({
  reviews,
  userId,
}: {
  reviews: DetailedReviewListItem[];
  userId: string;
}) => {
  let list = [...reviews];

  const updateScores = (
    matches: (item: DetailedReviewListItem) => boolean,
    change: (scores: ReviewScores) => ReviewScores,
  ) => {
    if (!hasElements(list.filter(matches))) return new HttpResponse(null, { status: 404 });
    list = list.map((item) => (matches(item) ? { ...item, scores: change(item.scores) } : item));
    return new HttpResponse(null, { status: 200 });
  };

  const hasReview = (reviewId: unknown) => (item: DetailedReviewListItem) =>
    Object.values(item.scores).some((review) => review.id === reviewId);

  return [
    http.get("/api/club/:id/list/reviews", () => HttpResponse.json<DetailedReviewListItem[]>(list)),
    http.get("/api/club/:id/reviews/:workId/scores", ({ params }) =>
      HttpResponse.json<ReviewScores>(list.find((item) => item.id === params.workId)?.scores ?? {}),
    ),
    http.post("/api/club/:id/reviews", async ({ request }) => {
      const { workId, score } = createBodySchema.parse(await request.json());
      return updateScores(
        (item) => item.id === workId,
        (scores) => withMemberScore(scores, userId, score, `review-${workId}`),
      );
    }),
    http.put("/api/club/:id/reviews/:reviewId", async ({ request, params }) => {
      const { score } = updateBodySchema.parse(await request.json());
      return updateScores(hasReview(params.reviewId), (scores) =>
        withMemberScore(scores, userId, score, String(params.reviewId)),
      );
    }),
    http.delete("/api/club/:id/reviews/:reviewId", ({ params }) =>
      updateScores(hasReview(params.reviewId), (scores) =>
        withoutReview(scores, String(params.reviewId)),
      ),
    ),
  ];
};
