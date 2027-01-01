<template>
  <div class="flex flex-1 flex-col">
    <div class="flex items-center gap-4">
      <p class="text-scene-accent w-32 shrink-0">
        <FitText :content="average.toFixed(1)" :max="110" />
      </p>
      <p class="reveal-fade text-sm leading-snug" :style="{ '--at': '300ms' }">
        average across {{ countLabel(count, "score") }}.<br />Most often around
        <strong>{{ mostOften }}</strong
        >.
      </p>
    </div>
    <ul
      class="border-scene-ink mt-auto flex h-72 items-end gap-1 border-b-2"
      aria-label="Scores given"
    >
      <li
        v-for="(bucket, score) in buckets"
        :key="score"
        class="flex h-full flex-1 flex-col justify-end text-center"
        :aria-label="`${score}: ${countLabel(bucket, 'score')}`"
      >
        <span v-if="score === mostOften" class="text-sm font-bold">{{ bucket }}</span>
        <div
          class="reveal-grow-y rounded-t-sm"
          :class="score === mostOften ? 'bg-scene-accent' : 'bg-scene-ink/30'"
          :style="{ height: `${(bucket / tallest) * 90}%`, '--at': '500ms', '--i': score }"
        />
      </li>
    </ul>
    <div class="mt-1 flex gap-1 text-center text-xs font-semibold" aria-hidden="true">
      <span v-for="(_, score) in buckets" :key="score" class="flex-1">{{ score }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import FitText from "../FitText.vue";
import { countLabel } from "@/common/countLabel";

const { buckets } = defineProps<{
  average: number;
  count: number;
  buckets: number[];
  mostOften: number;
}>();

const tallest = computed(() => Math.max(...buckets));
</script>
