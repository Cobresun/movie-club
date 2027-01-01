import {
  type QueryClient,
  type UseQueryReturnType,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { hasValue, isDefined } from "../../lib/checks/checks.js";
import { type Member } from "../../lib/types/club";
import {
  type DetailedReviewListItem,
  type ReviewScores,
  type WorkCommentDto,
} from "../../lib/types/lists";
import { type CastMember } from "../../lib/types/tmdb";
import { reviewsListKey } from "./useList";
import { memberScoresKey, useUser } from "./useUser";
import { http, type HttpClient, type HttpError } from "@/common/http";
import { useAuthStore } from "@/stores/auth";

/**
 * Cast lists for every reviewed work, keyed by external id. The bulk reviews
 * payload deliberately omits casts; the statistics leaderboards and Wrapped join
 * against this map instead, and only fetch it while one of them is open.
 */
export function useReviewsCast(
  clubSlug: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean> = true,
): UseQueryReturnType<Record<string, CastMember[]>, HttpError> {
  return useQuery({
    queryKey: computed(() => ["reviewsCast", toValue(clubSlug)]),
    enabled: computed(() => toValue(enabled)),
    queryFn: async () =>
      (await http.get<Record<string, CastMember[]>>(`/api/club/${toValue(clubSlug)}/reviews/cast`))
        .data,
  });
}

const SCORE_POLL_ATTEMPTS = 10;
const SCORE_POLL_INTERVAL_MS = 500;

// After a member submits/edits their own score we briefly poll the lightweight
// per-work scores endpoint so everyone else's scores (submitted around the same
// time in a synchronized session) stream in without a manual refresh. Keyed by
// `${clubSlug}:${workId}` with a monotonic token so re-submitting the same work
// supersedes the previous loop instead of stacking a second one.
const activeScorePolls = new Map<string, number>();

function startScorePoll(
  request: HttpClient,
  queryClient: QueryClient,
  clubSlug: string,
  workId: string,
) {
  const pollKey = `${clubSlug}:${workId}`;
  const token = (activeScorePolls.get(pollKey) ?? 0) + 1;
  activeScorePolls.set(pollKey, token);

  const tick = async (attempt: number) => {
    if (activeScorePolls.get(pollKey) !== token) return;
    try {
      const { data } = await request.get<ReviewScores>(
        `/api/club/${clubSlug}/reviews/${workId}/scores`,
      );
      if (activeScorePolls.get(pollKey) !== token) return;
      queryClient.setQueryData<DetailedReviewListItem[]>(reviewsListKey(clubSlug), (current) =>
        current?.map((item) => (item.id === workId ? { ...item, scores: data } : item)),
      );

      // Stop early once every current member has a score — there's nothing left
      // to wait for. (`data` also carries a synthetic `average` key, which we
      // ignore by checking each member id directly.)
      const members = queryClient.getQueryData<Member[]>(["members", clubSlug]);
      if (
        isDefined(members) &&
        members.length > 0 &&
        members.every((member) => isDefined(data[member.id]))
      ) {
        activeScorePolls.delete(pollKey);
        return;
      }
    } catch {
      // Transient failure — keep polling; a later tick may succeed.
    }
    if (attempt + 1 < SCORE_POLL_ATTEMPTS) {
      setTimeout(() => void tick(attempt + 1), SCORE_POLL_INTERVAL_MS);
    } else if (activeScorePolls.get(pollKey) === token) {
      activeScorePolls.delete(pollKey);
    }
  };

  setTimeout(() => void tick(0), SCORE_POLL_INTERVAL_MS);
}

// Deleting a score has no poll of its own, but a poll left running from an
// earlier save on the same work would keep writing server snapshots over the
// optimistic removal until the DELETE lands. Bumping the token retires it.
function cancelScorePoll(clubSlug: string, workId: string) {
  activeScorePolls.delete(`${clubSlug}:${workId}`);
}

function useReviewWork(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const user = useUser();

  return useMutation({
    mutationFn: ({
      workId,
      score,
      sourceListId,
      childExternalId,
    }: {
      workId: string;
      score: number;
      sourceListId?: string;
      childExternalId?: string;
    }) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/reviews`, {
        score,
        workId,
        sourceListId,
        childExternalId,
      }),
    // A save on a child lands on a work that may not exist yet, not on
    // `workId`, so there is no list item to write the score onto or poll. Its
    // caller shows the save as pending instead.
    onMutate: async ({ workId, score, childExternalId }) => {
      if (!workId || hasValue(childExternalId)) return;
      await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
      queryClient.setQueryData<DetailedReviewListItem[]>(
        reviewsListKey(toValue(clubSlug)),
        (currentReviews) => {
          const userId = user.value?.id;
          if (!currentReviews || !isDefined(userId)) return currentReviews;
          return currentReviews.map((review) =>
            review.id === workId
              ? {
                  ...review,
                  scores: {
                    ...review.scores,
                    [userId]: {
                      id: "temp",
                      created_date: new Date().toISOString(),
                      score,
                    },
                  },
                }
              : review,
          );
        },
      );
    },
    onSuccess: (_data, { workId, childExternalId }) => {
      if (hasValue(childExternalId)) return;
      startScorePoll(auth.request, queryClient, toValue(clubSlug), workId);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: memberScoresKey }),
      ]);
    },
  });
}

function useUpdateReviewScore(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const user = useUser();
  return useMutation({
    // `workId` isn't part of the PUT body — it's carried through so `onSuccess`
    // can poll the per-work scores endpoint after an edit.
    mutationFn: ({ reviewId, score }: { reviewId: string; workId: string; score: number }) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/reviews/${reviewId}`, {
        score,
      }),
    onMutate: async ({ reviewId, score }) => {
      if (!reviewId) return;
      await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
      const currentUser = user.value;
      queryClient.setQueryData<DetailedReviewListItem[]>(
        reviewsListKey(toValue(clubSlug)),
        (currentReviews) => {
          if (!currentReviews || !currentUser) return currentReviews;
          return currentReviews.map((review) =>
            Object.keys(review.scores).some((key) => review.scores[key].id === reviewId)
              ? {
                  ...review,
                  scores: {
                    ...review.scores,
                    [currentUser.id]: {
                      id: reviewId,
                      created_date: new Date().toISOString(),
                      score,
                    },
                  },
                }
              : review,
          );
        },
      );
    },
    onSuccess: (_data, { workId }) => {
      startScorePoll(auth.request, queryClient, toValue(clubSlug), workId);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: memberScoresKey }),
      ]);
    },
  });
}

