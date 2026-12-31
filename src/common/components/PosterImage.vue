<template>
  <div
    class="bg-lowBackground aspect-2/3 overflow-hidden rounded-lg"
    :class="{ 'animate-pulse': !loaded && hasImage }"
  >
    <img
      v-if="hasImage"
      :src="imageUrl"
      :alt="alt"
      decoding="async"
      loading="eager"
      class="duration-slow ease-standard h-full w-full object-cover transition-opacity"
      :class="loaded ? 'opacity-100' : 'opacity-0'"
      @load="loaded = true"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasValue } from "../../../lib/checks/checks.js";

// `imageUrl` is fully qualified, e.g. what `workPosterUrl` returns.
const { imageUrl = undefined, alt = "Poster" } = defineProps<{
  imageUrl?: string;
  alt?: string;
}>();

const loaded = ref(false);
const hasImage = computed(() => hasValue(imageUrl));
</script>
