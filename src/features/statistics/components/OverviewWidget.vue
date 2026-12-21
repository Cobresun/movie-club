<template>
  <WidgetShell
    title="Overview"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <template v-if="years.length > 1" #controls>
      <SegmentedToggle v-model="selectedYear" :options="yearOptions" />
    </template>

    <div
      v-if="isDefined(year)"
      role="group"
      :aria-label="`${stats.pluralNoun} in ${year.year}`"
      class="mb-5 grid grid-cols-1 items-center gap-6 border-b border-white/10 pb-5 lg:grid-cols-5"
    >
      <div class="space-y-5 text-left lg:col-span-2">
        <div>
          <h4 class="mb-1 text-sm font-semibold text-slate-300">{{ year.year }}</h4>
          <div class="grid grid-cols-2 gap-4">
            <StatTile v-for="tile in year.tiles" :key="tile.iconName" v-bind="tile" prominent />
          </div>
          <p v-if="hasElements(year.notes)" class="mt-3 text-sm text-slate-300">
            {{ year.notes.join(" · ") }}
          </p>
        </div>
        <WorkRow :title="year.best.title" :image-url="year.best.imageUrl">
          <template #eyebrow>
            <p class="text-highlight text-xs font-semibold">Best of {{ year.year }}</p>
          </template>
          <template #value>{{ year.best.average.toFixed(1) }}</template>
        </WorkRow>
      </div>
      <VChart :options="year.chartOptions" class="min-w-0 lg:col-span-3" />
    </div>

    <div role="group" :aria-label="`${stats.pluralNoun} all time`" class="text-left">
      <h4 class="mb-1 text-sm font-semibold text-slate-300">All time</h4>
      <div class="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-5">
        <StatTile v-for="tile in allTime.tiles" :key="tile.iconName" v-bind="tile" />
        <p
          v-if="isDefined(allTime.yourCount)"
          class="col-span-2 text-sm text-slate-300 lg:col-span-3 lg:self-end lg:text-right"
        >
          {{ allTime.yourCount }}
        </p>
      </div>
    </div>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../lib/types/generated/db";
import { reviewYear, worksInYear } from "../../wrapped/wrapped";
import { createMonthlyCountChartOptions } from "../scoring";
import { computeMonthlyCounts } from "../statsComputers";
import { SECONDARY_TOTALS } from "../statTotals";
import { type WorkStatsData } from "../types";
import SegmentedToggle from "./SegmentedToggle.vue";
import StatTile from "./StatTile.vue";
import WorkRow from "./WorkRow.vue";
import { clubTypeStats } from "@/common/clubType";
import VChart from "@/common/components/VChart.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { useIsDesktop } from "@/common/composables/useIsDesktop";

const {
  workData,
  clubType,
  currentUserId = "",
} = defineProps<{
  workData: WorkStatsData[];
  clubType: ClubType;
  currentUserId?: string;
}>();

const isDesktop = useIsDesktop();
const stats = computed(() => clubTypeStats(clubType));

/** Every year the club reviewed something in, newest first. */
const years = computed(() =>
  [...new Set(workData.map(reviewYear).filter(isDefined))].sort((a, b) => b - a),
);

// Opens on the latest year: "how many did we watch this year" is the question
// the page is most often opened to answer.
const selectedYear = ref(String(years.value[0] ?? ""));

const yearOptions = computed(() =>
  years.value.map((year) => ({ value: String(year), label: String(year) })),
);

const scoredByYou = (work: WorkStatsData) => isDefined(work.userScores[currentUserId]);

// A viewer who never scored anything here isn't a member taking part.
const showYourCount = computed(() => hasValue(currentUserId) && workData.some(scoredByYou));

const yourCount = (works: WorkStatsData[]) =>
  showYourCount.value ? `you rated ${works.filter(scoredByYou).length}` : undefined;

const comparison = (year: number, count: number) => {
  const previous = worksInYear(workData, year - 1).length;
  if (previous === 0) return undefined;
  const diff = count - previous;
  if (diff === 0) return `same as ${year - 1} (${previous})`;
  return `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than ${year - 1} (${previous})`;
};

const totals = (works: WorkStatsData[]) => {
  const count = {
    value: works.length,
    label: stats.value.countLabel,
    iconName: stats.value.countIcon,
  };
  const secondary = SECONDARY_TOTALS[clubType];
  if (!isDefined(secondary)) return [count];
  const sum = secondary.sum(works);
  if (secondary.hideWhenZero && sum === 0) return [count];
  return [
    count,
    { value: sum, label: secondary.label(sum), iconName: secondary.icon, format: secondary.format },
  ];
};

const allTime = computed(() => ({
  tiles: totals(workData),
  yourCount: yourCount(workData),
}));

const year = computed(() => {
  if (!hasValue(selectedYear.value)) return undefined;
  const selected = Number(selectedYear.value);
  const works = worksInYear(workData, selected);
  if (!hasElements(works)) return undefined;
  return {
    year: selected,
    tiles: totals(works),
    notes: [comparison(selected, works.length), yourCount(works)].filter(isDefined),
    best: works.reduce((best, work) => (work.average > best.average ? work : best)),
    chartOptions: createMonthlyCountChartOptions(
      computeMonthlyCounts(works),
      stats.value.pluralNoun,
      !isDesktop.value,
    ),
  };
});
</script>
