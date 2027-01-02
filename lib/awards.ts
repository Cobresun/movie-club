import { z } from "zod";

import { hasElements, isDefined } from "./checks/checks.js";
import {
  type AwardNomination,
  AwardNomineeType,
  AwardsStep,
  type BaseAward,
  type BaseAwardNomination,
} from "./types/awards";

export const NOMINATIONS_PER_AWARD = 2;
export const AWARD_TITLE_MAX_LENGTH = 60;
export const AWARDS_YEAR_MIN = 1900;
export const AWARDS_YEAR_MAX = 2100;

export type NomineeRecord = BaseAwardNomination | AwardNomination;

export const nomineeIdOf = (nomination: NomineeRecord): number => {
  if ("nomineeId" in nomination) return nomination.nomineeId;
  if ("personId" in nomination) return nomination.personId;
  return nomination.movieId;
};

export const makeBaseNomination = (
  nomineeType: AwardNomineeType,
  nomineeId: number,
): BaseAwardNomination =>
  nomineeType === AwardNomineeType.Movie
    ? { movieId: nomineeId, nominatedBy: [], ranking: {} }
    : { personId: nomineeId, nominatedBy: [], ranking: {} };

const NOMINEE_NOUNS: Record<AwardNomineeType, { singular: string; plural: string }> = {
  [AwardNomineeType.Movie]: { singular: "movie", plural: "movies" },
  [AwardNomineeType.Actor]: { singular: "actor", plural: "actors" },
  [AwardNomineeType.Director]: { singular: "director", plural: "directors" },
};

/** Formats a person's year movie titles into a compact card subtitle. */
export function formatMovieCredits(movieTitles: string[]): string | undefined {
  const unique = [...new Set(movieTitles)];
  if (!hasElements(unique)) return undefined;
  if (unique.length <= 2) return unique.join(", ");
  return `${unique.slice(0, 2).join(", ")} +${unique.length - 2} more`;
}

export const isSameCategoryTitle = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export const awardTitleSchema = z
  .string()
  .trim()
  .min(1, "Give the category a name")
  .max(AWARD_TITLE_MAX_LENGTH, `Keep it under ${AWARD_TITLE_MAX_LENGTH} characters`);

export const awardNomineeTypeSchema = z.enum(AwardNomineeType);

export const awardCategoryInputSchema = z.union([
  awardTitleSchema.transform((title) => ({ title, nomineeType: AwardNomineeType.Movie })),
  z.object({
    title: awardTitleSchema,
    nomineeType: awardNomineeTypeSchema.default(AwardNomineeType.Movie),
  }),
]);

export type AwardCategoryInput = z.output<typeof awardCategoryInputSchema>;

export const awardsYearSchema = z
  .number()
  .int("Enter a whole year")
  .min(AWARDS_YEAR_MIN, `Pick a year from ${AWARDS_YEAR_MIN}`)
  .max(AWARDS_YEAR_MAX, `Pick a year up to ${AWARDS_YEAR_MAX}`);

export const createAwardsYearSchema = z.object({
  year: awardsYearSchema,
  categories: z
    .array(awardCategoryInputSchema)
    .refine(
      (categories) =>
        categories.every(
          (category, i) =>
            categories.findIndex((other) => isSameCategoryTitle(other.title, category.title)) === i,
        ),
      "Category names must be unique",
    ),
});

/** A category with a single nominee has nothing to rank: it wins by default. */
export const needsRanking = (
  award: Pick<BaseAward, "nominations"> | { nominations: NomineeRecord[] },
) => award.nominations.length > 1;

export const hasRankedAward = (award: { nominations: NomineeRecord[] }, voterId: string) =>
  award.nominations.every((nomination) => isDefined(nomination.ranking[voterId]));

export const hasFinishedVoting = (awards: { nominations: NomineeRecord[] }[], voterId: string) =>
  awards.filter(needsRanking).every((award) => hasRankedAward(award, voterId));

/**
 * A member has finished nominating once they have a nominee in every category.
 * Backing a nominee someone else already picked counts, so a member is never
 * stuck on a category they have no fresh pick for.
 */
export const hasFinishedNominating = (awards: { nominations: NomineeRecord[] }[], userId: string) =>
  awards.every((award) =>
    award.nominations.some((nomination) => nomination.nominatedBy.includes(userId)),
  );

/**
 * The members who still have their part of the current phase to do. Only
 * nominations and voting ask something of every member; the other phases are
 * run by the club as a whole.
 */
