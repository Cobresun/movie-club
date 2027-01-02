<template>
  <img
    v-if="showImage"
    :src="posterUrl"
    :alt="alt"
    class="aspect-2/3 object-cover"
    @error="errored = true"
  />
  <div
    v-else
    :role="hasValue(alt) ? 'img' : undefined"
    :aria-label="hasValue(alt) ? alt : undefined"
    :aria-hidden="hasValue(alt) ? undefined : 'true'"
    class="flex aspect-2/3 items-center justify-center bg-slate-600/80 font-bold tracking-wide text-white/80 select-none"
    :class="compact ? 'text-xs' : 'text-3xl'"
  >
    <span aria-hidden="true">{{ initials }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasValue } from "../../../../lib/checks/checks.js";

const {
  posterUrl,
  title,
  alt = "",
  compact = false,
} = defineProps<{
  posterUrl: string;
  /** Used to derive initials when no image is available. */
  title: string;
  /** Accessible image alt text; omit or pass empty string when decorative. */
  alt?: string;
  /** Smaller initials text for compact thumbnails. */
  compact?: boolean;
}>();

const errored = ref(false);
const showImage = computed(() => hasValue(posterUrl) && !errored.value);

const initials = computed(() => {
  const parts = title.trim().split(/\s+/).filter(hasValue);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
});
</script>
