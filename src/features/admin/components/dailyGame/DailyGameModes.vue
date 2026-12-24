<template>
  <WidgetShell
    title="Modes side by side"
    subtitle="Each mode over the same range: how many play it, and how hard it plays."
    outer-class="w-full"
  >
    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <caption class="sr-only">
          {{
            DAILY_GAME_NAME
          }}
          modes
        </caption>
        <thead class="text-xs tracking-wide text-slate-400 uppercase">
          <tr>
            <th scope="col" class="py-2 pr-3 font-medium">Mode</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium">Players</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium">Games</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium">Solved</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium whitespace-nowrap">
              Median guesses
            </th>
            <th scope="col" class="py-2 pr-3 text-right font-medium whitespace-nowrap">
              Used a hint
            </th>
            <th scope="col" class="py-2 pr-3 text-right font-medium">Returning</th>
            <th scope="col" class="py-2 font-medium">Difficulty</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-700/40">
          <tr v-for="row in rows" :key="row.clubType">
            <th scope="row" class="py-2 pr-3 font-medium whitespace-nowrap text-white">
              {{ row.mode }}
            </th>
            <td class="py-2 pr-3 text-right text-white tabular-nums">{{ row.players }}</td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">{{ row.games }}</td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">{{ row.solved }}</td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">{{ row.medianGuesses }}</td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">{{ row.hinted }}</td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">{{ row.returning }}</td>
            <td class="py-2"><DifficultyBadge :difficulty="row.difficulty" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import {
  type DailyGameMode,
  formatGuesses,
  guessQuartiles,
  modeDifficulty,
} from "../../dailyGameMetrics";
import { formatCount, formatRatePercent } from "../../formatMetrics";
import DifficultyBadge from "./DifficultyBadge.vue";
import { DAILY_GAME_NAME } from "@/common/clubType/dailyGame";
import WidgetShell from "@/common/components/WidgetShell.vue";

const props = defineProps<{
  games: DailyGameMode[];
}>();

const rows = computed(() =>
  props.games.map(({ clubType, mode, stats }) => ({
    clubType,
    mode,
    players: formatCount(stats.players.current),
    games: formatCount(stats.games.current),
    solved: formatRatePercent(stats.solves),
    medianGuesses: formatGuesses(guessQuartiles(stats.guesses, "solved").median),
    hinted: formatRatePercent(stats.hinted),
    returning: formatRatePercent(stats.returning),
    difficulty: modeDifficulty(stats),
  })),
);
</script>
