<template>
  <div class="p-2 text-center">
    <add-review-prompt v-if="modalOpen" @close="closePrompt" />
    <ImportHistoryModal
      v-if="isImporting && isDefined(club) && isDefined(importSource)"
      :club="club"
      :source="importSource"
      @close="isImporting = false"
    />
    <score-assist-modal
      v-if="isDefined(scoreAssistTarget)"
      :key="scoreAssistTarget.id"
      :target="scoreAssistTarget"
      :candidates="scoreAssistCandidates"
      :club-type="club?.type ?? ClubType.MOVIE"
      :current-club-id="club?.clubId"
      @close="scoreAssistWorkId = undefined"
    />
    <page-header :has-back="false" page-name="Reviews" />
    <template v-if="loading">
      <!-- Until the club arrives its type is unknown, so the skeleton is the
           app's default, the one the app shell paints for a club page too. -->
      <component :is="reviewLayout?.skeleton ?? ReviewsSkeleton" />
    </template>
    <div v-else-if="isDefined(club)">
      <WrappedSeasonBanner v-if="wrappedSeason" :club-slug="clubSlug" />
      <UpNextCard :club-slug="clubSlug" @started="openStartedReview" />
      <!-- Search Filter Bar -->
      <search-filter-bar
        v-model:filtered-data="filteredReviews"
        v-model:has-active-filters="hasActiveFilters"
        :data="reviews ?? []"
        :club-slug="clubSlug"
        :club-type="club.type"
        search-placeholder="Search reviews"
        class-name="mb-4"
      >
        <template #action-button>
          <v-btn
            aria-label="Add review"
            title="Add review"
            class="flex h-11 w-11 items-center justify-center whitespace-nowrap"
            @click="openPrompt()"
          >
            <mdicon name="plus" />
          </v-btn>
        </template>
      </search-filter-bar>

      <div v-if="showEmptyState">
        <EmptyState
          :title="hasSearchTerm ? 'No Results Found' : noReviewsTitle"
          :description="hasSearchTerm ? searchEmptyDescription : noReviewsDescription"
          :action-label="hasSearchTerm ? undefined : 'Add Review'"
          :action-icon="hasSearchTerm ? undefined : 'plus'"
          @action="openPrompt"
        >
          <v-btn
            v-if="!hasSearchTerm && isDefined(importSource)"
            class="mb-3 bg-gray-600 hover:bg-gray-700"
            @click="isImporting = true"
          >
            Import from {{ importSource.name }}
            <mdicon name="upload" />
          </v-btn>
        </EmptyState>
      </div>
      <component
        :is="reviewLayout.component"
        v-else-if="isDefined(reviewLayout)"
        ref="gallery"
        :reviews="shownReviews"
        :delete-review="deleteReview"
        :members="members"
        :revealed-movie-ids="revealedMovieIds"
        :has-rated="hasUserRated"
        :current-user-id="userId"
        @toggle-reveal="toggleReveal"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, provide, useTemplateRef } from "vue";

