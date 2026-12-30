<template>
  <section :aria-labelledby="headingId" class="space-y-3 pt-4">
    <div>
      <h2 :id="headingId" class="text-sm font-bold tracking-wide text-slate-400 uppercase">
        {{ DAILY_GAME_NAME }}
      </h2>
      <p class="mt-0.5 text-sm text-slate-500">
        The daily guessing game, counted from finished puzzles. A player is their account, or their
        browser when signed out.
      </p>
    </div>

    <DailyGameModes v-if="games.length > 1" :games="games" />

    <template v-if="isDefined(selected)">
      <SegmentedToggle
        v-if="games.length > 1"
        :model-value="selected.clubType"
        :options="modeOptions"
        @update:model-value="chosen = $event"
      />
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <PulseTile
          label="Players"
          :count="selected.stats.players"
          :comparison="rangePrevious(range)"
        />
        <PulseTile
          label="Games finished"
          :count="selected.stats.games"
          :comparison="rangePrevious(range)"
        />
        <StatTile
          label="Players a day"
          :value="dailyPlayers"
          :detail="busiestDay"
          hint="Average over the range's puzzles"
        />
        <StatTile
          label="Returning players"
          :value="formatRatePercent(selected.stats.returning)"
          :detail="`${rateFraction(selected.stats.returning)} players`"
          :hint="`Finished more than one puzzle ${rangeWithin(range)}`"
        />
      </div>

      <DailyGamePlayersChart :puzzles="selected.stats.puzzles" :range="range" />
      <DailyGameDifficulty :stats="selected.stats" />
      <DailyGamePuzzles
        :key="selected.clubType"
        :name="selected.name"
        :puzzles="selected.stats.puzzles"
        :range="range"
      />
      <DailyGameFunnel :funnel="selected.stats.funnel" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { type ClubType } from "../../../../../lib/types/generated/db";
import { type MetricsRange } from "../../../../../lib/types/metrics";
import { type DailyGameMode } from "../../dailyGameMetrics";
import { formatBucket, formatCount, formatRatePercent, rateFraction } from "../../formatMetrics";
import { rangePrevious, rangeWithin } from "../../ranges";
import PulseTile from "../PulseTile.vue";
import StatTile from "../StatTile.vue";
import DailyGameDifficulty from "./DailyGameDifficulty.vue";
import DailyGameFunnel from "./DailyGameFunnel.vue";
import DailyGameModes from "./DailyGameModes.vue";
import DailyGamePlayersChart from "./DailyGamePlayersChart.vue";
import DailyGamePuzzles from "./DailyGamePuzzles.vue";
import { DAILY_GAME_NAME } from "@/common/clubType/dailyGame";
import SegmentedToggle from "@/features/statistics/components/SegmentedToggle.vue";

const props = defineProps<{
  /** Every mode that has had a puzzle, in the registry's order. */
  games: DailyGameMode[];
  range: MetricsRange;
}>();

const headingId = useId();

const chosen = ref<ClubType>();
// A range in which the chosen mode had no puzzle falls back to the first mode.
const selected = computed(
  () => props.games.find((game) => game.clubType === chosen.value) ?? props.games.at(0),
);

const modeOptions = computed(() =>
  props.games.map((game) => ({ value: game.clubType, label: game.mode })),
);

const dailyPlayers = computed(() => {
  const puzzles = selected.value?.stats.puzzles ?? [];
  if (puzzles.length === 0) return "—";
  const games = puzzles.reduce((sum, puzzle) => sum + puzzle.players, 0);
  return (games / puzzles.length).toFixed(1);
});

const busiestDay = computed(() => {
  const busiest = selected.value?.stats.puzzles.reduce(
    (best, puzzle) => (puzzle.players > best.players ? puzzle : best),
    { players: 0, date: "" },
  );
  return isDefined(busiest) && busiest.players > 0
    ? `Busiest: ${formatCount(busiest.players)} on ${formatBucket(busiest.date, "day")}`
    : undefined;
});
</script>
