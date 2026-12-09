import { DAILY_GAME_NAME } from "../dailyGame";
import {
  clubScoreFilter,
  decadePresets,
  reviewedInFilter,
  streamingFilter,
} from "../filterOptions";
import { type ClubTypeConfig } from "../types";
import { asTv } from "./data";
import { tvDisplay } from "./display";
import { tvLandingPreview } from "./landingPreview";
import { browseTvShows, searchTvShows } from "./search";
import { makeTvSimilarity } from "./similarity";
import { isDefined } from "@/../lib/checks/checks";
import { tvAirYear } from "@/../lib/tv/airYear";
import { ClubType, WorkType } from "@/../lib/types/generated/db";
import { parseTvAddress } from "@/../lib/types/tv";
import { formatRuntime } from "@/common/workDisplay";

export const tvClubConfig: ClubTypeConfig = {
  clubType: ClubType.TV,
  workType: WorkType.TV,
  icon: "television-classic",
  label: "TV club",
  diaryLabel: "TV diary",
  pluralLabel: "TV shows",
  // The unit a TV club scores is the episode. A club adds a show and works
  // down into it, so the add-prompt copy lives in `searchHint` instead.
  noun: "episode",
  finishedVerb: "watched",
  searchHint: "Search for a show to add.",
  searchableFieldsHint: "title, genre, creator, network, actor, or air year",
  filterOptions: [
    {
      kind: "choice",
      key: "show",
      label: "Show",
      icon: "television-classic",
      values: (work) => {
        const tv = asTv(work.externalData);
        return tv === undefined ? [] : [tv.showTitle];
      },
      searchPlaceholder: "Find a show",
      order: "popular",
    },
    {
      kind: "choice",
      key: "genre",
      label: "Genre",
      icon: "drama-masks",
      values: (work) => asTv(work.externalData)?.genres ?? [],
      searchPlaceholder: "Find a genre",
      order: "popular",
    },
    clubScoreFilter,
    {
      kind: "range",
      key: "air_date",
      label: "Air year",
      icon: "calendar-range",
      value: (work) => {
        const tv = asTv(work.externalData);
        return tv === undefined ? undefined : tvAirYear(tv);
      },
      step: 1,
      bucket: 5,
      format: String,
      presets: decadePresets,
    },
    {
      kind: "range",
      key: "season_number",
      label: "Season",
      icon: "television-play",
      value: (work) => asTv(work.externalData)?.seasonNumber,
      step: 1,
      bucket: 1,
      format: (season) => `Season ${season}`,
      presets: () => [],
    },
    {
      kind: "range",
      key: "runtime",
      label: "Runtime",
      icon: "timer-outline",
      value: (work) => asTv(work.externalData)?.runtime,
      step: 5,
      bucket: 15,
      format: formatRuntime,
      presets: () => [
        { label: "Half hour", detail: "under 35m", to: 35 },
        { label: "Hour long", detail: "45m+", from: 45 },
      ],
    },
    {
      kind: "choice",
      key: "creator",
      label: "Creator",
      icon: "bullhorn-outline",
      values: (work) => asTv(work.externalData)?.creators ?? [],
      searchPlaceholder: "Find a creator",
      order: "popular",
    },
    {
      kind: "choice",
      key: "actor",
      label: "Cast",
      icon: "account-star",
      values: (work) => asTv(work.externalData)?.castNames ?? [],
      searchPlaceholder: "Find an actor",
      order: "popular",
    },
    {
      kind: "choice",
      key: "network",
      label: "Network",
      icon: "domain",
      values: (work) => asTv(work.externalData)?.networks ?? [],
      searchPlaceholder: "Find a network",
      order: "popular",
    },
    streamingFilter((work) => asTv(work.externalData)?.streamingServices ?? []),
    reviewedInFilter,
  ],
  withStreamingServices: (work, streamingServices) => {
    const tv = asTv(work.externalData);
    return isDefined(tv) ? { ...work, externalData: { ...tv, streamingServices } } : work;
  },
  search: searchTvShows,
  browseTabs: [
    { key: "popular", label: "Popular" },
    { key: "on_the_air", label: "On the Air" },
    { key: "top_rated", label: "Top Rated" },
  ],
  browse: browseTvShows,
  stats: {
    pluralNoun: "Episodes",
    countLabel: "episodes watched",
    countIcon: "television-play",
    shareTitle: "TV Club Statistics",
  },
  supportsAwards: false,
  // TMDB lists availability per show; an episode streams wherever its show does.
  watchProvidersPath: (externalId) => {
    const address = parseTvAddress(externalId);
    return address === undefined ? undefined : `tv/${address.showId}`;
  },
  // Recommendations come from TMDB's movie recommendations endpoint only.
  supportsRecommendations: false,
  invite: {
    shareText: "Join my club and score the shows we watch together.",
  },
  display: tvDisplay,
  isScoredUnit: (data) => asTv(data)?.level === "episode",
  makeSimilarity: makeTvSimilarity,
  dailyGame: {
    name: `${DAILY_GAME_NAME} TV`,
    mode: "TV",
    noun: "show",
    path: "/reelated/tv",
    headline: "The daily TV show guessing game",
    description:
      "Guess the mystery TV show of the day. Every guess shows how related it is through shared creators, cast, networks and genres. Free, no account needed.",
    tagline: "One mystery show a day. Every guess tells you how related it is. No account needed.",
    similarityRule:
      "A guess ranks by its clues: a shared creator counts most, then shared stars from the main cast, then a shared network, genre, language or the decade it premiered in, the rarer the more. Between guesses that share as much, each genre the guess has that the answer doesn't counts against it. When two guesses still tie, the one that premiered nearer the answer ranks higher.",
    clubPitch: {
      heading: "Your friends have opinions about shows too",
      body: "Reelated is made by Movie Club, where friends score the shows they watch together and see whose taste lines up. Start a club and invite them with one link.",
    },
    preview: {
      poolSize: 2000,
      answerYear: 2015,
      guesses: [
        {
          id: "1396",
          title: "Breaking Bad",
          year: 2008,
          rank: 2,
          clues: [
            { text: "Same creator: Vince Gilligan", shared: true },
            { text: "Also stars Bob Odenkirk", shared: true },
            { text: "Also on AMC", shared: true },
            { text: "Crime", shared: true },
            { text: "Drama", shared: true },
          ],
        },
        {
          id: "60622",
          title: "Fargo",
          year: 2014,
          rank: 41,
          clues: [
            { text: "Crime", shared: true },
            { text: "Drama", shared: true },
            { text: "Also premiered in the 2010s", shared: true, era: true },
          ],
        },
        {
          id: "1398",
          title: "The Sopranos",
          year: 1999,
          rank: 187,
          clues: [
            { text: "Crime", shared: true },
            { text: "Drama", shared: true },
          ],
        },
        {
          id: "1668",
          title: "Friends",
          year: 1994,
          rank: 1874,
          clues: [{ text: "Not Comedy", shared: false }],
        },
      ],
    },
  },
  landingPreview: tvLandingPreview,
};
