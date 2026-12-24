import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from "vue";
import { useRoute, useRouter } from "vue-router";

import { hasValue, isDefined } from "../../lib/checks/checks.js";
import {
  type ClubInviteDetails,
  type ClubPreview,
  type ClubSettingsUpdate,
  type ClubSlugResponse,
  type CreatedClubResponse,
  DEFAULT_CLUB_SETTINGS,
  type InviteTokenResponse,
  type Member,
} from "../../lib/types/club";
import { type ClubType } from "../../lib/types/generated/db";
import { clearLastClubSlug, getLastClubSlug } from "../common/composables/useLastClubSlug";
import { reviewsListKey } from "./useList";
import { useUserClubs } from "./useUser";
import { http } from "@/common/http";
import { useAuthStore } from "@/stores/auth";

const userClubsKey = ["user", "clubs"] as const;

const fetchClub = async (clubSlug: string) =>
  (await http.get<ClubPreview>(`/api/club/${clubSlug}`)).data;

export function useClub(clubSlug: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient();
  return useQuery<ClubPreview>({
    queryKey: computed(() => ["club", toValue(clubSlug)]),
    queryFn: async () => fetchClub(toValue(clubSlug)),
    // A member only reaches a club page once the clubs list has confirmed
    // they belong to it, and that list holds this same preview. Starting from
    // it means the page (whose layout hangs on the club's type) renders
    // without waiting on a request for what is already known; the request
    // still goes out and replaces it. A visitor on a shared page has no such
    // entry and loads as usual.
    initialData: () =>
      queryClient
        .getQueryData<ClubPreview[]>(userClubsKey)
        ?.find((club) => club.slug === toValue(clubSlug)),
  });
}

export function useReviewsListId(
  clubSlug: MaybeRefOrGetter<string>,
): ComputedRef<string | undefined> {
  const { data: club } = useClub(clubSlug);
  return computed(() => club.value?.reviewsListId);
}

export function useCreateClub() {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      clubName,
      members,
      type,
      personal,
    }: {
      clubName: string;
      /** Left empty for a diary, whose one member is whoever creates it. */
      members: string[];
      type: ClubType;
      personal: boolean;
    }) =>
      auth.request.post<CreatedClubResponse>(`/api/club`, {
        name: clubName,
        members,
        type,
        personal,
      }),
    // The response names the new club, so the membership list can carry it
    // before the refetch lands and the club's route guard lets the owner
    // straight in.
    onSuccess: ({ data }, { clubName, type, personal }) => {
      queryClient.setQueryData<ClubPreview[]>(userClubsKey, (current) => [
        ...(current ?? []),
        {
          clubId: data.clubId,
          clubName,
          slug: data.slug,
          slugUpdatedAt: undefined,
          type,
          personal,
          settings: DEFAULT_CLUB_SETTINGS,
        },
      ]);
      queryClient.invalidateQueries({ queryKey: userClubsKey }).catch(console.error);
    },
  });
}

export function useMembers(clubSlug: MaybeRefOrGetter<string>) {
  const slug = computed(() => toValue(clubSlug));
  return useQuery<Member[]>({
    queryKey: computed(() => ["members", slug.value]),
    queryFn: async () => (await http.get<Member[]>(`/api/club/${slug.value}/members`)).data,
    enabled: () => slug.value !== "",
  });
}

export function useClubSlug(): string {
  const route = useRoute();
  if (!Array.isArray(route.params.clubSlug) && hasValue(route.params.clubSlug)) {
    return route.params.clubSlug;
  }
  throw Error("This route does not include a clubSlug");
}

export function useIsInClub(clubSlug: MaybeRefOrGetter<string>) {
  const { data: clubs, isPending } = useUserClubs();
  const isUserInClub = computed(() => {
    const slug = toValue(clubSlug);
    return isPending.value ? false : (clubs.value?.some((club) => club.slug === slug) ?? false);
  });
  return isUserInClub;
}

