import {
  type QueryClient,
  type UseQueryReturnType,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";
import { useToast } from "vue-toastification";

import { ensure, hasValue, isDefined } from "../../lib/checks/checks.js";
import { type StreamingServicesByExternalId } from "../../lib/streamingServices.js";
import { type ClubPreview } from "../../lib/types/club";
import {
  type CastNamesByExternalId,
  type ClubListSummary,
  type DetailedReviewListItem,
  type DetailedWorkData,
  type DetailedWorkListItem,
  type ImportItem,
  type ImportItemsResponse,
  type ListInsertDto,
  type NextWorkResponse,
  type SharedReviewResponse,
  type UserListItemWithSource,
} from "../../lib/types/lists.js";
import { recommendationsKey } from "./useRecommendations";
import { memberScoresKey } from "./useUser";
import { http, type HttpError } from "@/common/http";
import { useAuthStore } from "@/stores/auth";

export const OPTIMISTIC_WORK_ID = "temp";

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const clubListsKey = (clubSlug: string) => ["lists", clubSlug] as const;

export const listKey = (clubSlug: string, listId: string) => ["list", clubSlug, listId] as const;

export const reviewsListKey = (clubSlug: string) => ["list", clubSlug, "reviews"] as const;

export const workDetailsKey = (clubSlug: string, workId: string) =>
  ["workDetails", clubSlug, workId] as const;

const allUserListItemsKey = (clubSlug: string) => ["lists", clubSlug, "all-items"] as const;

const nextWorkKey = (clubSlug: string) => ["nextWork", clubSlug] as const;

// Its own prefix: list mutations that add or remove no work leave it alone.
const castNamesKey = (clubSlug: string) => ["castNames", clubSlug] as const;

const streamingServicesPrefix = (clubSlug: string) => ["streamingServices", clubSlug] as const;

const streamingServicesKey = (clubSlug: string, region: string | undefined) =>
  [...streamingServicesPrefix(clubSlug), region] as const;

/**
 * Puts a work at the top of the reviews page (newest first, as the server
 * orders it) before the write that adds it has landed. It carries the
 * optimistic id until the settle refetch replaces it, so the page shows it as
 * pending rather than letting anyone score a work the server may not have yet.
 */
async function addPendingReview(
  queryClient: QueryClient,
  clubSlug: string,
  work: Omit<DetailedWorkListItem, "id" | "createdDate">,
) {
  await queryClient.cancelQueries({ queryKey: reviewsListKey(clubSlug) });
  queryClient.setQueryData<DetailedReviewListItem[]>(reviewsListKey(clubSlug), (current) =>
    isDefined(current)
      ? [
          {
            ...work,
            id: OPTIMISTIC_WORK_ID,
            createdDate: new Date().toISOString(),
            scores: {},
          },
          ...current,
        ]
      : current,
  );
}

// ---------------------------------------------------------------------------
// Club lists collection (the user lists shown in the list switcher)
// ---------------------------------------------------------------------------

export function useClubLists(
  clubSlug: MaybeRefOrGetter<string>,
): UseQueryReturnType<ClubListSummary[], HttpError> {
  return useQuery({
    queryKey: computed(() => clubListsKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<ClubListSummary[]>(`/api/club/${toValue(clubSlug)}/list`)).data,
  });
}

const TEMP_LIST_ID = "temp-list";

/** A list shown before the server has made it, which can't be changed yet. */
export const isPendingList = (list: { id: string }) => list.id === TEMP_LIST_ID;

export function useCreateList(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) =>
      (
        await auth.request.post<ClubListSummary>(`/api/club/${toValue(clubSlug)}/list`, {
          title,
        })
      ).data,
    onMutate: async (title) => {
      await queryClient.cancelQueries({ queryKey: clubListsKey(toValue(clubSlug)) });
      const previous = queryClient.getQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)));
      queryClient.setQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)), (current) => [
        ...(current ?? []),
        { id: TEMP_LIST_ID, title, itemCount: 0 },
      ]);
      return { previous };
    },
    onError: (_err, _title, context) => {
      if (context?.previous) {
        queryClient.setQueryData(clubListsKey(toValue(clubSlug)), context.previous);
      }
    },
    onSuccess: (newList) => {
      queryClient.setQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)), (current) =>
        current?.map((l) => (isPendingList(l) ? newList : l)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
  });
}

