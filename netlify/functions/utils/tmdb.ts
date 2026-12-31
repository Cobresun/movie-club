import axios, { type AxiosResponse } from "axios";

import { hasValue } from "../../../lib/checks/checks.js";
import { selectMajorCastNames } from "../../../lib/movie/majorCast.js";
import { type ExternalWorkData, type WorkListItem } from "../../../lib/types/lists";
import {
  type BaseMovie,
  type DetailedMovie,
  type DetailedMovieData,
  type TMDBConfig,
  type TMDBMovieData,
  type TMDBPageResponse,
} from "../../../lib/types/movie";
import {
  type TMDBTvPageResponse,
  type TMDBTvSeasonData,
  type TMDBTvShowData,
} from "../../../lib/types/tv";

async function makeTMDBApiCall<T>(path: string, params?: Record<string, string>) {
  const tmdbApiKey = process.env.TMDB_API_KEY;
  const searchParams = new URLSearchParams({
    api_key: tmdbApiKey ?? "",
    ...params,
  });
  return axios.get<T>(`https://api.themoviedb.org/3${path}?${searchParams.toString()}`);
}

// The TMDB /configuration response (image base URLs, available sizes) is
// effectively static, so we memoize it at module scope. Netlify keeps function
// containers warm between invocations, which means the awards endpoint — which
// calls getDetailedMovie() once per award category — fetches /configuration at
// most once per container instead of once per category. We cache the promise
// (not just the value) to also dedupe concurrent calls, and reset it on failure
// so a transient error doesn't poison the cache.
let tmdbConfigPromise: Promise<AxiosResponse<TMDBConfig>> | undefined;

async function getTMDBConfig() {
  tmdbConfigPromise ??= makeTMDBApiCall<TMDBConfig>("/configuration").catch((error) => {
    tmdbConfigPromise = undefined;
    throw error;
  });
  return tmdbConfigPromise;
}

export async function getTMDBMovieData(movieId: number): Promise<AxiosResponse<TMDBMovieData>> {
  return makeTMDBApiCall<TMDBMovieData>(`/movie/${movieId}`, {
    append_to_response: "credits,watch/providers",
  });
}

/**
 * A show and its season list, plus the recurring cast and where it streams. One call covers
 * everything cached at show level; episodes come from {@link getTMDBTvSeason}.
 */
export async function getTMDBTvShowData(showId: number): Promise<AxiosResponse<TMDBTvShowData>> {
  return makeTMDBApiCall<TMDBTvShowData>(`/tv/${showId}`, {
    append_to_response: "aggregate_credits,watch/providers",
  });
}

/** One season and every episode TMDB lists for it, in a single response. */
export async function getTMDBTvSeason(
  showId: number,
  seasonNumber: number,
): Promise<AxiosResponse<TMDBTvSeasonData>> {
  return makeTMDBApiCall<TMDBTvSeasonData>(`/tv/${showId}/season/${seasonNumber}`);
}

/** One page of TMDB's "if you liked this" list for a movie, most relevant first. */
export async function getTMDBRecommendations(
  movieId: number,
  page: number,
): Promise<TMDBPageResponse> {
  const { data } = await makeTMDBApiCall<TMDBPageResponse>(`/movie/${movieId}/recommendations`, {
    page: String(page),
  });
  return data;
}

/**
 * One page of every movie on TMDB, most rated first. Vote count tracks how
 * widely a film has been seen rather than how well it is liked, so the top
 * pages are the movies most people would recognise, and new releases climb in
 * as they are watched.
 */
export async function getTMDBMostRated(page: number): Promise<TMDBPageResponse> {
  const { data } = await makeTMDBApiCall<TMDBPageResponse>("/discover/movie", {
    sort_by: "vote_count.desc",
    include_adult: "false",
    include_video: "false",
    page: String(page),
  });
  return data;
}

