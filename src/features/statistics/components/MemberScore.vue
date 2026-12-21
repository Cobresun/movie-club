<template>
  <span class="min-w-14 shrink-0 text-right whitespace-nowrap">
    <span class="block text-lg leading-tight font-bold text-white tabular-nums">
      {{ average?.toFixed(1) ?? "–" }}
    </span>
    <span class="block text-xs text-slate-300">
      {{ count }} {{ count === 1 ? singular : `${singular}s` }}
    </span>
  </span>
</template>

<script setup lang="ts">
defineProps<{
  average: number | undefined;
  count: number;
  /** What was averaged, e.g. "review". */
  singular: string;
}>();
</script>
