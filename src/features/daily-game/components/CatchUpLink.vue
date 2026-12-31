<template>
  <router-link
    v-if="isDefined(missed)"
    :to="puzzlePath(dailyGame, missed.date)"
    class="text-highlight inline-flex items-center gap-1 text-sm font-semibold hover:underline"
  >
    <mdicon name="history" :size="18" aria-hidden="true" />
    Catch up on #{{ missed.puzzle }} from {{ formatPuzzleDate(missed.date) }}
  </router-link>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { isDefined } from "@/../lib/checks/checks";
import { type ClubType } from "@/../lib/types/generated/db";
import { type DailyGameConfig } from "@/common/clubType";
import { puzzlePath } from "@/features/daily-game/archive";
import { formatPuzzleDate } from "@/features/daily-game/game";
import { useDailyGameArchive } from "@/service/useDailyGame";

const { clubType, dailyGame, today, finishedOn } = defineProps<{
  clubType: ClubType;
  dailyGame: DailyGameConfig;
  /** The player's own date, `YYYY-MM-DD`. */
  today: string;
  /**
   * Whether a day was finished, on this device or, for a signed-in player,
   * another. The puzzle just finished is among them, so it is never offered.
   */
  finishedOn: (date: string) => boolean;
}>();

const { data } = useDailyGameArchive(() => clubType);

// The newest past day the player hasn't finished. Today has its own link.
const missed = computed(() =>
  data.value?.puzzles.find(({ date }) => date < today && !finishedOn(date)),
);
</script>
