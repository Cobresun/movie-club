import {
  type UseQueryReturnType,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { isDefined } from "../../lib/checks/checks.js";
import {
  type DailyGameCtaClickBody,
  type DailyGameHistoryBody,
  type DailyGameResultBody,
  MAX_HISTORY_DAYS,
} from "../../lib/dailyGame";
import {
  type ClubDailyGameStandings,
  type DailyGameArchive,
  type DailyGameHistory,
  type DailyGamePuzzle,
} from "../../lib/types/dailyGame";
import { type ClubType } from "../../lib/types/generated/db";
import { clubTypeConfig } from "@/common/clubType";
import { http, type HttpError } from "@/common/http";
import { useAuthStore } from "@/stores/auth";

/**
 * A day's puzzle for one club type's daily game. The answer for a date never
 * changes once drawn, so the response is kept for the session — and, through
 * the persisted cache, for a player who reopens the page with no connection.
 *
 * Both arguments are reactive: the router reuses the view between a mode's
 * days, and between modes, so the query follows what it's given.
 */
export function useDailyGamePuzzle(
  clubType: MaybeRefOrGetter<ClubType>,
  date: MaybeRefOrGetter<string>,
): UseQueryReturnType<DailyGamePuzzle, HttpError> {
  return useQuery({
    queryKey: computed(() => ["dailyGame", toValue(clubType), toValue(date)]),
    queryFn: async () =>
      (await http.get<DailyGamePuzzle>(`/api/daily-game/${toValue(clubType)}/${toValue(date)}`))
        .data,
    staleTime: Infinity,
    retry: false,
  });
}

/** Records a finished puzzle for the site's stats. Nothing on screen depends on it. */
export function useRecordDailyGameResult(
  clubType: MaybeRefOrGetter<ClubType>,
  date: MaybeRefOrGetter<string>,
) {
  return useMutation({
    mutationFn: (result: DailyGameResultBody) =>
      http.post(`/api/daily-game/${toValue(clubType)}/${toValue(date)}/result`, result),
  });
}

/**
 * Records that a player followed the finished puzzle's call to start a club.
 * A beacon, because the link leaves the page before a request could finish.
 */
export function recordDailyGameCtaClick(
  clubType: ClubType,
  date: string,
  click: DailyGameCtaClickBody,
): void {
  navigator.sendBeacon(
    `/api/daily-game/${clubType}/${date}/cta-click`,
    new Blob([JSON.stringify(click)], { type: "application/json" }),
  );
}

/** Every puzzle a club type's daily game has had, newest first. Grows by one a day. */
export function useDailyGameArchive(
  clubType: MaybeRefOrGetter<ClubType>,
): UseQueryReturnType<DailyGameArchive, HttpError> {
  return useQuery({
    queryKey: computed(() => ["dailyGame", toValue(clubType), "archive"]),
    queryFn: async () =>
      (await http.get<DailyGameArchive>(`/api/daily-game/${toValue(clubType)}/archive`)).data,
  });
}

const historyKey = (clubType: ClubType) => ["user", "dailyGameHistory", clubType];

/**
 * The signed-in player's finished days, from every device they've played on,
 * so their stats follow the account. Nothing is asked for while signed out.
 */
export function useDailyGameHistory(
  clubType: MaybeRefOrGetter<ClubType>,
): UseQueryReturnType<DailyGameHistory, HttpError> {
  const auth = useAuthStore();
  return useQuery({
    queryKey: computed(() => historyKey(toValue(clubType))),
    enabled: () => auth.isLoggedIn,
    // A session assumed from the last visit may turn out to be gone.
    retry: (failureCount) => auth.isLoggedIn && failureCount < 3,
    queryFn: async () =>
      (await http.get<DailyGameHistory>(`/api/daily-game/${toValue(clubType)}/history`)).data,
  });
}

/**
 * How a club's members did at their club type's daily game in `year`. Only
 * members may see it, and only some club types have a game, so it is asked
 * for only where there is an answer.
 */
export function useClubDailyGameStandings(
  clubSlug: MaybeRefOrGetter<string>,
  clubType: MaybeRefOrGetter<ClubType | undefined>,
  year: MaybeRefOrGetter<number | undefined>,
): UseQueryReturnType<ClubDailyGameStandings, HttpError> {
  const auth = useAuthStore();
  return useQuery({
    queryKey: computed(() => ["user", "dailyGameStandings", toValue(clubSlug), toValue(year)]),
    enabled: () => {
      const type = toValue(clubType);
      return (
        auth.isLoggedIn &&
        isDefined(toValue(year)) &&
        isDefined(type) &&
        isDefined(clubTypeConfig(type).dailyGame)
      );
    },
    retry: false,
    queryFn: async () =>
      (
        await http.get<ClubDailyGameStandings>(
          `/api/club/${toValue(clubSlug)}/daily-game/${toValue(year)}`,
        )
      ).data,
  });
}

/**
 * Saves days the signed-in player finished on this device to their account,
 * in batches the endpoint takes, and keeps the history the account then holds.
 */
export function useSaveDailyGameHistory(clubType: MaybeRefOrGetter<ClubType>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (finishes: DailyGameHistoryBody["finishes"]) => {
      const type = toValue(clubType);
      let saved: DailyGameHistory | undefined;
      for (let start = 0; start < finishes.length; start += MAX_HISTORY_DAYS) {
        const batch = finishes.slice(start, start + MAX_HISTORY_DAYS);
        const body: DailyGameHistoryBody = { finishes: batch };
        saved = (await http.put<DailyGameHistory>(`/api/daily-game/${type}/history`, body)).data;
      }
      return saved;
    },
    onSuccess: (saved) => {
      if (isDefined(saved)) queryClient.setQueryData(historyKey(saved.clubType), saved);
    },
  });
}
