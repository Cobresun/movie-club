<template>
  <details class="text-sm text-white/60">
    <summary class="cursor-pointer">{{ summary }}</summary>
    <ul class="mt-2 flex flex-col gap-1 pl-4">
      <li v-for="entry in entries" :key="`${entry.title}-${entry.year}`">
        {{ entry.title }}<template v-if="isDefined(entry.year)"> ({{ entry.year }})</template>
      </li>
    </ul>
  </details>
</template>

<script setup lang="ts">
import { isDefined } from "@/../lib/checks/checks";
import { type ImportedEntry } from "@/common/clubType";

defineProps<{
  summary: string;
  entries: readonly ImportedEntry[];
}>();
</script>
