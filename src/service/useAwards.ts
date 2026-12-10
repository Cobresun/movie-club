import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryReturnType,
} from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";
import { useToast } from "vue-toastification";

import { rebalanceSlate } from "../../lib/awards";
import { hasValue, isDefined } from "../../lib/checks/checks.js";
import { type AwardsStep, type ClubAwards } from "../../lib/types/awards";
import { type DetailedReviewListItem, type WorkDataSummary } from "../../lib/types/lists";
import { type DetailedMovieData } from "../../lib/types/movie";
import { useUser } from "./useUser";
import { http, type HttpError, isHttpError } from "@/common/http";
import { asMovie } from "@/common/workDisplay";
import { useAuthStore } from "@/stores/auth";

const awardYearsKey = (clubSlug: string) => ["awards-years", clubSlug];
const availableYearsKey = (clubSlug: string) => ["awards-available-years", clubSlug];
const awardsKey = (clubSlug: string, year: string) => ["awards", clubSlug, year];

function toDetailedMovieData(data: WorkDataSummary | undefined): DetailedMovieData {
  const movie = asMovie(data);
  return {
    kind: "movie",
    majorCastNames: movie?.majorCastNames ?? [],
    directors: movie?.directors ?? [],
    genres: movie?.genres ?? [],
    production_companies: movie?.production_companies ?? [],
    production_countries: movie?.production_countries ?? [],
    actors: [],
    ...(movie ?? {}),
  };
}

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

export function useAwards(
  clubId: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
): UseQueryReturnType<ClubAwards, HttpError> {
  return useQuery({
    queryKey: computed(() => ["awards", toValue(clubId), toValue(year)]),
    queryFn: async () =>
      (await http.get<ClubAwards>(`/api/club/${toValue(clubId)}/awards/${toValue(year)}`)).data,
    enabled: computed(() => hasValue(toValue(year))),
  });
}

export function useCreateAwardsYear(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: (input: { year: number; categories: string[] }) =>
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
      await queryClient.cancelQueries({ queryKey: awardYearsKey(toValue(clubSlug)) });
      queryClient.setQueryData<number[]>(awardYearsKey(toValue(clubSlug)), (years) =>
        years?.filter((existing) => existing.toString() !== toValue(year)),
      );
    },
    onError,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: awardYearsKey(toValue(clubSlug)) }),
        queryClient.invalidateQueries({ queryKey: availableYearsKey(toValue(clubSlug)) }),
      ]),
  });
}

export function useUpdateStep(clubSlug: MaybeRefOrGetter<string>, year: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: (step: AwardsStep) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/step`, { step }),
    // An in-flight fetch of the old step would otherwise land after the
    // optimistic write and put everyone back on the previous phase's page.
    onMutate: async (step) => {
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });
      const previous = queryClient.getQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
      );
      if (isDefined(previous)) {
        queryClient.setQueryData<ClubAwards>(awardsKey(toValue(clubSlug), toValue(year)), {
          ...previous,
          step,
        });
      }
      return { previous };
    },
    onError: (error, _step, context) => {
      if (isDefined(context?.previous)) {
        queryClient.setQueryData(awardsKey(toValue(clubSlug), toValue(year)), context.previous);
      }
      onError(error);
    },
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}

export function useAddCategory(clubSlug: MaybeRefOrGetter<string>, year: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: (title: string) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/category`, {
        title,
      }),
    onMutate: async (title) => {
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });
      queryClient.setQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
        (currentAwards) => {
          if (!currentAwards) return currentAwards;
          return {
            ...currentAwards,
            awards: [...currentAwards.awards, { title, nominations: [] }],
          };
        },
      );
    },
    onError,
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}

export function useReorderCategories(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: (categories: string[]) =>
      auth.request.put(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/category`, {
        categories,
      }),
    onMutate: async (categories) => {
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });
      queryClient.setQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
        (currentAwards) => {
          if (!currentAwards) return currentAwards;
          return {
            ...currentAwards,
            awards: categories
              .map((category) => currentAwards.awards.find((award) => award.title === category))
              .filter(isDefined),
          };
        },
      );
    },
    onError,
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}

export function useDeleteCategory(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: (awardTitle: string) =>
      auth.request.delete(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/category`, {
        params: { awardTitle },
      }),
    onMutate: async (awardTitle) => {
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });
      queryClient.setQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
        (currentAwards) => {
          if (!currentAwards) return currentAwards;
          return {
            ...currentAwards,
            awards: currentAwards.awards.filter((award) => award.title !== awardTitle),
          };
        },
      );
    },
    onError,
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}

