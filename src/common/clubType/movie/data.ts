import { type WorkDataSummary } from "@/../lib/types/lists";

// The guard is generic over the union it receives so it narrows to the matching
// member of THAT union: summary data narrows to MovieDataSummary, full data
// (e.g. the per-work details endpoint) to DetailedMovieData.

/** Type guard: `externalData` is movie metadata. */
export function isMovieData<T extends WorkDataSummary>(
  data: T | undefined,
): data is Extract<T, { kind: "movie" }> {
  return data?.kind === "movie";
}

/** Narrow a work-data union to its movie member; undefined when absent or another kind. */
export function asMovie<T extends WorkDataSummary>(
  data: T | undefined,
): Extract<T, { kind: "movie" }> | undefined {
  return isMovieData(data) ? data : undefined;
}
