<template>
  <div
    role="group"
    :aria-label="label"
    class="bg-lowBackground flex flex-col rounded-xl p-3.5 sm:p-4"
  >
    <p class="text-xs font-medium tracking-wide text-slate-400 uppercase">{{ label }}</p>
    <p class="mt-1 text-2xl font-bold text-white tabular-nums sm:text-3xl">{{ value }}</p>
    <p v-if="hasValue(detail)" class="mt-1 text-xs text-slate-300">{{ detail }}</p>
    <p v-if="hasValue(hint)" class="mt-0.5 text-xs text-slate-500">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { hasValue } from "../../../../lib/checks/checks.js";

/** A figure with no period comparison, such as an average or a rate set beside one. */
defineProps<{
  label: string;
  value: string;
  detail?: string;
  hint?: string;
}>();
</script>
