import { isDefined } from "../../../../lib/checks/checks";
import { type DeezerAlbum, type DeezerAlbumSummary } from "../../../../lib/types/album";
import { type GoogleBooksVolume } from "../../../../lib/types/book";
import {
  type TMDBConfig,
  type TMDBMovieData,
  type TMDBPageResponse,
} from "../../../../lib/types/movie";
import {
  type TMDBTvPageResponse,
  type TMDBTvSeasonData,
  type TMDBTvShowData,
} from "../../../../lib/types/tv";
import { type IgdbGame, type IgdbGameSummary } from "../../utils/providers/igdb";

/**
 * Payload builders for the third-party APIs the backend talks to.
 *
 * The backend HTTP clients are mocked at the network boundary (MSW) rather than
 * by replacing modules, so `utils/tmdb.ts`, `providers/googleBooks.ts` and
 * `utils/gemini.ts` all run for real — request shape, parsing and error
 * handling included. These builders produce the bodies those requests get back.
 *
 * Every field is derived from the external id, so a test can predict what a
 * movie or volume will contain without registering a fixture first.
 */

export const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/";

export function tmdbConfig(): TMDBConfig {
  return {
    images: {
      base_url: "http://image.tmdb.org/t/p/",
      secure_base_url: TMDB_IMAGE_BASE_URL,
      backdrop_sizes: ["w300", "original"],
      logo_sizes: ["w45", "original"],
      poster_sizes: ["w154", "w500", "original"],
      profile_sizes: ["w45", "original"],
      still_sizes: ["w92", "original"],
    },
    change_keys: ["title"],
  };
}

export function tmdbMovie(id: number, overrides: Partial<TMDBMovieData> = {}): TMDBMovieData {
  return {
    adult: false,
    backdrop_path: `/backdrop-${id}.jpg`,
    belongs_to_collection: null,
    budget: 1000 * id,
    credits: {
      cast: [
        {
          id: id * 10 + 1,
          name: `Lead ${id}`,
          character: `Hero ${id}`,
          order: 0,
          profile_path: `/lead-${id}.jpg`,
          popularity: 12,
        },
        {
          id: id * 10 + 2,
          name: `Support ${id}`,
          character: `Sidekick ${id}`,
          order: 1,
          profile_path: null,
          popularity: 1.5,
        },
      ],
      crew: [
        {
          id: id * 10 + 3,
          name: `Director ${id}`,
          job: "Director",
          department: "Directing",
          profile_path: `/director-${id}.jpg`,
        },
        {
          id: id * 10 + 4,
          name: `Composer ${id}`,
          job: "Original Music Composer",
          department: "Sound",
          profile_path: null,
        },
      ],
    },
    genres: [{ id: 18, name: "Drama" }],
    homepage: `https://example.com/movie/${id}`,
    id,
    imdb_id: `tt${String(id).padStart(7, "0")}`,
    original_language: "en",
    original_title: `Movie ${id}`,
    overview: `Overview for movie ${id}`,
    popularity: 12.5,
    poster_path: `/poster-${id}.jpg`,
    production_companies: [
      { id: 1, logo_path: "/logo.png", name: `Studio ${id}`, origin_country: "US" },
    ],
    production_countries: [{ iso_3166_1: "US", name: "United States of America" }],
    release_date: "2001-02-03",
    revenue: 5000 * id,
    runtime: 100 + id,
    spoken_languages: [{ english_name: "English", iso_639_1: "en", name: "English" }],
    status: "Released",
    tagline: `Tagline ${id}`,
    title: `Movie ${id}`,
    video: false,
    // TMDB serves vote_average as a number; the repo's type models it as a
    // string because that is what the numeric column round-trips as.
    vote_average: "7.5",
    vote_count: 900,
    ...overrides,
  };
}

/** A single-page TMDB list response, as `/movie/:id/recommendations` returns. */
export function tmdbPage(results: TMDBMovieData[]): TMDBPageResponse {
  return { page: 1, total_pages: 1, total_results: results.length, results };
}

