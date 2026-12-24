import { type DetailedAlbumData } from "@/../lib/types/album";
import { type WorkDataSummary } from "@/../lib/types/lists";

/** Type guard: `externalData` is album metadata. */
export function isAlbumData<T extends WorkDataSummary>(
  data: T | undefined,
): data is Extract<T, { kind: "album" }> {
  return data?.kind === "album";
}

/** Narrow a work-data union to its album member (see `asMovie`). */
export function asAlbum(data: WorkDataSummary | undefined): DetailedAlbumData | undefined {
  return isAlbumData(data) ? data : undefined;
}