export function useLeaveClub(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => auth.request.delete(`/api/club/${toValue(clubSlug)}/members/self`),
    onSuccess: () => {
      const slug = toValue(clubSlug);
      queryClient.setQueryData<ClubPreview[]>(userClubsKey, (current) =>
        current?.filter((club) => club.slug !== slug),
      );
      // Clear lastClubSlug so the Clubs guard doesn't redirect back to the left club
      if (getLastClubSlug() === slug) {
        clearLastClubSlug();
      }
      // Revalidate only once the Clubs guard has read the list above: started
      // first, the refetch is what that guard would sit waiting for.
      router
        .push({ name: "Clubs" })
        .then(() => queryClient.invalidateQueries({ queryKey: userClubsKey }))
        .catch(console.error);
    },
  });
}

export function useJoinClub(inviteToken: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      auth.request.post(`/api/club/join`, {
        token: toValue(inviteToken),
        userId: auth.user?.id,
      }),
    // Navigation to the joined club is handled by JoinClubView, which reacts
    // to the membership list gaining the club. The invite page already holds
    // the club's preview, so the list carries it before the refetch lands.
    onSuccess: () => {
      const invited = queryClient.getQueryData<ClubInviteDetails>([
        "club-details",
        toValue(inviteToken),
      ]);
      if (isDefined(invited)) {
        const { expiresAt: _expiresAt, ...joined } = invited;
        queryClient.setQueryData<ClubPreview[]>(userClubsKey, (current) =>
          current?.some((club) => club.clubId === joined.clubId) === true
            ? current
            : [...(current ?? []), joined],
        );
        // A list fetched as a visitor has no emails, and not the new member.
        queryClient.invalidateQueries({ queryKey: ["members", joined.slug] }).catch(console.error);
      }
      queryClient.invalidateQueries({ queryKey: userClubsKey }).catch(console.error);
    },
  });
}

export function useClubDetails(inviteToken: MaybeRefOrGetter<string>) {
  return useQuery<ClubInviteDetails>({
    queryKey: computed(() => ["club-details", toValue(inviteToken)]),
    queryFn: async () => {
      try {
        const response = await http.get<ClubInviteDetails>(
          `/api/club/joinInfo/${toValue(inviteToken)}`,
        );
        return response.data;
      } catch (error) {
        console.error("Error fetching club details:", error);
        throw error;
      }
    },
  });
}

export function useRemoveMember(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (memberId: string) =>
      auth.request.delete(`/api/club/${toValue(clubSlug)}/members/${memberId}`),
    onMutate: async (memberId) => {
      await queryClient.cancelQueries({ queryKey: ["members", toValue(clubSlug)] });
      const previous = queryClient.getQueryData<Member[]>(["members", toValue(clubSlug)]);
      queryClient.setQueryData<Member[]>(["members", toValue(clubSlug)], (current) =>
        current?.filter((member) => member.id !== memberId),
      );
      return { previous };
    },
    onError: (_error, _memberId, context) => {
      if (isDefined(context?.previous)) {
        queryClient.setQueryData(["members", toValue(clubSlug)], context.previous);
      }
    },
    onSettled: () => {
      queryClient
        .invalidateQueries({ queryKey: ["members", toValue(clubSlug)] })
        .catch(console.error);
      queryClient
        .invalidateQueries({
          queryKey: reviewsListKey(toValue(clubSlug)),
        })
        .catch(console.error);
    },
  });
}

export function useInviteToken(clubSlug: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => ["invite-token", toValue(clubSlug)]),
    queryFn: async () => {
      const response = await http.post<InviteTokenResponse>(
        `/api/club/${toValue(clubSlug)}/invite`,
      );
      return response.data.token;
    },
  });
}

