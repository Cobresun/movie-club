import { clubScoreFilter, decadePresets, reviewedInFilter } from "../filterOptions";
import { type ClubTypeConfig } from "../types";
import { asAlbum } from "./data";
import { albumDisplay } from "./display";
import { albumLandingPreview } from "./landingPreview";
import { browseAlbums, searchAlbums } from "./search";
import { makeAlbumSimilarity } from "./similarity";
import { ClubType, WorkType } from "@/../lib/types/generated/db";
import { formatRuntime } from "@/common/workDisplay";

export const albumClubConfig: ClubTypeConfig = {
  clubType: ClubType.ALBUM,
  workType: WorkType.ALBUM,
  icon: "album",
  label: "Album club",
  diaryLabel: "Listening diary",
  pluralLabel: "Albums",
  noun: "album",
  finishedVerb: "listened",
  searchHint: "Search for an album to add.",
  searchableFieldsHint: "title, artist, genre, or release year",
  filterOptions: [
    {
      kind: "choice",
      key: "artist",
      label: "Artist",
      icon: "account-music",
      values: (work) => asAlbum(work.externalData)?.artists ?? [],
      searchPlaceholder: "Find an artist",
      order: "popular",
    },
    {
      kind: "choice",
      key: "genre",
      label: "Genre",
      icon: "music-note",
      values: (work) => asAlbum(work.externalData)?.genres ?? [],
      searchPlaceholder: "Find a genre",
      order: "popular",
    },
    clubScoreFilter,
    {
      kind: "range",
      key: "release_year",
      label: "Release year",
      icon: "calendar-range",
      value: (work) => asAlbum(work.externalData)?.releaseYear,
      step: 1,
      bucket: 5,
      format: String,
      presets: decadePresets,
    },
    {
      kind: "range",
      key: "runtime",
      label: "Length",
      icon: "timer-outline",
      value: (work) => asAlbum(work.externalData)?.runtime,
      step: 5,
      bucket: 10,
      format: formatRuntime,
      presets: () => [
        { label: "Short", detail: "under 35m", to: 35 },
        { label: "Epic", detail: "over an hour", from: 60 },
      ],
    },
    reviewedInFilter,
  ],
  search: searchAlbums,
  browseTabs: [
    { key: "top", label: "Top Albums" },
    { key: "picks", label: "Editor's Picks" },
  ],
  browse: browseAlbums,
  stats: {
    pluralNoun: "Albums",
    countLabel: (count) => (count === 1 ? "album listened to" : "albums listened to"),
    countIcon: "album",
    shareTitle: "Album Club Statistics",
  },
  supportsAwards: false,
  watchProvidersPath: () => undefined,
  supportsRecommendations: false,
  invite: {
    shareText: "Join my club and score the albums we listen to together.",
  },
  display: albumDisplay,
  isScoredUnit: () => true,
  makeSimilarity: makeAlbumSimilarity,
  dailyGame: undefined,
  landingPreview: albumLandingPreview,
};