export function useRenameList(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, title }: { listId: string; title: string }) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/list/${listId}`, { title }),
    onMutate: async ({ listId, title }) => {
      await queryClient.cancelQueries({ queryKey: clubListsKey(toValue(clubSlug)) });
      queryClient.setQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)), (current) =>
        current?.map((l) => (l.id === listId ? { ...l, title } : l)),
      );
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
      ]),
  });
}

export function useReorderClubLists(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listIds: string[]) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/list/reorder`, { listIds }),
    onMutate: async (listIds) => {
      await queryClient.cancelQueries({ queryKey: clubListsKey(toValue(clubSlug)) });
      const previous = queryClient.getQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)));
      queryClient.setQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)), (current) => {
        if (!current) return current;
        const byId = new Map(current.map((l) => [l.id, l]));
        return listIds.map((id) => byId.get(id)).filter(isDefined);
      });
      return { previous };
    },
    onError: (_err, _listIds, context) => {
      if (context?.previous) {
        queryClient.setQueryData(clubListsKey(toValue(clubSlug)), context.previous);
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
      ]),
  });
}

export function useDeleteList(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listId: string) =>
      auth.request.delete(`/api/club/${toValue(clubSlug)}/list/${listId}`),
    onMutate: async (listId) => {
      await queryClient.cancelQueries({ queryKey: clubListsKey(toValue(clubSlug)) });
      queryClient.setQueryData<ClubListSummary[]>(clubListsKey(toValue(clubSlug)), (current) =>
        current?.filter((l) => l.id !== listId),
      );
      queryClient.removeQueries({ queryKey: listKey(toValue(clubSlug), listId) });
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: castNamesKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: streamingServicesPrefix(toValue(clubSlug)) }),
      ]),
  });
}

// ---------------------------------------------------------------------------
// Single list (items)
// ---------------------------------------------------------------------------

export function useList(
  clubSlug: MaybeRefOrGetter<string>,
  listId: MaybeRefOrGetter<string>,
): UseQueryReturnType<DetailedWorkListItem[], HttpError> {
  const listIdRef = computed(() => toValue(listId));
  return useQuery({
    queryKey: computed(() => listKey(toValue(clubSlug), listIdRef.value)),
    queryFn: async () =>
      (
        await http.get<DetailedWorkListItem[]>(
          `/api/club/${toValue(clubSlug)}/list/${listIdRef.value}`,
        )
      ).data,
    enabled: () => hasValue(listIdRef.value),
  });
}

export function useAllUserListItems(
  clubSlug: MaybeRefOrGetter<string>,
): UseQueryReturnType<UserListItemWithSource[], HttpError> {
  return useQuery({
    queryKey: computed(() => allUserListItemsKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<UserListItemWithSource[]>(`/api/club/${toValue(clubSlug)}/list/all-items`))
        .data,
  });
}

/**
 * Cast names for every work on the club's lists, keyed by external id. Bulk
 * list payloads leave them out, so the cast filter searches this instead.
 * `enabled` lets a club type whose payloads already carry the names skip it.
 */
export function useCastNames(
  clubSlug: MaybeRefOrGetter<string>,
  enabled: () => boolean,
): UseQueryReturnType<CastNamesByExternalId, HttpError> {
  return useQuery({
    queryKey: computed(() => castNamesKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<CastNamesByExternalId>(`/api/club/${toValue(clubSlug)}/list/cast-names`))
        .data,
    enabled,
  });
}

