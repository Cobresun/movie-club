<template>
  <WidgetShell
    title="Difficulty"
    subtitle="How far players got before they solved it or gave up. Guesses are the player's own; hints count apart."
    outer-class="w-full"
  >
    <template #controls>
      <p class="flex items-center gap-2 text-sm text-slate-400">
        Overall <DifficultyBadge :difficulty="modeDifficulty(stats)" />
      </p>
    </template>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <dl class="grid grid-cols-2 gap-x-4 gap-y-5">
        <div v-for="figure in figures" :key="figure.label">
          <dt class="text-xs font-medium tracking-wide text-slate-400 uppercase">
            {{ figure.label }}
          </dt>
          <dd class="mt-1 text-2xl font-bold text-white tabular-nums">{{ figure.value }}</dd>
          <dd class="mt-0.5 text-xs text-slate-300">{{ figure.detail }}</dd>
        </div>
      </dl>

      <section :aria-labelledby="distributionHeadingId">
        <h4
          :id="distributionHeadingId"
          class="mb-2 text-xs font-medium tracking-wide text-slate-400 uppercase"
        >
          How games ended
        </h4>
        <ul class="space-y-1.5">
          <li v-for="band in bands" :key="band.label" class="flex items-center gap-3 text-sm">
            <span class="w-16 shrink-0 text-slate-300"
              >{{ band.label }}<span class="sr-only">{{ `${band.spokenUnit}: ` }}</span></span
            >
            <span
              class="bg-background/60 h-3 flex-1 overflow-hidden rounded-full"
              aria-hidden="true"
            >
              <span
                class="block h-full rounded-full"
                :class="band.solved ? 'bg-emerald-400' : 'bg-rose-400'"
                :style="{ width: `${band.width}%` }"
              />
            </span>
            <span class="w-24 shrink-0 text-right text-white tabular-nums">
              {{ formatCount(band.games) }}<span class="sr-only">{{ " games, " }}</span>
              <span class="ml-1 text-xs text-slate-500">{{ band.percent }}%</span>
            </span>
          </li>
        </ul>
      </section>
    </div>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed, useId } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { type DailyGameStats } from "../../../../../lib/types/metrics";
import { formatGuesses, guessQuartiles, modeDifficulty, solveBands } from "../../dailyGameMetrics";
import { formatCount, percentOf, rateFraction, formatRatePercent } from "../../formatMetrics";
import DifficultyBadge from "./DifficultyBadge.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { countLabel } from "@/common/countLabel";

const props = defineProps<{
  stats: DailyGameStats;
}>();

const distributionHeadingId = useId();

/** "Middle half took 4–11", "Middle half took 5" when both ends agree, or "None yet". */
function middleHalf(quartiles: ReturnType<typeof guessQuartiles>) {
  const { lower, upper } = quartiles;
  if (!isDefined(lower) || !isDefined(upper)) return "None yet";
  if (lower === upper) return `Middle half took ${formatGuesses(lower)}`;
  return `Middle half took ${formatGuesses(lower)}–${formatGuesses(upper)}`;
}

const figures = computed(() => {
  const solves = guessQuartiles(props.stats.guesses, "solved");
  const giveUps = guessQuartiles(props.stats.guesses, "gaveUp");
  const gaveUp = props.stats.solves.denominator - props.stats.solves.numerator;
  return [
    {
      label: "Solved",
      value: formatRatePercent(props.stats.solves),
      detail: `${rateFraction(props.stats.solves)} games`,
    },
    { label: "Guesses to solve", value: formatGuesses(solves.median), detail: middleHalf(solves) },
    {
      label: "Used a hint",
      value: formatRatePercent(props.stats.hinted),
      detail: `${rateFraction(props.stats.hinted)} games`,
    },
    {
      label: "Gave up after",
      value: formatGuesses(giveUps.median),
      detail: `Median guesses of ${countLabel(gaveUp, "give-up")}`,
    },
  ];
});

const bands = computed(() => {
  const games = props.stats.solves.denominator;
  const gaveUp = games - props.stats.solves.numerator;
  const rows = [
    ...solveBands(props.stats.guesses).map((band) => ({
      label: band.label,
      spokenUnit: " guesses",
      games: band.games,
      solved: true,
    })),
    { label: "Gave up", spokenUnit: "", games: gaveUp, solved: false },
  ];
  // Widths against the longest bar, so a quiet range still shows its shape.
  const longest = Math.max(1, ...rows.map((row) => row.games));
  return rows.map((row) => ({
    ...row,
    width: (row.games / longest) * 100,
    percent: percentOf(row.games, games),
  }));
});
</script>
