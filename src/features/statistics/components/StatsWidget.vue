<template>
  <section class="mx-auto w-11/12 space-y-3 pt-4" :aria-label="stats.pluralNoun">
    <SegmentedToggle v-if="years.length > 1" v-model="selectedYear" :options="yearOptions" />
    <div
      v-for="row in rows"
      :key="row.key"
      role="group"
      :aria-label="`${stats.pluralNoun} ${row.label}`"
    >
      <div class="flex gap-3">
        <StatTile
          :value="row.works.length"
          :label="`${stats.countLabel(row.works.length)} ${row.label}`"
          :icon-name="stats.countIcon"
        >
          <p v-if="isDefined(row.yourCount)" class="mt-1 text-xs text-slate-300">
            you rated {{ row.yourCount }}
          </p>
        </StatTile>
        <StatTile
          v-if="isDefined(secondary) && (!secondary.hideWhenZero || row.secondaryTotal > 0)"
          :value="row.secondaryTotal"
          :label="`${secondary.label(row.secondaryTotal)} ${row.label}`"
          :icon-name="secondary.icon"
          :format="secondary.format"
        />
      </div>
      <p v-if="isDefined(row.comparison)" class="mt-2 text-sm text-slate-400">
        {{ row.comparison }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../lib/types/generated/db";
import { reviewYear, worksInYear } from "../../wrapped/wrapped";
import { SECONDARY_TOTALS } from "../statTotals";
import { type WorkStatsData } from "../types";
import StatTile from "./StatTile.vue";
import { clubTypeStats } from "@/common/clubType";
import SegmentedToggle from "@/common/components/SegmentedToggle.vue";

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
const selectedYear = ref(String(years.value[0] ?? ""));

const yearOptions = computed(() =>
  years.value.map((year) => ({ value: String(year), label: String(year) })),
);

const scoredByYou = (work: WorkStatsData) => isDefined(work.userScores[currentUserId]);

// A viewer who never scored anything here isn't a member taking part.
const showYourCount = computed(() => hasValue(currentUserId) && workData.some(scoredByYou));

const comparison = (year: number, count: number) => {
  const previous = worksInYear(workData, year - 1).length;
  if (previous === 0) return undefined;
  const diff = count - previous;
  if (diff === 0) return `Same as ${year - 1} (${previous})`;
  return `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than ${year - 1} (${previous})`;
};

const row = (key: string, label: string, works: WorkStatsData[], year?: number) => ({
  key,
  label,
  works,
  secondaryTotal: secondary.value?.sum(works) ?? 0,
  yourCount: showYourCount.value ? works.filter(scoredByYou).length : undefined,
  comparison: isDefined(year) ? comparison(year, works.length) : undefined,
});

const rows = computed(() => {
  const allTime = row("all", "all time", workData);
  if (!hasValue(selectedYear.value)) return [allTime];
  const year = Number(selectedYear.value);
  return [row("year", `in ${year}`, worksInYear(workData, year), year), allTime];
});
</script>
