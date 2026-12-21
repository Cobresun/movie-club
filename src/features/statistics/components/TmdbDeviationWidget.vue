<template>
  <WidgetShell
    v-if="hasElements(modeOptions)"
    title="Club vs TMDB"
    :subtitle="SUBTITLES[mode]"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <template #controls>
      <SegmentedToggle v-model="mode" :options="modeOptions" />
    </template>

    <ol class="divide-y divide-white/10">
      <li v-for="entry in deviation[mode]" :key="entry.id" class="py-2.5 first:pt-0 last:pb-0">
        <WorkRow :title="entry.title" :image-url="entry.imageUrl">
          Club <span class="font-semibold text-white">{{ entry.clubScore.toFixed(1) }}</span> · TMDB
          <span class="font-semibold text-white">{{ entry.tmdbScore.toFixed(1) }}</span>
          <template #value><SignedScore :value="entry.deviation" /></template>
        </WorkRow>
      </li>
    </ol>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements } from "../../../../lib/checks/checks.js";
import { type ModeOption, useAvailableMode } from "../composables/useAvailableMode";
import { computeTmdbDeviation } from "../statsComputers";
import { type MovieData } from "../types";
import SegmentedToggle from "./SegmentedToggle.vue";
import SignedScore from "./SignedScore.vue";
import WorkRow from "./WorkRow.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";

type Mode = "clubRatedHigher" | "clubRatedLower";

const MODE_OPTIONS: ModeOption<Mode>[] = [
  { value: "clubRatedHigher", label: "We liked more" },
  { value: "clubRatedLower", label: "We liked less" },
];

const SUBTITLES: Record<Mode, string> = {
  clubRatedHigher: "Furthest above the TMDB average",
  clubRatedLower: "Furthest below the TMDB average",
};

const { movieData } = defineProps<{
  movieData: MovieData[];
}>();

const deviation = computed(() => computeTmdbDeviation(movieData));

const modeOptions = computed(() =>
  MODE_OPTIONS.filter(({ value }) => hasElements(deviation.value[value])),
);

const mode = useAvailableMode(modeOptions, "clubRatedHigher");
</script>