/**
 * The subscription services every work on the club's lists streams on in
 * `region`, keyed by external id. `enabled` lets a club type whose works have
 * no streaming source skip it.
 */
export function useStreamingServices(
  clubSlug: MaybeRefOrGetter<string>,
  region: MaybeRefOrGetter<string | undefined>,
  enabled: () => boolean,
): UseQueryReturnType<StreamingServicesByExternalId, HttpError> {
  return useQuery({
    queryKey: computed(() => streamingServicesKey(toValue(clubSlug), toValue(region))),
    queryFn: async () =>
      (
        await http.get<StreamingServicesByExternalId>(
          `/api/club/${toValue(clubSlug)}/list/streaming-services`,
          // `enabled` holds the query until there is a region to send.
          { params: { region: ensure(toValue(region)) } },
        )
      ).data,
    enabled: () => hasValue(toValue(region)) && enabled(),
  });
}

/**
 * Full external metadata (including the cast list) for one work. Bulk list
 * payloads carry only summaries, so detail drawers fetch this on demand.
 */
export function useWorkDetails(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
): UseQueryReturnType<DetailedWorkData | null, HttpError> {
  const workIdRef = computed(() => toValue(workId));
  return useQuery({
    queryKey: computed(() => workDetailsKey(toValue(clubSlug), workIdRef.value)),
    queryFn: async () =>
      (
        await http.get<DetailedWorkData | null>(
          `/api/club/${toValue(clubSlug)}/work/${workIdRef.value}/details`,
        )
      ).data,
    // Cast/crew of a released work is effectively immutable; cache it for the
    // session so reopening a drawer doesn't refetch.
    staleTime: Infinity,
    enabled: () => hasValue(workIdRef.value) && workIdRef.value !== OPTIMISTIC_WORK_ID,
  });
}

export function useQueueReview(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({
      workId,
      sourceListId,
      reviewsListId,
    }: {
      workId: string;
      sourceListId?: string;
      reviewsListId: string;
    }) => {
      if (!hasValue(sourceListId)) return undefined;
      if (sourceListId === reviewsListId) return undefined;
      return auth.request.post(
        `/api/club/${toValue(clubSlug)}/list/${sourceListId}/items/${workId}/move`,
        {
          destinationListId: reviewsListId,
        },
      );
    },
    // Both ends of the move: the work leaves its source list and appears,
    // pending, on the reviews page.
    onMutate: async ({ workId, sourceListId, reviewsListId }) => {
      if (!hasValue(sourceListId) || sourceListId === reviewsListId) return;
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey(toValue(clubSlug), sourceListId) }),
        queryClient.cancelQueries({ queryKey: allUserListItemsKey(toValue(clubSlug)) }),
      ]);
      const nextWork = queryClient.getQueryData<NextWorkResponse>(
        nextWorkKey(toValue(clubSlug)),
      )?.work;
      const moving =
        queryClient
          .getQueryData<UserListItemWithSource[]>(allUserListItemsKey(toValue(clubSlug)))
          ?.find((item) => item.id === workId) ??
        queryClient
          .getQueryData<DetailedWorkListItem[]>(listKey(toValue(clubSlug), sourceListId))
          ?.find((item) => item.id === workId) ??
        (nextWork?.id === workId ? nextWork : undefined);
      queryClient.setQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), sourceListId),
        (current) => current?.filter((item) => item.id !== workId),
      );
      queryClient.setQueryData<UserListItemWithSource[]>(
        allUserListItemsKey(toValue(clubSlug)),
        (current) => current?.filter((item) => item.id !== workId),
      );
      if (isDefined(moving)) {
        await addPendingReview(queryClient, toValue(clubSlug), {
          type: moving.type,
          title: moving.title,
          externalId: moving.externalId,
          imageUrl: moving.imageUrl,
          externalData: moving.externalData,
        });
      }
    },
    // The prompt that started this has closed by the time a failure comes back.
    onError: () => toast.error("Failed to add the review. Please try again."),
    onSettled: async (_data, _err, vars) => {
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: allUserListItemsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
      ];
      if (hasValue(vars.sourceListId)) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: listKey(toValue(clubSlug), vars.sourceListId),
          }),
        );
      }
      await Promise.all(invalidations);
    },
  });
}

