<template>
  <v-modal size="sm" z-index="60" :label="`Score ${target.title}`" @close="emit('close')">
    <!-- One overlay, swappable content: "Not sure?" replaces the dial with the
         assist flow in place rather than opening a second modal/sheet on top. -->
    <template v-if="mode === 'entry'">
      <h2 class="mb-4 text-center text-xl font-bold">{{ target.title }}</h2>
      <ScoreEntryPanel
        :work="target"
        :score="score"
        :review-id="reviewId"
        :draft-score="suggestedScore"
        :save-score="saveScore"
        @submit="emit('close')"
        @saved="emit('saved')"
        @assist="mode = 'assist'"
      />
    </template>
    <template v-else>
      <button
        type="button"
        class="-mt-2 mb-2 -ml-2 flex items-center gap-1 text-sm text-gray-400 transition hover:text-gray-200"
        @click="mode = 'entry'"
      >
        <mdicon name="arrow-left" size="18" />
        <span>Back</span>
      </button>
      <ScoreAssistFlow
        v-if="isDefined(clubType)"
        :target="target"
        :candidates="candidates"
        :club-type="clubType"
        :current-club-id="clubId"
        @suggest="applySuggestion"
      />
    </template>
  </v-modal>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { isDefined } from "../../../../lib/checks/checks.js";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import { useScoreAssistCandidates } from "../composables/useScoreAssistCandidates";
import ScoreAssistFlow from "./ScoreAssistFlow.vue";
import ScoreEntryPanel from "./ScoreEntryPanel.vue";

const {
  target,
  score = undefined,
  reviewId = undefined,
  saveScore = undefined,
} = defineProps<{
  target: DetailedReviewListItem;
  score?: number;
  reviewId?: string;
  saveScore?: (score: number) => void;
}>();

const emit = defineEmits<{
  (e: "close" | "saved"): void;
}>();

const mode = ref<"entry" | "assist">("entry");

// The assist flow doesn't save; it hands its suggestion back so the dial is
// pre-filled and the user decides whether to hit "Save score".
const suggestedScore = ref<number>();
const applySuggestion = (newScore: number) => {
  suggestedScore.value = newScore;
  mode.value = "entry";
};

// Assist inputs are derived here (from the cached reviews query) rather than
// prop-drilled through the drawer, so any surface can host this modal with
// just the target work.
const { clubType, clubId, candidates } = useScoreAssistCandidates(() => target);
</script>
