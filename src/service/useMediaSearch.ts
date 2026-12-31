import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { hasValue } from "@/../lib/checks/checks";
import { type ClubType } from "@/../lib/types/generated/db";
import { clubTypeConfig, type WorkSearchResult } from "@/common/clubType";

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
  return useInfiniteQuery({
    queryKey: computed(() => ["browse", toValue(clubType), toValue(tab)]),
    enabled: () => toValue(enabled),
    queryFn: ({ pageParam, signal }) =>
      clubTypeConfig(toValue(clubType)).browse(toValue(tab), pageParam, signal),
    initialPageParam: 1,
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
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useQuery<WorkSearchResult[]>({
    queryKey: computed(() => ["media-search", toValue(clubType), toValue(query)]),
    enabled: () => toValue(enabled),
    // Each new query is a new key; hold the last results until it answers
    // rather than emptying the grid between them.
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const trimmed = toValue(query).trim();
      if (!hasValue(trimmed)) return [];
      return clubTypeConfig(toValue(clubType)).search(trimmed, signal);
    },
  });
}