/**
 * Bring one batch of a member's history from elsewhere onto a list. Nothing
 * is shown before the server answers: an import is a progress bar, not an
 * edit, and the lists refill behind it as each batch lands.
 */
export function useImportItems(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ listId, items }: { listId: string; items: ImportItem[] }) =>
      (
        await auth.request.post<ImportItemsResponse>(
          `/api/club/${toValue(clubSlug)}/list/${listId}/import`,
          { items },
        )
      ).data,
    onSettled: (_data, _error, { listId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: listKey(toValue(clubSlug), listId) }),
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: allUserListItemsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: castNamesKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: memberScoresKey }),
      ]),
  });
}

export function useAddToReviewsList(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({
      insertDto,
      reviewsListId,
    }: {
      insertDto: ListInsertDto;
      reviewsListId: string;
    }) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/list/${reviewsListId}/items`, insertDto),
    onMutate: ({ insertDto }) => addPendingReview(queryClient, toValue(clubSlug), insertDto),
    // The prompt that started this has closed by the time a failure comes back.
    onError: (_error, { insertDto }) =>
      toast.error(`Failed to add "${insertDto.title}". Please try again.`),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: castNamesKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: streamingServicesPrefix(toValue(clubSlug)) }),
      ]),
  });
}

export function useDeleteReview(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ workId, reviewsListId }: { workId: string; reviewsListId: string }) =>
      auth.request.delete(`/api/club/${toValue(clubSlug)}/list/${reviewsListId}/items/${workId}`),
    onMutate: async ({ workId }) => {
      await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
      queryClient.setQueryData<DetailedReviewListItem[]>(
        reviewsListKey(toValue(clubSlug)),
        (current) => current?.filter((item) => item.id !== workId),
      );
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: memberScoresKey }),
        queryClient.invalidateQueries({ queryKey: castNamesKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: streamingServicesPrefix(toValue(clubSlug)) }),
      ]);
    },
  });
}

export function useReviewsList(
  clubSlug: MaybeRefOrGetter<string>,
): UseQueryReturnType<DetailedReviewListItem[], HttpError> {
  return useQuery({
    queryKey: computed(() => reviewsListKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<DetailedReviewListItem[]>(`/api/club/${toValue(clubSlug)}/list/reviews`))
        .data,
  });
}

export function useAddListItem(
  clubSlug: MaybeRefOrGetter<string>,
  listId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (insertDto: ListInsertDto) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/list/${toValue(listId)}/items`, insertDto),
    onMutate: async (insertDto) => {
      await queryClient.cancelQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) });
      queryClient.setQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), toValue(listId)),
        (currentList) => {
          if (!currentList) return currentList;
          return [
            ...currentList,
            {
              id: OPTIMISTIC_WORK_ID,
              type: insertDto.type,
              title: insertDto.title,
              createdDate: new Date().toISOString(),
              externalId: insertDto.externalId,
              imageUrl: insertDto.imageUrl,
            },
          ];
        },
      );
    },
    // Toast lives here (not at the mutate() call site) so it still fires after
    // the Add modal unmounts on close — mutate() callbacks are dropped on unmount.
    onSuccess: (_data, insertDto) => toast.success(`Added "${insertDto.title}" to the list`),
    onError: (_error, insertDto) =>
      toast.error(`Failed to add "${insertDto.title}". Please try again.`),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) }),
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: recommendationsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: castNamesKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: streamingServicesPrefix(toValue(clubSlug)) }),
      ]);
    },
  });
}

