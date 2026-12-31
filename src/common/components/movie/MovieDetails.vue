<template>
  <div v-if="hasValue(movie?.release_date)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">Released</span>
    <span class="text-sm text-gray-200">{{ formatDate(movie.release_date) }}</span>
  </div>
  <div v-if="hasElements(movie?.directors)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">{{
      movie.directors.length > 1 ? "Directors" : "Director"
    }}</span>
    <span class="text-sm text-gray-200">{{ listLabel(movie.directors.map((d) => d.name)) }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements, hasValue } from "@/../lib/checks/checks";
import { type DetailedWorkListItem } from "@/../lib/types/lists";
import { asMovie } from "@/common/clubType/movie/data";
import { listLabel } from "@/common/listLabel";
import { formatDate } from "@/common/workDisplay";

const { work } = defineProps<{ work: DetailedWorkListItem }>();

const movie = computed(() => asMovie(work.externalData));
</script>