import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { ClubType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import ReviewsSkeleton from "../components/ReviewsSkeleton.vue";
import ScoreAssistModal from "../components/ScoreAssistModal.vue";
import UpNextCard from "../components/UpNextCard.vue";
import { buildCandidatePool, isScoreAssistEligible } from "../composables/scoreAssistLogic";
import { REVIEW_LAYOUTS } from "../reviewLayouts";
import { ScoreAssistKey } from "../scoreAssist";
import { clubTypeConfig } from "@/common/clubType";
import EmptyState from "@/common/components/EmptyState.vue";
import SearchFilterBar from "@/common/components/SearchFilterBar.vue";
import { useIdleAfter } from "@/common/composables/useIdleAfter";
import ImportHistoryModal from "@/features/import/components/ImportHistoryModal.vue";
import AddReviewPrompt from "@/features/reviews/components/AddReviewPrompt.vue";
import WrappedSeasonBanner from "@/features/wrapped/components/WrappedSeasonBanner.vue";
import { isWrappedSeason } from "@/features/wrapped/wrapped";
import { useClub, useMembers, useReviewsListId } from "@/service/useClub";
import { useDeleteReview, useReviewsList } from "@/service/useList";
import { useMemberScores, useUser } from "@/service/useUser";

const { clubSlug } = defineProps<{ clubSlug: string }>();

// Load club data for share functionality
const { data: club } = useClub(clubSlug);

const { isLoading: loadingReviews, data: reviews } = useReviewsList(clubSlug);
const { isLoading: loadingMembers, data: membersResponse } = useMembers(clubSlug);

// The layout depends on the club's type, so nothing renders until the club has
// loaded rather than guessing one.
const loading = computed(
  () => loadingReviews.value || loadingMembers.value || !isDefined(club.value),
);

// Last year's Wrapped is promoted here for the first two weeks of January.
const wrappedSeason = isWrappedSeason();

const modalOpen = ref(false);
const openPrompt = () => {
  modalOpen.value = true;
};
const closePrompt = () => {
  modalOpen.value = false;
};

// Filtered reviews from SearchFilterBar
const filteredReviews = ref<DetailedReviewListItem[]>([]);
const hasActiveFilters = ref(false);

const reviewLayout = computed(() =>
  isDefined(club.value) ? REVIEW_LAYOUTS[club.value.type] : undefined,
);
const shownReviews = computed(
  () => reviewLayout.value?.select(reviews.value ?? [], filteredReviews.value) ?? [],
);

const hasSearchTerm = computed(() => hasActiveFilters.value);
const showEmptyState = computed(() => !loading.value && shownReviews.value.length === 0);

// The empty states render only once the club has loaded.
const config = computed(() =>
  isDefined(club.value) ? clubTypeConfig(club.value.type) : undefined,
);
const isDiary = computed(() => club.value?.personal === true);

const searchEmptyDescription = computed(
  () =>
    `Try adjusting your search or filters. You can search by ${config.value?.searchableFieldsHint ?? ""}`,
);
const noReviewsTitle = computed(() =>
  isDiary.value
    ? `Your ${config.value?.diaryLabel.toLowerCase() ?? "diary"} is empty`
    : "No Reviews Yet",
);
const noReviewsDescription = computed(() => {
  const noun = config.value?.noun ?? "";
  if (!isDiary.value) {
    return `Start building your club's ${noun} collection by adding your first review`;
  }
  const source = importSource.value?.name;
  return hasValue(source)
    ? `Log the first ${noun} you've ${config.value?.finishedVerb ?? ""}, or bring your history in from ${source}.`
    : `Log the first ${noun} you've ${config.value?.finishedVerb ?? ""}.`;
});

// Only a diary imports another service's history.
const importSource = computed(() => (isDiary.value ? config.value?.importSource : undefined));
const isImporting = ref(false);

const members = computed(() => membersResponse.value ?? []);

// Starting the up-next review lands straight in its details drawer, where the
// score entry lives. The gallery may only just have mounted (the first review
// replaces the empty state), so wait a tick for its ref. Every layout exposes
// `openReview`.
const gallery = useTemplateRef<{ openReview: (workId: string) => void }>("gallery");
const openStartedReview = async (workId: string) => {
  await nextTick();
  gallery.value?.openReview(workId);
};

const reviewsListId = useReviewsListId(clubSlug);
const { mutate: deleteReviewMutation } = useDeleteReview(clubSlug);
const deleteReview = (workId: string) => {
  if (!hasValue(reviewsListId.value)) return;
  deleteReviewMutation({ workId, reviewsListId: reviewsListId.value });
};

const currentUser = useUser();
const userId = computed(() => currentUser.value?.id);

// Score Assist: one modal instance lives here; scattered score-entry
// affordances open it (and gate their trigger) through the provided key.
const scoreAssistWorkId = ref<string>();
const scoreAssistTarget = computed(() =>
  reviews.value?.find((review) => review.id === scoreAssistWorkId.value),
);
// Only score entry reads the member's scores (Score Assist and the offer to
// copy a score from another club). They load once the page has rendered and
// gone idle: off the first paint's path, but usually in before score entry
// opens, so the Score Assist button is there with it. Score entry opened
// sooner fetches them itself.
const scoresWanted = useIdleAfter(() => !loading.value);
const { data: memberScores } = useMemberScores({ enabled: scoresWanted });
const scoreAssistCandidates = computed(() => {
  const target = scoreAssistTarget.value;
  if (!isDefined(target)) return [];
  return buildCandidatePool(memberScores.value ?? [], target);
});
provide(ScoreAssistKey, {
  isEligible: (work) => isScoreAssistEligible(memberScores.value, work),
  open: (workId: string) => {
    scoreAssistWorkId.value = workId;
  },
});

const revealedMovieIds = ref<Set<string>>(new Set());
const hasUserRated = computed(() => {
  if (userId.value === undefined) return () => false;

  return (movieId: string) => {
    const review = shownReviews.value.find((r) => r.id === movieId);
    return Boolean(review?.scores[userId.value ?? ""]?.score !== undefined);
  };
});

const toggleReveal = (movieId: string) => {
  if (revealedMovieIds.value.has(movieId)) {
    revealedMovieIds.value.delete(movieId);
  } else {
    revealedMovieIds.value.add(movieId);
  }
  revealedMovieIds.value = new Set(revealedMovieIds.value);
};
</script>
