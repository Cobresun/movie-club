import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryReturnType,
} from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";
import { useToast } from "vue-toastification";

import {
  addCategory,
  addNomination,
  type AwardCategoryInput,
  type AwardsRejection,
  type AwardsState,
  castBallot,
  removeCategory,
  removeNomination,
  renameCategory,
  reorderCategories,
  revealCategory,
} from "../../lib/awards";
import { hasValue, isDefined } from "../../lib/checks/checks.js";
import {
  type AwardNomination,
  AwardNomineeType,
  AwardsStep,
  type AwardYearPeople,
  type ClubAwards,
} from "../../lib/types/awards";
import { useIsInClub } from "./useClub";
import { useUser } from "./useUser";
import { http, type HttpClient, type HttpError, isHttpError } from "@/common/http";
import { useAuthStore } from "@/stores/auth";

const awardYearsKey = (clubSlug: string) => ["awards-years", clubSlug];
const availableYearsKey = (clubSlug: string) => ["awards-available-years", clubSlug];
const awardsKey = (clubSlug: MaybeRefOrGetter<string>, year: MaybeRefOrGetter<string>) => [
  "awards",
  clubSlug,
  year,
];
const awardPeopleKey = (clubSlug: MaybeRefOrGetter<string>, year: MaybeRefOrGetter<string>) => [
  "awards-people",
  clubSlug,
  year,
];

/** Toasts the reason the server refused an awards change. */
function useAwardsErrorToast() {
  const toast = useToast();
  return (error: unknown) => {
    const message = isHttpError<{ error?: string }>(error)
      ? error.response?.data?.error
      : undefined;
    toast.error(message ?? "Something went wrong. Please try again.");
  };
}

export function useAwardYears(
  clubSlug: MaybeRefOrGetter<string>,
): UseQueryReturnType<number[], HttpError> {
  return useQuery({
    queryKey: computed(() => awardYearsKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<number[]>(`/api/club/${toValue(clubSlug)}/awards/years`)).data,
  });
}

/** Years the club reviewed movies in that have no awards yet, newest first. */
export function useAvailableAwardYears(
  clubSlug: MaybeRefOrGetter<string>,
): UseQueryReturnType<number[], HttpError> {
  return useQuery({
    queryKey: computed(() => availableYearsKey(toValue(clubSlug))),
    queryFn: async () =>
      (await http.get<number[]>(`/api/club/${toValue(clubSlug)}/awards/available-years`)).data,
  });
}

/** Actors and directors from movies the club reviewed in `year`. */
export function useAwardYearPeople(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean> = true,
): UseQueryReturnType<AwardYearPeople, HttpError> {
  const auth = useAuthStore();
  const user = useUser();
  return useQuery({
    queryKey: computed(() => awardPeopleKey(toValue(clubSlug), toValue(year))),
    queryFn: async () =>
      (
        await auth.request.get<AwardYearPeople>(
          `/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/people`,
        )
      ).data,
    enabled: computed(() => hasValue(toValue(year)) && isDefined(user.value) && toValue(enabled)),
  });
}

const awardsQuery = (clubSlug: MaybeRefOrGetter<string>, year: MaybeRefOrGetter<string>) => ({
  queryKey: computed(() => awardsKey(toValue(clubSlug), toValue(year))),
  queryFn: async () =>
    (await http.get<ClubAwards>(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}`)).data,
  enabled: computed(() => hasValue(toValue(year))),
});

export const useAwards = (
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
): UseQueryReturnType<ClubAwards, HttpError> => useQuery(awardsQuery(clubSlug, year));

// How often an open page checks on the club: quickly for the few minutes of a
// ceremony, and gently for the days nominating and voting can take.
const CEREMONY_INTERVAL = 2000;
const SEASON_INTERVAL = 10_000;

const liveInterval = (query: { state: { data: ClubAwards | undefined } }) => {
  const awards = query.state.data;
  if (!awards || awards.step === AwardsStep.Completed) return false;
  return awards.step === AwardsStep.Presentation ? CEREMONY_INTERVAL : SEASON_INTERVAL;
};

/**
 * The year, kept in step with what other members do while the page is open.
 * Awards are a live event: when one member moves the club on or reveals a
 * winner, it happens on every screen. Pages in the background don't ask.
 */
export function useLiveAwards(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
): UseQueryReturnType<ClubAwards, HttpError> {
  const isMember = useIsInClub(clubSlug);
  // An answer from before the member's own change was saved would undo it on
  // screen. The year is refetched once it is.
  const saving = useIsMutating({
    mutationKey: computed(() => awardsKey(toValue(clubSlug), toValue(year))),
  });
  return useQuery<ClubAwards, HttpError>({
    ...awardsQuery(clubSlug, year),
    refetchInterval: computed(() =>
      isMember.value && saving.value === 0 ? liveInterval : (false as const),
    ),
  });
}

export function useCreateAwardsYear(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: (input: { year: number; categories: AwardCategoryInput[] }) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/awards`, input),
    onError,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: awardYearsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: availableYearsKey(toValue(clubSlug)) }),
      ]),
  });
}

