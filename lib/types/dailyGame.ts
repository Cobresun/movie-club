import { type ClubType } from "./generated/db";

/** One thing a guess has in common with the answer, or one way it differs from it. */
export interface DailyGameClue {
  text: string;
  /** True for something the guess shares with the answer, false where it differs. */
  shared: boolean;
  /** Marks the clue about when the work came out, which the board folds into its year chip. */
  era?: boolean;
}

/** One work in a day's daily-game pool, ranked against that day's answer. */
export interface DailyGameWork {
  /** The work's external id (a TMDB id for movies). */
  id: string;
  title: string;
  year?: number;
  /** A small poster or cover, sized for a thumbnail. */
  imageUrl?: string;
  /** 1 for the answer, up to the pool size for the least alike work. */
  rank: number;
  /**
   * What this work shares with the answer and where it differs, strongest
   * first. Its rank comes from these and nothing else: equal clues go to the
   * work released nearer the answer.
   */
  clues: DailyGameClue[];
}

/**
 * `GET /api/daily-game/:clubType/:date` — a day's puzzle for one club type's
 * game, every guessable work already ranked.
 */
export interface DailyGamePuzzle {
  clubType: ClubType;
  /** The calendar day this puzzle belongs to, `YYYY-MM-DD`. */
  date: string;
  /** Counts the days this game has been played, starting at 1. */
  puzzle: number;
  works: DailyGameWork[];
  /** The answer's poster or cover, revealed once the game is over. */
  answerImageUrl?: string;
}

/** One day's puzzle as the archive lists it — never with its answer. */
export interface DailyGameArchiveEntry {
  date: string;
  puzzle: number;
}

/**
 * `GET /api/daily-game/:clubType/archive` — every puzzle the game has had, up
 * to the furthest-ahead day somewhere in the world, newest first.
 */
export interface DailyGameArchive {
  clubType: ClubType;
  puzzles: DailyGameArchiveEntry[];
}

/**
 * A day whose puzzle a signed-in player finished, on any device, as their
 * best game of it.
 */
export interface DailyGameFinish {
  date: string;
  solved: boolean;
  /** The player's own guesses, hints left out. */
  guesses: number;
  hints: number;
  /** Solved on the puzzle's own day, rather than from the archive, so it counts for a streak. */
  solvedOnTheDay: boolean;
}

/**
 * `GET /api/daily-game/:clubType/history` — every puzzle the signed-in player
 * finished, oldest first, so their stats follow the account.
 * `PUT` answers the same, after saving the days it was sent.
 */
export interface DailyGameHistory {
  clubType: ClubType;
  finishes: DailyGameFinish[];
}

/** How one member did at their club type's daily game over a year. */
export interface DailyGameStanding {
  memberId: string;
  /** Puzzles finished, solved or not. */
  played: number;
  solved: number;
  /** Guesses per solved puzzle, hints left out. Absent until one is solved. */
  averageGuesses?: number;
}

/**
 * `GET /api/club/:clubSlug/daily-game/:year` — every member who finished one
 * of the year's puzzles, most solved first and fewest guesses breaking a tie.
 */
export interface ClubDailyGameStandings {
  standings: DailyGameStanding[];
}
