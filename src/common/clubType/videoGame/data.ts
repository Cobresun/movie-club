import { hasValue } from "@/../lib/checks/checks";
import { type DetailedWorkData, type WorkDataSummary } from "@/../lib/types/lists";
import { type VideoGameDataSummary } from "@/../lib/types/videoGame";

function isVideoGameData<T extends WorkDataSummary | DetailedWorkData>(
  data: T | undefined,
): data is Extract<T, { kind: "videoGame" }> {
  return data?.kind === "videoGame";
}

/** Narrow a work-data union to its game member (see `asMovie`). */
export function asVideoGame<T extends WorkDataSummary | DetailedWorkData>(
  data: T | undefined,
): Extract<T, { kind: "videoGame" }> | undefined {
  return isVideoGameData(data) ? data : undefined;
}

/** The year a game was first released. */
export function videoGameReleaseYear(game: VideoGameDataSummary | undefined): number | undefined {
  if (!hasValue(game?.releaseDate)) return undefined;
  const year = Number.parseInt(game.releaseDate.slice(0, 4), 10);
  return Number.isFinite(year) ? year : undefined;
}
