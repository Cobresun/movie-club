<template>
  <div class="relative min-h-screen pb-24">
    <SharedPageHeader
      :club-name="club?.clubName ?? clubSlug"
      :members="members"
      eyebrow="Statistics"
    />

    <div class="mx-auto max-w-6xl space-y-6 px-6 pt-6">
      <StatsSkeleton v-if="loading || !isDefined(club)" />

      <EmptyState
        v-else-if="!hasReviews"
        title="No Statistics Yet"
        :description="`Statistics will appear once this club has reviewed some ${clubTypeConfig(club.type).noun}s.`"
      />

      <InsightsView v-else :work-data="workData" :members="members" :club-type="club.type" />
    </div>

    <CreditsLink />
    <SharedPageCtaBanner source="statistics" />
  </div>
</template>

<script setup lang="ts">
import { isDefined } from "../../../../lib/checks/checks.js";
import { useStatisticsData } from "../composables/useStatisticsData";
import InsightsView from "./InsightsView.vue";
import { clubTypeConfig } from "@/common/clubType";
import CreditsLink from "@/common/components/CreditsLink.vue";
import EmptyState from "@/common/components/EmptyState.vue";
import SharedPageCtaBanner from "@/common/components/SharedPageCtaBanner.vue";
import SharedPageHeader from "@/common/components/SharedPageHeader.vue";
import StatsSkeleton from "@/common/components/StatsSkeleton.vue";
import { useClub, useClubSlug } from "@/service/useClub";

const clubSlug = useClubSlug();
const { data: club } = useClub(clubSlug);
const { loading, workData, members, hasReviews } = useStatisticsData();
</script>
