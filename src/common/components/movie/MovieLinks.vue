<template>
  <div class="flex flex-wrap gap-2">
    <ExternalLink label="Letterboxd" :href="letterboxdUrl" />
    <ExternalLink label="IMDb" :href="imdbUrl" />
    <ExternalLink label="Rotten Tomatoes" :href="rottenTomatoesUrl" />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasValue } from "@/../lib/checks/checks";
import { type DetailedWorkListItem } from "@/../lib/types/lists";
import { asMovie } from "@/common/clubType/movie/data";
import ExternalLink from "@/common/components/ExternalLink.vue";

const { work } = defineProps<{ work: DetailedWorkListItem }>();

const letterboxdUrl = computed(() =>
  hasValue(work.externalId) ? `https://letterboxd.com/tmdb/${work.externalId}/` : undefined,
);

const imdbUrl = computed(() => {
  const imdbId = asMovie(work.externalData)?.imdb_id;
  return hasValue(imdbId) ? `https://www.imdb.com/title/${imdbId}/` : undefined;
});

const rottenTomatoesUrl = computed(() =>
  hasValue(work.title)
    ? `https://www.rottentomatoes.com/search?search=${encodeURIComponent(work.title)}`
    : undefined,
);
</script>
