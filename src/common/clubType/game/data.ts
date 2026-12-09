import { hasValue } from "@/../lib/checks/checks";
import { type GameDataSummary } from "@/../lib/types/game";
import { type DetailedWorkData, type WorkDataSummary } from "@/../lib/types/lists";

function isGameData<T extends WorkDataSummary | DetailedWorkData>(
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

/** The year a game was first released. */
export function gameReleaseYear(game: GameDataSummary | undefined): number | undefined {
  if (!hasValue(game?.releaseDate)) return undefined;
  const year = Number.parseInt(game.releaseDate.slice(0, 4), 10);
  return Number.isFinite(year) ? year : undefined;
}
