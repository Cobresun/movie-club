import { z } from "zod";

import { isDefined } from "./checks/checks.js";
import {
  type AwardsData,
  AwardsStep,
  type BaseAward,
  type BaseAwardNomination,
} from "./types/awards";

export const NOMINATIONS_PER_AWARD = 2;
export const AWARD_TITLE_MAX_LENGTH = 60;
const AWARDS_YEAR_MIN = 1900;
const AWARDS_YEAR_MAX = 2100;

export const isSameCategoryTitle = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export const awardTitleSchema = z
  .string()
  .trim()
  .min(1, "Give the category a name")
  .max(AWARD_TITLE_MAX_LENGTH, `Keep it under ${AWARD_TITLE_MAX_LENGTH} characters`);

const awardsYearSchema = z
  .number()
  .int("Enter a whole year")
  .min(AWARDS_YEAR_MIN, `Pick a year from ${AWARDS_YEAR_MIN}`)
  .max(AWARDS_YEAR_MAX, `Pick a year up to ${AWARDS_YEAR_MAX}`);

export const createAwardsYearSchema = z.object({
  year: awardsYearSchema,
  categories: z
    .array(awardTitleSchema)
    .refine(
      (titles) =>
        titles.every((title, i) => titles.findIndex((t) => isSameCategoryTitle(t, title)) === i),
      "Category names must be unique",
    ),
});

/** A category with a single nominee has nothing to rank: it wins by default. */
export const needsRanking = (award: BaseAward) => award.nominations.length > 1;

export const hasRankedAward = (award: BaseAward, voterId: string) =>
  award.nominations.every((nomination) => isDefined(nomination.ranking[voterId]));

const hasFinishedVoting = (awards: BaseAward[], voterId: string) =>
  awards.filter(needsRanking).every((award) => hasRankedAward(award, voterId));

/**
 * A member has finished nominating once they have a nominee in every category.
 * Backing a movie someone else already nominated counts, so a member is never
 * stuck on a category they have no fresh pick for.
 */
const hasFinishedNominating = (awards: BaseAward[], userId: string) =>
  awards.every((award) =>
    award.nominations.some((nomination) => nomination.nominatedBy.includes(userId)),
  );

/**
 * The members who still have their part of the current phase to do. Only
 * nominations and voting ask something of every member; the other phases are
 * run by the club as a whole.
 */
export function membersYetToFinish(data: AwardsData, memberIds: string[]): string[] {
  switch (data.step) {
    case AwardsStep.Nominations:
      return memberIds.filter((id) => !hasFinishedNominating(data.awards, id));
    case AwardsStep.Ratings:
      return memberIds.filter((id) => !hasFinishedVoting(data.awards, id));
    case AwardsStep.CategorySelect:
    case AwardsStep.Presentation:
    case AwardsStep.Completed:
    default:
      return [];
  }
}

/** What members are doing during the phases that ask something of each of them. */
export const PHASE_WORK: Partial<Record<AwardsStep, string>> = {
  [AwardsStep.Nominations]: "nominating",
  [AwardsStep.Ratings]: "voting",
};

/**
 * `after` as a category's slate once a nomination changes. A ballot ranks the
 * category's whole slate, so when it gains or loses a nominee every ballot for
 * it is cleared and the category is voted on again. Backing a movie that is
 * already nominated keeps the slate, and the ballots with it.
 */
export function rebalanceSlate<T extends BaseAwardNomination>(
  before: BaseAwardNomination[],
  after: T[],
): T[] {
  const sameSlate =
    after.length === before.length &&
    after.every((n) => before.some((old) => old.movieId === n.movieId));
  return sameSlate ? after : after.map((n) => ({ ...n, ranking: {} }));
}

/** Whether anyone has saved a ballot that ranks this category. */
export const hasBallots = (award: Pick<BaseAward, "nominations">) =>
  award.nominations.some((n) => Object.keys(n.ranking).length > 0);

/** The step `offset` places from `step`, or `undefined` past either end. */
export const stepFrom = (step: AwardsStep, offset: number) =>
  z.enum(AwardsStep).safeParse(step + offset).data;

/**
 * Whether the club can step back out of `step` to the one before it. Every step
 * before the ceremony can be reopened without losing anyone's work. The
 * ceremony reveals the winners, so it can't.
 */
export const canStepBack = (step: AwardsStep) =>
  step === AwardsStep.Nominations || step === AwardsStep.Ratings;

/**
 * Why the year cannot move to `target`, or `undefined` when it can. The year
 * moves one phase at a time, and the club moves forward together: nobody can
 * close a phase while a member still has their part of it to do.
 */
export function stepChangeError(
  data: AwardsData,
  target: AwardsStep,
  memberIds: string[],
): string | undefined {
  if (target === stepFrom(data.step, -1)) {
    return canStepBack(data.step) ? undefined : "The ceremony can't be undone";
  }
  if (target !== stepFrom(data.step, 1)) {
    return "Awards move one step at a time";
  }
  if (data.step === AwardsStep.CategorySelect && data.awards.length === 0) {
    return "Add at least one category before opening nominations";
  }
  const waiting = membersYetToFinish(data, memberIds).length;
  if (waiting > 0) {
    return `Everyone has to finish ${PHASE_WORK[data.step] ?? "this step"} first (${waiting} still to go)`;
  }
  return undefined;
}

interface ScoredNomination<T extends BaseAwardNomination> {
  nomination: T;
  /** Sum of every voter's rank for this nominee; lower is better. */
  score: number;
  winner: boolean;
}

/**
 * Ranks a category's nominees by total rank across everyone who voted in it.
 *
 * A nominee a voter left unranked counts as their last place, so it cannot win
 * on an empty column. Ties share the win.
 */
export function scoreAward<T extends BaseAwardNomination>(
  nominations: T[],
): { voters: string[]; results: ScoredNomination<T>[] } {
  const voters = [...new Set(nominations.flatMap((nomination) => Object.keys(nomination.ranking)))];
  const lastPlace = nominations.length;

  const scored = nominations
    .map((nomination) => ({
      nomination,
      score: voters.reduce((sum, voter) => sum + (nomination.ranking[voter] ?? lastPlace), 0),
    }))
    .sort((a, b) => a.score - b.score);

  const best = scored[0]?.score;
  const decided = voters.length > 0 || nominations.length === 1;

  return {
    voters,
    results: scored.map((entry) => ({ ...entry, winner: decided && entry.score === best })),
  };
}
