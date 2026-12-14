<template>
  <section
    aria-labelledby="wrapped-entry-heading"
    class="mx-auto mt-4 flex w-11/12 flex-col gap-3 rounded-xl p-4 text-left sm:flex-row sm:items-center sm:justify-between"
    :class="
      isDefined(newYear)
        ? 'bg-linear-to-br from-violet-600 via-fuchsia-800 to-slate-900'
        : 'bg-lowBackground'
    "
  >
    <div class="flex items-center gap-3">
      <mdicon name="creation" :size="isDefined(newYear) ? 28 : 22" class="shrink-0" />
      <div>
        <h2
          id="wrapped-entry-heading"
          class="font-bold"
          :class="isDefined(newYear) ? 'text-lg' : 'text-base'"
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

import { isDefined } from "../../../../lib/checks/checks.js";

const { newYear } = defineProps<{
  clubSlug: string;
  years: number[];
  /** The Wrapped that just came out, in Wrapped season: lead with it. */
  newYear: number | undefined;
}>();

const description = computed(() =>
  isDefined(newYear)
    ? `Your ${newYear} Wrapped is out: relive the club's year as shareable story cards.`
    : "Each year's highlights as shareable story cards.",
);
</script>
