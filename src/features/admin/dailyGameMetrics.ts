import { isDefined } from "../../../lib/checks/checks.js";
import { quantile } from "../../../lib/quantile";
import { type ClubType } from "../../../lib/types/generated/db";
import {
  type DailyGameGuessCount,
  type DailyGamePuzzleStats,
  type DailyGameStats,
} from "../../../lib/types/metrics";

/** One mode of the daily game, named from its club type's registry entry. */
export interface DailyGameMode {
  clubType: ClubType;
  /** "Reelated". */
  name: string;
  /** "Movies", as the switch between modes labels it. */
  mode: string;
  stats: DailyGameStats;
}

export type Difficulty = "easy" | "fair" | "hard";

/** Below this many finishers one player swings a puzzle's numbers, so it goes unrated. */
export const MIN_RATED_PLAYERS = 3;

/**
 * Where a puzzle stops being easy or fair. Guesses are unlimited, so a hard
 * puzzle shows as players giving up or as a long trail to the answer: either
 * one makes it hard. Easy takes both a high solve rate and a short trail.
 */
export const DIFFICULTY_BOUNDS = {
  easySolvePercent: 90,
  easyMedianGuesses: 5,
  hardSolvePercent: 60,
  hardMedianGuesses: 12,
} as const;

/**
 * How hard a puzzle, or a mode's puzzles taken together, played: undefined
 * when too few players finished to say.
 */
export function rateDifficulty(
  players: number,
  solved: number,
  medianGuesses: number | undefined,
): Difficulty | undefined {
  if (players < MIN_RATED_PLAYERS) return undefined;
  const solvePercent = (solved / players) * 100;
  if (
    !isDefined(medianGuesses) ||
    solvePercent < DIFFICULTY_BOUNDS.hardSolvePercent ||
    medianGuesses >= DIFFICULTY_BOUNDS.hardMedianGuesses
  ) {
    return "hard";
  }
  if (
    solvePercent >= DIFFICULTY_BOUNDS.easySolvePercent &&
    medianGuesses <= DIFFICULTY_BOUNDS.easyMedianGuesses
  ) {
    return "easy";
  }
  return "fair";
}

export const puzzleDifficulty = (puzzle: DailyGamePuzzleStats) =>
  rateDifficulty(puzzle.players, puzzle.solved, puzzle.medianGuesses);

/** Solve rate first, then the longer trail; unrated puzzles last. */
export function hardestFirst(a: DailyGamePuzzleStats, b: DailyGamePuzzleStats): number {
  const aRated = isDefined(puzzleDifficulty(a));
  const bRated = isDefined(puzzleDifficulty(b));
  if (aRated !== bRated) return aRated ? -1 : 1;
  const solveRate = (puzzle: DailyGamePuzzleStats) =>
    puzzle.players === 0 ? 1 : puzzle.solved / puzzle.players;
  const byOrder = [
    solveRate(a) - solveRate(b),
    (b.medianGuesses ?? Infinity) - (a.medianGuesses ?? Infinity),
    b.players - a.players,
  ];
  // Infinity − Infinity is NaN: two puzzles nobody solved tie on the trail.
  return byOrder.find((difference) => difference !== 0 && !Number.isNaN(difference)) ?? 0;
}

/** The quartiles of how many own guesses it took, over solved games or given-up ones. */
export function guessQuartiles(
  counts: readonly DailyGameGuessCount[],
  outcome: "solved" | "gaveUp",
) {
  const tallies = counts.map((count) => ({ value: count.guesses, count: count[outcome] }));
  return {
    lower: quantile(tallies, 0.25),
    median: quantile(tallies, 0.5),
    upper: quantile(tallies, 0.75),
  };
}

/** Bands of own guesses a solve took, tight where most solves land. */
const SOLVE_BANDS: readonly { from: number; to?: number }[] = [
  { from: 1, to: 3 },
  { from: 4, to: 6 },
  { from: 7, to: 10 },
  { from: 11, to: 15 },
  { from: 16, to: 25 },
  { from: 26 },
];

/** Solved games per band of own guesses, every band present even at zero. */
export function solveBands(counts: readonly DailyGameGuessCount[]) {
  return SOLVE_BANDS.map(({ from, to }) => ({
    label: isDefined(to) ? `${from}–${to}` : `${from}+`,
    games: counts
      .filter((count) => count.guesses >= from && (!isDefined(to) || count.guesses <= to))
      .reduce((sum, count) => sum + count.solved, 0),
  }));
}

/** How hard a mode's puzzles played, taken together. */
export function modeDifficulty(stats: DailyGameStats): Difficulty | undefined {
  return rateDifficulty(
    stats.solves.denominator,
    stats.solves.numerator,
    guessQuartiles(stats.guesses, "solved").median,
  );
}

/** A guess count to one decimal place, whole numbers without one: "7", "7.5". */
export function formatGuesses(value: number | undefined): string {
  if (!isDefined(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
