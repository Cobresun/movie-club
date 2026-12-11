/**
 * A media-agnostic search result. `externalId` is the provider's stable
 * identifier and `imageUrl` a fully-qualified poster or cover URL, both ready
 * to drop into a ListInsertDto.
 */
export interface WorkSearchResult {
  externalId: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  /** Why the work is being suggested, e.g. "Similar to Parasite". */
  reason?: string;
}

/** One page of a browse tab, and the number of the page after it if there is one. */
export interface BrowsePage {
  results: WorkSearchResult[];
  nextPage?: number;
}

/** The longest search query `GET /api/work-search/:workType` accepts. */
export const WORK_SEARCH_QUERY_MAX_LENGTH = 200;
