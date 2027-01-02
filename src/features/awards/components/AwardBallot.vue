<template>
  <div>
    <div class="mb-5 flex min-h-8 items-center justify-center gap-3 text-sm text-gray-300">
      <p role="status">{{ status }}</p>
      <v-btn v-if="hasElements(order)" variant="text" @click="draft = []">
        <mdicon name="refresh" :size="16" class="mr-1" aria-hidden="true" />Start over
      </v-btn>
    </div>
    <ul
      :aria-label="`${award.title} nominees`"
      class="grid-cols-auto grid justify-items-center gap-4"
    >
      <li
        v-for="(nomination, index) in award.nominations"
        :key="nomination.nomineeId"
        class="animate-pop-in"
        :style="{ '--i': index }"
      >
        <PosterPick
          :title="nomination.title"
          :subtitle="nomination.subtitle"
          :poster-url="nomination.posterUrl"
          :picked="order.includes(nomination.nomineeId)"
          :label="
            order.includes(nomination.nomineeId)
              ? `${nomination.title}, ranked #${rankOf(nomination.nomineeId)}`
              : `Rank ${nomination.title} #${order.length + 1}`
          "
          @pick="pick(nomination.nomineeId)"
        >
          <span
            v-if="hasElements(nominators(nomination))"
            class="mb-1 flex flex-wrap items-center justify-center gap-1"
          >
            <span class="text-xs text-gray-300">Picked by</span>
            <span class="flex -space-x-1">
              <v-avatar
                v-for="member in nominators(nomination)"
                :key="member.id"
                class="rounded-full ring-2 ring-slate-700"
                :size="22"
                :name="member.name"
                :src="member.image"
              />
            </span>
          </span>
          <template #badge>{{ rankOf(nomination.nomineeId) }}</template>
        </PosterPick>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasRankedAward } from "../../../../lib/awards";
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type Award, type AwardNomination } from "../../../../lib/types/awards";
import { type Member } from "../../../../lib/types/club";
import { NOMINEE_TYPE_DISPLAY } from "../constants";
import PosterPick from "./PosterPick.vue";

/** One category's ballot: tap the nominees best first, and the last tap saves it. */
const { award, members, voterId } = defineProps<{
  award: Award;
  members: Member[];
  voterId: string;
}>();

const emit = defineEmits<{ (e: "vote", nominees: number[]): void }>();

const hasVoted = computed(() => hasRankedAward(award, voterId));

const saved = computed(() =>
  hasVoted.value
    ? [...award.nominations]
        .sort((a, b) => a.ranking[voterId] - b.ranking[voterId])
        .map((nomination) => nomination.nomineeId)
    : [],
);

// Ranks tapped so far, until they cover the slate and become the saved ballot.
const draft = ref<number[]>();
const order = computed(() => draft.value ?? saved.value);
const rankOf = (nomineeId: number) => order.value.indexOf(nomineeId) + 1;

const status = computed(() => {
  const display = NOMINEE_TYPE_DISPLAY[award.nomineeType];
  if (!isDefined(draft.value) && hasVoted.value)
    return `Ballot saved. Tap ${display.indefinite} to re-rank from there.`;
  if (hasVoted.value)
    return `Pick your #${order.value.length + 1}. Your saved ballot counts until you finish.`;
  return hasElements(order.value)
    ? `Now your #${order.value.length + 1}`
    : `Tap the ${display.plural} in order, starting with your favorite`;
});

const pick = (nomineeId: number) => {
  const slate = award.nominations.map((nomination) => nomination.nomineeId);
  const rank = order.value.indexOf(nomineeId);
  if (rank !== -1) {
    // The last place fills itself in, so reopening it means reopening the two.
    draft.value = order.value.slice(0, Math.min(rank, slate.length - 2));
    return;
  }

  const ranked = [...order.value, nomineeId];
  const left = slate.filter((id) => !ranked.includes(id));
  if (left.length > 1) {
    draft.value = ranked;
    return;
  }
  draft.value = undefined;
  emit("vote", [...ranked, ...left]);
};

const nominators = (nomination: AwardNomination) =>
  members.filter((member) => nomination.nominatedBy.includes(member.id));
</script>
