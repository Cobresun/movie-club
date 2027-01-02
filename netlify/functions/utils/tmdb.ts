import axios, { type AxiosResponse, isAxiosError } from "axios";

import { hasValue } from "../../../lib/checks/checks.js";
import { type ExternalWorkData, type WorkListItem } from "../../../lib/types/lists";
import {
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
// containers warm between invocations, so /configuration is fetched at most once
// per container however many posters need a URL. We cache the promise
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

interface TMDBPersonData {
  id: number;
  name: string;
  profile_path: string | null;
}

async function getTMDBPersonData(personId: number): Promise<AxiosResponse<TMDBPersonData>> {
  return makeTMDBApiCall<TMDBPersonData>(`/person/${personId}`);
}

// A movie's title and poster don't change while a container is warm, so each is
// asked for once: open awards pages poll, and a poll must not reach TMDB. That
// includes one TMDB doesn't have (404); any other failure may pass, so it is
// asked for again.
const movieCards = new Map<number, Promise<{ title: string; posterUrl: string }>>();
const personCards = new Map<number, Promise<{ title: string; posterUrl: string }>>();

const isNotFound = (error: unknown) => isAxiosError(error) && error.response?.status === 404;

export function getTMDBMovieCard(movieId: number) {
  const cached = movieCards.get(movieId);
  if (cached) return cached;
  const card = Promise.all([getTMDBPosterUrlBuilder(), getTMDBMovieData(movieId)])
    .then(([posterUrl, { data }]) => ({
      title: data.title,
      posterUrl: hasValue(data.poster_path) ? posterUrl(data.poster_path) : "",
    }))
    .catch((error) => {
      if (!isNotFound(error)) movieCards.delete(movieId);
      throw error;
    });
  movieCards.set(movieId, card);
  return card;
}

export function getTMDBPersonCard(personId: number) {
  const cached = personCards.get(personId);
  if (cached) return cached;
  const card = Promise.all([getTMDBConfig(), getTMDBPersonData(personId)])
    .then(([configuration, { data }]) => ({
      title: data.name,
      posterUrl: hasValue(data.profile_path)
        ? `${configuration.data.images.secure_base_url}w185${data.profile_path}`
        : "",
    }))
    .catch((error) => {
      if (!isNotFound(error)) personCards.delete(personId);
      throw error;
    });
  personCards.set(personId, card);
  return card;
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
