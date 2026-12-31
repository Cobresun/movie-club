import { type DetailedBookData } from "@/../lib/types/book";
import { type WorkDataSummary } from "@/../lib/types/lists";

/** Type guard: `externalData` is book metadata. */
function isBookData<T extends WorkDataSummary>(
  data: T | undefined,
): data is Extract<T, { kind: "book" }> {
  return data?.kind === "book";
}

/** Narrow a work-data union to its book member (see `asMovie`). */
export function asBook(data: WorkDataSummary | undefined): DetailedBookData | undefined {
  return isBookData(data) ? data : undefined;
}
