<template>
  <p v-if="!user">Log in to vote.</p>
  <p v-else-if="!hasElements(contested)" class="text-gray-300">
    No category has more than one nominee, so there's nothing to vote on.
  </p>
  <template v-else>
    <CategoryPager
      label="Your ballot"
      :awards="contested"
      :is-done="(award) => hasRankedAward(award, voterId)"
    >
      <template #default="{ award }">
        <AwardBallot
          :key="award.title"
          :award="award"
          :members="members ?? []"
          :voter-id="voterId"
          @vote="(nominees) => submitRanking({ awardTitle: award.title, nominees })"
        />
      </template>
      <template #finished>
        <AllDone @show-progress="emit('showProgress')" />
      </template>
    </CategoryPager>
    <p v-if="hasElements(uncontested)" class="mt-8 text-sm text-gray-400">
      Not on the ballot, with fewer than two nominees: {{ listFormat.format(uncontested) }}
    </p>
  </template>
</template>
<script setup lang="ts">
import { computed } from "vue";

import { hasRankedAward, needsRanking } from "../../../../lib/awards";
import { hasElements } from "../../../../lib/checks/checks.js";
import { ClubAwards } from "../../../../lib/types/awards";
import AllDone from "../components/AllDone.vue";
import AwardBallot from "../components/AwardBallot.vue";
import CategoryPager from "../components/CategoryPager.vue";
import { useSubmitRanking } from "@/service/useAwards";
import { useMembers } from "@/service/useClub";
import { useUser } from "@/service/useUser";

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

const emit = defineEmits<{ (e: "showProgress"): void }>();

const { data: members } = useMembers(clubSlug);
const user = useUser();
const voterId = computed(() => user.value?.id ?? "");

const contested = computed(() => clubAward.awards.filter(needsRanking));
const uncontested = computed(() =>
  clubAward.awards.filter((award) => !needsRanking(award)).map((award) => award.title),
);

const { mutate: submitRanking } = useSubmitRanking(clubSlug, year);
</script>
