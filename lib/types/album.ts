import { z } from "zod";

/**
 * Album metadata, sourced from Deezer. `kind` makes `DetailedWorkData` a
 * discriminated union, like the other media.
 */
export interface DetailedAlbumData {
  kind: "album";
  title: string;
  /** Credited artists, in credit order. */
  artists: string[];
  genres: string[];
  releaseYear?: number;
  trackCount?: number;
  /** Total running time in minutes. */
  runtime?: number;
}

// --- Deezer API response shapes ---------------------------------------------
// Deezer answers a missing album or a bad request with HTTP 200 and an `error`
// body, so every response is parsed rather than trusted.

const deezerArtistSchema = z.object({
  id: z.number(),
  name: z.string(),
});

/** An album as search results and charts list it. */
const deezerAlbumSummarySchema = z.object({
  id: z.number(),
  title: z.string(),
  cover_medium: z.string().nullish(),
  cover_big: z.string().nullish(),
  record_type: z.string().nullish(),
  nb_tracks: z.number().nullish(),
  release_date: z.string().nullish(),
  artist: deezerArtistSchema.nullish(),
});

export type DeezerAlbumSummary = z.infer<typeof deezerAlbumSummarySchema>;

/** `GET https://api.deezer.com/album/:id` */
export const deezerAlbumSchema = deezerAlbumSummarySchema.extend({
  /** Seconds. */
  duration: z.number().nullish(),
  genres: z.object({ data: z.array(z.object({ name: z.string() })) }).nullish(),
  contributors: z.array(deezerArtistSchema.extend({ role: z.string().nullish() })).nullish(),
});

export type DeezerAlbum = z.infer<typeof deezerAlbumSchema>;

/** `GET https://api.deezer.com/search/album` and `/chart/:genreId/albums` */
export const deezerAlbumPageSchema = z.object({
  data: z.array(deezerAlbumSummarySchema),
  next: z.string().nullish(),
});
