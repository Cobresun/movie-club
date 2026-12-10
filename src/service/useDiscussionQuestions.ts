import { useQuery } from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { type DiscussionQuestionsResponse } from "../../lib/types/lists";
import { useAuthStore } from "@/stores/auth";

export function useDiscussionQuestions(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  return useQuery<string[]>({
    queryKey: computed(() => ["discussion-questions", toValue(clubSlug), toValue(workId)]),
    queryFn: async () => {
      const response = await auth.request.post<DiscussionQuestionsResponse>(
        `/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/discussion-questions`,
      );
      return response.data.questions;
    },
    enabled: false,
    staleTime: Infinity,
    cacheTime: 1000 * 60 * 60 * 24 * 7,
    retry: false,
  });
}
