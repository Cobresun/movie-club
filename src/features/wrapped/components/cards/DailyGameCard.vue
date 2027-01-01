<template>
  <div class="flex flex-1 flex-col">
    <p class="text-scene-accent">
      <FitText :content="firstName(players[0].member.name)" :max="64" />
    </p>
    <ol class="flex flex-1 flex-col justify-evenly">
      <li
        v-for="(player, index) in players"
        :key="player.memberId"
        class="reveal-fade flex items-center gap-3"
        :style="{ '--at': '400ms', '--i': index, '--step': '250ms' }"
      >
        <v-avatar
          :src="player.member.image"
          :name="player.member.name"
          :size="40"
          class="shrink-0"
        />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-bold">{{ firstName(player.member.name) }}</p>
          <div class="bg-scene-ink/15 mt-1 h-3 overflow-hidden rounded-sm">
            <div
              class="reveal-grow-x h-full rounded-sm"
              :class="index === 0 ? 'bg-scene-accent' : 'bg-scene-ink/60'"
              :style="{ width: `${(player.solved / player.played) * 100}%`, '--at': '700ms' }"
            />
          </div>
          <p class="mt-1 text-xs">
            {{ player.solved }} of {{ player.played }}
            <template v-if="isDefined(player.averageGuesses)">
              · {{ player.averageGuesses.toFixed(1) }} guesses avg
            </template>
          </p>
        </div>
        <span class="font-display w-14 shrink-0 text-right text-2xl font-extrabold">{{
          player.solved
        }}</span>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { isDefined } from "../../../../../lib/checks/checks.js";
import { type Member } from "../../../../../lib/types/club";
import { type DailyGameStanding } from "../../../../../lib/types/dailyGame";
import FitText from "../FitText.vue";
import { firstName } from "@/common/memberName";

/** Members who solved at least one puzzle, best first. */
defineProps<{ players: (DailyGameStanding & { member: Member })[] }>();
</script>
