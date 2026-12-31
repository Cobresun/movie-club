<template>
  <div class="text-center">
    <page-header :has-back="false" page-name="Statistics">
      <button
        v-if="!loading && isDefined(club) && hasReviews"
        class="hover:text-primary text-white transition"
        title="Share statistics"
        aria-label="Share statistics"
        @click="shareStats(club.type)"
      >
        <mdicon name="share-variant" />
      </button>
    </page-header>
    <StatsSkeleton v-if="loading || !isDefined(club)" />

    <div v-else-if="!hasReviews">
      <EmptyState
        title="No Statistics Yet"
        :description="`Statistics will appear once your club has reviewed some ${clubTypeConfig(club.type).noun}s. Get started by adding your first review!`"
        action-label="Go to Reviews"
        action-icon="arrow-right"
        @action="navigateToReviews"
      />
    </div>

    <div v-else>
      <!-- Wrapped leads the page for the first two weeks of January when
           last year's has just come out, and follows the statistics otherwise. -->
      <WrappedEntryCard
        v-if="isDefined(newYear)"
        :club-slug="clubSlug"
        :years="wrappedYears(workData)"
        :new-year="newYear"
        class="mb-6"
      />
      <InsightsView :work-data="workData" :members="members" :club-type="club.type" />
      <WrappedEntryCard
        v-if="!isDefined(newYear)"
        :club-slug="clubSlug"
        :years="wrappedYears(workData)"
        :new-year="newYear"
        class="mb-6"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";

import { isDefined } from "../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../lib/types/generated/db";
import WrappedEntryCard from "../../wrapped/components/WrappedEntryCard.vue";
import { newWrappedYear, wrappedYears } from "../../wrapped/wrapped";
import { useStatisticsData } from "../composables/useStatisticsData";
import InsightsView from "./InsightsView.vue";
import { clubTypeConfig, clubTypeStats } from "@/common/clubType";
import EmptyState from "@/common/components/EmptyState.vue";
import StatsSkeleton from "@/common/components/StatsSkeleton.vue";
import { useShare } from "@/common/composables/useShare";
import { useClub, useClubSlug } from "@/service/useClub";

const { loading, workData, members, hasReviews } = useStatisticsData();

const clubSlug = useClubSlug();
const { data: club } = useClub(clubSlug);

const newYear = computed(() => newWrappedYear(workData.value));

const router = useRouter();

const navigateToReviews = () => {
  router.push({ name: "Reviews" }).catch(console.error);
};

const { share } = useShare();

const shareStats = (clubType: ClubType) => {
  share({
    url: `${window.location.origin}/share/club/${clubSlug}/statistics`,
    title: clubTypeStats(clubType).shareTitle,
  }).catch(console.error);
};
</script>