export function useDeleteListItem(
  clubSlug: MaybeRefOrGetter<string>,
  listId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workId: string) =>
      auth.request.delete(`/api/club/${toValue(clubSlug)}/list/${toValue(listId)}/items/${workId}`),
    onMutate: async (workId) => {
      if (!workId) return;
      await queryClient.cancelQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) });
      queryClient.setQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), toValue(listId)),
        (currentList) => currentList?.filter((item) => item.id !== workId),
      );
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) }),
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: castNamesKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: streamingServicesPrefix(toValue(clubSlug)) }),
      ]);
    },
  });
}

export function useUpdateAddedBy(
  clubSlug: MaybeRefOrGetter<string>,
  listId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ workId, userId }: { workId: string; userId?: string }) =>
      auth.request.put(
        `/api/club/${toValue(clubSlug)}/list/${toValue(listId)}/items/${workId}/added-by`,
        {
          userId,
        },
      ),
    onMutate: async ({ workId, userId }) => {
      await queryClient.cancelQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) });
      queryClient.setQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), toValue(listId)),
        (currentList) =>
          currentList?.map((item) => (item.id === workId ? { ...item, addedBy: userId } : item)),
      );
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
      ]),
  });
}

export function useReorderList(
  clubSlug: MaybeRefOrGetter<string>,
  listId: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workIds: string[]) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/list/${toValue(listId)}/reorder`, {
        workIds,
      }),
    onMutate: async (workIds) => {
      await queryClient.cancelQueries({
        queryKey: listKey(toValue(clubSlug), toValue(listId)),
      });
      const previousList = queryClient.getQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), toValue(listId)),
      );
      queryClient.setQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), toValue(listId)),
        (currentList) => {
          if (!currentList) return currentList;
          const itemMap = new Map(currentList.map((item) => [item.id, item]));
          return workIds.map((id) => itemMap.get(id)).filter(isDefined);
        },
      );
      return { previousList };
    },
    onError: (_err, _workIds, context) => {
      if (context?.previousList) {
        queryClient.setQueryData(listKey(toValue(clubSlug), toValue(listId)), context.previousList);
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: listKey(toValue(clubSlug), toValue(listId)) }),
  });
}

export function useMoveListItem(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sourceListId,
      destinationListId,
      workId,
    }: {
      sourceListId: string;
      destinationListId: string;
      workId: string;
    }) =>
      auth.request.post(
        `/api/club/${toValue(clubSlug)}/list/${sourceListId}/items/${workId}/move`,
        {
          destinationListId,
        },
      ),
    onMutate: async ({ sourceListId, destinationListId, workId }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey(toValue(clubSlug), sourceListId) }),
        queryClient.cancelQueries({ queryKey: listKey(toValue(clubSlug), destinationListId) }),
      ]);
      const sourceItems = queryClient.getQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), sourceListId),
      );
      const movingItem = sourceItems?.find((item) => item.id === workId);
      queryClient.setQueryData<DetailedWorkListItem[]>(
        listKey(toValue(clubSlug), sourceListId),
        (current) => current?.filter((item) => item.id !== workId),
      );
      if (movingItem) {
        queryClient.setQueryData<DetailedWorkListItem[]>(
          listKey(toValue(clubSlug), destinationListId),
          (current) => (current ? [...current, movingItem] : [movingItem]),
        );
        // The reviews page reads its own richer shape, not the list's.
        if (
          queryClient.getQueryData<ClubPreview>(["club", toValue(clubSlug)])?.reviewsListId ===
          destinationListId
        ) {
          await addPendingReview(queryClient, toValue(clubSlug), {
            type: movingItem.type,
            title: movingItem.title,
            externalId: movingItem.externalId,
            imageUrl: movingItem.imageUrl,
            externalData: movingItem.externalData,
          });
        }
      }
    },
    onSettled: async (_data, _err, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: listKey(toValue(clubSlug), vars.sourceListId),
        }),
        queryClient.invalidateQueries({
          queryKey: listKey(toValue(clubSlug), vars.destinationListId),
        }),
        queryClient.invalidateQueries({ queryKey: clubListsKey(toValue(clubSlug)) }),
        // The reviews page uses a separate cached shape keyed by
        // reviewsListKey; invalidate it so moving an item into the reviews
        // system list makes the review appear there.
        queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
      ]);
    },
  });
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

function useNextWorkQuery<T>(
  clubSlug: MaybeRefOrGetter<string>,
  select: (response: NextWorkResponse) => T,
) {
  return useQuery({
    queryKey: computed(() => nextWorkKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<NextWorkResponse>(`/api/club/${toValue(clubSlug)}/nextWork`)).data,
    select,
  });
}

/** The id of the work the club has pinned as next, wherever it is. */
export function useNextWork(clubSlug: MaybeRefOrGetter<string>) {
  return useNextWorkQuery(clubSlug, (response) => response.workId ?? null);
}

/** The pinned work as it sits on the topmost user list it is on, if any. */
export function useNextWorkItem(clubSlug: MaybeRefOrGetter<string>) {
  return useNextWorkQuery(clubSlug, (response) => response.work);
}

export function useSetNextWork(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workId: string) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/nextWork`, { workId }),
    onMutate: async (workId) => {
      if (!workId) return;
      await queryClient.cancelQueries({ queryKey: nextWorkKey(toValue(clubSlug)) });
      queryClient.setQueryData<NextWorkResponse>(nextWorkKey(toValue(clubSlug)), (current) => ({
        workId,
        work: current?.work?.id === workId ? current.work : undefined,
      }));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
  });
}

