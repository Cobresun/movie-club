<template>
  <div class="flex flex-1 flex-col">
    <div class="reveal-fade flex items-center gap-4" :style="{ '--at': '200ms' }">
      <WrappedPoster
        :title="oldest.title"
        :image-url="oldest.imageUrl"
        decorative
        class="h-36 w-24 shrink-0 shadow-lg"
      />
      <div class="min-w-0">
        <p class="text-sm">Oldest of the year</p>
        <p class="line-clamp-3 text-xl leading-tight font-bold">{{ oldest.title }}</p>
        <p class="text-sm">from {{ oldest.year }}</p>
      </div>
    </div>
    <ul class="mt-auto flex flex-col gap-1">
      <li
        v-for="(entry, index) in decades"
        :key="entry.decade"
        class="reveal-fade flex items-baseline gap-3"
        :style="{ '--at': '700ms', '--i': index, '--step': '130ms' }"
      >
        <span
          class="font-display leading-none font-extrabold"
          :style="{ fontSize: `${typeSize(entry.count)}px` }"
          >{{ entry.decade }}s</span
        >
        <span class="text-sm font-semibold">{{ entry.count }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import WrappedPoster from "../WrappedPoster.vue";

const MIN_TYPE = 20;
const MAX_TYPE = 56;

const { decades } = defineProps<{
  oldest: { title: string; imageUrl: string | undefined; year: number };
  decades: { decade: number; count: number }[];
}>();

const biggest = computed(() => Math.max(...decades.map((entry) => entry.count)));

/** The more works a decade has, the bigger it is written. */
const typeSize = (count: number): number =>
  MIN_TYPE + (MAX_TYPE - MIN_TYPE) * (count / biggest.value);
</script>