/** A single-page TMDB TV list response, as `/discover/tv` returns. */
export function tmdbTvPage(shows: TMDBTvShowData[]): TMDBTvPageResponse {
  return {
    page: 1,
    total_pages: 1,
    results: shows.map((show) => ({
      id: show.id,
      name: show.name,
      first_air_date: show.first_air_date,
      poster_path: show.poster_path,
      overview: show.overview,
    })),
  };
}

export function googleBooksVolume(
  volumeId: string,
  overrides: Partial<GoogleBooksVolume["volumeInfo"]> = {},
): GoogleBooksVolume {
  return {
    id: volumeId,
    volumeInfo: {
      title: `Book ${volumeId}`,
      authors: [`Author ${volumeId}`],
      description: `<p>Description for ${volumeId}</p>`,
      publishedDate: "1998-07-02",
      pageCount: 321,
      categories: ["Fiction / Thrillers / Suspense"],
      imageLinks: {
        thumbnail: `http://books.google.com/books/content?id=${volumeId}&zoom=1&edge=curl`,
      },
      ...overrides,
    },
  };
}

/** An album as Deezer's search results and charts list it. */
export function deezerAlbumSummary(
  albumId: number,
  overrides: Partial<DeezerAlbumSummary> = {},
): DeezerAlbumSummary {
  return {
    id: albumId,
    title: `Album ${albumId}`,
    cover_medium: `https://cdn-images.dzcdn.net/images/cover/${albumId}/250x250.jpg`,
    cover_big: `https://cdn-images.dzcdn.net/images/cover/${albumId}/500x500.jpg`,
    record_type: "album",
    nb_tracks: 11,
    artist: { id: albumId + 1, name: `Artist ${albumId}` },
    ...overrides,
  };
}

/**
 * A full Deezer album: two main artists and a featured one, whom the album is
 * not credited to, and 45 minutes 30 seconds of music.
 */
export function deezerAlbum(albumId: number, overrides: Partial<DeezerAlbum> = {}): DeezerAlbum {
  return {
    ...deezerAlbumSummary(albumId),
    release_date: "1997-05-21",
    duration: 2730,
    genres: { data: [{ name: "Rock" }, { name: "Alternative" }] },
    contributors: [
      { id: 1, name: `Artist ${albumId}`, role: "Main" },
      { id: 2, name: `Partner ${albumId}`, role: "Main" },
      { id: 3, name: `Guest ${albumId}`, role: "Featured" },
    ],
    ...overrides,
  };
}

/** Deezer's paged list body: `next` is present while there is another page. */
export function deezerAlbumPage(albums: DeezerAlbumSummary[], next?: string) {
  return { data: albums, ...(isDefined(next) ? { next } : {}) };
}

/** The body shape `utils/gemini.ts` unwraps: JSON-as-text inside a candidate. */
export function geminiJsonResponse(payload: unknown) {
  return {
    candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
  };
}

/**
 * A show with two seasons: season 1 has three episodes, season 2 has two, and
 * TMDB's season 0 carries a special that the show's season list leaves out.
 */
export const TV_SEASON_EPISODE_COUNTS: Record<number, number> = { 0: 1, 1: 3, 2: 2 };