export function useClearNextWork(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => auth.request.delete(`/api/club/${toValue(clubSlug)}/nextWork`),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: nextWorkKey(toValue(clubSlug)) });
      queryClient.setQueryData<NextWorkResponse>(nextWorkKey(toValue(clubSlug)), {});
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: nextWorkKey(toValue(clubSlug)) }),
  });
}

export function useSharedReview(
  clubSlug: MaybeRefOrGetter<string>,
  workId: MaybeRefOrGetter<string>,
): UseQueryReturnType<SharedReviewResponse, HttpError> {
  return useQuery({
    queryKey: computed(() => ["sharedReview", toValue(clubSlug), toValue(workId)]),
    queryFn: async () =>
      (
        await http.get<SharedReviewResponse>(
          `/api/club/${toValue(clubSlug)}/reviews/${toValue(workId)}/shared`,
        )
      ).data,
  });
}

/**
 * Updates a review item's added-date. Reviews live on the system reviews
 * list, so the caller passes the resolved reviews list ID.
 */
export function useUpdateAddedDate(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      listId,
      workId,
      addedDate,
    }: {
      listId: string;
      workId: string;
      addedDate: string;
    }) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/list/${listId}/items/${workId}/added-date`, {
        addedDate,
      }),
    onMutate: async ({ workId, addedDate }) => {
      await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
      queryClient.setQueryData<DetailedReviewListItem[]>(
        reviewsListKey(toValue(clubSlug)),
        (currentList) => {
          if (!currentList) return currentList;
          return currentList.map((item) =>
            item.id === workId ? { ...item, createdDate: addedDate } : item,
          );
        },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
  });
}

/** {@link useUpdateAddedBy} for a work on the reviews list, whose items live in their own cache. */
export function useUpdateReviewAddedBy(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ listId, workId, userId }: { listId: string; workId: string; userId?: string }) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/list/${listId}/items/${workId}/added-by`, {
        userId,
      }),
    onMutate: async ({ workId, userId }) => {
      await queryClient.cancelQueries({ queryKey: reviewsListKey(toValue(clubSlug)) });
      queryClient.setQueryData<DetailedReviewListItem[]>(
        reviewsListKey(toValue(clubSlug)),
        (currentList) =>
          currentList?.map((item) => (item.id === workId ? { ...item, addedBy: userId } : item)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: reviewsListKey(toValue(clubSlug)) }),
  });
}
