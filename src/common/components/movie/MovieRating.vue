<template>
  <div v-if="isDefined(rating)" class="relative" :class="{ 'hover:opacity-80': isHidden }">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">TMDB rating</span>
    <span class="inline-flex items-center gap-1.5 text-sm text-gray-200">
      <span
        class="ease-standard transition-filter duration-500"
        :class="isHidden ? 'blur select-none' : 'blur-none select-auto'"
        :aria-hidden="isHidden || undefined"
        >{{ rating }}<span class="text-gray-500">/10</span></span
      >
      <mdicon v-if="isHidden" name="eye-outline" size="14" class="text-gray-400" />
    </span>
    <!-- Covers the whole fact, so a tap anywhere on it reveals the rating. -->
    <button
      v-if="isHidden"
      type="button"
      aria-label="Reveal TMDB rating"
      class="absolute inset-0 w-full"
      @click="revealed = true"
    ></button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { isDefined } from "@/../lib/checks/checks";
import { type DetailedWorkListItem } from "@/../lib/types/lists";
import { asMovie } from "@/common/clubType/movie/data";

const { work, hasRated } = defineProps<{
  work: DetailedWorkListItem;
  /** Whether the reader has scored the work, so the rating can't sway them. */
  hasRated: boolean;
}>();

// TMDB publishes ratings with three decimals (7.783); one is plenty here.
const rating = computed(() => {
  const average = asMovie(work.externalData)?.vote_average;
  return isDefined(average) ? Math.round(average * 10) / 10 : undefined;
});

const revealed = ref(false);
const isHidden = computed(() => !hasRated && !revealed.value);
</script>