/** Settings live on the club preview, both the club's own and its entry in the clubs list. */
export function useUpdateClubSettings(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const clubKey = () => ["club", toValue(clubSlug)];

  const withUpdate = (club: ClubPreview, update: ClubSettingsUpdate): ClubPreview => ({
    ...club,
    settings: { ...club.settings, features: { ...club.settings.features, ...update.features } },
  });

  return useMutation({
    mutationFn: (newSettings: ClubSettingsUpdate) =>
      auth.request.post(`/api/club/${toValue(clubSlug)}/settings`, newSettings),
    onMutate: async (newSettings: ClubSettingsUpdate) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: clubKey(), exact: true }),
        queryClient.cancelQueries({ queryKey: userClubsKey }),
      ]);
      const previousClub = queryClient.getQueryData<ClubPreview>(clubKey());
      const previousClubs = queryClient.getQueryData<ClubPreview[]>(userClubsKey);
      if (isDefined(previousClub)) {
        queryClient.setQueryData<ClubPreview>(clubKey(), withUpdate(previousClub, newSettings));
      }
      queryClient.setQueryData<ClubPreview[]>(userClubsKey, (current) =>
        current?.map((club) =>
          club.slug === toValue(clubSlug) ? withUpdate(club, newSettings) : club,
        ),
      );
      return { previousClub, previousClubs };
    },
    onError: (_error, _variables, context) => {
      if (isDefined(context?.previousClub)) {
        queryClient.setQueryData(clubKey(), context.previousClub);
      }
      if (isDefined(context?.previousClubs)) {
        queryClient.setQueryData(userClubsKey, context.previousClubs);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: clubKey(), exact: true }).catch(console.error);
      queryClient.invalidateQueries({ queryKey: userClubsKey }).catch(console.error);
    },
  });
}

export function useUpdateClubSlug(clubSlug: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: (newSlug: string) =>
      auth.request.put<ClubSlugResponse>(`/api/club/${toValue(clubSlug)}/slug`, {
        slug: newSlug,
      }),
    onSuccess: (response) => {
      const newSlug = response.data.slug;
      // The club guard on the new URL checks membership by slug, so the list
      // has to know the new one before the push rather than after a refetch.
      queryClient.setQueryData<ClubPreview[]>(userClubsKey, (current) =>
        current?.map((club) =>
          club.slug === toValue(clubSlug) ? { ...club, slug: newSlug } : club,
        ),
      );
      const previewed = queryClient.getQueryData<ClubPreview>(["club", toValue(clubSlug)]);
      if (isDefined(previewed)) {
        queryClient.setQueryData<ClubPreview>(["club", newSlug], { ...previewed, slug: newSlug });
      }

      const currentRoute = router.currentRoute.value;
      router
        .push({
          name: currentRoute.name ?? undefined,
          params: { ...currentRoute.params, clubSlug: newSlug },
        })
        .then(() =>
          Promise.all([
            queryClient.invalidateQueries({ queryKey: ["club"] }),
            queryClient.invalidateQueries({ queryKey: userClubsKey }),
          ]),
        )
        .catch(console.error);
    },
  });
}

export function useUpdateClubName(clubId: MaybeRefOrGetter<string>) {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => auth.request.put(`/api/club/${toValue(clubId)}/name`, { name }),
    onMutate: async (name) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["club", toValue(clubId)], exact: true }),
        queryClient.cancelQueries({ queryKey: userClubsKey }),
      ]);
      const previousClub = queryClient.getQueryData<ClubPreview>(["club", toValue(clubId)]);
      const previousClubs = queryClient.getQueryData<ClubPreview[]>(userClubsKey);
      if (isDefined(previousClub)) {
        queryClient.setQueryData<ClubPreview>(["club", toValue(clubId)], {
          ...previousClub,
          clubName: name,
        });
      }
      queryClient.setQueryData<ClubPreview[]>(userClubsKey, (current) =>
        current?.map((club) =>
          club.slug === toValue(clubId) ? { ...club, clubName: name } : club,
        ),
      );
      return { previousClub, previousClubs };
    },
    onError: (_error, _name, context) => {
      if (isDefined(context?.previousClub)) {
        queryClient.setQueryData(["club", toValue(clubId)], context.previousClub);
      }
      if (isDefined(context?.previousClubs)) {
        queryClient.setQueryData(userClubsKey, context.previousClubs);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["club", toValue(clubId)] }).catch(console.error);
      queryClient.invalidateQueries({ queryKey: userClubsKey }).catch(console.error);
    },
  });
}
