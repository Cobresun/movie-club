<template>
  <CategoryPager
    v-if="hasElements(presented)"
    label="Ceremony"
    class="mt-4"
    :awards="presented"
    :is-done="(award) => revealed.includes(award.title)"
  >
    <template #default="{ award }">
      <AwardResults
        v-if="revealed.includes(award.title)"
        :key="award.title"
        class="mx-auto mt-4 max-w-xl"
        :nominations="award.nominations"
        :members="members ?? []"
        suspense
      />
      <template v-else>
        <p class="mb-6 text-sm text-gray-300">
          {{ award.nominations.length === 1 ? "The nominee is…" : "The nominees are…" }}
        </p>
        <ul :aria-label="`${award.title} nominees`" class="flex flex-wrap justify-center gap-3">
          <li v-for="nomination in award.nominations" :key="nomination.movieId">
            <img
              :src="nomination.posterUrl"
              :alt="nomination.movieTitle"
              class="aspect-2/3 w-24 rounded-lg object-cover sm:w-36"
            />
          </li>
        </ul>
        <v-btn class="mt-8 px-4 py-2 text-lg" @click="revealed.push(award.title)">
          And the winner is…
        </v-btn>
      </template>
    </template>
    <template #finished>
      <span class="text-gray-300">That's a wrap!</span>
      <v-btn class="min-h-10 rounded-full px-2" @click="finish(AwardsStep.Completed)">
        See all the winners
      </v-btn>
    </template>
  </CategoryPager>
  <div v-else class="mt-6 flex flex-col items-center gap-4">
    <p class="text-gray-300">Nobody was nominated, so there are no winners to reveal.</p>
    <v-btn @click="finish(AwardsStep.Completed)">Finish the ceremony</v-btn>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";

import { hasElements } from "../../../../lib/checks/checks.js";
import { AwardsStep, ClubAwards } from "../../../../lib/types/awards";
import AwardResults from "../components/AwardResults.vue";
import CategoryPager from "../components/CategoryPager.vue";
import { useUpdateStep } from "@/service/useAwards";
import { useMembers } from "@/service/useClub";

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const { data: members } = useMembers(clubSlug);

const presented = computed(() =>
  clubAward.awards.filter((award) => hasElements(award.nominations)),
);

const revealed = ref<string[]>([]);

const { mutate: finish } = useUpdateStep(clubSlug, year);
</script>
