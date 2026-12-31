import { clubScoreFilter, decadePresets, reviewedInFilter } from "../filterOptions";
import { type BrowseTab, type ClubTypeConfig } from "../types";
import { asVideoGame, videoGameReleaseYear } from "./data";
import { videoGameDisplay } from "./display";
import { videoGameLandingPreview } from "./landingPreview";
import { browseGames, searchGames } from "./search";
import { makeVideoGameSimilarity } from "./similarity";
import { ClubType, WorkType } from "@/../lib/types/generated/db";
import { type VideoGameBrowseTab } from "@/../lib/types/videoGame";

const BROWSE_TAB_LABELS: Record<VideoGameBrowseTab, string> = {
  popular: "Popular",
  recent: "Recently released",
  upcoming: "Upcoming",
};

const browseTab = (key: VideoGameBrowseTab): BrowseTab => ({ key, label: BROWSE_TAB_LABELS[key] });

export const videoGameClubConfig: ClubTypeConfig = {
  clubType: ClubType.VIDEO_GAME,
  workType: WorkType.VIDEO_GAME,
  icon: "controller-classic-outline",
  label: "Video game club",
  diaryLabel: "Game diary",
  pluralLabel: "Video games",
  noun: "game",
  finishedVerb: "played",
  searchHint: "Search for a game to add.",
  searchableFieldsHint: "title, genre, platform, developer, publisher, or release year",
  filterOptions: [
    {
      kind: "choice",
      key: "genre",
      label: "Genre",
      icon: "tag-outline",
      values: (work) => asVideoGame(work.externalData)?.genres ?? [],
      searchPlaceholder: "Find a genre",
      order: "popular",
    },
    {
      kind: "choice",
      key: "platform",
      label: "Platform",
      icon: "devices",
      values: (work) => asVideoGame(work.externalData)?.platforms ?? [],
      searchPlaceholder: "Find a platform",
      order: "popular",
    },
    clubScoreFilter,
    {
      kind: "range",
      key: "release_year",
      label: "Release year",
      icon: "calendar-range",
      value: (work) => videoGameReleaseYear(asVideoGame(work.externalData)),
      step: 1,
      bucket: 5,
      format: String,
      presets: decadePresets,
    },
    {
      kind: "range",
      key: "critic_rating",
      label: "Critic rating",
      icon: "newspaper-variant-outline",
      value: (work) => asVideoGame(work.externalData)?.criticRating,
      step: 1,
      bucket: 10,
      format: (rating) => `${rating}/100`,
      presets: () => [
        { label: "Acclaimed", detail: "90+", from: 90 },
        { label: "Well reviewed", detail: "75+", from: 75 },
        { label: "Mixed", detail: "60 and under", to: 60 },
      ],
    },
    {
      kind: "choice",
      key: "developer",
      label: "Developer",
      icon: "hammer-wrench",
      values: (work) => asVideoGame(work.externalData)?.developers ?? [],
      searchPlaceholder: "Find a developer",
      order: "popular",
    },
    {
      kind: "choice",
      key: "publisher",
      label: "Publisher",
      icon: "domain",
      values: (work) => asVideoGame(work.externalData)?.publishers ?? [],
      searchPlaceholder: "Find a publisher",
      order: "popular",
    },
    reviewedInFilter,
  ],
  search: searchGames,
  browseTabs: [browseTab("popular"), browseTab("recent"), browseTab("upcoming")],
  browse: browseGames,
  stats: {
    pluralNoun: "Games",
    countLabel: (count) => (count === 1 ? "game played" : "games played"),
    countIcon: "controller-classic-outline",
    shareTitle: "Video Game Club Statistics",
  },
  supportsAwards: false,
  watchProvidersPath: () => undefined,
  supportsRecommendations: true,
  invite: {
    shareText: "Join my club and score the games we play together.",
  },
  display: videoGameDisplay,
  isScoredUnit: () => true,
  makeSimilarity: makeVideoGameSimilarity,
  dailyGame: undefined,
  landingPreview: videoGameLandingPreview,
};
