<template>
  <div class="-mt-3 flex min-h-0 flex-1 flex-col">
    <p class="text-scene-accent">
      <FitText :content="players.length === 1 ? 'Champion' : 'Champions'" :max="68" />
    </p>
    <ol class="flex min-h-0 flex-1 items-end gap-2" aria-label="Podium">
      <li
        v-for="{ player, place } in podium"
        :key="player.memberId"
        class="flex min-w-0 flex-col items-center"
        :class="STANDS[place]"
        :style="{ '--at': `${(podium.length - place) * 600}ms` }"
      >
        <div class="reveal-pop relative" :style="{ '--i': 5 }">
          <LaurelAvatar :member="player.member" :place="place" />
        </div>
        <p class="reveal-fade mt-1 w-full truncate text-center font-bold" :style="{ '--i': 6 }">
          {{ firstName(player.member.name) }}
        </p>
        <div class="relative mt-1 w-full" :class="riserHeight(place)">
          <div class="reveal-grow-y absolute inset-0 flex flex-col">
            <svg viewBox="0 0 100 10" preserveAspectRatio="none" class="h-3" aria-hidden="true">
              <path d="M7 0H93L100 10H0Z" class="fill-scene-ink/35" />
            </svg>
            <div class="from-scene-ink/25 to-scene-ink/0 flex-1 bg-linear-to-b" />
          </div>
          <div class="reveal-fade relative pt-4 text-center text-xs" :style="{ '--i': 6 }">
            <p class="font-display text-5xl leading-none font-extrabold">{{ player.solved }}</p>
            <p class="mt-1">of {{ player.played }} solved</p>
            <p v-if="isDefined(player.averageGuesses)">
              {{ player.averageGuesses.toFixed(1) }} guesses
            </p>
          </div>
        </div>
      </li>
    </ol>
    <ol
      v-if="hasElements(others)"
      class="flex shrink-0 flex-col gap-2 pt-3"
      :start="PODIUM_PLACES.length + 1"
      aria-label="Everyone else"
    >
      <li
        v-for="(player, index) in others"
        :key="player.memberId"
        class="reveal-fade flex items-center gap-3 text-sm"
        :style="{ '--at': '2200ms', '--i': index }"
      >
        <span class="w-4 text-center">{{ PODIUM_PLACES.length + index + 1 }}</span>
        <v-avatar :src="player.member.image" :name="player.member.name" :size="28" />
        <span class="min-w-0 flex-1 truncate font-semibold">{{
          firstName(player.member.name)
        }}</span>
        <span>{{ player.solved }} of {{ player.played }}</span>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements, isDefined } from "../../../../../lib/checks/checks.js";
import { type Member } from "../../../../../lib/types/club";
import { type DailyGameStanding } from "../../../../../lib/types/dailyGame";
import { PODIUM_PLACES, type PodiumPlace } from "../../podium";
import FitText from "../FitText.vue";
import LaurelAvatar from "../LaurelAvatar.vue";
import { firstName } from "@/common/memberName";

/** Members who solved at least one puzzle, best first. */
const { players } = defineProps<{ players: (DailyGameStanding & { member: Member })[] }>();

const podium = computed(() =>
  PODIUM_PLACES.flatMap((place) => {
    const player = players[place - 1];
    return isDefined(player) ? [{ player, place }] : [];
  }),
);
const others = computed(() => players.slice(PODIUM_PLACES.length));

/** Listed best first, but the winner stands in the middle. */
const STANDS: Record<PodiumPlace, string> = {
  1: "order-2 flex-5",
  2: "order-1 flex-4",
  3: "order-3 flex-4",
};
const RISERS: Record<PodiumPlace, string> = { 1: "h-56", 2: "h-44", 3: "h-36" };
/** Lower, to leave room for the members listed under them. */
const SHORT_RISERS: Record<PodiumPlace, string> = { 1: "h-40", 2: "h-32", 3: "h-28" };

const riserHeight = (place: PodiumPlace) =>
  (hasElements(others.value) ? SHORT_RISERS : RISERS)[place];
</script>
