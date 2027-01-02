import { type Component, defineAsyncComponent } from "vue";

import { type AwardCategoryInput, NOMINATIONS_PER_AWARD } from "../../../lib/awards";
import { AwardNomineeType, AwardsStep } from "../../../lib/types/awards";

export interface NomineeTypeDisplay {
  label: string;
  singular: string;
  indefinite: string;
  plural: string;
  searchLabel: string;
  listLabel: (year: string) => string;
  emptySearch: string;
  emptyYear: (year: string) => string;
}

export const NOMINEE_TYPE_OPTIONS: readonly AwardNomineeType[] = [
  AwardNomineeType.Movie,
  AwardNomineeType.Actor,
  AwardNomineeType.Director,
];

export const NOMINEE_TYPE_DISPLAY: Record<AwardNomineeType, NomineeTypeDisplay> = {
  [AwardNomineeType.Movie]: {
    label: "Movie",
    singular: "movie",
    indefinite: "a movie",
    plural: "movies",
    searchLabel: "Find a movie",
    listLabel: (year) => `Movies reviewed in ${year}`,
    emptySearch: "No movie matches that.",
    emptyYear: (year) =>
      `The club didn't review any movies in ${year}, so there's nothing to nominate.`,
  },
  [AwardNomineeType.Actor]: {
    label: "Actor",
    singular: "actor",
    indefinite: "an actor",
    plural: "actors",
    searchLabel: "Find an actor, character, or movie",
    listLabel: (year) => `Actors from ${year} movies`,
    emptySearch: "No actor matches that.",
    emptyYear: (year) => `No cast details are available for the club's ${year} movies yet.`,
  },
  [AwardNomineeType.Director]: {
    label: "Director",
    singular: "director",
    indefinite: "a director",
    plural: "directors",
    searchLabel: "Find a director or movie",
    listLabel: (year) => `Directors from ${year} movies`,
    emptySearch: "No director matches that.",
    emptyYear: (year) => `No director details are available for the club's ${year} movies yet.`,
  },
};

export const SUGGESTED_CATEGORIES: readonly AwardCategoryInput[] = [
  { title: "Best Picture", nomineeType: AwardNomineeType.Movie },
  { title: "Worst Picture", nomineeType: AwardNomineeType.Movie },
  { title: "Funniest Movie", nomineeType: AwardNomineeType.Movie },
  { title: "Best Score", nomineeType: AwardNomineeType.Movie },
  { title: "Best Performance", nomineeType: AwardNomineeType.Movie },
  { title: "Best Villain", nomineeType: AwardNomineeType.Movie },
  { title: "Best Actor", nomineeType: AwardNomineeType.Actor },
  { title: "Best Director", nomineeType: AwardNomineeType.Director },
  { title: "Scariest Movie", nomineeType: AwardNomineeType.Movie },
  { title: "Biggest Surprise", nomineeType: AwardNomineeType.Movie },
  { title: "Most Rewatchable", nomineeType: AwardNomineeType.Movie },
  { title: "Best Cinematography", nomineeType: AwardNomineeType.Movie },
];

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
    summary: "Choose the awards you're handing out, like Best Picture or Best Director.",
    ready: "Happy with the list? You can still come back and change it later.",
    next: { step: AwardsStep.Nominations, label: "Open nominations" },
  },
  [AwardsStep.Nominations]: {
    label: "Nominations",
    ...lazyView(() => import("./views/NominationsView.vue")),
    summary: `Pick up to ${NOMINATIONS_PER_AWARD} nominees from the year's movies in each category. Picks stay private until voting.`,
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
