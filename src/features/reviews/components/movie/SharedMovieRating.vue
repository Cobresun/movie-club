<template>
  <div
    v-if="isDefined(rating) && rating > 0"
    class="flex items-center gap-3 sm:border-l sm:border-gray-700 sm:pl-4"
  >
    <mdicon name="movie" class="h-8 w-8 text-blue-400" />
    <div class="flex flex-wrap items-baseline gap-2">
      <span class="text-3xl font-bold text-white">{{ rating.toFixed(1) }}</span>
      <span class="text-lg text-gray-400">TMDB Score</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { type SharedReviewResponse } from "../../../../../lib/types/lists";
import { asMovie } from "@/common/clubType/movie/data";

const { work } = defineProps<{ work: SharedReviewResponse["work"] }>();

const rating = computed(() => asMovie(work.externalData)?.vote_average);
</script>
