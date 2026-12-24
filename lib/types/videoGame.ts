import { z } from "zod";

/**
 * Video game metadata, sourced from IGDB. The `kind` discriminant mirrors the
 * other media shapes so `DetailedWorkData` stays a discriminated union and UI
 * components can narrow on `externalData.kind`. A game's `work.external_id` is
 * its IGDB game id.
 */
export interface DetailedVideoGameData {
  kind: "videoGame";
  title: string;
  /** IGDB's summary of the game. Long-form, so the bulk summary omits it. */
  summary?: string;
  /** First release date anywhere, "YYYY-MM-DD". */
  releaseDate?: string;
  genres: string[];
  platforms: string[];
  developers: string[];
  publishers: string[];
  /** IGDB's aggregated critic rating, 0–100. */
  criticRating?: number;
}

/** The bulk-payload variant of {@link DetailedVideoGameData}: no long-form text. */
export type VideoGameDataSummary = Omit<DetailedVideoGameData, "summary">;

/**
 * One game offered by the add modal's search or browse
 * (`GET /api/video-game/search?q=`, `GET /api/video-game/browse/:tab/:page`). IGDB can
 * only be reached server-side, so unlike TMDB and Google Books the client
 * searches through these endpoints.
 */
export interface VideoGameSearchResult {
  /** IGDB game id. */
  externalId: string;
  title: string;
  /** Release year and platforms, e.g. "2017 · Switch". */
  subtitle?: string;
  coverUrl?: string;
}

/** What the search accepts as `q`. The client checks it too, before asking. */
export const videoGameSearchQuerySchema = z.string().trim().min(1).max(200);

/** The tabs `GET /api/video-game/browse/:tab/:page` serves. */
export const VIDEO_GAME_BROWSE_TABS = ["popular", "recent", "upcoming"] as const;
export type VideoGameBrowseTab = (typeof VIDEO_GAME_BROWSE_TABS)[number];

/** One page of a browse tab; `nextPage` is absent on the last one. */
export interface VideoGameBrowsePage {
  results: VideoGameSearchResult[];
  nextPage?: number;
}
