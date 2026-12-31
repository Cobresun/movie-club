import { type BrowsePage, type WorkSearchResult } from "../types";
import { hasValue } from "@/../lib/checks/checks";
import { type TMDBMovieData, type TMDBPageResponse } from "@/../lib/types/movie";
import { http } from "@/common/http";
import { tmdbImageUrl } from "@/common/tmdbImages";
import { searchTmdb } from "@/common/tmdbSearch";

const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY;

export function movieToResult(movie: TMDBMovieData): WorkSearchResult {
  return {
    externalId: String(movie.id),
    title: movie.title,
    subtitle: hasValue(movie.release_date) ? movie.release_date.slice(0, 4) : undefined,
    imageUrl: tmdbImageUrl("w154", movie.poster_path),
  };
}

export async function searchMovies(
  query: string,
  signal?: AbortSignal,
): Promise<WorkSearchResult[]> {
  const movies = await searchTmdb("movie", query, {}, signal);
  return movies.map(movieToResult);
}

/** A page of one of TMDB's movie collections (popular, now playing, …). */
export async function browseMovies(
  collection: string,
  page: number,
  signal?: AbortSignal,
): Promise<BrowsePage> {
  const { data } = await http.get<TMDBPageResponse>(
    `https://api.themoviedb.org/3/movie/${collection}?api_key=${TMDB_KEY}&language=en-US&page=${page}`,
    { signal },
  );
  return {
    results: data.results.map(movieToResult),
    nextPage: data.page < data.total_pages ? data.page + 1 : undefined,
  };
}