export function membersYetToFinish<T extends NomineeRecord>(
  data: AwardsState<T>,
  memberIds: string[],
): string[] {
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

/** Whether anyone has saved a ballot that ranks this category. */
export const hasBallots = (award: { nominations: NomineeRecord[] }) =>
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

/** The categories the ceremony has a winner to reveal for. */
export const presentedAwards = <T extends { nominations: NomineeRecord[] }>(awards: T[]) =>
  awards.filter((award) => hasElements(award.nominations));

/**
 * Why the year cannot move to `target`, or `undefined` when it can. The year
 * moves one phase at a time, and the club moves forward together: nobody can
 * close a phase while a member still has their part of it to do, or end the
 * ceremony before every winner is out. Moving to the step it is already on is
 * fine: two members tapped the same button.
 */
export function stepChangeError<T extends NomineeRecord>(
  data: AwardsState<T>,
  target: AwardsStep,
  memberIds: string[],
): string | undefined {
  if (target === data.step) return undefined;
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
  if (
    data.step === AwardsStep.Presentation &&
    presentedAwards(data.awards).some((award) => !data.revealed.includes(award.title))
  ) {
    return "Reveal every winner before ending the ceremony";
  }
  return undefined;
}

/**
 * A year as the changes below see it. Nominees carry whatever the caller keeps
 * on them: the stored document's bare ids, or the client's hydrated details.
 */
export interface AwardsState<T extends NomineeRecord = BaseAwardNomination> {
  step: AwardsStep;
  awards: { title: string; nomineeType: AwardNomineeType; nominations: T[] }[];
  revealed: string[];
}

/** A change the current state of the year does not allow, with the reason. */
export interface AwardsRejection {
  rejected: string;
}

export const reject = (message: string): AwardsRejection => ({ rejected: message });

type AwardsChange<T extends NomineeRecord> = AwardsState<T> | AwardsRejection;

const categoriesLocked = "Go back to the categories step to change them";

export function addCategory<T extends NomineeRecord>(
  data: AwardsState<T>,
  title: string,
  nomineeType: AwardNomineeType = AwardNomineeType.Movie,
): AwardsChange<T> {
  if (data.step !== AwardsStep.CategorySelect) return reject(categoriesLocked);
  if (data.awards.some((award) => isSameCategoryTitle(award.title, title))) {
    return reject(`"${title}" is already a category`);
  }
  return { ...data, awards: [...data.awards, { title, nomineeType, nominations: [] }] };
}

export function reorderCategories<T extends NomineeRecord>(
  data: AwardsState<T>,
  titles: string[],
): AwardsChange<T> {
  if (data.step !== AwardsStep.CategorySelect) return reject(categoriesLocked);
  const awards = titles
    .map((title) => data.awards.find((award) => award.title === title))
    .filter(isDefined);
  if (titles.length !== data.awards.length || new Set(awards).size !== data.awards.length) {
    return reject("Send every category exactly once to reorder them");
  }
  return { ...data, awards };
}

/** Renames a category in place (and optionally updates its type while empty), keeping its nominees and ballots. */
export function renameCategory<T extends NomineeRecord>(
  data: AwardsState<T>,
  {
    awardTitle,
    title,
    nomineeType,
  }: { awardTitle: string; title: string; nomineeType?: AwardNomineeType },
): AwardsChange<T> {
  if (data.step !== AwardsStep.CategorySelect) return reject(categoriesLocked);
  const target = data.awards.find((award) => award.title === awardTitle);
  if (!target) return reject(`"${awardTitle}" is not a category`);
  if (data.awards.some((award) => award !== target && isSameCategoryTitle(award.title, title))) {
    return reject(`"${title}" is already a category`);
  }
  if (
    isDefined(nomineeType) &&
    nomineeType !== target.nomineeType &&
    hasElements(target.nominations)
  ) {
    return reject("You can't change the type once nominations exist");
  }
  return {
    ...data,
    awards: data.awards.map((award) =>
      award === target ? { ...award, title, nomineeType: nomineeType ?? award.nomineeType } : award,
    ),
  };
}

export function removeCategory<T extends NomineeRecord>(
  data: AwardsState<T>,
  title: string,
): AwardsChange<T> {
  if (data.step !== AwardsStep.CategorySelect) return reject(categoriesLocked);
  return { ...data, awards: data.awards.filter((award) => award.title !== title) };
}

/** Applies `change` to one category's nominees. */
function changeNominees<T extends NomineeRecord>(
  data: AwardsState<T>,
  awardTitle: string,
  change: (nominations: T[], nomineeType: AwardNomineeType) => T[] | AwardsRejection,
): AwardsChange<T> {
  const target = data.awards.find((award) => award.title === awardTitle);
  if (!target) return reject(`"${awardTitle}" is not a category`);

  const nominations = change(target.nominations, target.nomineeType);
  if ("rejected" in nominations) return nominations;
  return {
    ...data,
    awards: data.awards.map((award) => (award === target ? { ...award, nominations } : award)),
  };
}

/**
 * A ballot ranks a category's whole slate, so once the slate gains or loses a
 * nominee every ballot for it is cleared and the category is voted on again.
 * There are ballots while nominating only if the club reopened nominations.
 */
const clearBallots = <T extends NomineeRecord>(nominations: T[]): T[] =>
  nominations.map((nomination) => ({ ...nomination, ranking: {} }));

/** Backs `nominee` as `userId`, adding it to the slate if nobody has yet. */
export function addNomination<T extends NomineeRecord>(
  data: AwardsState<T>,
  { awardTitle, userId, nominee }: { awardTitle: string; userId: string; nominee: T },
): AwardsChange<T> {
  if (data.step !== AwardsStep.Nominations) return reject("Nominations are closed");
  return changeNominees(data, awardTitle, (nominations, nomineeType) => {
    const noun = NOMINEE_NOUNS[nomineeType];
    const id = nomineeIdOf(nominee);
    const mine = nominations.filter((n) => n.nominatedBy.includes(userId));
    if (mine.some((n) => nomineeIdOf(n) === id)) {
      return reject(`You already nominated that ${noun.singular}`);
    }
    if (mine.length >= NOMINATIONS_PER_AWARD) {
      return reject(`You can nominate up to ${NOMINATIONS_PER_AWARD} ${noun.plural} per category`);
    }
    if (nominations.some((n) => nomineeIdOf(n) === id)) {
      return nominations.map((n) =>
        nomineeIdOf(n) === id ? { ...n, nominatedBy: [...n.nominatedBy, userId] } : n,
      );
    }
    return clearBallots([...nominations, { ...nominee, nominatedBy: [userId] }]);
  });
}

/** Withdraws `userId`'s nomination; the nominee stays while anyone else backs it. */
export function removeNomination<T extends NomineeRecord>(
  data: AwardsState<T>,
  { awardTitle, userId, nomineeId }: { awardTitle: string; userId: string; nomineeId: number },
): AwardsChange<T> {
  if (data.step !== AwardsStep.Nominations) return reject("Nominations are closed");
  return changeNominees(data, awardTitle, (nominations) => {
    const remaining = nominations
      .map((n) =>
        nomineeIdOf(n) === nomineeId
          ? { ...n, nominatedBy: n.nominatedBy.filter((id) => id !== userId) }
          : n,
      )
      .filter((n) => hasElements(n.nominatedBy));
    return remaining.length === nominations.length ? remaining : clearBallots(remaining);
  });
}

/** Saves `userId`'s ballot for a category: every nominee's id, best first. */
export function castBallot<T extends NomineeRecord>(
  data: AwardsState<T>,
  { awardTitle, userId, nominees }: { awardTitle: string; userId: string; nominees: number[] },
): AwardsChange<T> {
  if (data.step !== AwardsStep.Ratings) return reject("Voting is closed");
  return changeNominees(data, awardTitle, (nominations) => {
    // A partial ballot would leave some nominees without this voter's rank.
    if (
      new Set(nominees).size !== nominees.length ||
      nominees.length !== nominations.length ||
      nominations.some((n) => !nominees.includes(nomineeIdOf(n)))
    ) {
      return reject("Rank every nominee in the category exactly once");
    }
    return nominations.map((n) => ({
      ...n,
      ranking: { ...n.ranking, [userId]: nominees.indexOf(nomineeIdOf(n)) + 1 },
    }));
  });
}

/**
 * Reveals a category's winner to the whole club. Revealing it again changes
 * nothing, so two members can tap at the same moment.
 */
export function revealCategory<T extends NomineeRecord>(
  data: AwardsState<T>,
  title: string,
): AwardsChange<T> {
  if (data.step !== AwardsStep.Presentation) return reject("The ceremony isn't on");
  if (!data.awards.some((award) => award.title === title)) {
    return reject(`"${title}" is not a category`);
  }
  if (data.revealed.includes(title)) return data;
  return { ...data, revealed: [...data.revealed, title] };
}

export interface ScoredNomination<T extends NomineeRecord> {
  nomination: T;
  /** Sum of every voter's rank for this nominee; lower is better. */
  score: number;
  /** 1 for the best score. Nominees with the same score share a place. */
  place: number;
  winner: boolean;
}

/**
 * Ranks a category's nominees by total rank across everyone who voted in it.
 *
 * A nominee a voter left unranked counts as their last place, so it cannot win
 * on an empty column. Ties share the win.
 */
export function scoreAward<T extends NomineeRecord>(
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

  const decided = voters.length > 0 || nominations.length === 1;

  return {
    voters,
    results: scored.map((entry) => {
      const place = scored.findIndex((other) => other.score === entry.score) + 1;
      return { ...entry, place, winner: decided && place === 1 };
    }),
  };
}
