import { useInfiniteQuery, useQuery } from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { type ClubType } from "@/../lib/types/generated/db";
import { type BrowsePage, clubTypeConfig, type WorkSearchResult } from "@/common/clubType";

export type { WorkSearchResult } from "@/common/clubType";

/**
 * Browse one of a club type's {@link ClubTypeConfig.browseTabs}, a page at a
 * time, from the club type's external source.
 */
export function useBrowse(
  clubType: MaybeRefOrGetter<ClubType>,
  tab: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useInfiniteQuery<BrowsePage>({
    queryKey: computed(() => ["browse", toValue(clubType), toValue(tab)]),
    enabled: () => toValue(enabled),
    queryFn: ({ pageParam = 1, signal }) =>
      clubTypeConfig(toValue(clubType)).browse(toValue(tab), Number(pageParam), signal),
    getNextPageParam: (lastPage) => lastPage.nextPage,
  });
}

/**
 * Search for works to add, dispatching to the right external source via the
 * club type registry. Returns a media-agnostic {@link WorkSearchResult}[].
 */
export function useMediaSearch(
  clubType: MaybeRefOrGetter<ClubType>,
  query: MaybeRefOrGetter<string>,
  enabled: boolean,
) {
  return useQuery<WorkSearchResult[]>({
    queryKey: computed(() => ["media-search", toValue(clubType), toValue(query)]),
    enabled,
    // Each new query is a new key; hold the last results until it answers
    // rather than emptying the grid between them.
    keepPreviousData: true,
    queryFn: async ({ signal }) => {
      const trimmed = toValue(query).trim();
      if (trimmed.length === 0) return [];
      return clubTypeConfig(toValue(clubType)).search(trimmed, signal);
    },
  });
}
