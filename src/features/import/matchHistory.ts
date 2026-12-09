import { isDefined } from "../../../lib/checks/checks.js";
import { type WorkType } from "../../../lib/types/generated/db";
import { type ImportItem } from "../../../lib/types/lists";
import {
  type ImportedEntry,
  type ImportedHistory,
  type ImportSource,
  type WorkSearchResult,
} from "@/common/clubType";

/** How many entries are looked up in the club type's source at once. */
const MATCH_CONCURRENCY = 8;

export interface MatchedEntry {
  entry: ImportedEntry;
  work: WorkSearchResult;
}

export interface MatchedHistory {
  finished: MatchedEntry[];
  wanted: MatchedEntry[];
  /** Entries the source has no work for, or could not be asked about. */
  unmatched: ImportedEntry[];
}

/**
 * Every entry of `history` looked up in its club type's source, a few at a
 * time, reporting how many are done as each finishes. Order is kept.
 */
export async function matchHistory(
  source: ImportSource,
  history: ImportedHistory,
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<MatchedHistory> {
  const entries = [...history.finished, ...history.wanted];
  const works: (WorkSearchResult | undefined)[] = Array.from({ length: entries.length });
  let next = 0;
  let done = 0;

  const worker = async () => {
    while (next < entries.length) {
      const index = next++;
      try {
        works[index] = await source.match(entries[index], signal);
      } catch (error) {
        if (signal.aborted) throw error;
        console.error(`Could not look up "${entries[index].title}":`, error);
      }
      onProgress(++done);
    }
  };
  await Promise.all(Array.from({ length: MATCH_CONCURRENCY }, worker));

  const matched = (offset: number, count: number) =>
    entries.slice(offset, offset + count).flatMap((entry, index) => {
      const work = works[offset + index];
      return isDefined(work) ? [{ entry, work }] : [];
    });
  return {
    finished: matched(0, history.finished.length),
    wanted: matched(history.finished.length, history.wanted.length),
    unmatched: entries.filter((_, index) => !isDefined(works[index])),
  };
}

/**
 * The request body item for a matched entry. A wanted work carries no score
 * or note: those go only on the reviews list.
 */
export function toImportItem(
  { entry, work }: MatchedEntry,
  type: WorkType,
  wanted: boolean,
): ImportItem {
  return {
    work: { type, title: work.title, externalId: work.externalId, imageUrl: work.imageUrl },
    addedDate: entry.date,
    ...(wanted ? {} : { score: entry.score, note: entry.note }),
  };
}
