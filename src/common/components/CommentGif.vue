<template>
  <!-- A hidden spoiler GIF is not loaded at all: a blur still shows what it
       is. -->
  <span
    v-if="hidden"
    class="inline-flex items-center gap-1 rounded-md bg-gray-700 px-2 py-1 text-xs text-gray-300"
  >
    <mdicon name="eye-off-outline" :size="14" />
    Hidden GIF
  </span>
  <!-- A fixed height, so a GIF that loads after the thread has scrolled to
       the newest comment does not push it out of view. -->
  <img
    v-else
    :src="giphyImageUrl(gifId, '200')"
    alt="GIF"
    loading="lazy"
    class="h-40 w-auto max-w-full rounded-md bg-gray-700 object-contain"
  />
</template>

<script setup lang="ts">
import { giphyImageUrl } from "../../../lib/giphy";

defineProps<{ gifId: string; hidden?: boolean }>();
</script>
