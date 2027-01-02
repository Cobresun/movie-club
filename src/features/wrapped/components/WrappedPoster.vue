<template>
  <img
    v-if="hasValue(imageUrl)"
    :src="imageUrl"
    :alt="decorative ? '' : title"
    class="bg-scene-ink/15 rounded-md object-cover"
  />
  <div
    v-else
    class="bg-scene-ink/15 flex items-center justify-center overflow-hidden rounded-md p-1"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <span class="line-clamp-4 text-center text-[9px] leading-tight font-semibold">{{ title }}</span>
  </div>
</template>

<script setup lang="ts">
import { hasValue } from "../../../../lib/checks/checks.js";

/** `decorative`: the title is already written beside it, or it is one of a crowd. */
defineProps<{ title: string; imageUrl: string | undefined; decorative?: boolean }>();
</script>
