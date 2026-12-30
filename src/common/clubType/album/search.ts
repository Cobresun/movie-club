import { type BrowsePage, type WorkSearchResult } from "../types";
import { WorkType } from "@/../lib/types/generated/db";
import { WORK_SEARCH_QUERY_MAX_LENGTH } from "@/../lib/types/search";
import { http } from "@/common/http";

// Deezer sends no CORS headers, so album search and browse go through our
// backend rather than straight to the source.
const WORK_SEARCH_URL = `/api/work-search/${WorkType.ALBUM}`;

export async function searchAlbums(
  query: string,
  signal?: AbortSignal,
): Promise<WorkSearchResult[]> {
  const { data } = await http.get<WorkSearchResult[]>(WORK_SEARCH_URL, {
    params: { q: query.slice(0, WORK_SEARCH_QUERY_MAX_LENGTH) },
    signal,
  });
  return data;
}

/** A page of one of Deezer's album lists: the charts or the editor's picks. */
export async function browseAlbums(
  tab: string,
  page: number,
  signal?: AbortSignal,
): Promise<BrowsePage> {
  const { data } = await http.get<BrowsePage>(`${WORK_SEARCH_URL}/browse/${tab}`, {
    params: { page: String(page) },
    signal,
  });
  return data;
}
