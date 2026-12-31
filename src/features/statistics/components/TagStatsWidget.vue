<template>
  <WidgetShell v-if="hasData" :title="title" :subtitle="subtitle">
    <template #controls>
      <SegmentedToggle v-model="mode" :options="modeOptions" />
    </template>

    <ul v-if="mode === 'rated'" class="space-y-3">
      <li
        v-for="(tag, index) in tagScores"
        :key="tag.tag"
        class="flex items-center justify-between gap-3"
      >
        <div class="flex min-w-0 items-center gap-3">
          <span class="text-2xl font-bold text-emerald-400">
            {{ index + 1 }}
          </span>
          <span class="truncate text-white">{{ tag.tag }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-3 text-sm">
          <span class="text-gray-400">
            {{ countLabel(tag.count, noun) }}
          </span>
          <span
            class="min-w-12 rounded bg-emerald-900/40 px-2 py-1 text-center font-semibold text-emerald-300"
          >
            {{ tag.averageScore }}
          </span>
        </div>
      </li>
    </ul>

    <ul v-else class="space-y-3">
      <li
        v-for="(tag, index) in tagCounts"
        :key="tag.tag"
        class="flex items-center justify-between gap-3"
      >
        <div class="flex min-w-0 items-center gap-3">
          <span class="text-primary text-2xl font-bold">
            {{ index + 1 }}
          </span>
          <div class="flex min-w-0 flex-col">
            <span class="truncate text-left text-white">{{ tag.tag }}</span>
            <div class="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-gray-700">
              <div class="bg-primary h-full rounded-full" :style="{ width: barWidth(tag.count) }" />
            </div>
          </div>
        </div>
        <span
          class="bg-primary/20 text-highlight min-w-12 rounded px-2 py-1 text-center text-sm font-semibold"
        >
          {{ tag.count }}
        </span>
      </li>
    </ul>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasElements } from "../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../lib/types/generated/db";
import { computeTagCounts, computeTagStats, MIN_TAG_COUNT } from "../statsComputers";
import { type WorkStatsData } from "../types";
import { clubTypeConfig, clubTypeStats } from "@/common/clubType";
import SegmentedToggle from "@/common/components/SegmentedToggle.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { countLabel } from "@/common/countLabel";

type Mode = "rated" | "counted";

const { works, tagsOf, title, tagNoun, countedLabel, clubType } = defineProps<{
  works: WorkStatsData[];
  /** The tags one work carries, e.g. its subjects or its platforms. */
  tagsOf: (work: WorkStatsData) => readonly string[];
  /** The widget's heading, e.g. "Subjects". */
  title: string;
  /** One tag, in the singular ("subject"). */
  tagNoun: string;
  /** The counts tab's label, e.g. "Most Read". */
  countedLabel: string;
  clubType: ClubType;
}>();

const noun = computed(() => clubTypeConfig(clubType).noun);
const pluralNoun = computed(() => clubTypeStats(clubType).pluralNoun.toLowerCase());

const tagScores = computed(() => computeTagStats(works, tagsOf));
const tagCounts = computed(() => computeTagCounts(works, tagsOf));

const modeOptions = computed(() => {
  const options: { value: Mode; label: string }[] = [];
  if (hasElements(tagScores.value)) {
    options.push({ value: "rated", label: "Top Rated" });
  }
  if (hasElements(tagCounts.value)) {
    options.push({ value: "counted", label: countedLabel });
  }
  return options;
});

const hasData = computed(() => modeOptions.value.length > 0);

// The picked tab can lose its data when the works change; land on the first that has some.
const selectedMode = ref<Mode>("rated");
const mode = computed<Mode>({
  get: () =>
    modeOptions.value.some((option) => option.value === selectedMode.value)
      ? selectedMode.value
      : (modeOptions.value[0]?.value ?? "rated"),
  set: (value) => {
    selectedMode.value = value;
  },
});

const subtitle = computed(() =>
  mode.value === "rated"
    ? `Average score per ${tagNoun} (${MIN_TAG_COUNT}+ ${pluralNoun.value})`
    : `The ${tagNoun}s your club reaches for most`,
);

const maxCount = computed(() => (hasElements(tagCounts.value) ? tagCounts.value[0].count : 1));

function barWidth(count: number): string {
  return `${Math.round((count / maxCount.value) * 100)}%`;
}
</script>
