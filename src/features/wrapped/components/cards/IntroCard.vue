<template>
  <div class="flex flex-1 flex-col">
    <MarqueeSign>
      <p class="text-scene-accent">
        <FitText :content="String(year)" :max="140" />
        <FitText content="wrapped" :max="76" :style="{ '--at': '150ms' }" />
      </p>
    </MarqueeSign>
    <div class="relative mt-auto h-34" aria-hidden="true">
      <WrappedPoster
        v-for="(work, index) in fan"
        :key="work.id"
        :title="work.title"
        :image-url="work.imageUrl"
        decorative
        class="reveal-pop absolute bottom-0 shadow-lg"
        :style="{
          left: `${work.left}px`,
          width: `${work.width}px`,
          height: `${work.width * 1.5}px`,
          '--at': '500ms',
          '--i': index,
        }"
      />
    </div>
    <dl class="mt-3 flex justify-between gap-3">
      <div
        class="reveal-fade flex flex-row-reverse items-baseline justify-end gap-2"
        :style="{ '--at': '1100ms' }"
      >
        <dt class="text-sm whitespace-nowrap">{{ countLabel }}</dt>
        <dd class="font-display text-3xl font-extrabold">{{ workCount }}</dd>
      </div>
      <div
        class="reveal-fade flex flex-row-reverse items-baseline justify-end gap-2"
        :style="{ '--at': '1250ms' }"
      >
        <dt class="text-sm whitespace-nowrap">
          {{ memberCount === 1 ? "member" : "members" }} scoring
        </dt>
        <dd class="font-display text-3xl font-extrabold">{{ memberCount }}</dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { type PosterWork } from "../../wrappedDeck";
import FitText from "../FitText.vue";
import MarqueeSign from "../MarqueeSign.vue";
import WrappedPoster from "../WrappedPoster.vue";

const LINE_WIDTH = 312;
/** Poster widths by distance from the middle of the fan. */
const WIDTHS = [90, 76, 62];

const { posters } = defineProps<{
  year: number;
  posters: PosterWork[];
  workCount: number;
  countLabel: string;
  memberCount: number;
}>();

/**
 * Posters spread evenly across the card, biggest in the middle. The outer ones
 * come first, so the middle one is painted over its neighbours.
 */
const fan = computed(() => {
  const middle = (posters.length - 1) / 2;
  return posters
    .map((work, index) => {
      const distance = Math.abs(index - middle);
      const width = WIDTHS[Math.floor(distance)];
      const left =
        posters.length === 1
          ? (LINE_WIDTH - width) / 2
          : (index / (posters.length - 1)) * (LINE_WIDTH - width);
      return { id: work.id, title: work.title, imageUrl: work.imageUrl, distance, width, left };
    })
    .sort((a, b) => b.distance - a.distance);
});
</script>