/**
 * Create-or-update a score in one call: picks the right mutation based on
 * whether the user already has a review for the work. Collapses the identical
 * `reviewId ? update : create` branch that ReviewScore, ScoreEntryPanel, and
 * ScoreAssistModal all otherwise repeat. Callers are responsible for validating
 * the score (see `isValidScore` in scoreScale.ts) before calling.
 */
export function useSubmitScore(clubSlug: MaybeRefOrGetter<string>) {
  // mutateAsync rather than mutate: a mutate-level callback only fires for the
  // latest call, so two saves in quick succession would drop the first one's
  // onSettled. Each promise settles on its own.
  const { mutateAsync: create } = useReviewWork(clubSlug);
  const { mutateAsync: update } = useUpdateReviewScore(clubSlug);

  return (
    {
      workId,
      reviewId,
      score,
      childExternalId,
    }: {
      workId: string;
      reviewId?: string;
      score: number;
      /** Scores the child of `workId` this names instead (a TV episode of its
       * show), which need not be a work yet. */
      childExternalId?: string;
    },
    /** Runs once the save has settled and the reviews list has refetched. */
    options?: { onSettled?: () => void },
  ) => {
    const saving = hasValue(reviewId)
      ? update({ reviewId, workId, score })
      : create({ workId, score, childExternalId });
    // A failed save surfaces through the refetch putting the old score back.
    void saving.catch(() => undefined).finally(() => options?.onSettled?.());
  };
}

/**
 * Drops one member's entry from a work's score map and recomputes the synthetic
 * `average`, mirroring the server's `buildReviewScores` — including its empty
 * map once nobody has scored the work.
 */
function withoutMemberScore(scores: ReviewScores, userId: string): ReviewScores {
  const remaining = Object.entries(scores).filter(([key]) => key !== userId && key !== "average");
  if (remaining.length === 0) return {};

  const total = remaining.reduce((sum, [, review]) => sum + review.score, 0);
  return {
    ...Object.fromEntries(remaining),
    average: {
      id: "average",
      created_date: new Date().toISOString(),
      score: total / remaining.length,
    },
  };
}

