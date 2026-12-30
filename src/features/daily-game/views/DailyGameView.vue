<template>
  <div class="mx-auto max-w-2xl px-4 pt-2 pb-16">
    <DailyGameModes :current="clubType" :to="(mode) => mode.path" class="mb-4" />
    <empty-state
      v-if="!isDefined(dailyGame)"
      title="There's no daily game here"
      description="This club type doesn't have a daily game yet."
    />
    <DailyGameSkeleton v-else-if="isPending" :name="dailyGame.name" />
    <empty-state
      v-else-if="isError && isDefined(date) && notFound"
      :title="`There's no ${dailyGame.name} for ${formatPuzzleDate(date)}`"
      description="Pick another day from the archive."
      action-label="Past puzzles"
      action-icon="history"
      @action="router.push(archivePath(dailyGame))"
    />
    <empty-state
      v-else-if="isError"
      :title="
        notFound
          ? `${dailyGame.name} is still warming up`
          : `Couldn't load ${isDefined(date) ? 'this' : 'today\'s'} ${dailyGame.noun}`
      "
      :description="
        notFound
          ? `Today's ${dailyGame.noun} list is still being put together. Check back in a little while.`
          : 'Something went wrong fetching the puzzle. Give it another try in a moment.'
      "
    />
    <DailyGameBoard
      v-else-if="isDefined(data)"
      :key="`${data.clubType}:${data.date}`"
      :puzzle="data"
      :daily-game="dailyGame"
      :today="today"
    />
    <CreditsLink />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";

import { isDefined } from "@/../lib/checks/checks";
import { type ClubType } from "@/../lib/types/generated/db";
import { clubTypeConfig } from "@/common/clubType";
import CreditsLink from "@/common/components/CreditsLink.vue";
import { usePageTitle } from "@/common/composables/usePageTitle";
import { archivePath } from "@/features/daily-game/archive";
import DailyGameBoard from "@/features/daily-game/components/DailyGameBoard.vue";
import DailyGameModes from "@/features/daily-game/components/DailyGameModes.vue";
import DailyGameSkeleton from "@/features/daily-game/components/DailyGameSkeleton.vue";
import { formatPuzzleDate } from "@/features/daily-game/game";
import { gamePageHead, pastPuzzleTitle } from "@/features/daily-game/seo";
import { useClock } from "@/features/daily-game/useClock";
import { useDailyGamePuzzle } from "@/service/useDailyGame";

const { clubType, date = undefined } = defineProps<{
  clubType: ClubType;
  /** A past day's puzzle, `YYYY-MM-DD`, played from the archive. Today's when absent. */
  date?: string;
}>();

const dailyGame = computed(() => clubTypeConfig(clubType).dailyGame);
const router = useRouter();

const { today } = useClock();

usePageTitle(() => {
  const game = dailyGame.value;
  if (!isDefined(game)) return undefined;
  return isDefined(date) ? pastPuzzleTitle(game, date) : gamePageHead(game).title;
});

const { data, isPending, isError, error } = useDailyGamePuzzle(
  () => clubType,
  () => date ?? today.value,
);

// Today's puzzle is missing only while the catalog is too small to play; a
// past one, when that day never had a puzzle.
const notFound = computed(() => error.value?.response?.status === 404);
</script>
