<template>
  <h2 class="sr-only">Winners</h2>
  <ul aria-label="Winners" class="grid-cols-auto mt-6 grid justify-items-center gap-x-4 gap-y-8">
    <li
      v-for="{ award, winner } in winners"
      :key="`${award.title}-${winner.movieId}`"
      class="flex w-40 flex-col"
    >
      <h3 class="mb-2 flex items-center justify-center gap-1 text-sm font-semibold text-yellow-300">
        <mdicon name="trophy" :size="16" aria-hidden="true" />{{ award.title }}
      </h3>
      <button
        type="button"
        class="duration-fast ease-standard focus-visible:ring-primary grow rounded-lg transition hover:brightness-110 focus-visible:ring-4 focus-visible:outline-hidden active:scale-[0.97]"
        :aria-label="`${winner.movieTitle}, see the ${award.title} votes`"
        @click="opened = award"
      >
        <WorkPosterCard :title="winner.movieTitle" :poster-url="winner.posterUrl" highlighted />
      </button>
    </li>
  </ul>
  <p v-if="hasElements(undecided)" class="mt-8 text-sm text-gray-400">
    No winner: {{ undecided.join(", ") }}
  </p>
  <v-modal v-if="opened" size="sm" @close="opened = undefined">
    <h2 class="mb-4 text-left text-xl font-bold">{{ opened.title }}</h2>
    <AwardResults
      class="md:max-h-[70vh] md:overflow-y-auto"
      :nominations="opened.nominations"
      :members="members ?? []"
    />
  </v-modal>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";

import { scoreAward } from "../../../../lib/awards";
import { hasElements } from "../../../../lib/checks/checks.js";
import { Award, ClubAwards } from "../../../../lib/types/awards";
import AwardResults from "../components/AwardResults.vue";
import WorkPosterCard from "@/common/components/WorkPosterCard.vue";
import { useMembers } from "@/service/useClub";

// Every phase's page is handed the year; this one has nothing to save to it.
defineOptions({ inheritAttrs: false });

const { clubAward, clubSlug } = defineProps<{ clubAward: ClubAwards; clubSlug: string }>();

const { data: members } = useMembers(clubSlug);

// One card per winner, so a tie shows everyone who shares the award.
const winners = computed(() =>
  clubAward.awards.flatMap((award) =>
    scoreAward(award.nominations)
      .results.filter((result) => result.winner)
      .map((result) => ({ award, winner: result.nomination })),
  ),
);

const undecided = computed(() =>
  clubAward.awards
    .filter((award) => !winners.value.some((entry) => entry.award === award))
    .map((award) => award.title),
);

const opened = ref<Award>();
</script>
