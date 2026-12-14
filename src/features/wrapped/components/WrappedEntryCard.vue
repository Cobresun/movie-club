<template>
  <section
    aria-labelledby="wrapped-entry-heading"
    class="mx-auto mt-4 flex w-11/12 flex-col gap-3 rounded-xl p-4 text-left sm:flex-row sm:items-center sm:justify-between"
    :class="
      featured ? 'bg-linear-to-br from-violet-600 via-fuchsia-800 to-slate-900' : 'bg-lowBackground'
    "
  >
    <div class="flex items-center gap-3">
      <mdicon name="creation" :size="featured ? 28 : 22" class="shrink-0" />
      <div>
        <h2
          id="wrapped-entry-heading"
          class="font-bold"
          :class="featured ? 'text-lg' : 'text-base'"
        >
          Club Wrapped
        </h2>
        <p class="text-sm text-white/80">{{ description }}</p>
      </div>
    </div>
    <ul class="flex flex-wrap gap-2">
      <li v-for="year in years" :key="year">
        <router-link
          :to="{ name: 'Wrapped', params: { clubSlug, year } }"
          :aria-label="`${year} Wrapped`"
          class="duration-fast ease-standard block rounded-full bg-white/15 px-3 py-1 text-sm font-semibold transition-colors hover:bg-white/25"
        >
          {{ year }}
        </router-link>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";

const { years, featured = false } = defineProps<{
  clubSlug: string;
  years: number[];
  /** Wrapped season: lead the page and announce the newest year. */
  featured?: boolean;
}>();

const description = computed(() =>
  featured && years.length > 0
    ? `Your ${years[0]} Wrapped is out: relive the club's year as shareable story cards.`
    : "Each year's highlights as shareable story cards.",
);
</script>
