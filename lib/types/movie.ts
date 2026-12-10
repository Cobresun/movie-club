import { type CastMember, type TMDBWatchProviderResults } from "./tmdb";

export interface BaseMovie {
  movieId: number;
}

export interface DetailedMovie extends BaseMovie {
  movieTitle: string;
  posterUrl: string;
  movieData: DetailedMovieData;
}

export interface TMDBGenre {
  id: number;
  name: string;
}

export interface TMDBCastMember {
  id: number;
  name: string;
  character: string;
  order: number;
  profile_path: string | null;
  /** The actor's current global TMDB popularity — a recognizability signal,
   * independent of their billing position within this film. */
  popularity: number;
}

export interface TMDBCrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
  profile_path: string | null;
}

export interface TMDBCredits {
  cast: TMDBCastMember[];
  crew: TMDBCrewMember[];
}

export interface TMDBMovieCollection {
  id: number;
  name: string;
}

export interface TMDBMovieData {
  adult: boolean;
  backdrop_path: string;
  belongs_to_collection: TMDBMovieCollection | null;
  budget: number;
  credits?: TMDBCredits;
  /** Appended to the details request (`append_to_response`). */
  "watch/providers"?: TMDBWatchProviderResults;
  genres: TMDBGenre[];
  homepage: string;
  id: number;
  imdb_id: string;
  original_language: string;
  original_title: string;
  overview: string;
  popularity: number;
  poster_path: string;
  production_companies: ProductionCompany[];
  production_countries: ProductionCountry[];
  release_date: string;
  revenue: number;
  runtime: number;
  spoken_languages: Language[];
  status: string;
  tagline: string;
  title: string;
  video: boolean;
  vote_average: string;
  vote_count: number;
}

/**
 * The list-payload shape of movie metadata. Bulk payloads grow with the club,
 * so list/review endpoints ship only what a card, a filter or a statistic
 * reads from every work at once. The cast and the long-form text are fetched
 * on demand: per work (detail drawer), or in bulk as names (the cast filter)
 * and as full cast lists (statistics leaderboards).
 */
export interface MovieDataSummary {
  kind: "movie";
  // Aggregated relations: the mapper always defaults these to [], so they are
  // never absent.
  /** Billed-order names of the *major* cast only — top-billed or a popularity
   * star (see `lib/movie/majorCast.ts`). A pre-filtered subset of the full cast
   * so the review spotlight's "Familiar face" fact tracks recurring prominent
   * actors, not incidental bit-parts, without shipping per-actor popularity. */
  majorCastNames: string[];
  directors: { name: string; profilePath: string | null }[];
  genres: string[];
  production_companies: string[];
  production_countries: string[];
  /** Subscription services in the viewer's country, which the streaming
   * filter offers. The client merges them in from the club's streaming index
   * (`GET /api/club/:clubSlug/list/streaming-services`); no endpoint serves them here. */
  streamingServices?: string[];
  // Everything below comes from nullable `movie_details` columns, which the
  // mapper coerces null -> undefined, so each is optional. A few (id, title,
  // vote_count, video, spoken_languages, original_title) aren't read by the
  // list/review provider mapper at all and are only populated by the richer
  // full-TMDB fetch used by awards.
  adult?: boolean;
  backdrop_path?: string;
  budget?: number;
  /** The TMDB collection (franchise) the movie belongs to, if any. */
  collection?: TMDBMovieCollection;
  id?: number;
  imdb_id?: string;
  original_language?: string;
  original_title?: string;
  popularity?: number;
  poster_path?: string;
  release_date?: string;
  revenue?: number;
  runtime?: number;
  spoken_languages?: string[];
  status?: string;
  title?: string;
  video?: boolean;
  vote_average?: number;
  vote_count?: number;
}

/** A movie summary with its billed-order cast names attached, which the cast
 * filter searches. The client merges them in from the club's cast-names index
 * (`GET /api/club/:clubSlug/list/cast-names`); no endpoint serves this shape. */
export interface MovieDataWithCastNames extends MovieDataSummary {
  castNames: string[];
}

/** Full movie metadata: the summary plus its long-form text and the complete
 * cast list. Served by the per-work details endpoint and the shared-review
 * page, never by bulk list endpoints. */
export interface DetailedMovieData extends MovieDataSummary {
  homepage?: string;
  overview?: string;
  tagline?: string;
  actors: CastMember[];
}

export interface ProductionCompany {
  id: number;
  logo_path: string;
  name: string;
  origin_country: string;
}

export interface ProductionCountry {
  iso_3166_1: string;
  name: string;
}

export interface Language {
  english_name: string;
  iso_639_1: string;
  name: string;
}

export interface TMDBPageResponse {
  results: TMDBMovieData[];
  page: number;
  total_pages: number;
  total_results: number;
}

export interface TMDBConfig {
  images: {
    base_url: string;
    secure_base_url: string;
    backdrop_sizes: string[];
    logo_sizes: string[];
    poster_sizes: string[];
    profile_sizes: string[];
    still_sizes: string[];
  };
  change_keys: string[];
}
