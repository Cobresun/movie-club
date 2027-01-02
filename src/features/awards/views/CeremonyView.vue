<template>
  <CategoryPager
    v-if="hasElements(presented)"
    label="Ceremony"
    class="mt-4"
    :awards="presented"
    :is-done="(award) => clubAward.revealed.includes(award.title)"
    :follow="latest"
    @change="skipCountdown"
    :style="{ '--rise-delay': `${barDelay}ms` }"
  >
    <template #default="{ award }">
      <AwardResults
        v-if="clubAward.revealed.includes(award.title)"
        :key="award.title"
        class="mx-auto mt-4 max-w-xl"
        :nominations="award.nominations"
        :members="members ?? []"
        :suspense="counting === award.title"
        @landed="counting = undefined"
      />
      <div v-else :key="award.title">
        <p class="mb-6 text-sm text-gray-300">
          {{ award.nominations.length === 1 ? "The nominee is…" : "The nominees are…" }}
        </p>
        <ul :aria-label="`${award.title} nominees`" class="flex flex-wrap justify-center gap-3">
          <li
            v-for="(nomination, index) in award.nominations"
            :key="nomination.nomineeId"
            class="animate-pop-in w-24 sm:w-36"
            :style="{ '--i': index }"
          >
            <NomineeArt
              :poster-url="nomination.posterUrl"
              :title="nomination.title"
              :alt="nomination.title"
              class="w-full rounded-lg"
            />
            <template v-if="award.nomineeType !== AwardNomineeType.Movie">
              <p class="mt-1.5 text-sm font-semibold">{{ nomination.title }}</p>
              <p v-if="hasValue(nomination.subtitle)" class="line-clamp-2 text-xs text-gray-400">
                {{ nomination.subtitle }}
              </p>
            </template>
          </li>
        </ul>
        <!-- Floats like the category bar, so a long slate doesn't hide it. It comes
             in after the nominees, as it lands where "Next" was just tapped and
             can't be undone. -->
        <v-btn
          variant="pill"
          filled
          class="animate-rise-in sticky bottom-20 z-10 mt-8 px-4 py-2 text-lg! shadow-lg shadow-black/40 md:bottom-4"
          :style="{ '--rise-delay': '400ms' }"
          @click="reveal(award.title)"
        >
          And the winner is…
        </v-btn>
      </div>
    </template>
    <template #finished>
      <span class="text-gray-300">That's a wrap!</span>
      <v-btn variant="pill" filled class="min-h-10 shrink-0" @click="finish(AwardsStep.Completed)">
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
import { computed, ref, watch } from "vue";

import { presentedAwards } from "../../../../lib/awards";
import { hasElements, hasValue } from "../../../../lib/checks/checks.js";
import { AwardNomineeType, AwardsStep, ClubAwards } from "../../../../lib/types/awards";
import AwardResults from "../components/AwardResults.vue";
import CategoryPager from "../components/CategoryPager.vue";
import NomineeArt from "../components/NomineeArt.vue";
import { countdownMs } from "../constants";
import { useRevealCategory, useUpdateStep } from "@/service/useAwards";
import { useMembers } from "@/service/useClub";

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const { data: members } = useMembers(clubSlug);

const presented = computed(() => presentedAwards(clubAward.awards));

const { mutate: reveal } = useRevealCategory(clubSlug, year);

// Whoever reveals a winner takes the whole club to it. Only a new reveal does:
// one that could not be saved is taken back off the end of the list.
const latest = ref<string>();
// The reveal counting up now. Coming back to a category later doesn't replay it.
const counting = ref<string>();
watch(
  () => clubAward.revealed,
  (now, before) => {
    if (now.length <= before.length) return;
    latest.value = now.at(-1);
    counting.value = latest.value;
  },
);

// A countdown cut short by opening another category has been seen: its winner
// never lands, and coming back would otherwise play it again.
const skipCountdown = (opened: string) => {
  if (opened !== counting.value) counting.value = undefined;
};

// Hold the bar with the next category back until the winner has landed.
const barDelay = computed(() => {
  const award = presented.value.find(({ title }) => title === counting.value);
  return award ? countdownMs(award.nominations.length) : 0;
});

const { mutate: finish } = useUpdateStep(clubSlug, year);
</script>
