<template>
  <div
    class="mx-auto w-11/12 max-w-6xl space-y-10 pb-10"
    role="status"
    aria-label="Loading statistics"
  >
    <!-- The page's shape: a wide overview card, then titled rows of two. -->
    <div
      v-for="(cards, index) in rows"
      :key="index"
      class="flex flex-wrap gap-4"
      :style="{ '--skeleton-index': index }"
    >
      <SkeletonBlock v-if="cards > 1" class="h-7 max-w-44 basis-full rounded" />
      <div
        v-for="card in cards"
        :key="card"
        class="bg-lowBackground min-w-0 grow basis-full rounded-xl p-4 sm:p-5"
        :class="cards > 1 ? 'lg:basis-2/5' : ''"
      >
        <div class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <SkeletonBlock class="h-5 w-32 rounded" />
          <SkeletonBlock class="h-8 w-28 rounded-full" />
        </div>
        <SkeletonBlock class="h-56 w-full rounded-lg" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import SkeletonBlock from "./SkeletonBlock.vue";

/** Cards in each row. */
const rows = [1, 2, 2];
</script>
