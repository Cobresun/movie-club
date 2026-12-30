<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-6 px-4 pt-2 pb-16 text-left">
    <empty-state
      v-if="!isDefined(dailyGame)"
      title="There's no daily game here"
      description="This club type doesn't have a daily game yet."
    />
    <template v-else>
      <DailyGameModes :current="clubType" :to="(mode) => archivePath(mode)" />
      <header class="text-center">
        <h1 class="text-3xl font-bold sm:text-4xl">{{ dailyGame.name }} archive</h1>
        <p class="mt-2 text-white/70">
          Missed a day? Every past {{ dailyGame.noun }} is still here to guess.
        </p>
        <nav aria-label="Other puzzles" class="mt-3 flex justify-center text-sm">
          <router-link
            :to="dailyGame.path"
            class="text-highlight inline-flex items-center gap-1 hover:underline"
          >
            <mdicon name="lightbulb-on-outline" :size="18" />
            Today's puzzle
          </router-link>
        </nav>
      </header>

      <div v-if="isPending" class="flex justify-center py-16">
        <loading-spinner />
      </div>
      <empty-state
        v-else-if="isError"
        title="Couldn't load the archive"
        description="Something went wrong fetching past puzzles. Give it another try in a moment."
      />
      <empty-state
        v-else-if="!hasElements(puzzles)"
        title="No puzzles yet"
        :description="`The first ${dailyGame.name} hasn't been played yet.`"
      />
      <div v-else-if="isDefined(month)" class="mx-auto w-full max-w-sm">
        <section :aria-labelledby="`month-${month.key}`">
          <div class="mb-2 flex items-center justify-between gap-2">
            <v-btn
              :disabled="!isDefined(older)"
              aria-label="Previous month"
              @click="shownKey = older?.key"
            >
              <mdicon name="chevron-left" :size="20" />
            </v-btn>
            <h2 :id="`month-${month.key}`" class="text-lg font-bold">{{ month.label }}</h2>
            <v-btn
              :disabled="!isDefined(newer)"
              aria-label="Next month"
              @click="shownKey = newer?.key"
            >
              <mdicon name="chevron-right" :size="20" />
            </v-btn>
          </div>
          <div class="grid grid-cols-7 gap-1 text-center text-xs text-white/50" aria-hidden="true">
            <span v-for="weekday in WEEKDAYS" :key="weekday">{{ weekday }}</span>
          </div>
          <ul class="mt-1 grid grid-cols-7 gap-1" :aria-label="month.label">
            <li v-for="blank in month.leadingBlanks" :key="`blank-${blank}`" aria-hidden="true" />
            <li v-for="day in month.days" :key="day.date" :aria-hidden="!isDefined(day.entry)">
              <router-link
                v-if="isDefined(day.entry)"
                :to="day.date === today ? dailyGame.path : puzzlePath(dailyGame, day.date)"
                :aria-label="day.entry.label"
                :aria-current="day.date === highlighted ? 'date' : undefined"
                class="bg-lowBackground duration-fast ease-standard flex aspect-square flex-col items-center justify-center rounded-lg transition-colors hover:bg-white/10"
                :class="day.date === highlighted ? 'ring-highlight ring-2' : undefined"
              >
                <span class="text-sm font-bold sm:text-base">{{ day.day }}</span>
                <mdicon
                  v-if="isDefined(day.entry.progress)"
                  :name="day.entry.progress.icon"
                  :size="16"
                  class="text-highlight"
                />
                <span v-else class="text-xs text-white/50">#{{ day.entry.puzzle }}</span>
              </router-link>
              <span
                v-else
                class="flex aspect-square items-center justify-center text-sm text-white/20"
              >
                {{ day.day }}
              </span>
            </li>
          </ul>
        </section>
      </div>
    </template>
    <CreditsLink />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasElements, isDefined } from "@/../lib/checks/checks";
import { type ClubType } from "@/../lib/types/generated/db";
import { clubTypeConfig } from "@/common/clubType";
import CreditsLink from "@/common/components/CreditsLink.vue";
import { usePageTitle } from "@/common/composables/usePageTitle";
import { archivePath, calendarMonths, puzzlePath } from "@/features/daily-game/archive";
import DailyGameModes from "@/features/daily-game/components/DailyGameModes.vue";
import { formatPuzzleDate } from "@/features/daily-game/game";
import { archivePageHead } from "@/features/daily-game/seo";
import { useClock } from "@/features/daily-game/useClock";
import { dailyGameProgress, type DayProgress } from "@/features/daily-game/useDailyGame";
import { useDailyGameArchive, useDailyGameHistory } from "@/service/useDailyGame";

const { clubType, selected = undefined } = defineProps<{
  clubType: ClubType;
  /** The past puzzle the player came from, `YYYY-MM-DD`. Today's when absent. */
  selected?: string;
}>();

const dailyGame = computed(() => clubTypeConfig(clubType).dailyGame);

usePageTitle(() =>
  isDefined(dailyGame.value) ? archivePageHead(dailyGame.value).title : undefined,
);

const PROGRESS: Record<DayProgress, { label: string; icon: string }> = {
  solved: { label: "Solved", icon: "check" },
  gaveUp: { label: "Gave up", icon: "flag-outline" },
  started: { label: "In progress", icon: "clock-outline" },
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const { today } = useClock();
const highlighted = computed(() => selected ?? today.value);
const { data, isPending, isError } = useDailyGameArchive(() => clubType);
const { data: history } = useDailyGameHistory(() => clubType);
const progress = computed(() => dailyGameProgress(clubType, history.value?.finishes));

// The server lists up to the furthest-ahead day anywhere; a day still to come
// for this player is not theirs to play yet.
const puzzles = computed(() =>
  (data.value?.puzzles ?? [])
    .filter((entry) => entry.date <= today.value)
    .map((entry) => {
      const played = progress.value.get(entry.date);
      const status = isDefined(played) ? PROGRESS[played] : undefined;
      const label = [
        `#${entry.puzzle}`,
        formatPuzzleDate(entry.date),
        entry.date === today.value ? "Today" : undefined,
        status?.label,
      ].filter(isDefined);
      return { ...entry, progress: status, label: label.join(", ") };
    }),
);

const months = computed(() => calendarMonths(puzzles.value));

/** The month picked with the arrows; until then, the highlighted puzzle's month. */
const shownKey = ref<string>();
const monthIndex = computed(() => {
  const key = shownKey.value ?? highlighted.value.slice(0, 7);
  return Math.max(
    0,
    months.value.findIndex((month) => month.key === key),
  );
});
const month = computed(() => months.value.at(monthIndex.value));
// Months run newest first.
const older = computed(() => months.value.at(monthIndex.value + 1));
const newer = computed(() =>
  monthIndex.value > 0 ? months.value.at(monthIndex.value - 1) : undefined,
);
</script>
