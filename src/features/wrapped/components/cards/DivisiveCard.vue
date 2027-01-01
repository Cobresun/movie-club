<template>
  <div class="flex flex-1 flex-col">
    <div class="reveal-fade flex items-end gap-4" :style="{ '--at': '200ms' }">
      <WrappedPoster :title="title" :image-url="imageUrl" class="h-42 w-28 shrink-0 shadow-lg" />
      <div class="min-w-0">
        <p class="line-clamp-4 text-2xl leading-tight font-bold">{{ title }}</p>
        <p class="mt-2 text-sm">±{{ spread.toFixed(1) }} spread · {{ average.toFixed(1) }} avg</p>
      </div>
    </div>
    <ul class="mt-auto flex flex-col gap-2">
      <li v-for="(entry, index) in shownScores" :key="entry.name" class="flex items-center gap-3">
        <span class="w-20 shrink-0 truncate text-sm font-semibold">{{
          firstName(entry.name)
        }}</span>
        <div class="h-5 flex-1">
          <div
            class="reveal-grow-x h-full rounded-r-sm"
            :class="index === 0 ? 'bg-scene-accent' : 'bg-scene-ink/80'"
            :style="{
              width: `${entry.score * 10}%`,
              '--at': '800ms',
              '--i': index,
              '--step': '150ms',
            }"
          />
        </div>
        <span class="font-display w-9 shrink-0 text-right text-sm font-extrabold">{{
          entry.score
        }}</span>
      </li>
    </ul>
    <p v-if="hiddenCount > 0" class="mt-2 text-xs">+{{ hiddenCount }} more</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import WrappedPoster from "../WrappedPoster.vue";
import { firstName } from "@/common/memberName";

const MAX_SCORES = 8;

const props = defineProps<{
  title: string;
  imageUrl: string | undefined;
  average: number;
  spread: number;
  scores: { name: string; score: number }[];
}>();

const shownScores = computed(() => props.scores.slice(0, MAX_SCORES));
const hiddenCount = computed(() => props.scores.length - shownScores.value.length);
</script>
