import {
  type DailyGameClue,
  type DailyGamePuzzle,
  type DailyGameWork,
} from "../../../lib/types/dailyGame";
import { ClubType } from "../../../lib/types/generated/db";

const clue = (text: string): DailyGameClue => ({ text, shared: true });

const movie = (
  rank: number,
  title: string,
  year: number,
  clues: DailyGameClue[] = [],
): DailyGameWork => ({
  id: `tmdb-${rank}`,
  title,
  year,
  rank,
  clues,
});

const MANN = clue("Same director: Michael Mann");
const PACINO = clue("Also stars Al Pacino");
const DE_NIRO = clue("Also stars Robert De Niro");
const PACINO_AND_DE_NIRO = clue("Also stars Al Pacino, Robert De Niro");
const ACTION = clue("Action");
const CRIME = clue("Crime");
const DRAMA = clue("Drama");
const NINETIES: DailyGameClue = { ...clue("Also from the 1990s"), era: true };
const not = (...genres: string[]): DailyGameClue => ({
  text: `Not ${genres.join(", ")}`,
  shared: false,
});

/** A small movie-game day whose answer is Heat; ranks and clues as the endpoint would send them. */
export const dailyGameMovies: DailyGameWork[] = [
  movie(1, "Heat", 1995),
  movie(2, "Collateral", 2004, [MANN, CRIME, DRAMA, not("Thriller")]),
  movie(3, "The Insider", 1999, [MANN, NINETIES]),
  movie(4, "The Godfather Part II", 1974, [PACINO_AND_DE_NIRO]),
  movie(5, "Casino", 1995, [DE_NIRO, CRIME, NINETIES]),
  movie(6, "The Godfather", 1972, [PACINO, CRIME]),
  movie(7, "The Dark Knight", 2008, [ACTION, CRIME, DRAMA, not("Thriller")]),
  movie(8, "Point Break", 1991, [CRIME, NINETIES]),
  movie(9, "Speed", 1994, [ACTION, NINETIES, not("Thriller")]),
  movie(10, "Se7en", 1995, [CRIME, NINETIES, not("Mystery", "Thriller")]),
  movie(11, "The Matrix", 1999, [NINETIES, not("Science Fiction", "Adventure", "Thriller")]),
  movie(12, "Toy Story", 1995, [NINETIES, not("Animation", "Adventure", "Comedy", "Family")]),
  movie(13, "Jaws", 1975, [not("Horror")]),
  movie(14, "Alien", 1979, [not("Horror", "Science Fiction")]),
  movie(15, "Amélie", 2001, [not("Comedy", "Romance", "Fantasy")]),
  movie(16, "Paddington 2", 2017, [not("Adventure", "Comedy", "Family")]),
  movie(17, "Mamma Mia!", 2008, [not("Comedy", "Romance", "Music", "Family")]),
  movie(18, "Up", 2009, [not("Animation", "Family", "Adventure", "Comedy")]),
  movie(19, "Frozen", 2013, [not("Animation", "Family", "Adventure", "Fantasy")]),
  movie(20, "My Neighbor Totoro", 1988, [
    not("Animation", "Family", "Fantasy", "Adventure", "Comedy"),
  ]),
];

export const dailyGamePuzzle = (date: string, puzzle: number): DailyGamePuzzle => ({
  clubType: ClubType.MOVIE,
  date,
  puzzle,
  works: dailyGameMovies,
  answerImageUrl: "https://image.tmdb.org/t/p/w154/heat.jpg",
});

const show = (
  rank: number,
  title: string,
  year: number,
  clues: DailyGameClue[] = [],
): DailyGameWork => ({ id: `tmdb-tv-${rank}`, title, year, rank, clues });

const GILLIGAN = clue("Same creator: Vince Gilligan");
const AMC = clue("Also on AMC");
const TENS: DailyGameClue = { ...clue("Also premiered in the 2010s"), era: true };

/** A small TV-game day whose answer is Better Call Saul. */
export const dailyGameShows: DailyGameWork[] = [
  show(1, "Better Call Saul", 2015),
  show(2, "Breaking Bad", 2008, [GILLIGAN, clue("Also stars Bob Odenkirk"), AMC, CRIME, DRAMA]),
  show(3, "Mad Men", 2007, [AMC, DRAMA]),
  show(4, "Fargo", 2014, [CRIME, DRAMA, TENS]),
  show(5, "The Sopranos", 1999, [CRIME, DRAMA]),
  show(6, "The Wire", 2002, [CRIME, DRAMA]),
  show(7, "Succession", 2018, [DRAMA, TENS]),
  show(8, "The Office", 2005, [not("Comedy")]),
  show(9, "Friends", 1994, [not("Comedy")]),
  show(10, "Bluey", 2018, [not("Animation", "Kids", "Comedy")]),
];

export const dailyGameTvPuzzle = (date: string, puzzle: number): DailyGamePuzzle => ({
  clubType: ClubType.TV,
  date,
  puzzle,
  works: dailyGameShows,
});

const book = (
  rank: number,
  title: string,
  year: number,
  clues: DailyGameClue[] = [],
): DailyGameWork => ({ id: `google-books-${rank}`, title, year, rank, clues });

const HUNGER_GAMES = clue("Same series: The Hunger Games");
const COLLINS = clue("Same author: Suzanne Collins");
const DYSTOPIAN = clue("Dystopian");
const YOUNG_ADULT = clue("Young adult");
const NOUGHTIES: DailyGameClue = { ...clue("Also published in the 2000s"), era: true };

/** A small books-game day whose answer is The Hunger Games. */
export const dailyGameBooks: DailyGameWork[] = [
  book(1, "The Hunger Games", 2008),
  book(2, "Catching Fire", 2009, [HUNGER_GAMES, COLLINS, DYSTOPIAN, YOUNG_ADULT, NOUGHTIES]),
  book(3, "Mockingjay", 2010, [HUNGER_GAMES, COLLINS, DYSTOPIAN, YOUNG_ADULT]),
  book(4, "The Giver", 1993, [DYSTOPIAN, YOUNG_ADULT]),
  book(5, "Divergent", 2011, [DYSTOPIAN, YOUNG_ADULT]),
  book(6, "1984", 1949, [DYSTOPIAN]),
  book(7, "Fahrenheit 451", 1953, [DYSTOPIAN]),
  book(8, "Little Women", 1868, [not("Literary fiction", "Family saga")]),
  book(9, "Emma", 1815, [not("Romance", "Literary fiction")]),
  book(10, "Pride and Prejudice", 1813, [not("Romance", "Literary fiction")]),
];

export const dailyGameBookPuzzle = (date: string, puzzle: number): DailyGamePuzzle => ({
  clubType: ClubType.BOOK,
  date,
  puzzle,
  works: dailyGameBooks,
});
