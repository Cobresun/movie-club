<template>
  <WidgetShell
    v-if="hasElements(modeOptions)"
    title="Filmmakers"
    subtitle="Ranked by how often they turn up in your reviews"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <template #controls>
      <SegmentedToggle v-model="mode" :options="modeOptions" />
    </template>

    <PersonLeaderboard :entries="people[mode]" />
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { hasElements } from "../../../../lib/checks/checks.js";
import { type ModeOption, useAvailableMode } from "../composables/useAvailableMode";
import { computeTopActors, computeTopDirectors, type PersonStats } from "../statsComputers";
import { type MovieData } from "../types";
import PersonLeaderboard from "./PersonLeaderboard.vue";
import SegmentedToggle from "./SegmentedToggle.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { useClubSlug } from "@/service/useClub";
import { useReviewsCast } from "@/service/useReviews";

type Mode = "directors" | "actors";

const MODE_OPTIONS: ModeOption<Mode>[] = [
  { value: "directors", label: "Directors" },
  { value: "actors", label: "Actors" },
];

const { movieData } = defineProps<{
  movieData: MovieData[];
}>();

// Cast lists ride a dedicated bulk endpoint (the reviews payload only carries
// summaries), fetched only while the statistics page is mounted.
const clubSlug = useClubSlug();
const { data: reviewsCast } = useReviewsCast(clubSlug);

const people = computed<Record<Mode, PersonStats[]>>(() => ({
  directors: computeTopDirectors(movieData),
  actors: computeTopActors(movieData, reviewsCast.value),
}));

const modeOptions = computed(() =>
  MODE_OPTIONS.filter(({ value }) => hasElements(people.value[value])),
);

const mode = useAvailableMode(modeOptions, "directors");
</script>