/**
 * Removes the current user's own score from a work. The work stays on the
 * club's reviews list with everyone else's scores intact; removing the work
 * itself is `useDeleteReview`.
 */
export function useDeleteScore(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const user = useUser();

  return useMutation({
    // `workId` isn't part of the request; it is carried through so the cache
    // update can find the work whose score map lost an entry.
    mutationFn: ({ reviewId }: { reviewId: string; workId: string }) =>
      auth.request.delete(`/api/club/${toValue(clubSlug)}/reviews/${reviewId}`),
    onMutate: async ({ workId }) => {
      cancelScorePoll(toValue(clubSlug), workId);
      const userId = user.value?.id;
      if (!isDefined(userId)) return;
      await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
      queryClient.setQueryData<DetailedReviewListItem[]>(
        reviewsListKey(toValue(clubSlug)),
        (current) =>
          current?.map((review) =>
            review.id === workId
              ? { ...review, scores: withoutMemberScore(review.scores, userId) }
              : review,
          ),
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: reviewsListKey(toValue(clubSlug)),
      }),
  });
}

export function useReviewComments(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  return useQuery<WorkCommentDto[]>({
    queryKey: computed(() => ["comments", toValue(clubSlug), toValue(workId)]),
    queryFn: async () => {
      const response = await auth.request.get<WorkCommentDto[]>(
        `/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/comments`,
      );
      return response.data;
    },
  });
}

export function useAddReviewComment(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const user = useUser();

  return useMutation({
    mutationFn: ({
      content,
      gifId,
      spoiler,
    }: {
      content: string;
      gifId?: string;
      spoiler: boolean;
    }) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/comments`, {
        content,
        gifId,
        spoiler,
      }),
    onMutate: async ({ content, gifId, spoiler }) => {
      const currentUser = user.value;
      if (!isDefined(currentUser)) return;
      await queryClient.cancelQueries({
        queryKey: ["comments", toValue(clubSlug), toValue(workId)],
      });
      queryClient.setQueryData<WorkCommentDto[]>(
        ["comments", toValue(clubSlug), toValue(workId)],
        (current) => [
          ...(current ?? []),
          {
            id: `temp-${Date.now()}`,
            workId: toValue(workId),
            userId: currentUser.id,
            userName: currentUser.name,
            userImage: currentUser.image ?? undefined,
            content,
            gifId,
            createdDate: new Date().toISOString(),
            spoiler,
          },
        ],
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["comments", toValue(clubSlug), toValue(workId)],
      }),
  });
}

export function useEditReviewComment(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      commentId,
      content,
      gifId,
      spoiler,
    }: {
      commentId: string;
      content: string;
      gifId?: string;
      spoiler?: boolean;
    }) =>
      auth.request.put(
        `/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/comments/${commentId}`,
        {
          content,
          gifId,
          spoiler,
        },
      ),
    onMutate: async ({ commentId, content, gifId, spoiler }) => {
      await queryClient.cancelQueries({
        queryKey: ["comments", toValue(clubSlug), toValue(workId)],
      });
      queryClient.setQueryData<WorkCommentDto[]>(
        ["comments", toValue(clubSlug), toValue(workId)],
        (current) =>
          current?.map((comment) =>
            comment.id === commentId
              ? {
                  ...comment,
                  content,
                  gifId,
                  spoiler: spoiler ?? comment.spoiler,
                }
              : comment,
          ) ?? [],
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["comments", toValue(clubSlug), toValue(workId)],
      }),
  });
}

export function useDeleteReviewComment(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (commentId: string) =>
      auth.request.delete(
        `/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/comments/${commentId}`,
      ),
    onMutate: async (commentId: string) => {
      await queryClient.cancelQueries({
        queryKey: ["comments", toValue(clubSlug), toValue(workId)],
      });
      queryClient.setQueryData<WorkCommentDto[]>(
        ["comments", toValue(clubSlug), toValue(workId)],
        (current) => current?.filter((comment) => comment.id !== commentId) ?? [],
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["comments", toValue(clubSlug), toValue(workId)],
      }),
  });
}
