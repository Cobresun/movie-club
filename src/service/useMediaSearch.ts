import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/vue-query";
import { type Ref } from "vue";

import { type ClubType } from "@/../lib/types/generated/db";
import { clubTypeConfig, type WorkSearchResult } from "@/common/clubType";

export type { WorkSearchResult } from "@/common/clubType";

/**
 * Browse one of a club type's {@link ClubTypeConfig.browseTabs}, a page at a
 * time, from the club type's external source.
 */
export function useBrowse(clubType: Ref<ClubType>, tab: Ref<string>, enabled: Ref<boolean>) {
  return useInfiniteQuery({
    queryKey: ["browse", clubType, tab],
    enabled,
    queryFn: ({ pageParam, signal }) =>
      clubTypeConfig(clubType.value).browse(tab.value, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => lastPage.nextPage,
  });
}

/**
 * Search for works to add, dispatching to the right external source via the
 * club type registry. Returns a media-agnostic {@link WorkSearchResult}[].
 */
export function useMediaSearch(clubType: ClubType, query: Ref<string>, enabled: boolean) {
  return useQuery<WorkSearchResult[]>({
    queryKey: ["media-search", clubType, query],
    enabled,
    // Each new query is a new key; hold the last results until it answers
    // rather than emptying the grid between them.
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const trimmed = query.value.trim();
      if (trimmed.length === 0) return [];
      return clubTypeConfig(clubType).search(trimmed, signal);
    },
  });
}
