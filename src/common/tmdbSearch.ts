import { type TMDBPageResponse } from "@/../lib/types/movie";
import { type TMDBTvPageResponse } from "@/../lib/types/tv";
import { http } from "@/common/http";

interface TmdbSearchPages {
  movie: TMDBPageResponse;
  tv: TMDBTvPageResponse;
}

/** TMDB's title search; `filter` adds TMDB's own search parameters, such as a year. */
export async function searchTmdb<K extends keyof TmdbSearchPages>(
  kind: K,
  query: string,
  filter: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<TmdbSearchPages[K]["results"]> {
  const { data } = await http.get<TmdbSearchPages[K]>(
    `https://api.themoviedb.org/3/search/${kind}`,
    {
      params: {
        api_key: import.meta.env.VITE_TMDB_API_KEY,
        query,
        include_adult: "false",
        language: "en-US",
        ...filter,
      },
      signal,
    },
  );
  return data.results;
}
