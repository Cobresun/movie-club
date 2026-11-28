import {
  type UseQueryReturnType,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import { type DailyGameResultBody } from "../../lib/dailyGame";
import {
  type DailyGameArchive,
  type DailyGameDayResults,
  type DailyGamePuzzle,
} from "../../lib/types/dailyGame";
import { type ClubType } from "../../lib/types/generated/db";
import { http, type HttpError } from "@/common/http";

/**
 * A day's puzzle for one club type's daily game. The answer for a date never
 * changes once drawn, so the response is kept for the session — and, through
 * the persisted cache, for a player who reopens the page with no connection.
 *
 * `date` is reactive: the router reuses the view between `/reelated` and
 * `/reelated/:date`, so the query has to follow the date it's given.
 */
export function useDailyGamePuzzle(
  clubType: ClubType,
  date: MaybeRefOrGetter<string>,
): UseQueryReturnType<DailyGamePuzzle, HttpError> {
  return useQuery({
    queryKey: computed(() => ["dailyGame", clubType, toValue(date)]),
    queryFn: async () =>
      (await http.get<DailyGamePuzzle>(`/api/daily-game/${clubType}/${toValue(date)}`)).data,
    staleTime: Infinity,
    retry: false,
  });
}

const dayResultsKey = (clubType: ClubType, date: string) => [
  "dailyGame",
  clubType,
  date,
  "results",
];

/**
 * Records a finished puzzle. The reply is how everyone has done on it so far,
 * this result included, so it fills `useDailyGameDayResults` for the day.
 */
export function useRecordDailyGameResult(clubType: ClubType, date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (result: DailyGameResultBody) =>
      (await http.post<DailyGameDayResults>(`/api/daily-game/${clubType}/${date}/result`, result))
        .data,
    onSuccess: (results) => {
      queryClient.setQueryData(dayResultsKey(clubType, date), results);
    },
  });
}

/**
 * How everyone who finished a day's puzzle on its day got on. Keep it disabled
 * while this player's own result is being recorded: a fetch racing the write
 * could land after the reply and leave them out.
 */
export function useDailyGameDayResults(
  clubType: ClubType,
  date: string,
  enabled: MaybeRefOrGetter<boolean>,
): UseQueryReturnType<DailyGameDayResults, HttpError> {
  return useQuery({
    queryKey: dayResultsKey(clubType, date),
    queryFn: async () =>
      (await http.get<DailyGameDayResults>(`/api/daily-game/${clubType}/${date}/results`)).data,
    enabled: computed(() => toValue(enabled)),
  });
}

/** Every puzzle a club type's daily game has had, newest first. Grows by one a day. */
export function useDailyGameArchive(
  clubType: ClubType,
): UseQueryReturnType<DailyGameArchive, HttpError> {
  return useQuery({
    queryKey: ["dailyGame", clubType, "archive"],
    queryFn: async () =>
      (await http.get<DailyGameArchive>(`/api/daily-game/${clubType}/archive`)).data,
  });
}
