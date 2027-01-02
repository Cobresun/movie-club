<template>
  <h2 class="sr-only">Winners</h2>
  <ul aria-label="Winners" class="grid-cols-auto mt-6 grid justify-items-center gap-x-4 gap-y-8">
    <li
      v-for="({ award, winner }, index) in winners"
      :key="`${award.title}-${winner.nomineeId}`"
      class="animate-pop-in row-span-2 grid w-40 grid-rows-subgrid gap-y-3"
      :style="{ '--i': index }"
    >
      <!-- Names share a row, so the posters line up under one that wraps. -->
      <h3
        class="flex items-center justify-center gap-1.5 self-end text-sm font-semibold text-yellow-300"
      >
        <mdicon name="trophy" class="shrink-0" :size="16" aria-hidden="true" />
        <span class="min-w-0 wrap-break-word">{{ award.title }}</span>
      </h3>
      <PosterButton
        :title="winner.title"
        :subtitle="winner.subtitle"
        :poster-url="winner.posterUrl"
        highlighted
        :aria-label="`${winner.title}, see the ${award.title} votes`"
        @click="opened = award"
      />
    </li>
  </ul>
  <p v-if="hasElements(undecided)" class="mt-8 text-sm text-gray-400">
    No winner: {{ listFormat.format(undecided) }}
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
import PosterButton from "../components/PosterButton.vue";
import { useMembers } from "@/service/useClub";

// Every phase's page is handed the year; this one has nothing to save to it.
defineOptions({ inheritAttrs: false });

const { clubAward, clubSlug } = defineProps<{ clubAward: ClubAwards; clubSlug: string }>();

const { data: members } = useMembers(clubSlug);

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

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
