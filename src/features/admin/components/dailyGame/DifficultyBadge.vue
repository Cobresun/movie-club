<template>
  <span
    class="inline-flex items-center gap-1.5 text-sm whitespace-nowrap"
    :class="{
      'text-sky-300': difficulty === 'easy',
      'text-emerald-400': difficulty === 'fair',
      'text-rose-400': difficulty === 'hard',
      'text-slate-500': !isDefined(difficulty),
    }"
  >
    <span
      class="size-2 shrink-0 rounded-full"
      :class="{
        'bg-sky-300': difficulty === 'easy',
        'bg-emerald-400': difficulty === 'fair',
        'bg-rose-400': difficulty === 'hard',
        'bg-slate-600': !isDefined(difficulty),
      }"
      aria-hidden="true"
    />
    {{ label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { type Difficulty } from "../../dailyGameMetrics";

const props = defineProps<{
  /** Undefined reads as unrated: too few players to say. */
  difficulty: Difficulty | undefined;
}>();

const LABELS: Record<Difficulty, string> = { easy: "Easy", fair: "Fair", hard: "Hard" };

const label = computed(() =>
  isDefined(props.difficulty) ? LABELS[props.difficulty] : "Too few players",
);
</script>
