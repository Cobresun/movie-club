<template>
  <div
    class="grid content-start gap-1"
    :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, height: `${height}px` }"
    aria-hidden="true"
  >
    <WrappedPoster
      v-for="(work, index) in shown"
      :key="work.id"
      :title="work.title"
      :image-url="work.imageUrl"
      decorative
      class="reveal-pop aspect-2/3 w-full"
      :style="{ '--i': index, '--step': `${layingMs / shown.length}ms` }"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { type PosterWork } from "../wrappedDeck";
import WrappedPoster from "./WrappedPoster.vue";

const WALL_WIDTH = 312;
const GAP = 4;
/** Past this a poster is a speck, and the saved image has hundreds to fetch. */
const MAX_POSTERS = 120;

const { works, height, layingMs } = defineProps<{
  works: PosterWork[];
  height: number;
  /** How long the whole wall takes to go up. */
  layingMs: number;
}>();

const shown = computed(() => works.slice(0, MAX_POSTERS));

/** The fewest columns, so the biggest posters, whose rows still fit the height. */
const columns = computed(() => {
  let count = 1;
  while (wallHeight(count) > height) count += 1;
  return count;
});

function wallHeight(columnCount: number): number {
  const posterWidth = (WALL_WIDTH - GAP * (columnCount - 1)) / columnCount;
  const rowCount = Math.ceil(shown.value.length / columnCount);
  return rowCount * (posterWidth * 1.5 + GAP) - GAP;
}
</script>
