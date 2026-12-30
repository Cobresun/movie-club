import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { computed, type MaybeRefOrGetter, toValue } from "vue";

import {
  type AdminDashboard,
  type MetricsRange,
  type SnapshotHistoryPoint,
} from "../../lib/types/metrics";
import { http } from "@/common/http";

/**
 * The dashboard over a time frame the caller can change.
 *
 * The range is part of the key, so switching frames swaps to a separately
 * cached entry and flipping back is instant. `placeholderData: keepPreviousData`
 * holds the old frame on screen while a new one loads, rather than dropping the
 * whole page back to a spinner on every tap.
 */
export function useAdminMetrics(range: MaybeRefOrGetter<MetricsRange>) {
  const selected = computed(() => toValue(range));

  return useQuery<AdminDashboard>({
    queryKey: ["admin", "metrics", selected],
    queryFn: async () =>
      (
        await http.get<AdminDashboard>("/api/admin/metrics", {
          params: { range: selected.value },
        })
      ).data,
    placeholderData: keepPreviousData,
    // A 401 here means "you are not a site admin", which no amount of retrying
    // will fix — retries would just delay the unauthorized state by seconds.
    retry: false,
  });
}

/** The daily snapshots over the same range, for the monthly-actives trend. */
export function useAdminMetricsHistory(range: MaybeRefOrGetter<MetricsRange>) {
  const selected = computed(() => toValue(range));

  return useQuery<SnapshotHistoryPoint[]>({
    queryKey: ["admin", "metrics", "history", selected],
    queryFn: async () =>
      (
        await http.get<SnapshotHistoryPoint[]>("/api/admin/metrics/history", {
          params: { range: selected.value },
        })
      ).data,
    placeholderData: keepPreviousData,
    retry: false,
  });
}
