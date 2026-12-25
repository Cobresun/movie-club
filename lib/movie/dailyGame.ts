import { hasElements, hasValue, isDefined } from "../checks/checks.js";
import {
  type DailyGameRules,
  decadeTags,
  groupedClue,
  languageName,
  rarityPoints,
  type ScoredClue,
  sharedClues,
  sharedTags,
  tagCounts,
} from "../dailyGame.js";
import { releaseYear } from "./releaseYear.js";

/** What the game ranks and clues movies by: the only metadata it reads. */
export interface MovieGameData {
  directors: readonly { name: string }[];
  majorCastNames: readonly string[];
  /** Billed cast below the major cast, down to `BILLED_CAST_SIZE`. */
  supportingCastNames?: readonly string[];
  /** Major or supporting cast whose role TMDB credits as "(uncredited)". */
  uncreditedCastNames?: readonly string[];
  production_companies: readonly string[];
  genres: readonly string[];
  release_date?: string;
  original_language?: string;
  collection?: { id: number; name: string };
}

// A shared TMDB collection (a series of sequels and prequels) is the strongest
// link two movies can have, so a sequel outranks the director's other films; a
// shared director comes next, a shared star half a director. Genres, language and decade are worth what their rarity says.
// A genre the answer doesn't have shows as a miss, so a shared one always
// shows, however common.
const COLLECTION_POINTS = 12;
const DIRECTOR_POINTS = 10;
const STAR_POINTS = 5;
/** A star of one movie who has a smaller part in the other. */
const SUPPORTING_STAR_POINTS = 3;
const STUDIO_POINTS = 2;
const GENRE_POINTS = { min: 1, max: 4, dropMajority: false };
const LANGUAGE_POINTS = { min: 1, max: 4, dropMajority: true };
const DECADE_POINTS = { min: 1, max: 3, dropMajority: true };
const EXTRA_GENRE_POINTS = -1;

/**
 * A studio is a clue when it has a house style: enough films in the pool to
 * be one (not a co-financier on a handful), and few enough that sharing it
 * says something (not a major on a tenth of the pool).
 */
const MIN_STUDIO_WORKS = 5;
const MAX_STUDIO_SHARE = 0.03;

/**
 * How far down the billing a star of one movie still counts as sharing the
 * other: Paul Rudd leads Ant-Man but is billed ninth in Avengers: Endgame.
 */
export const BILLED_CAST_SIZE = 15;

const languages = (movie: MovieGameData) =>
  hasValue(movie.original_language) ? [movie.original_language] : [];

const decades = (movie: MovieGameData) => decadeTags(releaseYear(movie));

/** TMDB marks a cameo the film doesn't credit in the character: "Himself (uncredited)". */
export const isUncreditedRole = (character: string | undefined) =>
  isDefined(character) && /\(uncredited\)/i.test(character);

const uncredited = (movie: MovieGameData, name: string) =>
  movie.uncreditedCastNames?.includes(name) ?? false;

/**
 * A star the player can't find in the credits gets a note on where they go
 * uncredited, so "Also stars" never reads as a mistake.
 */
function castName(guess: MovieGameData, answer: MovieGameData, name: string): string {
  const inGuess = uncredited(guess, name);
  const inAnswer = uncredited(answer, name);
  if (inGuess && inAnswer) return `${name} (uncredited in both)`;
  if (inGuess) return `${name} (uncredited)`;
  if (inAnswer) return `${name} (uncredited in the answer)`;
  return name;
}

const billedCast = (movie: MovieGameData) => [
  ...movie.majorCastNames,
  ...(movie.supportingCastNames ?? []),
];

/**
 * Names only billed cast who are major in at least one of the two movies: a
 * full TMDB credit list runs to background extras and stunt performers, who
 * make no sense as "Also stars".
 */
function starClue(guess: MovieGameData, answer: MovieGameData): ScoredClue[] {
  const majorIn = (name: string) =>
    [guess, answer].filter((movie) => movie.majorCastNames.includes(name)).length;
  const stars = sharedTags(billedCast(guess), billedCast(answer)).filter(
    (name) => majorIn(name) > 0,
  );
  return groupedClue(
    stars,
    () =>
      stars.reduce(
        (total, name) => total + (majorIn(name) === 2 ? STAR_POINTS : SUPPORTING_STAR_POINTS),
        0,
      ),
    (names) => `Also stars ${names.map((name) => castName(guess, answer, name)).join(", ")}`,
  );
}

const directorNames = (movie: MovieGameData) => movie.directors.map((d) => d.name);

function collectionClue(guess: MovieGameData, answer: MovieGameData): ScoredClue[] {
  const { collection } = guess;
  return isDefined(collection) && collection.id === answer.collection?.id
    ? [{ text: `Same series: ${collection.name}`, points: COLLECTION_POINTS }]
    : [];
}

export function makeMovieClues(pool: readonly MovieGameData[]) {
  const studioCount = tagCounts(pool, (movie) => movie.production_companies);
  const studioPoints = (studio: string) => {
    const count = studioCount(studio);
    return count >= MIN_STUDIO_WORKS && count <= pool.length * MAX_STUDIO_SHARE ? STUDIO_POINTS : 0;
  };
  const genrePoints = rarityPoints(pool, (movie) => movie.genres, GENRE_POINTS);
  const languagePoints = rarityPoints(pool, languages, LANGUAGE_POINTS);
  const decadePoints = rarityPoints(pool, decades, DECADE_POINTS);

  return (guess: MovieGameData, answer: MovieGameData): ScoredClue[] => [
    ...collectionClue(guess, answer),
    // A directing team is one director's worth.
    ...groupedClue(
      sharedTags(directorNames(guess), directorNames(answer)),
      () => DIRECTOR_POINTS,
      (names) => `Same director: ${names.join(" & ")}`,
    ),
    ...starClue(guess, answer),
    ...sharedClues(
      guess.production_companies,
      answer.production_companies,
      studioPoints,
      (company) => `Same studio: ${company}`,
    ),
    ...sharedClues(guess.genres, answer.genres, genrePoints, (genre) => genre),
    ...sharedClues(
      languages(guess).filter((code) => isDefined(languageName(code))),
      languages(answer),
      languagePoints,
      (code) => `Also in ${languageName(code) ?? code}`,
    ),
    ...sharedClues(
      decades(guess),
      decades(answer),
      decadePoints,
      (decade) => `Also from the ${decade}s`,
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

export const movieDailyGameRules: DailyGameRules<MovieGameData> = {
  makeClues: makeMovieClues,
  year: releaseYear,
  canBeAnswer: (movie) => hasElements(movie.directors),
};
