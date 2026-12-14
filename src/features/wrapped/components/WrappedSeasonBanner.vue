<template>
  <section
    v-if="isDefined(newYear)"
    aria-labelledby="wrapped-season-heading"
    class="mb-4 flex items-center gap-3 rounded-lg bg-linear-to-br from-violet-600 via-fuchsia-800 to-slate-900 p-3 text-left md:mx-6"
  >
    <mdicon name="creation" :size="28" class="shrink-0" />
    <div class="min-w-0 grow">
      <h2 id="wrapped-season-heading" class="font-semibold">Your {{ newYear }} Wrapped is here</h2>
      <p class="text-sm text-white/80">Relive the club's year as shareable story cards.</p>
    </div>
    <router-link
      :to="{ name: 'Wrapped', params: { clubSlug, year: newYear } }"
      :aria-label="`Open ${newYear} Wrapped`"
      class="duration-fast ease-standard shrink-0 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold transition-colors hover:bg-white/25"
    >
      Open
    </router-link>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { isDefined } from "../../../../lib/checks/checks.js";
import { useStatisticsData } from "../../statistics/composables/useStatisticsData";
import { newWrappedYear } from "../wrapped";

const { clubSlug } = defineProps<{ clubSlug: string }>();

const { workData } = useStatisticsData();

const newYear = computed(() => newWrappedYear(workData.value));
</script>
