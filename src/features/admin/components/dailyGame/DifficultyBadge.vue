<template>
  <span class="inline-flex items-center gap-1.5 text-sm whitespace-nowrap" :class="badge.textClass">
    <span class="size-2 shrink-0 rounded-full" :class="badge.dotClass" aria-hidden="true" />
    {{ badge.label }}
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

const BADGES: Record<Difficulty, { label: string; textClass: string; dotClass: string }> = {
  easy: { label: "Easy", textClass: "text-sky-300", dotClass: "bg-sky-300" },
  fair: { label: "Fair", textClass: "text-emerald-400", dotClass: "bg-emerald-400" },
  hard: { label: "Hard", textClass: "text-rose-400", dotClass: "bg-rose-400" },
};

const badge = computed(() =>
  isDefined(props.difficulty)
    ? BADGES[props.difficulty]
    : { label: "Too few players", textClass: "text-slate-500", dotClass: "bg-slate-600" },
);
</script>
