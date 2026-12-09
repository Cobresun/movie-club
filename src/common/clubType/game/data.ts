import { type DetailedWorkData, type WorkDataSummary } from "@/../lib/types/lists";

/** Type guard: `externalData` is game metadata. */
export function isGameData<T extends WorkDataSummary | DetailedWorkData>(
  data: T | undefined,
): data is Extract<T, { kind: "game" }> {
  return data?.kind === "game";
}

/** Narrow a work-data union to its game member (see `asMovie`). */
export function asGame<T extends WorkDataSummary | DetailedWorkData>(
  data: T | undefined,
): Extract<T, { kind: "game" }> | undefined {
  return isGameData(data) ? data : undefined;
}
