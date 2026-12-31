<template>
  <div class="relative min-h-screen pb-24">
    <SharedPageHeader :club-name="club?.clubName ?? clubSlug" :members="data?.members ?? []" />

    <div class="px-6 pt-6">
      <SharedReviewSkeleton v-if="isPending" />
      <div v-else-if="error" class="rounded-lg bg-red-900/50 p-4">
        <p class="text-center text-red-400">Failed to load review</p>
      </div>
      <div v-else-if="data" class="mx-auto max-w-6xl space-y-8">
        <!-- Work Details Section -->
        <div v-if="data.work" class="relative overflow-hidden rounded-lg">
          <img
            v-if="isDefined(backdropUrl)"
            :src="backdropUrl"
            alt=""
            class="absolute inset-0 h-full w-full object-cover opacity-60 blur-sm"
          />

          <div class="relative rounded-lg bg-slate-600/60 p-8 backdrop-blur-xs">
            <div class="flex flex-col gap-8">
              <div class="flex flex-col gap-8 sm:flex-row">
                <div class="flex shrink-0 flex-col sm:w-1/3">
                  <!-- Title and Tagline Section positioned over poster -->
                  <div class="mb-4">
                    <h1 class="mb-1 text-4xl font-bold wrap-break-word text-white">
                      {{ workTitle(data.work) }}
                    </h1>
                    <p v-if="hasValue(tagline)" class="text-lg text-gray-300 italic">
                      "{{ tagline }}"
                    </p>
                  </div>

                  <!-- Cover / poster with fixed dimensions -->
                  <div>
                    <img
                      :src="posterSrc"
                      :alt="workTitle(data.work)"
                      class="aspect-2/3 w-full rounded-lg object-cover shadow-lg transition-transform"
                    />
                  </div>
                </div>

                <!-- Reviews Section -->
                <div class="flex-1 space-y-4 self-center">
                  <!-- Ratings Box -->
                  <div class="mt-6 w-full rounded-lg bg-slate-800 p-6 shadow-inner">
                    <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div class="flex items-center gap-3">
                        <mdicon name="star" class="h-8 w-8 text-yellow-500" />
                        <div>
                          <div class="flex flex-wrap items-baseline gap-2">
                            <span class="text-3xl font-bold text-white">{{
                              averageScore.toFixed(1)
                            }}</span>
                            <span class="text-lg text-gray-400"> Club Average </span>
                            <span class="text-sm text-gray-500">
                              ({{ countLabel(ratingCount, "rating") }})
                            </span>
                          </div>
                        </div>
                      </div>

                      <component
                        :is="layout.rating"
                        v-if="isDefined(layout.rating)"
                        :work="data.work"
                      />
                    </div>
                  </div>

                  <!-- Same spotlight fact the club sees in the review drawer. -->
                  <ReviewFactCard v-if="isDefined(reviewFact)" :fact="reviewFact" />

                  <div
                    v-for="member in data.members"
                    :key="member.id"
                    class="rounded-lg bg-slate-800 p-4 shadow-inner"
                  >
                    <div class="flex items-center justify-between gap-4">
                      <div class="flex items-center gap-4">
                        <v-avatar :src="member.image" :name="member.name" class="h-12 w-12" />
                        <div>
                          <div class="font-medium text-white">
                            {{ member.name }}
                          </div>
                          <div class="text-sm text-gray-400">
                            {{
                              memberScore(member.id).averaged
                                ? layout.rollup?.averagedLabel
                                : formatReviewTime(memberScore(member.id).reviewedAt)
                            }}
                          </div>
                        </div>
                      </div>
                      <div class="flex shrink-0 items-baseline gap-2">
                        <div class="text-primary text-2xl font-bold whitespace-nowrap">
                          <template v-if="memberScore(member.id).averaged"
                            ><mdicon
                              name="approximately-equal"
                              :size="20"
                              class="inline-block align-middle text-gray-400"
                              aria-hidden="true"
                            /><span class="sr-only">Averaged </span></template
                          >{{ memberScore(member.id).score ?? "-" }}
                        </div>
                        <div class="text-base text-gray-400">/ 10</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <component
          :is="layout.breakdown"
          v-if="isDefined(layout.breakdown) && isDefined(allReviews)"
          :reviews="allReviews"
          :work-id="workId"
          :members="data.members"
        />

        <!-- Comments Section -->
        <SharedReviewComments v-if="hasElements(data.comments)" :comments="data.comments" />
      </div>
    </div>

    <CreditsLink />
    <SharedPageCtaBanner source="review" />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";

