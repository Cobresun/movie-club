<template>
  <div class="flex justify-center p-2">
    <div class="w-full max-w-4xl text-center">
      <page-header :has-back="false" page-name="Awards" />
      <template v-if="!isPending && !hasYears">
        <empty-state
          class="py-8! md:py-12!"
          title="No awards yet"
          description="Hand out your own awards to the movies your club reviewed this year, or any year."
          action-label="Start your first awards"
          @action="creating = true"
        />
        <section class="mx-auto mb-8 max-w-md px-4 text-left">
          <h2 class="mb-4 text-xl font-bold">How awards work</h2>
          <AwardsGuide />
        </section>
      </template>
      <div v-else>
        <div v-if="isPending" class="mb-2 flex h-10 items-center justify-center">
          <SkeletonBlock class="h-9 w-64 rounded-lg" />
        </div>
        <div v-else class="flex items-center justify-center gap-2">
          <label class="sr-only" for="awards-year">Awards year</label>
          <v-select id="awards-year" v-model="selectValue" :items="selectYears" />
          <v-btn variant="text" class="mb-2 min-h-10" @click="creating = true">
            <mdicon name="plus" :size="20" class="mr-1" aria-hidden="true" />New awards
          </v-btn>
          <v-btn
            variant="text"
            class="mb-2 min-h-10"
            aria-label="How awards work"
            @click="explaining = true"
          >
            <mdicon name="help-circle-outline" :size="22" />
          </v-btn>
          <AwardsYearMenu
            v-if="hasValue(routeYear)"
            :key="routeYear"
            class="mb-2"
            :club-slug="clubId"
            :year="routeYear"
          />
        </div>
        <!-- Next to the list of years rather than after it, so a year that is
             already in the address loads at the same time. -->
        <RouterView v-if="hasValue(routeYear)" :key="routeYear" />
        <AwardsSkeleton v-else />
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
import AwardsSkeleton from "../components/AwardsSkeleton.vue";
import AwardsYearMenu from "../components/AwardsYearMenu.vue";
import NewAwardsModal from "../components/NewAwardsModal.vue";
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