export function useDeleteAwardsYear(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: () => auth.request.delete(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}`),
    onMutate: async () => {
      const queryKey = awardYearsKey(toValue(clubSlug));
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<number[]>(queryKey);
      queryClient.setQueryData<number[]>(queryKey, (years) =>
        years?.filter((existing) => existing.toString() !== toValue(year)),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (isDefined(context?.previous)) {
        queryClient.setQueryData(awardYearsKey(toValue(clubSlug)), context.previous);
      }
      onError(error);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: awardYearsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: availableYearsKey(toValue(clubSlug)) }),
      ]),
  });
}

/**
 * A change to one year, written to the cache as the member makes it and rolled
 * back if the server refuses. `change` is the same function from `lib/awards`
 * the server applies, so the screen and the stored year can't disagree.
 */
function useYearMutation<TInput>(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
  {
    request,
    change,
  }: {
    request: (api: HttpClient, url: string, input: TInput) => Promise<unknown>;
    change: (awards: ClubAwards, input: TInput) => AwardsState<AwardNomination> | AwardsRejection;
  },
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationKey: computed(() => awardsKey(toValue(clubSlug), toValue(year))),
    mutationFn: (input: TInput) =>
      request(auth.request, `/api/club/${toValue(clubSlug)}/awards/${toValue(year)}`, input),
    // An in-flight fetch of the old year would otherwise land after the
    // optimistic write and undo it on screen.
    onMutate: async (input) => {
      const queryKey = awardsKey(toValue(clubSlug), toValue(year));
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<ClubAwards>(queryKey);
      if (!previous) return { previous };
      const changed = change(previous, input);
      if (!("rejected" in changed)) {
        queryClient.setQueryData<ClubAwards>(queryKey, { ...previous, ...changed });
      }
      return { previous };
    },
    onError: (error, _input, context) => {
      if (isDefined(context?.previous)) {
        queryClient.setQueryData(awardsKey(toValue(clubSlug), toValue(year)), context.previous);
      }
      onError(error);
    },
    // Quick taps overlap. Refetching while a later one is still being saved
    // would briefly show the year without it, so only the last one refetches.
    onSettled: () => {
      const queryKey = awardsKey(toValue(clubSlug), toValue(year));
      if (queryClient.isMutating({ mutationKey: queryKey }) > 1) return;
      queryClient.invalidateQueries({ queryKey }).catch(console.error);
    },
  });
}

export const useUpdateStep = (clubSlug: MaybeRefOrGetter<string>, year: MaybeRefOrGetter<string>) =>
  useYearMutation<AwardsStep>(clubSlug, year, {
    request: (api, url, step) => api.put(`${url}/step`, { step }),
    change: (awards, step) => ({ ...awards, step }),
  });

export const useRevealCategory = (
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) =>
  useYearMutation<string>(clubSlug, year, {
    request: (api, url, awardTitle) => api.post(`${url}/reveal`, { awardTitle }),
    change: revealCategory,
  });

export const useAddCategory = (
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) =>
  useYearMutation<{ title: string; nomineeType?: AwardNomineeType }>(clubSlug, year, {
    request: (api, url, { title, nomineeType = AwardNomineeType.Movie }) =>
      api.post(`${url}/category`, { title, nomineeType }),
    change: (awards, { title, nomineeType = AwardNomineeType.Movie }) =>
      addCategory(awards, title, nomineeType),
  });

export const useReorderCategories = (
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) =>
  useYearMutation<string[]>(clubSlug, year, {
    request: (api, url, categories) => api.put(`${url}/category`, { categories }),
    change: reorderCategories,
  });

export const useRenameCategory = (
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) =>
  useYearMutation<{ awardTitle: string; title: string; nomineeType?: AwardNomineeType }>(
    clubSlug,
    year,
    {
      request: (api, url, input) => api.put(`${url}/category/name`, input),
      change: renameCategory,
    },
  );

export const useDeleteCategory = (
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) =>
  useYearMutation<string>(clubSlug, year, {
    request: (api, url, awardTitle) => api.delete(`${url}/category`, { params: { awardTitle } }),
    change: removeCategory,
  });

export interface NominationCandidateInput {
  nomineeId: number;
  title: string;
  subtitle?: string;
  posterUrl: string;
}

export function useAddNomination(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const user = useUser();
  return useYearMutation<{ awardTitle: string; candidate: NominationCandidateInput }>(
    clubSlug,
    year,
    {
      request: (api, url, { awardTitle, candidate }) =>
        api.post(`${url}/nomination`, { awardTitle, nomineeId: candidate.nomineeId }),
      change: (awards, { awardTitle, candidate }) => {
        if (!user.value) return awards;
        return addNomination(awards, {
          awardTitle,
          userId: user.value.id,
          nominee: {
            nomineeId: candidate.nomineeId,
            title: candidate.title,
            ...(hasValue(candidate.subtitle) ? { subtitle: candidate.subtitle } : {}),
            posterUrl: candidate.posterUrl,
            nominatedBy: [],
            ranking: {},
          },
        });
      },
    },
  );
}

export function useDeleteNomination(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const user = useUser();
  return useYearMutation<{ awardTitle: string; nomineeId: number }>(clubSlug, year, {
    request: (api, url, { awardTitle, nomineeId }) =>
      api.delete(`${url}/nomination/${nomineeId}`, { params: { awardTitle } }),
    change: (awards, input) =>
      user.value ? removeNomination(awards, { ...input, userId: user.value.id }) : awards,
  });
}

export function useSubmitRanking(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const user = useUser();
  return useYearMutation<{ awardTitle: string; nominees: number[] }>(clubSlug, year, {
    request: (api, url, ballot) => api.post(`${url}/ranking`, ballot),
    change: (awards, ballot) =>
      user.value ? castBallot(awards, { ...ballot, userId: user.value.id }) : awards,
  });
}