import { hasElements, hasValue, isDefined, isString } from "../../../../lib/checks/checks.js";
import ReviewFactCard from "../components/ReviewFactCard.vue";
import { computeReviewFact } from "../reviewFacts";
import { SHARED_REVIEW_LAYOUTS } from "../sharedReviewLayouts";
import { workTitle, workBackdropPath, workPosterUrl } from "@/common/clubType";
import CreditsLink from "@/common/components/CreditsLink.vue";
import SharedPageCtaBanner from "@/common/components/SharedPageCtaBanner.vue";
import SharedPageHeader from "@/common/components/SharedPageHeader.vue";
import VAvatar from "@/common/components/VAvatar.vue";
import { countLabel } from "@/common/countLabel";
import { formatIsoDate } from "@/common/dates";
import { tmdbImageUrl } from "@/common/tmdbImages";
import SharedReviewComments from "@/features/reviews/components/SharedReviewComments.vue";
import SharedReviewSkeleton from "@/features/reviews/components/SharedReviewSkeleton.vue";
import { useClub, useClubSlug } from "@/service/useClub";
import { useReviewsList, useSharedReview } from "@/service/useList";

const route = useRoute();
const clubSlug = useClubSlug();
const workId = computed(() => (isString(route.params.workId) ? route.params.workId : ""));

const { data: club } = useClub(clubSlug);
const { data, isPending, error } = useSharedReview(clubSlug, workId);

// The reviews-list endpoint is public (it also powers the shared statistics
// page), so this anonymous page can compute the same spotlight fact the club
// sees in its review drawer.
const { data: allReviews } = useReviewsList(clubSlug);
const reviewFact = computed(() =>
  isDefined(allReviews.value) ? computeReviewFact(allReviews.value, workId.value) : undefined,
);

const layout = computed(() =>
  isDefined(data.value) ? SHARED_REVIEW_LAYOUTS[data.value.work.type] : {},
);

const rollup = computed(() =>
  isDefined(allReviews.value)
    ? layout.value.rollup?.scores(allReviews.value, workId.value)
    : undefined,
);

const backdropUrl = computed(() =>
  tmdbImageUrl("w1280", workBackdropPath(data.value?.work.externalData)),
);
const tagline = computed(() => layout.value.tagline?.(data.value?.work.externalData));
const posterSrc = computed(
  () => workPosterUrl(data.value?.work.externalData, data.value?.work.imageUrl) ?? "",
);

const averageScore = computed(() => {
  if (isDefined(rollup.value)) return rollup.value.scores.average?.score ?? 0;
  if (!data.value) return 0;
  const scores = data.value.reviews.map((r) => r.score);
  if (scores.length === 0) return 0;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
});

const ratingCount = computed(() =>
  isDefined(rollup.value)
    ? Object.keys(rollup.value.scores).filter((memberId) => memberId !== "average").length
    : (data.value?.reviews.length ?? 0),
);

interface MemberScore {
  score?: number;
  reviewedAt?: string;
  /** Averaged from the member's scores one level down, not set on the work. */
  averaged: boolean;
}

const memberScore = (memberId: string): MemberScore => {
  if (isDefined(rollup.value)) {
    const review = rollup.value.scores[memberId];
    if (!isDefined(review)) return { averaged: false };
    return rollup.value.averagedMemberIds.has(memberId)
      ? { score: Number(review.score.toFixed(1)), averaged: true }
      : { score: review.score, reviewedAt: review.created_date, averaged: false };
  }
  const review = data.value?.reviews.find((r) => r.user_id === memberId);
  return { score: review?.score, reviewedAt: review?.created_date, averaged: false };
};

const formatReviewTime = (time?: string) => {
  if (!hasValue(time)) return "";
  return formatIsoDate(time, "full") ?? time;
};
</script>
