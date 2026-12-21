<template>
  <div>
    <div class="mb-5 flex min-h-8 items-center justify-center gap-3 text-sm text-gray-300">
      <p role="status">{{ status }}</p>
      <button
        v-if="hasElements(order)"
        type="button"
        class="text-highlight flex items-center gap-1 font-semibold hover:underline"
        @click="draft = []"
      >
        <mdicon name="refresh" :size="16" aria-hidden="true" />Start over
      </button>
    </div>
    <ul
      :aria-label="`${award.title} nominees`"
      class="grid-cols-auto grid justify-items-center gap-4"
    >
      <li v-for="nomination in award.nominations" :key="nomination.movieId">
        <PosterPick
          :title="nomination.movieTitle"
          :poster-url="nomination.posterUrl"
          :picked="order.includes(nomination.movieId)"
          :label="
            order.includes(nomination.movieId)
              ? `${nomination.movieTitle}, ranked #${rankOf(nomination.movieId)}`
              : `Rank ${nomination.movieTitle} #${order.length + 1}`
          "
          @pick="pick(nomination.movieId)"
        >
          <span class="mb-1 flex justify-center gap-1">
            <v-avatar
              v-for="member in nominators(nomination)"
              :key="member.id"
              :size="28"
              :name="member.name"
              :src="member.image"
            />
          </span>
          <template #badge>{{ rankOf(nomination.movieId) }}</template>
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
import PosterPick from "./PosterPick.vue";

/** One category's ballot: tap the nominees best first, and the last tap saves it. */
const { award, members, voterId } = defineProps<{
  award: Award;
  members: Member[];
  voterId: string;
}>();

const emit = defineEmits<{ (e: "vote", movies: number[]): void }>();

const hasVoted = computed(() => hasRankedAward(award, voterId));

const saved = computed(() =>
  hasVoted.value
    ? [...award.nominations]
        .sort((a, b) => a.ranking[voterId] - b.ranking[voterId])
        .map((nomination) => nomination.movieId)
    : [],
);

// Ranks tapped so far, until they cover the slate and become the saved ballot.
const draft = ref<number[]>();
const order = computed(() => draft.value ?? saved.value);
const rankOf = (movieId: number) => order.value.indexOf(movieId) + 1;

const status = computed(() => {
  if (!isDefined(draft.value) && hasVoted.value)
    return "Ballot saved. Tap a movie to re-rank from there.";
  if (hasVoted.value)
    return `Pick your #${order.value.length + 1}. Your saved ballot counts until you finish.`;
  return hasElements(order.value)
    ? `Now your #${order.value.length + 1}`
    : "Tap the movies in order, starting with your favorite";
});

const pick = (movieId: number) => {
  const slate = award.nominations.map((nomination) => nomination.movieId);
  const rank = order.value.indexOf(movieId);
  if (rank !== -1) {
    // The last place fills itself in, so reopening it means reopening the two.
    draft.value = order.value.slice(0, Math.min(rank, slate.length - 2));
    return;
  }

  const ranked = [...order.value, movieId];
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
