<template>
  <div class="flex flex-1 flex-col">
    <PosterWall :works="works" :height="380" :laying-ms="1800" />
    <p class="text-scene-accent mt-auto pt-3">
      <FitText :content="count" :max="60" :style="{ '--at': '1700ms' }" />
    </p>
  </div>
</template>

<script setup lang="ts">
import { type PosterWork } from "../../wrappedDeck";
import FitText from "../FitText.vue";
import PosterWall from "../PosterWall.vue";

defineProps<{ works: PosterWork[]; count: string }>();
</script>
