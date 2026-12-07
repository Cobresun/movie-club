import { useQuery } from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { type FunFact, type FunFactsResponse } from "../../lib/types/lists";
import { useAuthStore } from "@/stores/auth";

/**
 * Generated on request only: each fetch is a Gemini call, so the query stays
 * disabled until `refetch()`.
 */
export function useFunFacts(clubSlug: MaybeRefOrGetter<string>, workId: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  return useQuery<FunFact[]>({
    queryKey: computed(() => ["fun-facts", toValue(clubSlug), toValue(workId)]),
    queryFn: async () => {
      const response = await auth.request.post<FunFactsResponse>(
        `/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/fun-facts`,
      );
      return response.data.facts;
    },
    enabled: false,
    staleTime: Infinity,
    cacheTime: 1000 * 60 * 60 * 24 * 7,
    retry: false,
  });
}
