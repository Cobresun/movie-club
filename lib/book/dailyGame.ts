import { hasElements, isDefined } from "../checks/checks.js";
import {
  type DailyGameRules,
  decadeTags,
  groupedClue,
  rarityPoints,
  type ScoredClue,
  sharedClues,
  sharedTags,
} from "../dailyGame.js";

/** What the game ranks and clues books by: the only metadata it reads. */
export interface BookGameData {
  authors: readonly string[];
  genres: readonly string[];
  /** The year the book was first published, not the year of an edition. */
  year: number;
  series?: string;
}

// A shared series is the strongest link two books can have, so a sequel
// outranks the author's other books; a shared author comes next. Genres and
// decade are worth what their rarity says. A genre the answer doesn't have
// shows as a miss, so a shared one always shows, however common.
const SERIES_POINTS = 12;
const AUTHOR_POINTS = 10;
const GENRE_POINTS = { min: 1, max: 4, dropMajority: false };
const DECADE_POINTS = { min: 1, max: 3, dropMajority: true };
const EXTRA_GENRE_POINTS = -1;

const decades = (book: BookGameData) => decadeTags(book.year);

function seriesClue(guess: BookGameData, answer: BookGameData): ScoredClue[] {
  const { series } = guess;
  return isDefined(series) && series === answer.series
    ? [{ text: `Same series: ${series}`, points: SERIES_POINTS }]
    : [];
}

export function makeBookClues(pool: readonly BookGameData[]) {
  const genrePoints = rarityPoints(pool, (book) => book.genres, GENRE_POINTS);
  const decadePoints = rarityPoints(pool, decades, DECADE_POINTS);

  return (guess: BookGameData, answer: BookGameData): ScoredClue[] => [
    ...seriesClue(guess, answer),
    // Co-authors are one author's worth.
    ...groupedClue(
      sharedTags(guess.authors, answer.authors),
      () => AUTHOR_POINTS,
      (names) => `Same author: ${names.join(" & ")}`,
    ),
    ...sharedClues(guess.genres, answer.genres, genrePoints, (genre) => genre),
    ...sharedClues(
      decades(guess),
      decades(answer),
      decadePoints,
      (decade) => `Also published in the ${decade}s`,
    ).map((clue) => ({ ...clue, era: true })),
    // Each genre the guess has and the answer doesn't, so a guess with genres
    // to spare ranks below an exact match that shares as much.
    ...groupedClue(
      [...new Set(guess.genres)].filter((genre) => !answer.genres.includes(genre)),
      (count) => count * EXTRA_GENRE_POINTS,
      (genres) => `Not ${genres.join(", ")}`,
    ),
  ];
}

export const bookDailyGameRules: DailyGameRules<BookGameData> = {
  makeClues: makeBookClues,
  year: (book) => book.year,
  canBeAnswer: (book) => hasElements(book.authors) && hasElements(book.genres),
};
