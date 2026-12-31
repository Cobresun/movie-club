<template>
  <WidgetShell title="Puzzles" :subtitle="summary" outer-class="w-full">
    <template #controls>
      <SegmentedToggle v-model="order" :options="ORDER_OPTIONS" />
    </template>

    <div v-if="puzzles.length > 0" class="max-h-96 overflow-auto">
      <table class="w-full text-left text-sm">
        <caption class="sr-only">
          {{
            name
          }}
          puzzles
        </caption>
        <thead class="bg-lowBackground sticky top-0 text-xs tracking-wide text-slate-400 uppercase">
          <tr>
            <th scope="col" class="py-2 pr-3 font-medium">Puzzle</th>
            <th scope="col" class="py-2 pr-3 font-medium">Answer</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium">Players</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium">Solved</th>
            <th scope="col" class="py-2 pr-3 text-right font-medium whitespace-nowrap">
              Median guesses
            </th>
            <th scope="col" class="py-2 pr-3 text-right font-medium whitespace-nowrap">
              Used a hint
            </th>
            <th scope="col" class="py-2 font-medium">Difficulty</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-700/40">
          <tr v-for="puzzle in sorted" :key="puzzle.date">
            <th scope="row" class="py-2 pr-3 font-medium whitespace-nowrap text-white">
              #{{ puzzle.puzzle }}
              <span class="ml-1 text-xs font-normal text-slate-400">{{
                formatBucket(puzzle.date, "day")
              }}</span>
            </th>
            <td class="max-w-0 min-w-24 truncate py-2 pr-3 text-slate-300">
              <template v-if="!isDefined(puzzle.answer)">—</template>
              <template v-else-if="revealed.has(puzzle.date)">{{ puzzle.answer }}</template>
              <button
                v-else
                type="button"
                class="text-slate-500 underline decoration-dotted underline-offset-2 hover:text-slate-300"
                :aria-label="`Reveal the answer to #${puzzle.puzzle}`"
                @click="revealed.add(puzzle.date)"
              >
                Reveal
              </button>
            </td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">
              {{ formatCount(puzzle.players) }}
            </td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">
              {{ share(puzzle.solved, puzzle.players) }}
            </td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">
              {{ formatGuesses(puzzle.medianGuesses) }}
            </td>
            <td class="py-2 pr-3 text-right text-white tabular-nums">
              {{ share(puzzle.hinted, puzzle.players) }}
            </td>
            <td class="py-2">
              <DifficultyBadge :difficulty="puzzleDifficulty(puzzle)" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="py-10 text-center text-sm text-slate-500">
      No puzzles {{ rangeWithin(range) }}.
    </p>

    <p class="mt-3 text-xs text-slate-500">
      Easy is {{ DIFFICULTY_BOUNDS.easySolvePercent }}% solved or more with a median of
      {{ DIFFICULTY_BOUNDS.easyMedianGuesses }} guesses or fewer. Hard is under
      {{ DIFFICULTY_BOUNDS.hardSolvePercent }}% solved or a median of
      {{ DIFFICULTY_BOUNDS.hardMedianGuesses }} guesses or more. A puzzle needs
      {{ MIN_RATED_PLAYERS }} players to be rated.
    </p>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { type DailyGamePuzzleStats, type MetricsRange } from "../../../../../lib/types/metrics";
import {
  type Difficulty,
  DIFFICULTY_BOUNDS,
  formatGuesses,
  hardestFirst,
  MIN_RATED_PLAYERS,
  puzzleDifficulty,
} from "../../dailyGameMetrics";
import { formatBucket, formatCount, percentOf } from "../../formatMetrics";
import { rangeWithin } from "../../ranges";
import DifficultyBadge from "./DifficultyBadge.vue";
import SegmentedToggle from "@/common/components/SegmentedToggle.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { countLabel } from "@/common/countLabel";

const ORDER_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "hardest", label: "Hardest" },
] as const;

const props = defineProps<{
  /** The mode's full name, "Reelated TV". */
  name: string;
  /** Newest first. */
  puzzles: DailyGamePuzzleStats[];
  range: MetricsRange;
}>();

const order = ref<(typeof ORDER_OPTIONS)[number]["value"]>("newest");

// Hidden until asked for: the admin may not have played the puzzle yet.
const revealed = reactive(new Set<string>());

const sorted = computed(() =>
  order.value === "newest" ? props.puzzles : props.puzzles.toSorted(hardestFirst),
);

const share = (part: number, players: number) =>
  players === 0 ? "—" : `${percentOf(part, players)}%`;

const summary = computed(() => {
  const counts: Record<Difficulty | "unrated", number> = { easy: 0, fair: 0, hard: 0, unrated: 0 };
  for (const puzzle of props.puzzles) counts[puzzleDifficulty(puzzle) ?? "unrated"] += 1;
  return [
    countLabel(counts.easy, "easy puzzle"),
    `${formatCount(counts.fair)} fair`,
    `${formatCount(counts.hard)} hard`,
    `${formatCount(counts.unrated)} with too few players`,
  ].join(" · ");
});
</script>
