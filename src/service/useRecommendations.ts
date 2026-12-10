import { useQuery } from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { type WorkRecommendation } from "../../lib/types/recommendations";
import { http } from "@/common/http";

export const recommendationsKey = (clubSlug: string) => ["recommendations", clubSlug] as const;

export function useRecommendations(
  clubSlug: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useQuery({
    queryKey: computed(() => recommendationsKey(toValue(clubSlug))),
    enabled: () => toValue(enabled),
    queryFn: async () =>
      (await http.get<WorkRecommendation[]>(`/api/club/${toValue(clubSlug)}/recommendations`)).data,
  });
}
