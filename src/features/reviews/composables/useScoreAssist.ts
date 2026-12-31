import { computed, shallowRef } from "vue";

import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import {
  answerComparison,
  type ComparisonAnswer,
  MAX_COMPARISONS,
  type ScoredCandidate,
  startSession,
} from "./scoreAssistLogic";

/**
 * Reactive shell around the pure session logic in scoreAssistLogic.ts. Takes
 * plain (non-reactive) arguments on purpose: the assist flow is
 * mounted afresh for each target, so a different work means a fresh session.
 */
export function useScoreAssist(
  target: DetailedReviewListItem,
  candidates: readonly ScoredCandidate[],
) {
  const session = shallowRef(startSession(target, candidates));

  const answer = (choice: ComparisonAnswer) => {
    session.value = answerComparison(session.value, choice);
  };

  const pivot = computed(() => session.value.pivot);
  const suggestedScore = computed(() => session.value.suggestedScore);
  const progressLabel = computed(
    () => `Comparison ${session.value.comparisons + 1} of up to ${MAX_COMPARISONS}`,
  );

  return { pivot, suggestedScore, answer, progressLabel };
}
