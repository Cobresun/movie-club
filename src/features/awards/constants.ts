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

/** A phase's page, kept out of the first load, and a way to fetch it early. */
const lazyView = (preload: () => Promise<{ default: Component }>) => ({
  view: defineAsyncComponent(preload),
  preload,
});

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
  preload: () => Promise<unknown>;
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
    ...lazyView(() => import("./views/CategoriesView.vue")),
    summary: "Choose the awards you're handing out, like Best Picture or Funniest Movie.",
    ready: "Happy with the list? You can still come back and change it later.",
    next: { step: AwardsStep.Nominations, label: "Open nominations" },
  },
  [AwardsStep.Nominations]: {
    label: "Nominations",
    ...lazyView(() => import("./views/NominationsView.vue")),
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
    ...lazyView(() => import("./views/RankingsView.vue")),
    summary:
      "Talk over the nominees, then rank them, favorite first. The highest ranked overall wins.",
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
    ...lazyView(() => import("./views/CeremonyView.vue")),
    summary:
      "Reveal the winners one category at a time. Each one plays on everyone's screen at once.",
  },
  [AwardsStep.Completed]: {
    label: "Winners",
    ...lazyView(() => import("./views/WinnersView.vue")),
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

/** How long a reveal counts up through the nominees before the winner lands. */
export const countdownMs = (nominees: number) => Math.min(nominees * 450, 3000);
