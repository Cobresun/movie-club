import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, type Ref } from "vue";

import { isDefined } from "../../lib/checks/checks.js";
import { type ClubPreview, type User } from "../../lib/types/club";
import { type MemberScoredWork } from "../../lib/types/lists";
import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/stores/auth";

export function useUser() {
  const auth = useAuthStore();

  // Return session user data directly
  return computed<User | undefined>(() => {
    const user = auth.user;
    if (!user) return undefined;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image ?? undefined,
    };
  });
}

export function useUserClubs() {
  const auth = useAuthStore();
  const isLoggedIn = computed(() => auth.isLoggedIn);

  return useQuery<ClubPreview[]>({
    queryKey: ["user", "clubs"],
    enabled: isLoggedIn,
    queryFn: async () => (await auth.request.get<ClubPreview[]>("/api/member/clubs")).data,
  });
}

export const memberScoresKey = ["user", "scores"] as const;

/**
 * Every work the signed-in member has scored, across all of their clubs. Score
 * Assist compares against this so its pool isn't limited to the club being
 * reviewed in. `enabled` holds the request back without hiding scores another
 * caller has already fetched.
 */
export function useMemberScores({ enabled }: { enabled?: Readonly<Ref<boolean>> } = {}) {
  const auth = useAuthStore();
  const isEnabled = computed(() => auth.isLoggedIn && (enabled?.value ?? true));

  return useQuery<MemberScoredWork[]>({
    queryKey: memberScoresKey,
    enabled: isEnabled,
    queryFn: async () => (await auth.request.get<MemberScoredWork[]>("/api/member/scores")).data,
  });
}

/**
 * What a profile edit changes beyond the row it wrote: the session the whole
 * app reads its own name and avatar from, and the member lists every club
 * renders them in.
 */
function useProfileRefresh() {
  const auth = useAuthStore();
  const queryClient = useQueryClient();

  return () => {
    auth.refreshSession().catch(console.error);
    queryClient.invalidateQueries({ queryKey: ["members"] }).catch(console.error);
  };
}

export function useUpdateAvatar() {
  const auth = useAuthStore();
  const refreshProfile = useProfileRefresh();
  return useMutation({
    mutationFn: async (formData: FormData) => auth.request.post(`/api/member/avatar`, formData),
    onSettled: refreshProfile,
  });
}

export function useDeleteAvatar() {
  const auth = useAuthStore();
  const refreshProfile = useProfileRefresh();
  return useMutation({
    mutationFn: async () => auth.request.delete(`/api/member/avatar`),
    onSettled: refreshProfile,
  });
}

export function useUpdateName() {
  const auth = useAuthStore();
  const refreshProfile = useProfileRefresh();
  return useMutation({
    mutationFn: async (name: string) => auth.request.put(`/api/member/name`, { name }),
    onSettled: refreshProfile,
  });
}

/** Whether the member signs in with a password, which deleting the account asks for. */
export function useHasPassword({ enabled }: { enabled: Readonly<Ref<boolean>> }) {
  const auth = useAuthStore();
  const isEnabled = computed(() => auth.isLoggedIn && enabled.value);

  return useQuery({
    queryKey: ["user", "accounts"],
    enabled: isEnabled,
    queryFn: async () => {
      const { data, error } = await authClient.listAccounts();
      if (error) throw new Error(error.message);
      return data.some((account) => account.providerId === "credential");
    },
  });
}

const DELETE_ACCOUNT_ERRORS: Partial<Record<string, string>> = {
  INVALID_PASSWORD: "That password is incorrect.",
  SESSION_EXPIRED: "For your security, sign out and back in, then delete your account.",
};

/**
 * Deletes the signed-in member's account. Without a password BetterAuth
 * accepts only a session signed in within the last day.
 */
export function useDeleteAccount() {
  const auth = useAuthStore();
  return useMutation({
    mutationFn: async (password?: string) => {
      const { error } = await authClient.deleteUser(isDefined(password) ? { password } : {});
      if (error) {
        throw new Error(
          (isDefined(error.code) ? DELETE_ACCOUNT_ERRORS[error.code] : undefined) ??
            "Couldn't delete your account. Please try again.",
        );
      }
    },
    onSuccess: () => auth.leaveEndedSession(),
  });
}
