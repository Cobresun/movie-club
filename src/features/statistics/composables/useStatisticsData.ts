import { computed } from "vue";

import { isDefined } from "../../../../lib/checks/checks.js";
import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem, type WorkDataSummary } from "../../../../lib/types/lists";
import { type WorkStatsData } from "../types";
import { isScoredUnit } from "@/common/clubType";
import { asAlbum } from "@/common/clubType/album/data";
import { asBook } from "@/common/clubType/book/data";
import { asMovie } from "@/common/clubType/movie/data";
import { asTv } from "@/common/clubType/tv/data";
import { asVideoGame } from "@/common/clubType/videoGame/data";
import { useMembers, useClubSlug } from "@/service/useClub";
import { useReviewsList } from "@/service/useList";

export function useStatisticsData() {
  const clubSlug = useClubSlug();
  const { isPending: loadingReviews, data: reviews } = useReviewsList(clubSlug);
  const { isPending: loadingMembers, data: rawMembers } = useMembers(clubSlug);
  const members = computed(() => rawMembers.value ?? []);

  const loading = computed(() => loadingReviews.value || loadingMembers.value);

  const workData = computed(() => mapReviewsToWorks(reviews.value ?? []));
  const hasReviews = computed(() => workData.value.length > 0);

  return {
    loading,
    workData,
    members,
    hasReviews,
  };
}

/**
 * A review's stats row, or undefined to leave the review out. Every type reads
 * its own metadata here, so a review whose metadata is another type's gets none.
 */
const WORK_STATS_BUILDERS: Record<
  WorkType,
  (review: DetailedReviewListItem) => WorkStatsData | undefined
> = {
  [WorkType.BOOK]: (review) => statsRow(review, asBook(review.externalData)),
  [WorkType.TV]: (review) => statsRow(review, asTv(review.externalData)),
  [WorkType.VIDEO_GAME]: (review) => statsRow(review, asVideoGame(review.externalData)),
  [WorkType.ALBUM]: (review) => statsRow(review, asAlbum(review.externalData)),
  [WorkType.MOVIE]: (review) => {
    // Most movie widgets read metadata, so a movie without it would count in
    // some of the page's numbers and not in others.
    const externalData = asMovie(review.externalData);
    return isDefined(externalData) ? statsRow(review, externalData) : undefined;
  },
};

function statsRow(
  review: DetailedReviewListItem,
  externalData: WorkDataSummary | undefined,
): WorkStatsData {
  return {
    id: review.id,
    title: review.title,
    externalId: review.externalId,
    addedBy: review.addedBy,
    userScores: Object.keys(review.scores).reduce<Record<string, number | undefined>>(
      (acc, key) => {
        if (key !== "average" && isDefined(review.scores[key].score)) {
          acc[key] = review.scores[key].score;
        }
        return acc;
      },
      {},
    ),
    scores: review.scores,
    average: review.scores.average?.score ?? 0,
    imageUrl: review.imageUrl,
    createdDate: review.createdDate,
    externalData,
  };
}

function mapReviewsToWorks(reviews: DetailedReviewListItem[]): WorkStatsData[] {
  return reviews
    .filter(isScoredUnit)
    .map((review) => WORK_STATS_BUILDERS[review.type](review))
    .filter(isDefined)
    .filter((work) => Object.keys(work.userScores).length > 0);
}
