<template>
  <div class="pb-16">
    <!-- hide-club is required here: PageHeader otherwise resolves a club from the
         route, and this route has no clubSlug to resolve. -->
    <page-header :has-back="false" page-name="Site metrics" hide-club />

    <div v-if="isUnauthorized" class="mx-auto w-11/12 max-w-lg py-16 text-center">
      <h2 class="text-xl font-bold text-white">Not available</h2>
      <p class="mt-2 text-sm text-slate-400">
        This page is limited to site administrators. If that should include you, ask for your email
        to be added to the admin allowlist.
      </p>
    </div>

    <div v-else-if="isError" class="mx-auto w-11/12 max-w-lg py-16 text-center">
      <h2 class="text-xl font-bold text-white">Couldn't load metrics</h2>
      <p class="mt-2 text-sm text-slate-400">Something went wrong fetching the numbers.</p>
      <v-btn class="mt-4" @click="refetch()">Try again</v-btn>
    </div>

    <template v-else>
      <!-- The range drives every section below, so it stays in reach while
           scrolling rather than living at the top of one card. -->
      <div class="bg-background/90 sticky top-0 z-10 py-2 backdrop-blur">
        <div class="mx-auto flex w-11/12 max-w-6xl items-center justify-between gap-3">
          <SegmentedToggle v-model="range" :options="RANGE_OPTIONS" />
          <div class="flex shrink-0 items-center gap-2">
            <p v-if="dashboard" class="hidden text-xs text-slate-500 sm:block">
              Updated {{ formatRelativeTime(dashboard.generatedAt) }}
            </p>
            <v-btn
              :disabled="isFetching"
              :aria-label="isFetching ? 'Refreshing metrics' : 'Refresh metrics'"
              @click="refresh"
            >
              <mdicon name="refresh" size="20" :class="{ 'animate-spin': isFetching }" />
            </v-btn>
          </div>
        </div>
      </div>

      <AdminDashboardSkeleton v-if="isPending" />

      <div
        v-else-if="dashboard"
        class="mx-auto mt-4 w-11/12 max-w-6xl space-y-4 transition-opacity"
        :class="{ 'opacity-60': isPlaceholderData }"
        :aria-busy="isPlaceholderData"
      >
        <section aria-label="Pulse" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <PulseTile
            v-for="tile in pulseTiles"
            :key="tile.label"
            :label="tile.label"
            :count="tile.count"
            :comparison="rangePrevious(range)"
          />
        </section>

        <TrendsWidget
          :range="dashboard.range"
          :unit="dashboard.activity.unit"
          :buckets="dashboard.activity.buckets"
          :snapshots="history ?? []"
        />

        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <WorksWidget :works="dashboard.works" :range="dashboard.range" />
          <FeedWidget :events="dashboard.feed" />
          <ClubsWidget
            :busiest="dashboard.clubs.busiest"
            :newest="dashboard.clubs.newest"
            :range="dashboard.range"
          />
          <PeopleWidget
            :most-active="dashboard.people.mostActive"
            :newest="dashboard.people.newest"
            :range="dashboard.range"
          />
        </div>

        <AcquisitionWidget :acquisition="dashboard.acquisition" :range="dashboard.range" />

        <DailyGameSection
          v-if="dailyGames.length > 0"
          :games="dailyGames"
          :range="dashboard.range"
        />

        <section aria-labelledby="health-heading" class="space-y-3 pt-4">
          <h2 id="health-heading" class="text-sm font-bold tracking-wide text-slate-400 uppercase">
            Health
          </h2>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <RateTile
              label="Contribution"
              :percent="ratePercent(dashboard.health.contribution)"
              :detail="`${rateFraction(dashboard.health.contribution)} people who signed in`"
              hint="Wrote something, last 30 days"
              :good-at-or-above="40"
              :bad-below="15"
            />
            <RateTile
              label="New-user activation"
              :percent="ratePercent(dashboard.health.newUserActivation)"
              :detail="`${rateFraction(dashboard.health.newUserActivation)} who signed up`"
              :hint="`Did anything at all, joined ${rangeWithin(dashboard.range)}`"
              :good-at-or-above="50"
              :bad-below="20"
            />
            <RateTile
              label="Discussion"
              :percent="ratePercent(dashboard.health.discussion)"
              :detail="`${rateFraction(dashboard.health.discussion)} reviewed titles`"
              hint="Drew at least one comment"
              :good-at-or-above="30"
            />
          </div>
          <ClubStatusWidget :status="dashboard.health.clubStatus" />
        </section>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { isDefined } from "../../../../lib/checks/checks.js";
import { DEFAULT_METRICS_RANGE, MetricsRange } from "../../../../lib/types/metrics";
import AcquisitionWidget from "../components/AcquisitionWidget.vue";
import AdminDashboardSkeleton from "../components/AdminDashboardSkeleton.vue";
import ClubStatusWidget from "../components/ClubStatusWidget.vue";
import ClubsWidget from "../components/ClubsWidget.vue";
import DailyGameSection from "../components/dailyGame/DailyGameSection.vue";
import FeedWidget from "../components/FeedWidget.vue";
import PeopleWidget from "../components/PeopleWidget.vue";
import PulseTile from "../components/PulseTile.vue";
import RateTile from "../components/RateTile.vue";
import TrendsWidget from "../components/TrendsWidget.vue";
import WorksWidget from "../components/WorksWidget.vue";
import { type DailyGameMode } from "../dailyGameMetrics";
import { formatRelativeTime, rateFraction, ratePercent } from "../formatMetrics";
import { RANGE_OPTIONS, rangePrevious, rangeWithin } from "../ranges";
import { clubTypeConfig, dailyGameClubTypes } from "@/common/clubType";
import { type HttpError, isHttpError } from "@/common/http";
import SegmentedToggle from "@/features/statistics/components/SegmentedToggle.vue";
import { useAdminMetrics, useAdminMetricsHistory } from "@/service/useAdminMetrics";

const range = ref<MetricsRange>(DEFAULT_METRICS_RANGE);

const {
  data: dashboard,
  isPending,
  isError,
  isFetching,
  isPlaceholderData,
  error,
  refetch,
} = useAdminMetrics(range);
const { data: history, refetch: refetchHistory } = useAdminMetricsHistory(range);

const refresh = () => Promise.all([refetch(), refetchHistory()]);

/**
 * A 401 is the expected answer for everyone who isn't on the allowlist, so it
 * gets a plain explanation rather than the generic failure state. Authorization
 * lives entirely on the API — the route itself is not access-controlled, so this
 * is where a non-admin finds out.
 */
const isUnauthorized = computed(
  () => isHttpError(error.value) && error.value.response?.status === 401,
);

const dailyGames = computed((): DailyGameMode[] =>
  dailyGameClubTypes().flatMap((clubType) => {
    const { dailyGame, workType } = clubTypeConfig(clubType);
    const stats = dashboard.value?.dailyGames.find((game) => game.workType === workType);
    return isDefined(dailyGame) && isDefined(stats)
      ? [{ clubType, name: dailyGame.name, mode: dailyGame.mode, stats }]
      : [];
  }),
);

const pulseTiles = computed(() => {
  const pulse = dashboard.value?.pulse;
  if (pulse === undefined) return [];
  return [
    { label: "Active clubs", count: pulse.activeClubs },
    { label: "Active people", count: pulse.activeUsers },
    { label: "Reviews", count: pulse.reviews },
    { label: "Comments", count: pulse.comments },
    { label: "New people", count: pulse.newUsers },
    { label: "New clubs", count: pulse.newClubs },
  ];
});
</script>
