<template>
  <div class="flex justify-center p-2">
    <div class="w-full max-w-4xl text-center">
      <page-header :has-back="false" page-name="Awards" />
      <div
        v-if="isPending"
        class="flex flex-col items-center"
        role="status"
        aria-label="Loading awards"
      >
        <SkeletonBlock class="h-10 w-full max-w-lg rounded-xl" />
        <RowListSkeleton class="mt-4 w-11/12 max-w-lg" :count="5" />
      </div>
      <empty-state
        v-else-if="!hasYears"
        title="No awards yet"
        description="Run your own awards season for the movies your club reviewed in a year."
        action-label="Start your first awards"
        action-icon="trophy-outline"
        @action="creating = true"
      >
        <AwardsGuide class="mb-8 w-full max-w-md" />
      </empty-state>
      <div v-else>
        <div class="flex items-center justify-center gap-2">
          <label class="sr-only" for="awards-year">Awards year</label>
          <v-select id="awards-year" v-model="selectValue" :items="selectYears" />
          <button
            type="button"
            class="text-highlight mb-2 flex min-h-10 items-center gap-1 rounded-md px-2 text-sm font-semibold hover:bg-white/10"
            @click="creating = true"
          >
            <mdicon name="plus" :size="20" aria-hidden="true" />New awards
          </button>
          <button
            type="button"
            class="mb-2 flex h-10 w-10 items-center justify-center rounded-md text-gray-300 hover:bg-white/10"
            aria-label="How awards work"
            @click="explaining = true"
          >
            <mdicon name="help-circle-outline" :size="22" />
          </button>
        </div>
        <RouterView :key="routeYear" />
      </div>
      <v-modal v-if="explaining" size="sm" @close="explaining = false">
        <h2 class="mb-4 text-left text-xl font-bold">How awards work</h2>
        <AwardsGuide />
      </v-modal>
      <NewAwardsModal
        v-if="creating"
        :club-slug="clubId"
        :existing-years="years ?? []"
        @close="creating = false"
        @created="openYear"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import { hasElements, hasValue } from "../../../../lib/checks/checks.js";
import AwardsGuide from "../components/AwardsGuide.vue";
import NewAwardsModal from "../components/NewAwardsModal.vue";
import RowListSkeleton from "@/common/components/RowListSkeleton.vue";
import SkeletonBlock from "@/common/components/SkeletonBlock.vue";
import { useAwardYears } from "@/service/useAwards";
import { useClubSlug } from "@/service/useClub";

const clubId = useClubSlug();
const { data: years, isPending } = useAwardYears(clubId);

const hasYears = computed(() => hasElements(years.value));
const selectYears = computed(() => (years.value ? years.value.map((year) => year.toString()) : []));

const route = useRoute();
const router = useRouter();

const routeYear = computed(() =>
  !Array.isArray(route.params.year) && hasValue(route.params.year) ? route.params.year : "",
);

// `/club/:clubSlug/awards` has no page of its own — it is the section the nav
// bar links to, so it has to land on something. Send it to the most recent year
// (the API returns them newest first) rather than leaving the year select empty
// with nothing under it. Replace, so back goes to the previous section instead
// of bouncing through this redirect again.
watch(
  [years, routeYear],
  ([awardYears, year]) => {
    if (hasValue(year) || !hasElements(awardYears)) return;
    router
      .replace({ name: "AwardsYear", params: { clubSlug: clubId, year: awardYears[0].toString() } })
      .catch(console.error);
  },
  { immediate: true },
);

const selectValue = computed({
  get() {
    return routeYear.value;
  },
  set(value: string) {
    router.push({ name: "AwardsYear", params: { year: value } }).catch(console.error);
  },
});

const explaining = ref(false);
const creating = ref(false);
const openYear = (year: number) => {
  creating.value = false;
  router
    .push({ name: "AwardsYear", params: { clubSlug: clubId, year: year.toString() } })
    .catch(console.error);
};
</script>
