import { type InjectionKey } from "vue";

import { type ScoreAssistTarget } from "./composables/scoreAssistLogic";

/**
 * Score Assist: the "not sure what to score this?" comparison flow. Provided
 * by ReviewView so score entry can gate its trigger without prop-drilling.
 */
interface ScoreAssist {
  /**
   * True when the current user has scored enough works besides this one. Takes
   * the work rather than its id: one nobody has scored yet may be only a
   * preview, not on the reviews list for an id to find it by.
   */
  isEligible: (work: ScoreAssistTarget) => boolean;
}

export const ScoreAssistKey: InjectionKey<ScoreAssist> = Symbol("scoreAssist");
