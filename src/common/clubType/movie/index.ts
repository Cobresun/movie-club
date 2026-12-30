import { DAILY_GAME_NAME } from "../dailyGame";
import {
  clubScoreFilter,
  decadePresets,
  reviewedInFilter,
  streamingFilter,
} from "../filterOptions";
import { type ClubTypeConfig } from "../types";
import { movieDisplay } from "./display";
import { movieLandingPreview } from "./landingPreview";
import { letterboxdImport } from "./letterboxd";
import { browseMovies, searchMovies } from "./search";
import { makeMovieSimilarity } from "./similarity";
import { isDefined } from "@/../lib/checks/checks";
import { releaseYear } from "@/../lib/movie/releaseYear";
import { ClubType, WorkType } from "@/../lib/types/generated/db";
import { asMovie, formatRuntime } from "@/common/workDisplay";

export const movieClubConfig: ClubTypeConfig = {
  clubType: ClubType.MOVIE,
  workType: WorkType.MOVIE,
  icon: "movie-open-outline",
  label: "Movie club",
  diaryLabel: "Movie diary",
  pluralLabel: "Movies",
  noun: "movie",
  finishedVerb: "watched",
  searchHint: "Search for a movie to add.",
  searchableFieldsHint: "title, genre, company, director, actor, or release year",
  filterOptions: [
    {
      kind: "choice",
      key: "genre",
      label: "Genre",
      icon: "drama-masks",
      values: (work) => asMovie(work.externalData)?.genres ?? [],
      searchPlaceholder: "Find a genre",
      order: "popular",
    },
    clubScoreFilter,
    {
      kind: "range",
      key: "release_date",
      label: "Release year",
      icon: "calendar-range",
      value: (work) => {
        const movie = asMovie(work.externalData);
        return movie === undefined ? undefined : releaseYear(movie);
      },
      step: 1,
      bucket: 5,
      format: String,
      presets: decadePresets,
    },
    {
      kind: "range",
      key: "runtime",
      label: "Runtime",
      icon: "timer-outline",
      value: (work) => asMovie(work.externalData)?.runtime,
      step: 5,
      bucket: 15,
      format: formatRuntime,
      presets: () => [
        { label: "Short & sweet", detail: "under 1h 30m", to: 90 },
        { label: "Feature length", detail: "1h 30m – 2h", from: 90, to: 120 },
        { label: "Epic", detail: "2h 30m+", from: 150 },
      ],
    },
    {
      kind: "choice",
      key: "director",
      label: "Director",
      icon: "bullhorn-outline",
      values: (work) => asMovie(work.externalData)?.directors?.map((d) => d.name) ?? [],
      searchPlaceholder: "Find a director",
      order: "popular",
    },
    {
      kind: "choice",
      key: "actor",
      label: "Cast",
      icon: "account-star",
      // Bulk payloads carry no cast: `withCastNames` below attaches the
      // names once the club's cast-names index has loaded.
      values: (work) => {
        const movie = asMovie(work.externalData);
        return isDefined(movie) && "castNames" in movie ? movie.castNames : [];
      },
      searchPlaceholder: "Find an actor",
      order: "popular",
    },
    {
      kind: "choice",
      key: "company",
      label: "Studio",
      icon: "domain",
      values: (work) => asMovie(work.externalData)?.production_companies ?? [],
      searchPlaceholder: "Find a studio",
      order: "popular",
    },
    streamingFilter((work) => asMovie(work.externalData)?.streamingServices ?? []),
    reviewedInFilter,
  ],
  withCastNames: (work, castNames) => {
    const movie = asMovie(work.externalData);
    return isDefined(movie) ? { ...work, externalData: { ...movie, castNames } } : work;
  },
  withStreamingServices: (work, streamingServices) => {
    const movie = asMovie(work.externalData);
    return isDefined(movie) ? { ...work, externalData: { ...movie, streamingServices } } : work;
  },
  search: searchMovies,
  browseTabs: [
    { key: "popular", label: "Popular" },
    { key: "now_playing", label: "Now Playing" },
    { key: "upcoming", label: "Upcoming" },
    { key: "top_rated", label: "Top Rated" },
  ],
  browse: browseMovies,
  stats: {
    pluralNoun: "Movies",
    countLabel: "movies watched",
    countIcon: "filmstrip",
    shareTitle: "Movie Club Statistics",
  },
  supportsAwards: true,
  watchProvidersPath: (externalId) => `movie/${externalId}`,
  supportsRecommendations: true,
  invite: {
    shareText: "Join my club and score the movies we watch together.",
  },
  display: movieDisplay,
  isScoredUnit: () => true,
  makeSimilarity: makeMovieSimilarity,
  dailyGame: {
    name: DAILY_GAME_NAME,
    mode: "Movies",
    noun: "movie",
    path: "/reelated",
    headline: "The daily movie guessing game",
    description:
      "Guess the mystery movie of the day. Every guess shows how related it is through shared directors, cast, genres and era. Free, no account needed.",
    tagline: "One mystery movie a day. Every guess tells you how related it is. No account needed.",
    similarityRule:
      "A guess ranks by its clues: a shared series (sequels and prequels) counts most, then a shared director, then shared stars, then a shared studio (the big ones don't count), genre, language or decade, the rarer the more. Between guesses that share as much, each genre the guess has that the answer doesn't counts against it. When two guesses still tie, the one released nearer the answer ranks higher.",
    clubPitch: {
      heading: "Your friends have opinions about movies too",
      body: "Reelated is made by Movie Club, where friends score the movies they watch together and see whose taste lines up. Start a club and invite them with one link.",
    },
    preview: {
      poolSize: 3000,
      answerYear: 2017,
      guesses: [
        {
          id: "329865",
          title: "Arrival",
          year: 2016,
          rank: 2,
          clues: [
            { text: "Same director: Denis Villeneuve", shared: true },
            { text: "Drama", shared: true },
            { text: "Science Fiction", shared: true },
            { text: "Also from the 2010s", shared: true, era: true },
            { text: "Not Mystery", shared: false },
          ],
        },
        {
          id: "273481",
          title: "Sicario",
          year: 2015,
          rank: 8,
          clues: [
            { text: "Same director: Denis Villeneuve", shared: true },
            { text: "Also from the 2010s", shared: true, era: true },
            { text: "Not Action, Crime, Thriller", shared: false },
          ],
        },
        {
          id: "152601",
          title: "Her",
          year: 2013,
          rank: 76,
          clues: [
            { text: "Science Fiction", shared: true },
            { text: "Drama", shared: true },
            { text: "Also from the 2010s", shared: true, era: true },
            { text: "Not Romance", shared: false },
          ],
        },
        {
          id: "578",
          title: "Jaws",
          year: 1975,
          rank: 2808,
          clues: [{ text: "Not Horror, Thriller, Adventure", shared: false }],
        },
      ],
    },
  },
  landingPreview: movieLandingPreview,
  importSource: letterboxdImport,
};
