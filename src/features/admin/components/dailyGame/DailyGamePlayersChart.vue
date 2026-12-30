<template>
  <WidgetShell
    title="Players per puzzle"
    subtitle="Each bar is one day's puzzle: who solved it, and who gave up."
    outer-class="w-full"
  >
    <VChart v-if="hasPlayers" :options="options" />
    <p v-else class="py-10 text-center text-sm text-slate-500">
      Nobody finished a puzzle {{ rangeWithin(range) }}.
    </p>
  </WidgetShell>
</template>

<script setup lang="ts">
import { type AgCartesianChartOptions } from "ag-charts-community";
import { computed } from "vue";

import { type DailyGamePuzzleStats, type MetricsRange } from "../../../../../lib/types/metrics";
import { adminChartFrame, categoryAxis, countAxis } from "../../chartAxes";
import { formatBucket } from "../../formatMetrics";
import { rangeWithin } from "../../ranges";
import { baseLegendOptions, CHART_SURFACE, MEMBER_SERIES_COLORS } from "@/common/chartPalette";
import VChart from "@/common/components/VChart.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { useIsDesktop } from "@/common/composables/useIsDesktop";

const props = defineProps<{
  /** Newest first, as the dashboard lists them. */
  puzzles: DailyGamePuzzleStats[];
  range: MetricsRange;
}>();

const isDesktop = useIsDesktop();
const compact = computed(() => !isDesktop.value);

const days = computed(() =>
  props.puzzles.toReversed().map((puzzle) => ({
    date: puzzle.date,
    solved: puzzle.solved,
    gaveUp: puzzle.players - puzzle.solved,
  })),
);

const hasPlayers = computed(() => props.puzzles.some((puzzle) => puzzle.players > 0));

// Stacked, so a bar's height is the day's players and its split the day's difficulty.
const options = computed<AgCartesianChartOptions>(() => {
  const bar = (yKey: "solved" | "gaveUp", yName: string, fill: string) => ({
    type: "bar" as const,
    xKey: "date",
    yKey,
    yName,
    fill,
    stacked: true,
    stroke: CHART_SURFACE,
    strokeWidth: 1,
    cornerRadius: 2,
  });
  return {
    ...adminChartFrame(compact.value),
    data: days.value,
    series: [
      bar("solved", "Solved", MEMBER_SERIES_COLORS[1]),
      bar("gaveUp", "Gave up", MEMBER_SERIES_COLORS[5]),
    ],
    legend: baseLegendOptions(compact.value),
    axes: {
      x: categoryAxis(days.value.length, (value) => formatBucket(value, "day"), compact.value),
      y: countAxis(Math.max(0, ...props.puzzles.map((puzzle) => puzzle.players)), compact.value),
    },
  };
});
</script>
