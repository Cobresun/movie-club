<template>
  <div class="flex flex-1 flex-col justify-between">
    <PosterWall :works="works" :height="132" :laying-ms="900" />
    <dl class="flex justify-between gap-3">
      <div
        v-for="(stat, index) in stats"
        :key="stat.label"
        class="reveal-fade flex flex-col-reverse"
        :style="{ '--at': '700ms', '--i': index, '--step': '150ms' }"
      >
        <dt class="text-xs">{{ stat.label }}</dt>
        <dd class="font-display text-scene-accent text-5xl leading-none font-extrabold">
          {{ stat.value }}
        </dd>
      </div>
    </dl>
    <section v-if="hasElements(top)" aria-label="Top picks">
      <h3 class="text-sm font-bold">Top picks</h3>
      <ol class="mt-2 flex gap-3">
        <li
          v-for="(work, index) in top"
          :key="work.id"
          class="reveal-pop w-24"
          :style="{ '--at': '1200ms', '--i': index, '--step': '150ms' }"
        >
          <WrappedPoster
            :title="work.title"
            :image-url="work.imageUrl"
            decorative
            class="aspect-2/3 w-full shadow-lg"
          />
          <p class="mt-1 truncate text-xs font-semibold">{{ index + 1 }}. {{ work.title }}</p>
        </li>
      </ol>
    </section>
    <ul
      class="reveal-fade flex items-center gap-1.5"
      aria-label="Starring"
      :style="{ '--at': '1700ms' }"
    >
      <li v-for="member in shownCast" :key="member.id" :aria-label="member.name">
        <v-avatar :src="member.image" :name="member.name" :size="34" />
      </li>
      <li v-if="hiddenCount > 0" class="text-xs font-semibold">+{{ hiddenCount }}</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements } from "../../../../../lib/checks/checks.js";
import { type Member } from "../../../../../lib/types/club";
import { type PosterWork } from "../../wrappedDeck";
import PosterWall from "../PosterWall.vue";
import WrappedPoster from "../WrappedPoster.vue";

const MAX_CAST = 7;

const { cast } = defineProps<{
  works: PosterWork[];
  stats: { value: string; label: string }[];
  top: PosterWork[];
  /** The members who scored something this year. */
  cast: Member[];
}>();

const shownCast = computed(() => cast.slice(0, MAX_CAST));
const hiddenCount = computed(() => cast.length - shownCast.value.length);
</script>
