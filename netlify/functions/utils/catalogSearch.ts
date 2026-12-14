import { WorkType } from "../../../lib/types/generated/db";
import { type BrowsePage, type WorkSearchResult } from "../../../lib/types/search";
import { browseDeezerAlbums, searchDeezerAlbums } from "./providers/deezer";

/**
 * Search and browse for works to add, served by the `work-search` function for
 * media whose source a browser cannot call directly (it sends no CORS
 * headers).
 */
export interface CatalogSearch {
  search: (query: string) => Promise<WorkSearchResult[]>;
  /** One page of a browse tab (pages count from 1), or undefined for a tab the source lacks. */
  browse: (tab: string, page: number) => Promise<BrowsePage | undefined>;
}

/** The work types searched through the backend. A type left out is searched by the client. */
export const catalogSearches: Partial<Record<WorkType, CatalogSearch>> = {
  [WorkType.ALBUM]: { search: searchDeezerAlbums, browse: browseDeezerAlbums },
};
