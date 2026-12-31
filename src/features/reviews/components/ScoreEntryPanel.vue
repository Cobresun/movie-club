<template>
  <div class="flex flex-col items-center gap-3">
    <!-- Arc-gauge slider snapping to SCORE_STEP; its center input still takes
         precise decimals typed by hand. Drag and type share `scoreModel`. -->
    <ScoreDial ref="scoreDial" v-model="scoreModel" @save="save" />

    <!-- Blue-tinted ghost pill (the codebase's "highlighted/tappable" accent):
         reads as a smart-assist CTA that hooks the "what number do I give?"
         hesitation, while staying subordinate to the solid-primary "Save score"
         block below. Copy names the payoff (decide) so the button's purpose is
         obvious. -->
    <button
      v-if="showAssist"
      type="button"
      class="bg-primary/10 text-primary ring-primary/20 duration-fast ease-standard hover:bg-primary/20 flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition ring-inset active:scale-98"
      @click="openAssist"
    >
      <mdicon name="creation" size="16" />
      <span>Not sure? Compare to decide</span>
    </button>

    <div v-if="otherClubScores.length > 0" class="flex max-w-full flex-wrap justify-center gap-2">
      <button
        v-for="other in otherClubScores"
        :key="other.clubId"
        type="button"
        class="bg-lowBackground duration-fast ease-standard flex max-w-full items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium text-gray-200 transition hover:brightness-110 active:scale-98"
        @click="scoreModel = formatScore(other.score)"
      >
        <mdicon name="content-copy" size="16" class="shrink-0" />
        <span class="truncate"
          >Use your {{ formatScore(other.score) }} from {{ other.clubName }}</span
        >
      </button>
    </div>

    <!-- Shaped like the drawer's "Rate this ..." CTA, so the footer button
         keeps one size across the collapsed and expanded states. -->
    <v-btn type="button" :disabled="!canSave" class="w-full rounded-lg! py-2" @click="save">
      Save score
    </v-btn>

    <!-- The confirm step is inline rather than an overlay: the panel already
         sits inside a drawer or a modal, so an overlay would be a third layer. -->
    <template v-if="hasValue(reviewId)">
      <button
        v-if="!confirmingRemove"
        type="button"
        class="duration-fast ease-standard flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-red-400/80 transition hover:bg-red-500/10 hover:text-red-400"
        @click="confirmingRemove = true"
      >
        <mdicon name="delete-outline" size="16" />
        <span>Remove my score</span>
      </button>
      <div v-else class="flex w-full flex-col items-center gap-2">
        <p class="text-sm text-gray-300">Remove your score? You can always rate it again.</p>
        <div class="flex w-full gap-2">
          <button
            type="button"
            class="duration-fast ease-standard flex-1 rounded-lg bg-gray-600 py-2 text-sm font-bold text-white transition hover:brightness-110 active:scale-98"
            @click="confirmingRemove = false"
          >
            Keep it
          </button>
          <button
            type="button"
            class="duration-fast ease-standard flex-1 rounded-lg bg-red-500 py-2 text-sm font-bold text-white transition hover:brightness-110 active:scale-98"
            @click="removeScore"
          >
            Remove
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";

import { hasValue, isDefined, isTrue } from "../../../../lib/checks/checks.js";
import { type ScoreAssistTarget } from "../composables/scoreAssistLogic";
import { scoresFromOtherClubs } from "../otherClubScores";
import { ScoreAssistKey } from "../scoreAssist";
import { clampScore, formatScore, isValidScore, roundScore } from "../scoreScale";
import ScoreDial from "./ScoreDial.vue";
import { useClub, useClubSlug } from "@/service/useClub";
import { useDeleteScore, useSubmitScore } from "@/service/useReviews";
import { useMemberScores } from "@/service/useUser";

const {
  work,
  score = undefined,
  reviewId = undefined,
  draftScore = undefined,
  autofocus,
  autofocusDelay = undefined,
  saveScore = undefined,
} = defineProps<{
  work: ScoreAssistTarget;
  score?: number;
  reviewId?: string;
  // Pre-fills the input with a not-yet-saved value (Score Assist's suggestion)
  // without touching `score`, which stays the persisted value — so saving the
  // draft still counts as a change and actually submits.
  draftScore?: number;
  // When true, focus (and scroll to) the field once mounted, after
  // `autofocusDelay` for a host whose entrance would otherwise be scrolled
  // mid-transition.
  autofocus?: boolean;
  autofocusDelay?: number;
  // Saves in place of scoring `work`, for a work not on the reviews list yet.
  saveScore?: (score: number) => void;
}>();

const emit = defineEmits<{
  // "submit" fires unconditionally to close the panel; "saved" is emitted only
  // when the save actually persists a new/changed score (not when the user
  // re-confirms their existing value). Lets the host animate the
  // freshly-saved score.
  // "assist" fires when the user tapped "Not sure?"; the host swaps the assist
  // flow in where the panel was.
  (e: "submit" | "saved" | "assist"): void;
}>();

const clubSlug = useClubSlug();

// Follows the persisted score until the user types, so a score saved from
// elsewhere shows here too.
const typedScore = ref<string>();
const scoreModel = computed({
  get: () => typedScore.value ?? (draftScore ?? score)?.toString() ?? "",
  set: (value: string) => {
    typedScore.value = value;
  },
});

const scoreDial = useTemplateRef<InstanceType<typeof ScoreDial>>("scoreDial");

const canSave = computed(() => isValidScore(Number.parseFloat(scoreModel.value)));

const scoreAssist = inject(ScoreAssistKey, undefined);
const showAssist = computed(() => isDefined(scoreAssist) && scoreAssist.isEligible(work));

const { data: club } = useClub(clubSlug);
const { data: memberScores } = useMemberScores();
// Offered as a starting point only: the dial is filled and the user still
// saves, so a score that should differ between clubs is one keystroke away.
const otherClubScores = computed(() => {
  const clubId = club.value?.clubId;
  if (!isDefined(clubId)) return [];
  return scoresFromOtherClubs(memberScores.value ?? [], work, clubId).filter(
    (other) => other.score !== score,
  );
});

const submitScore = useSubmitScore(clubSlug);

const save = () => {
  const parsedScore = Number.parseFloat(scoreModel.value);
  if (!isValidScore(parsedScore)) return;
  // Typed input allows arbitrary decimals; persist at most two, matching the
  // precision every score display rounds to (formatScore).
  const clamped = clampScore(roundScore(parsedScore));
  if (clamped !== score) {
    if (isDefined(saveScore)) {
      saveScore(clamped);
    } else {
      submitScore({
        workId: work.id,
        reviewId,
        score: clamped,
      });
    }
    emit("saved");
  }
  emit("submit");
};

const deleteScore = useDeleteScore(clubSlug);

const confirmingRemove = ref(false);

const removeScore = () => {
  if (!hasValue(reviewId)) return;
  deleteScore.mutate({ reviewId, workId: work.id });
  // "submit" and not "saved": the host closes the panel without running the
  // saved-score animation for a score that no longer exists.
  emit("submit");
};

const openAssist = () => {
  emit("assist");
};

let autofocusTimer: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  if (!isTrue(autofocus)) return;
  const focus = () =>
    nextTick()
      .then(() => {
        scoreDial.value?.focusInput();
      })
      .catch(console.error);
  const delay = autofocusDelay ?? 0;
  if (delay > 0) {
    autofocusTimer = setTimeout(() => void focus(), delay);
  } else {
    void focus();
  }
});

onBeforeUnmount(() => {
  if (isDefined(autofocusTimer)) clearTimeout(autofocusTimer);
});
</script>