export function tmdbTvShow(id: number, overrides: Partial<TMDBTvShowData> = {}): TMDBTvShowData {
  return {
    id,
    name: `Show ${id}`,
    overview: `Overview of show ${id}`,
    poster_path: `/show-${id}.jpg`,
    backdrop_path: `/backdrop-${id}.jpg`,
    first_air_date: "2022-02-18",
    last_air_date: "2022-04-08",
    status: "Returning Series",
    original_language: "en",
    number_of_seasons: 2,
    number_of_episodes: TV_SEASON_EPISODE_COUNTS[1] + TV_SEASON_EPISODE_COUNTS[2],
    vote_average: 8.4,
    genres: [{ id: 18, name: "Drama" }],
    created_by: [{ id: 1, name: `Creator ${id}`, profile_path: null }],
    networks: [{ id: 2552, name: "Apple TV+", logo_path: null }],
    seasons: Object.entries(TV_SEASON_EPISODE_COUNTS).map(([seasonNumber, episodeCount]) => ({
      season_number: Number(seasonNumber),
      name: Number(seasonNumber) === 0 ? "Specials" : `Season ${seasonNumber}`,
      overview: "",
      poster_path: `/season-${seasonNumber}.jpg`,
      air_date: "2022-02-18",
      episode_count: episodeCount,
    })),
    aggregate_credits: {
      cast: [
        {
          id: 10,
          name: `Lead ${id}`,
          order: 0,
          profile_path: null,
          roles: [{ character: "Mark" }],
        },
      ],
    },
    ...overrides,
  };
}

export function tmdbTvSeason(showId: number, seasonNumber: number): TMDBTvSeasonData {
  const episodeCount = TV_SEASON_EPISODE_COUNTS[seasonNumber] ?? 0;
  return {
    season_number: seasonNumber,
    name: seasonNumber === 0 ? "Specials" : `Season ${seasonNumber}`,
    overview: "",
    poster_path: `/season-${seasonNumber}.jpg`,
    air_date: "2022-02-18",
    episodes: Array.from({ length: episodeCount }, (_, index) => ({
      episode_number: index + 1,
      season_number: seasonNumber,
      name: `Show ${showId} S${seasonNumber}E${index + 1}`,
      overview: `Episode ${index + 1} of season ${seasonNumber}`,
      still_path: `/still-${seasonNumber}-${index + 1}.jpg`,
      air_date: "2022-02-18",
      runtime: 48,
      vote_average: 8.1,
    })),
  };
}

/** The app access token the fake Twitch OAuth endpoint hands out. */
export const IGDB_ACCESS_TOKEN = "test-igdb-access-token";

/** 2017-03-03, as IGDB sends dates: unix seconds. */
export const IGDB_RELEASE_DATE = Date.UTC(2017, 2, 3) / 1000;

/** A game as IGDB lists it in search, browse and `similar_games`. */
export function igdbGameSummary(
  id: number,
  overrides: Partial<IgdbGameSummary> = {},
): IgdbGameSummary {
  return {
    id,
    name: `Game ${id}`,
    first_release_date: IGDB_RELEASE_DATE,
    cover: { image_id: `cover${id}` },
    platforms: [
      { name: "Nintendo Switch", abbreviation: "Switch" },
      { name: "Wii U", abbreviation: "WiiU" },
    ],
    total_rating_count: 100,
    ...overrides,
  };
}

export type IgdbFixtureGame = IgdbGame & { similar_games?: IgdbGameSummary[] };

/**
 * A game with every field the provider caches. IGDB lists two similar games
 * for each, `id * 10 + 1` (more rated) and `id * 10 + 2`.
 */
export function igdbGame(id: number, overrides: Partial<IgdbFixtureGame> = {}): IgdbFixtureGame {
  return {
    id,
    name: `Game ${id}`,
    summary: `Summary of game ${id}`,
    first_release_date: IGDB_RELEASE_DATE,
    aggregated_rating: 91.6,
    genres: [{ name: "Adventure" }, { name: "Role-playing (RPG)" }],
    platforms: [{ name: "Wii U" }, { name: "Nintendo Switch" }],
    involved_companies: [
      { company: { name: `Studio ${id}` }, developer: true, publisher: false },
      { company: { name: "Nintendo" }, developer: true, publisher: true },
    ],
    similar_games: [
      igdbGameSummary(id * 10 + 2, { total_rating_count: 10 }),
      igdbGameSummary(id * 10 + 1, { total_rating_count: 500 }),
    ],
    ...overrides,
  };
}
