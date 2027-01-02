<template>
  <div class="-mt-3 flex min-h-0 flex-1 flex-col">
    <p class="text-scene-accent"><FitText :content="star.name" :max="72" /></p>
    <p class="reveal-fade mt-1 text-base" :style="{ '--at': '300ms' }">
      {{ star.workCount }} {{ countNoun }} · {{ star.averageScore.toFixed(1) }} avg
    </p>
    <div class="my-auto flex items-center gap-4 py-3">
      <WrappedPoster
        :title="star.name"
        :image-url="star.profileImageUrl"
        decorative
        class="reveal-pop h-45 w-30 shrink-0 shadow-lg"
        :style="{ '--at': '450ms' }"
      />
      <ul
        class="flex min-w-0 flex-1 flex-wrap justify-center gap-2"
        :aria-label="`With ${star.name}`"
      >
        <li v-for="(work, index) in works.slice(0, MAX_WORKS)" :key="work.id">
          <WrappedPoster
            :title="work.title"
            :image-url="work.imageUrl"
            class="reveal-pop h-22 w-15 shadow-lg"
            :style="{ '--at': '800ms', '--i': index, '--step': '150ms' }"
          />
        </li>
      </ul>
    </div>
    <section v-if="hasElements(costars)" aria-label="Also starring">
      <p class="reveal-fade text-sm" :style="{ '--at': '1400ms' }">Also starring</p>
      <ul class="mt-2 flex flex-col gap-2">
        <li
          v-for="(costar, index) in costars"
          :key="costar.name"
          class="reveal-fade flex items-center gap-3"
          :style="{ '--at': '1500ms', '--i': index, '--step': '200ms' }"
        >
          <WrappedPoster
            :title="costar.name"
            :image-url="costar.profileImageUrl"
            decorative
            class="h-12 w-9 shrink-0"
          />
          <span class="min-w-0 flex-1 truncate font-semibold">{{ costar.name }}</span>
          <span class="text-sm">{{ costar.workCount }} {{ countNoun }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { hasElements } from "../../../../../lib/checks/checks.js";
import { type PersonStats } from "../../../statistics/statsComputers";
import { type PosterWork } from "../../wrappedDeck";
import FitText from "../FitText.vue";
import WrappedPoster from "../WrappedPoster.vue";

const MAX_WORKS = 4;

defineProps<{
  star: PersonStats;
  /** What the star was in. */
  works: PosterWork[];
  costars: PersonStats[];
  countNoun: string;
}>();
</script>
