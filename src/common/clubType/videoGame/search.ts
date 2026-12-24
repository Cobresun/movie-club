import { type BrowsePage, type WorkSearchResult } from "../types";
import {
  type VideoGameBrowsePage,
  type VideoGameSearchResult,
  videoGameSearchQuerySchema,
} from "@/../lib/types/videoGame";
import { http } from "@/common/http";

function gameToResult({ coverUrl, ...game }: VideoGameSearchResult): WorkSearchResult {
  return { ...game, imageUrl: coverUrl };
}

// IGDB answers only server-side requests, so the add modal searches and
// browses games through our own API rather than the source itself.
export async function searchGames(
  query: string,
  signal?: AbortSignal,
): Promise<WorkSearchResult[]> {
  const q = videoGameSearchQuerySchema.safeParse(query);
  // No game's title is longer than the server accepts, so such a query finds nothing.
  if (!q.success) return [];
  const { data } = await http.get<VideoGameSearchResult[]>("/api/video-game/search", {
    signal,
    params: { q: q.data },
  });
  return data.map(gameToResult);
}

export async function browseGames(
  tab: string,
  page: number,
  signal?: AbortSignal,
): Promise<BrowsePage> {
  const { data } = await http.get<VideoGameBrowsePage>(`/api/video-game/browse/${tab}/${page}`, {
    signal,
  });
  return { results: data.results.map(gameToResult), nextPage: data.nextPage };
}
