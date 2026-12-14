<template>
  <section class="mx-auto w-11/12 pt-4" :aria-label="`${stats.pluralNoun} ${periodLabel}`">
    <SegmentedToggle
      v-if="years.length > 0"
      v-model="period"
      :options="periodOptions"
      class="mb-3"
    />
    <div class="flex gap-3">
      <StatTile
        :value="works.length"
        :label="`${stats.countLabel} ${periodLabel}`"
        :icon-name="stats.countIcon"
      >
        <p v-if="isDefined(yourCount)" class="mt-1 text-xs text-slate-300">
          you rated {{ yourCount }}
        </p>
      </StatTile>
      <StatTile
        v-if="isDefined(secondary) && (!secondary.hideWhenZero || secondaryTotal > 0)"
        :value="secondaryTotal"
        :label="`${secondary.label(secondaryTotal)} ${periodLabel}`"
        :icon-name="secondary.icon"
        :format="secondary.format"
      />
    </div>
    <p v-if="isDefined(comparison)" class="mt-2 text-sm text-slate-400">{{ comparison }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../lib/types/generated/db";
import { reviewYear, worksInYear } from "../../wrapped/wrapped";
import { SECONDARY_TOTALS } from "../statTotals";
import { type WorkStatsData } from "../types";
import SegmentedToggle from "./SegmentedToggle.vue";
import StatTile from "./StatTile.vue";
import { clubTypeStats } from "@/common/clubType";

const ALL_TIME = "all";

const {
  workData,
  clubType,
  currentUserId = "",
} = defineProps<{
  workData: WorkStatsData[];
  clubType: ClubType;
  currentUserId?: string;
}>();

const stats = computed(() => clubTypeStats(clubType));
const secondary = computed(() => SECONDARY_TOTALS[clubType]);

/** Every year the club reviewed something in, newest first. */
const years = computed(() =>
  [...new Set(workData.map(reviewYear).filter(isDefined))].sort((a, b) => b - a),
);

// Opens on the latest year: "how many did we watch this year" is the question
// the page is most often opened to answer.
const period = ref(String(years.value[0] ?? ALL_TIME));

const periodOptions = computed(() => [
  ...years.value.map((year) => ({ value: String(year), label: String(year) })),
  { value: ALL_TIME, label: "All time" },
]);

const selectedYear = computed(() => (period.value === ALL_TIME ? undefined : Number(period.value)));

const periodLabel = computed(() =>
  isDefined(selectedYear.value) ? `in ${selectedYear.value}` : "all time",
);

const works = computed(() =>
  isDefined(selectedYear.value) ? worksInYear(workData, selectedYear.value) : workData,
);

const secondaryTotal = computed(() => secondary.value?.sum(works.value) ?? 0);

const yourCount = computed(() => {
  if (!hasValue(currentUserId)) return undefined;
  const scoredByYou = (work: WorkStatsData) => isDefined(work.userScores[currentUserId]);
  // A viewer who never scored anything here isn't a member taking part.
  if (!workData.some(scoredByYou)) return undefined;
  return works.value.filter(scoredByYou).length;
});

const comparison = computed(() => {
  const year = selectedYear.value;
  if (!isDefined(year)) return undefined;
  const previous = worksInYear(workData, year - 1).length;
  if (previous === 0) return undefined;
  const diff = works.value.length - previous;
  if (diff === 0) return `Same as ${year - 1} (${previous})`;
  return `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than ${year - 1} (${previous})`;
});
</script>