/** One page of every show on TMDB, most rated first: {@link getTMDBMostRated} for TV. */
export async function getTMDBTvMostRated(page: number): Promise<TMDBTvPageResponse> {
  const { data } = await makeTMDBApiCall<TMDBTvPageResponse>("/discover/tv", {
    sort_by: "vote_count.desc",
    include_adult: "false",
    page: String(page),
  });
  return data;
}

/** Turns a TMDB `poster_path` into a poster URL, w154 unless a smaller `size` will do. */
export async function getTMDBPosterUrlBuilder(
  size: "w92" | "w154" = "w154",
): Promise<(posterPath: string) => string> {
  const configuration = await getTMDBConfig();
  return (posterPath) => `${configuration.data.images.secure_base_url}${size}${posterPath}`;
}

export async function getDetailedMovie<T extends BaseMovie>(
  movies: T[],
): Promise<(T & DetailedMovie)[]> {
  const posterUrl = await getTMDBPosterUrlBuilder();
  return Promise.all(
    movies.map(async (movie) => {
      const response = await getTMDBMovieData(movie.movieId);
      const tmdbData = response.data;

      // Transform TMDBMovieData into DetailedMovieData
      const cast = (tmdbData.credits?.cast ?? []).sort((a, b) => a.order - b.order);
      const actors = cast.map((c) => ({
        name: c.name,
        character: c.character,
        profilePath: c.profile_path ?? undefined,
      }));

      const movieData: DetailedMovieData = {
        kind: "movie",
        actors,
        majorCastNames: selectMajorCastNames(
          cast.map((c) => ({
            name: c.name,
            castOrder: c.order,
            popularity: c.popularity,
          })),
        ),
        adult: tmdbData.adult,
        backdrop_path: tmdbData.backdrop_path,
        budget: tmdbData.budget,
        directors: (tmdbData.credits?.crew ?? [])
          .filter((c) => c.job === "Director")
          .map((c) => ({ name: c.name, profilePath: c.profile_path ?? undefined })),
        genres: tmdbData.genres.map((g) => g.name),
        homepage: tmdbData.homepage,
        id: tmdbData.id,
        imdb_id: tmdbData.imdb_id,
        original_language: tmdbData.original_language,
        original_title: tmdbData.original_title,
        overview: tmdbData.overview,
        popularity: tmdbData.popularity,
        poster_path: tmdbData.poster_path,
        production_companies: tmdbData.production_companies.map((c) => c.name),
        production_countries: tmdbData.production_countries.map((c) => c.name),
        release_date: tmdbData.release_date,
        revenue: tmdbData.revenue,
        runtime: tmdbData.runtime,
        spoken_languages: tmdbData.spoken_languages.map((l) => l.name),
        status: tmdbData.status,
        tagline: tmdbData.tagline,
        title: tmdbData.title,
        video: tmdbData.video,
        vote_average: parseFloat(tmdbData.vote_average),
        vote_count: tmdbData.vote_count,
      };

      return {
        ...movie,
        movieTitle: tmdbData.title,
        movieData,
        posterUrl: posterUrl(tmdbData.poster_path),
      };
    }),
  );
}

export async function getDetailedWorks<T extends WorkListItem>(
  works: T[],
): Promise<(T & ExternalWorkData<TMDBMovieData>)[]> {
  const chunkArray = <Item>(array: Item[], chunkSize: number): Item[][] => {
    const result = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      result.push(array.slice(i, i + chunkSize));
    }
    return result;
  };

  const chunks = chunkArray(works, 50);

  const processedChunks = await Promise.all(
    chunks.map(async (chunk) =>
      Promise.all(
        chunk.map(async (work) => {
          if (!hasValue(work.externalId)) {
            return work;
          }
          const response = await getTMDBMovieData(Number.parseInt(work.externalId, 10));
          return {
            ...work,
            externalData: response.data,
          };
        }),
      ),
    ),
  );

  return processedChunks.flat();
}
