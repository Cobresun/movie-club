<template>
  <div class="flex flex-1 flex-col">
    <p class="text-scene-accent"><FitText :content="name" :max="48" /></p>
    <p class="reveal-fade mt-1 text-base" :style="{ '--at': '300ms' }">
      {{ workCount }} {{ countNoun }} · {{ averageScore.toFixed(1) }} avg
    </p>
    <WrappedPoster
      v-if="hasValue(imageUrl)"
      :title="name"
      :image-url="imageUrl"
      decorative
      class="reveal-pop my-auto h-54 w-36 self-center shadow-lg"
      :style="{ '--at': '450ms' }"
    />
    <v-avatar
      v-else
      :name="name"
      :size="150"
      class="reveal-pop my-auto self-center"
      :style="{ '--at': '450ms' }"
    />
    <ul class="flex justify-center gap-3" :aria-label="`By ${name}`">
      <li v-for="(work, index) in shownWorks" :key="work.id" class="max-w-24 flex-1">
        <WrappedPoster
          :title="work.title"
          :image-url="work.imageUrl"
          class="reveal-pop aspect-2/3 w-full shadow-lg"
          :style="{ '--at': '900ms', '--i': index, '--step': '150ms' }"
        />
      </li>
    </ul>
    <p v-if="hiddenCount > 0" class="mt-2 text-sm">+{{ hiddenCount }} more</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasValue } from "../../../../../lib/checks/checks.js";
import { type PosterWork } from "../../wrappedDeck";
import FitText from "../FitText.vue";
import WrappedPoster from "../WrappedPoster.vue";

const MAX_WORKS = 4;

const props = defineProps<{
  name: string;
  imageUrl: string | undefined;
  workCount: number;
  countNoun: string;
  averageScore: number;
  works: PosterWork[];
}>();

const shownWorks = computed(() => props.works.slice(0, MAX_WORKS));
const hiddenCount = computed(() => props.works.length - shownWorks.value.length);
</script>
