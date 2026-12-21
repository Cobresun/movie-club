import { type Component, defineAsyncComponent } from "vue";

import { NOMINATIONS_PER_AWARD } from "../../../lib/awards";
import { AwardsStep } from "../../../lib/types/awards";

export const SUGGESTED_CATEGORIES = [
  "Best Picture",
  "Worst Picture",
  "Funniest Movie",
  "Best Score",
  "Best Performance",
  "Best Villain",
  "Scariest Movie",
  "Biggest Surprise",
  "Most Rewatchable",
  "Best Cinematography",
] as const;

/** What a new year starts with when the club takes the suggestions. */
export const STARTER_CATEGORIES = SUGGESTED_CATEGORIES.slice(0, 6);

const CategoriesView = defineAsyncComponent(() => import("./views/CategoriesView.vue"));
const NominationsView = defineAsyncComponent(() => import("./views/NominationsView.vue"));
const RankingsView = defineAsyncComponent(() => import("./views/RankingsView.vue"));
const CeremonyView = defineAsyncComponent(() => import("./views/CeremonyView.vue"));
const WinnersView = defineAsyncComponent(() => import("./views/WinnersView.vue"));

/** A move to a neighbouring phase: where it goes and its button. */
export interface PhaseTransition {
  step: AwardsStep;
  label: string;
  /** What it means for the club, asked first when it interrupts others, shows their picks or can't be undone. */
  confirm?: string;
}

export interface AwardsPhase {
  label: string;
  /** The page members work on during the phase. */
  view: Component;
  /** What members do, under the progress bar and in "How awards work". */
  summary: string;
  /** Said next to the button that moves on, once nothing holds the club back. */
  ready?: string;
  next?: PhaseTransition;
  /** Reopening the phase before this one. Only phases `canStepBack` allows have one. */
  previous?: PhaseTransition;
}

/**
 * The phases a year moves through, in order. `Completed` is a finished year:
 * the ceremony itself moves there once every winner is out, so no `next` does.
 */
export const AWARDS_PHASES: Record<AwardsStep, AwardsPhase> = {
  [AwardsStep.CategorySelect]: {
    label: "Categories",
    view: CategoriesView,
    summary: "Choose the awards you're handing out, like Best Picture or Funniest Movie.",
    ready: "Happy with the list? You can still come back and change it later.",
    next: { step: AwardsStep.Nominations, label: "Open nominations" },
  },
  [AwardsStep.Nominations]: {
    label: "Nominations",
    view: NominationsView,
    summary: `Pick up to ${NOMINATIONS_PER_AWARD} of the year's movies in each category. Picks stay private until voting.`,
    ready: "Everyone's picks are in. Get the club together to talk them over and vote.",
    next: {
      step: AwardsStep.Ratings,
      label: "Start voting",
      confirm:
        "Everyone sees the nominees and who picked them, so wait until the club is together if you want to talk them over.",
    },
    previous: {
      step: AwardsStep.CategorySelect,
      label: "Back to categories",
      confirm:
        "Nominating pauses while the club changes the categories. Nominations already made are kept, except in a category you remove.",
    },
  },
  [AwardsStep.Ratings]: {
    label: "Voting",
    view: RankingsView,
    summary: "Talk over the nominees, then rank them in each category. The best total rank wins.",
    ready: "Every ballot is in. Time for the ceremony!",
    next: {
      step: AwardsStep.Presentation,
      label: "Start the ceremony",
      confirm:
        "Voting closes so the winners can be revealed. This is the one step that can't be undone.",
    },
    previous: {
      step: AwardsStep.Nominations,
      label: "Reopen nominations",
      confirm:
        "Voting pauses so members can change their picks. Saved ballots are kept, except in a category whose nominees change, which everyone ranks again.",
    },
  },
  [AwardsStep.Presentation]: {
    label: "Ceremony",
    view: CeremonyView,
    summary: "Reveal the winners together, one category at a time.",
  },
  [AwardsStep.Completed]: {
    label: "Winners",
    view: WinnersView,
    summary: "The winners are in. Tap one to see how everyone voted.",
  },
};

/** The phases shown in the progress bar, which a finished year no longer has. */
export const PHASE_STEPS = [
  AwardsStep.CategorySelect,
  AwardsStep.Nominations,
  AwardsStep.Ratings,
  AwardsStep.Presentation,
] as const;