export function useAddNomination(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const user = useUser();
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: ({
      awardTitle,
      review,
    }: {
      awardTitle: string;
      review: DetailedReviewListItem;
    }) => {
      if (!isDefined(review.externalId)) {
        throw new Error("External ID not found");
      }
      return auth.request.post(
        `/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/nomination`,
        {
          awardTitle,
          movieId: Number.parseInt(review.externalId, 10),
        },
      );
    },
    onMutate: async ({ awardTitle, review }) => {
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });
      queryClient.setQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
        (currentClubAwards) => {
          const userId = user.value?.id;
          if (!currentClubAwards || !hasValue(userId) || !isDefined(review.externalId)) {
            return currentClubAwards;
          }
          const movieId = Number.parseInt(review.externalId, 10);
          return {
            ...currentClubAwards,
            awards: currentClubAwards.awards.map((award) => {
              if (award.title !== awardTitle) return award;
              const nominations = award.nominations.some(
                (nomination) => nomination.movieId === movieId,
              )
                ? award.nominations.map((nomination) =>
                    nomination.movieId === movieId
                      ? { ...nomination, nominatedBy: [...nomination.nominatedBy, userId] }
                      : nomination,
                  )
                : [
                    ...award.nominations,
                    {
                      movieId,
                      movieTitle: review.title,
                      posterUrl: review.imageUrl ?? "",
                      movieData: toDetailedMovieData(review.externalData),
                      nominatedBy: [userId],
                      ranking: {},
                    },
                  ];
              return { ...award, nominations: rebalanceSlate(award.nominations, nominations) };
            }),
          };
        },
      );
    },
    onError,
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}

export function useDeleteNomination(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const user = useUser();
  const onError = useAwardsErrorToast();

  return useMutation({
    mutationFn: (input: { awardTitle: string; movieId: number }) =>
      auth.request.delete(
        `/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/nomination/${input.movieId}`,
        {
          params: { awardTitle: input.awardTitle },
        },
      ),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });

      queryClient.setQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
        (currentAwards) => {
          if (!currentAwards) return currentAwards;
          return {
            ...currentAwards,
            awards: currentAwards.awards.map((award) => {
              if (award.title !== input.awardTitle) return award;
              const nominations = award.nominations
                .map((nomination) =>
                  nomination.movieId === input.movieId
                    ? {
                        ...nomination,
                        nominatedBy: nomination.nominatedBy.filter(
                          (nominator) => nominator !== user.value?.id,
                        ),
                      }
                    : nomination,
                )
                .filter((nomination) => nomination.nominatedBy.length > 0);
              return { ...award, nominations: rebalanceSlate(award.nominations, nominations) };
            }),
          };
        },
      );
    },
    onError,
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}

export function useSubmitRanking(
  clubSlug: MaybeRefOrGetter<string>,
  year: MaybeRefOrGetter<string>,
) {
  const auth = useAuthStore();
  const user = useUser();
  const queryClient = useQueryClient();
  const onError = useAwardsErrorToast();
  return useMutation({
    mutationFn: ({ awardTitle, movies }: { awardTitle: string; movies: number[] }) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/awards/${toValue(year)}/ranking`, {
        awardTitle,
        movies,
      }),
    // Mirrors the server: each ranked movie records this voter's 1-based rank.
    onMutate: async ({ awardTitle, movies }) => {
      const voter = user.value?.id;
      if (!hasValue(voter)) return;
      await queryClient.cancelQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) });
      const ranks = new Map(movies.map((movieId, index) => [movieId, index + 1]));
      queryClient.setQueryData<ClubAwards>(
        awardsKey(toValue(clubSlug), toValue(year)),
        (current) => {
          if (!current) return current;
          return {
            ...current,
            awards: current.awards.map((award) =>
              award.title === awardTitle
                ? {
                    ...award,
                    nominations: award.nominations.map((nomination) => {
                      const rank = ranks.get(nomination.movieId);
                      return rank === undefined
                        ? nomination
                        : { ...nomination, ranking: { ...nomination.ranking, [voter]: rank } };
                    }),
                  }
                : award,
            ),
          };
        },
      );
    },
    onError,
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: awardsKey(toValue(clubSlug), toValue(year)) })
        .catch(console.error);
    },
  });
}
