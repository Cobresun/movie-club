import { type BrowsePage, type WorkSearchResult } from "../types";
import { type GameBrowsePage, type GameSearchResult } from "@/../lib/types/game";
import { http } from "@/common/http";

function gameToResult({ coverUrl, ...game }: GameSearchResult): WorkSearchResult {
  return { ...game, imageUrl: coverUrl };
}

// IGDB answers only server-side requests, so the add modal searches and
// browses games through our own API rather than the source itself.
export async function searchGames(
  query: string,
  signal?: AbortSignal,
): Promise<WorkSearchResult[]> {
  const { data } = await http.get<GameSearchResult[]>("/api/game/search", {
    signal,
    params: { q: query },
  });
  return data.map(gameToResult);
}

export async function browseGames(
  tab: string,
  page: number,
  signal?: AbortSignal,
): Promise<BrowsePage> {
  const { data } = await http.get<GameBrowsePage>(`/api/game/browse/${tab}/${page}`, { signal });
  return { results: data.results.map(gameToResult), nextPage: data.nextPage };
}
