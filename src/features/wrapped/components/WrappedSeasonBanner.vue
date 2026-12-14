<template>
  <section
    v-if="released"
    aria-labelledby="wrapped-season-heading"
    class="mb-4 flex items-center gap-3 rounded-lg bg-linear-to-br from-violet-600 via-fuchsia-800 to-slate-900 p-3 text-left md:mx-6"
  >
    <mdicon name="creation" :size="28" class="shrink-0" />
    <div class="min-w-0 grow">
      <h2 id="wrapped-season-heading" class="font-semibold">Your {{ lastYear }} Wrapped is here</h2>
      <p class="text-sm text-white/80">Relive the club's year as shareable story cards.</p>
    </div>
    <router-link
      :to="{ name: 'Wrapped', params: { clubSlug, year: lastYear } }"
      :aria-label="`Open ${lastYear} Wrapped`"
      class="duration-fast ease-standard shrink-0 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold transition-colors hover:bg-white/25"
    >
      Open
    </router-link>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { useStatisticsData } from "../../statistics/composables/useStatisticsData";
import { wrappedYears } from "../wrapped";

const { clubSlug } = defineProps<{ clubSlug: string }>();

const { workData } = useStatisticsData();

const lastYear = new Date().getUTCFullYear() - 1;
// Only a club that scored something last year has a Wrapped to open.
const released = computed(() => wrappedYears(workData.value).includes(lastYear));
</script>
