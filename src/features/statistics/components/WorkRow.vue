<template>
  <div class="flex items-center gap-3 text-left">
    <img
      v-if="hasValue(imageUrl)"
      v-lazy-load
      :src="imageUrl"
      :alt="title"
      class="h-15 w-10 shrink-0 rounded object-cover"
    />
    <div
      v-else
      class="flex h-15 w-10 shrink-0 items-center justify-center rounded bg-slate-700/50 text-slate-400"
    >
      <mdicon name="image-off-outline" :size="18" />
    </div>
    <div class="min-w-0 flex-1">
      <slot name="eyebrow" />
      <p class="truncate text-sm font-medium text-white" :title="title">{{ title }}</p>
      <div class="mt-0.5 text-xs text-slate-300">
        <slot />
      </div>
    </div>
    <span class="shrink-0 text-lg font-bold text-white tabular-nums">
      <slot name="value" />
    </span>
  </div>
</template>

<script setup lang="ts">
import { hasValue } from "../../../../lib/checks/checks.js";

defineProps<{
  title: string;
  imageUrl: string | undefined;
}>();
</script>
