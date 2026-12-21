<template>
  <WidgetShell
    v-if="hasElements(byCount)"
    :title="source.title"
    subtitle="How often each comes up, and the club's average for it"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <template #controls>
      <SegmentedToggle v-model="mode" :options="modeOptions" />
    </template>

    <TransitionGroup
      tag="ol"
      class="space-y-3"
      move-class="transition-transform duration-slow ease-emphasized"
      leave-active-class="hidden"
    >
      <li v-for="row in rows" :key="row.category" class="text-left">
        <div class="flex items-baseline gap-3">
          <span class="min-w-0 flex-1 truncate font-medium text-white">{{ row.category }}</span>
          <span class="shrink-0 text-xs text-slate-300">
            {{ row.count }} {{ row.count === 1 ? noun : `${noun}s` }}
          </span>
          <span class="w-10 shrink-0 text-right text-lg font-bold text-white tabular-nums">
            {{ row.averageScore.toFixed(1) }}
          </span>
        </div>
        <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700/50">
          <div
            class="bg-primary duration-slow ease-standard h-full rounded-full transition-[width]"
            :style="{ width: `${barShare(row) * 100}%` }"
          />
        </div>
      </li>
    </TransitionGroup>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements } from "../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../lib/types/generated/db";
import { type CategorySource } from "../categorySources";
import { type ModeOption, useAvailableMode } from "../composables/useAvailableMode";
import { computeCategoryStats, rankCategoriesByScore } from "../statsComputers";
import { type CategoryStats, type WorkStatsData } from "../types";
import SegmentedToggle from "./SegmentedToggle.vue";
import { clubTypeConfig } from "@/common/clubType";
import WidgetShell from "@/common/components/WidgetShell.vue";

type Mode = "most" | "best" | "worst";

const MAX_CATEGORIES = 5;

const { workData, source, clubType } = defineProps<{
  workData: WorkStatsData[];
  source: CategorySource;
  clubType: ClubType;
}>();

const noun = computed(() => clubTypeConfig(clubType).noun);

const byCount = computed(() => computeCategoryStats(workData, source.of));
const byScore = computed(() => rankCategoriesByScore(byCount.value));

const modeOptions = computed((): ModeOption<Mode>[] => [
  { value: "most", label: source.mostLabel },
  ...(byScore.value.length > 1
    ? [
        { value: "best" as const, label: "Best" },
        { value: "worst" as const, label: "Worst" },
      ]
    : []),
]);

const mode = useAvailableMode(modeOptions, "most");

const rows = computed(() => {
  if (mode.value === "best") return byScore.value.slice(0, MAX_CATEGORIES);
  if (mode.value === "worst") return [...byScore.value].reverse().slice(0, MAX_CATEGORIES);
  return byCount.value.slice(0, MAX_CATEGORIES);
});

const MAX_SCORE = 10;

/** The bar measures whichever figure the open tab ranks by. */
const barShare = ({ count, averageScore }: CategoryStats) =>
  mode.value === "most" ? count / byCount.value[0].count : averageScore / MAX_SCORE;
</script>
