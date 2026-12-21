<template>
  <WidgetShell
    title="Scores"
    :subtitle="SUBTITLES[mode]"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <template #controls>
      <SegmentedToggle v-model="mode" :options="modeOptions" />
    </template>
    <VChart :options="chartOptions" />
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { Member } from "../../../../lib/types/club";
import { type ModeOption, useAvailableMode } from "../composables/useAvailableMode";
import { createHistogramOptions, createScoreTrendChartOptions } from "../scoring";
import { computeScoreTrend } from "../statsComputers";
import { type HistogramData, type WorkStatsData } from "../types";
import SegmentedToggle from "./SegmentedToggle.vue";
import VChart from "@/common/components/VChart.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { useIsDesktop } from "@/common/composables/useIsDesktop";

type Mode = "distribution" | "trend";

const { workData, members, histogramData } = defineProps<{
  workData: WorkStatsData[];
  members: Member[];
  histogramData: HistogramData[];
}>();

const isDesktop = useIsDesktop();
const compact = computed(() => !isDesktop.value);

const trendData = computed(() => computeScoreTrend(workData, members));

const modeOptions = computed((): ModeOption<Mode>[] => [
  { value: "distribution", label: "Distribution" },
  ...(trendData.value.size > 0 ? [{ value: "trend" as const, label: "Trend" }] : []),
]);

const mode = useAvailableMode(modeOptions, "distribution");

const SUBTITLES: Record<Mode, string> = {
  distribution: "How often each score gets handed out, by member",
  trend: "Rolling average score per member over time",
};

const chartOptions = computed(() => {
  if (mode.value === "trend") {
    return createScoreTrendChartOptions(trendData.value, members, compact.value);
  }
  return createHistogramOptions({
    filteredWorkData: workData,
    histogramData,
    members,
    compact: compact.value,
  });
});
</script>
