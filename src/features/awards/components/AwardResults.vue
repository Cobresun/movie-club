<template>
  <div class="relative">
    <!-- Holds the winner's place, and gives nothing away, until it lands. -->
    <span
      v-if="suspense"
      class="suspense-out pointer-events-none absolute inset-x-0 top-0 mx-auto flex h-40 w-fit items-center"
      :style="{ '--delay': `${countdown}ms` }"
      aria-hidden="true"
    >
      <mdicon name="trophy" :size="72" class="drumroll text-yellow-300" />
    </span>
    <ol class="flex flex-col gap-2 text-left" aria-label="Results">
      <li
        v-for="(result, index) in scored.results"
        :key="result.nomination.nomineeId"
        class="relative rounded-xl"
        :class="[
          result.winner
            ? 'border border-yellow-300/40 bg-yellow-300/10 p-4'
            : 'bg-lowBackground px-4 py-2',
          { 'suspense-in': suspense },
        ]"
        :style="{
          '--delay': `${appearsAt(result.place)}ms`,
          '--from': result.place === 1 ? 0.7 : 0.92,
        }"
        @animationend.self="land(index)"
        :aria-label="result.winner ? `${result.nomination.title}, winner` : result.nomination.title"
      >
        <ConfettiBurst v-if="celebrating && index === 0" />
        <div class="flex items-center gap-4">
          <span v-if="!result.winner" class="w-5 text-center font-bold text-gray-300">
            {{ result.place }}
          </span>
          <NomineeArt
            :poster-url="result.nomination.posterUrl"
            :title="result.nomination.title"
            :compact="!result.winner"
            class="shrink-0 rounded-md"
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
              {{ result.nomination.title }}
            </p>
            <p v-if="hasValue(result.nomination.subtitle)" class="text-xs text-gray-400">
              {{ result.nomination.subtitle }}
            </p>
            <p v-if="result.winner" class="text-sm text-gray-300">
              {{ support(result.nomination) }}
            </p>
            <ul v-if="hasElements(voters)" class="mt-2 flex flex-wrap gap-x-2 gap-y-1">
              <li
                v-for="voter in voters"
                :key="voter.id"
                class="flex items-center gap-1 text-sm"
                :aria-label="`${voter.name} ranked it ${rankLabel(result.nomination, voter.id)}`"
              >
                <v-avatar :size="22" :name="voter.name" :src="voter.image" />
                <span aria-hidden="true">{{ rankLabel(result.nomination, voter.id) }}</span>
              </li>
            </ul>
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { scoreAward } from "../../../../lib/awards";
import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { type AwardNomination } from "../../../../lib/types/awards";
import { type Member } from "../../../../lib/types/club";
import { countdownMs } from "../constants";
import NomineeArt from "./NomineeArt.vue";
import ConfettiBurst from "@/common/components/ConfettiBurst.vue";

const {
  nominations,
  members,
  suspense = false,
} = defineProps<{
  nominations: AwardNomination[];
  members: Member[];
  /** Counts up from last place to the winner instead of showing them all at once. */
  suspense?: boolean;
}>();

const emit = defineEmits<{ (e: "landed"): void }>();

const scored = computed(() => scoreAward(nominations));
const tied = computed(() => scored.value.results.filter((result) => result.winner).length > 1);

// Everyone who cast a ballot here, including members who have since left.
const voters = computed(() =>
  scored.value.voters.map(
    (id) => members.find((member) => member.id === id) ?? { id, name: "Former member", email: "" },
  ),
);

const rankLabel = (nomination: AwardNomination, voterId: string) => {
  const rank = nomination.ranking[voterId];
  return isDefined(rank) ? `#${rank}` : "unranked";
};

const support = (nomination: AwardNomination) => {
  const ballots = voters.value.length;
  if (ballots === 0) return "The only nominee";
  const firsts = voters.value.filter((voter) => nomination.ranking[voter.id] === 1).length;
  const counted = `${ballots} ${ballots === 1 ? "ballot" : "ballots"}`;
  return firsts === 0
    ? `Best total rank across ${counted}`
    : `Ranked first on ${firsts} of ${counted}`;
};

const countdown = computed(() => countdownMs(scored.value.results.length));
// By place, so tied winners land together, when the trophy gives way to them.
const appearsAt = (place: number) =>
  countdown.value * (1 - (place - 1) / scored.value.results.length);

const celebrating = ref(false);
const land = (index: number) => {
  if (index !== 0) return;
  celebrating.value = scored.value.results[0].winner;
  emit("landed");
};
</script>

<style scoped>
@keyframes suspense-in {
  from {
    opacity: 0;
    transform: scale(var(--from));
  }
}

.suspense-in {
  animation: suspense-in var(--motion-spring) var(--ease-spring) backwards;
  animation-delay: var(--delay);
}

@keyframes suspense-out {
  to {
    opacity: 0;
    transform: scale(1.6);
  }
}

.suspense-out {
  animation: suspense-out var(--motion-base) var(--ease-standard) forwards;
  animation-delay: var(--delay);
}

@keyframes drumroll {
  0%,
  100% {
    transform: scale(1);
  }
  30% {
    transform: scale(1.18) rotate(-8deg);
  }
  60% {
    transform: scale(1.06) rotate(8deg);
  }
}

.drumroll {
  animation: drumroll var(--motion-spring) var(--ease-standard) infinite;
}
</style>
