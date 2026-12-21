<template>
  <ol class="flex flex-col gap-2 text-left" aria-label="Results">
    <li
      v-for="(result, index) in scored.results"
      :key="result.nomination.movieId"
      class="relative rounded-xl"
      :class="
        result.winner
          ? 'border border-yellow-300/40 bg-yellow-300/10 p-4'
          : 'bg-lowBackground px-4 py-2'
      "
      :aria-label="
        result.winner ? `${result.nomination.movieTitle}, winner` : result.nomination.movieTitle
      "
    >
      <ConfettiBurst v-if="celebrating && index === 0" />
      <div
        class="flex items-center gap-4"
        :class="{ 'suspense-in': suspense }"
        :style="{ '--i': scored.results.length - 1 - index }"
        @animationend.self="celebrating ||= index === 0 && result.winner"
      >
        <span v-if="!result.winner" class="w-5 text-center font-bold text-gray-300">
          {{ result.place }}
        </span>
        <img
          :src="result.nomination.posterUrl"
          alt=""
          class="aspect-2/3 shrink-0 rounded-md object-cover"
          :class="result.winner ? 'w-20 sm:w-28' : 'w-10'"
        />
        <div class="min-w-0 grow">
          <p
            v-if="result.winner"
            class="flex items-center gap-1 text-xs font-semibold tracking-wide text-yellow-300 uppercase"
          >
            <mdicon name="trophy" :size="14" aria-hidden="true" />
            {{ tied ? "Tied winner" : "Winner" }}
          </p>
          <p :class="result.winner ? 'text-xl font-bold sm:text-2xl' : 'font-semibold'">
            {{ result.nomination.movieTitle }}
          </p>
          <p v-if="result.winner" class="text-sm text-gray-300">{{ support(result.nomination) }}</p>
          <ul v-if="hasElements(voters)" class="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            <li
              v-for="voter in voters"
              :key="voter.id"
              class="flex items-center gap-1 text-sm"
              :aria-label="`${voter.name} ranked it ${rankLabel(result.nomination, voter.id)}`"
            >
              <v-avatar :size="24" :name="voter.name" :src="voter.image" />
              <span aria-hidden="true">{{ rankLabel(result.nomination, voter.id) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { scoreAward } from "../../../../lib/awards";
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type AwardNomination } from "../../../../lib/types/awards";
import { type Member } from "../../../../lib/types/club";
import ConfettiBurst from "@/common/components/ConfettiBurst.vue";

type Nominee = Omit<AwardNomination, "movieData">;

const {
  nominations,
  members,
  suspense = false,
} = defineProps<{
  nominations: Nominee[];
  members: Member[];
  /** Counts up from last place to the winner instead of showing them all at once. */
  suspense?: boolean;
}>();

const scored = computed(() => scoreAward(nominations));
const tied = computed(() => scored.value.results.filter((result) => result.winner).length > 1);

// Everyone who cast a ballot here, including members who have since left.
const voters = computed(() =>
  scored.value.voters.map(
    (id) => members.find((member) => member.id === id) ?? { id, name: "Former member", email: "" },
  ),
);

const rankLabel = (nomination: Nominee, voterId: string) => {
  const rank = nomination.ranking[voterId];
  return isDefined(rank) ? `#${rank}` : "unranked";
};

const support = (nomination: Nominee) => {
  const ballots = voters.value.length;
  if (ballots === 0) return "The only nominee";
  const firsts = voters.value.filter((voter) => nomination.ranking[voter.id] === 1).length;
  const counted = `${ballots} ${ballots === 1 ? "ballot" : "ballots"}`;
  return firsts === 0
    ? `Best total rank across ${counted}`
    : `Ranked first on ${firsts} of ${counted}`;
};

const celebrating = ref(false);
</script>

<style scoped>
@keyframes suspense-in {
  from {
    opacity: 0;
    transform: scale(0.9);
  }
}

.suspense-in {
  animation: suspense-in var(--motion-slow) var(--ease-spring) both;
  animation-delay: calc(var(--i) * 450ms);
}
</style>
