import { isDefined } from "../../../lib/checks/checks.js";
import { type WorkType } from "../../../lib/types/generated/db";
import { type ImportItem } from "../../../lib/types/lists";
import {
  type ImportedEntry,
  type ImportedHistory,
  type ImportMatch,
  type ImportSource,
  type WorkSearchResult,
} from "@/common/clubType";

/** How many entries are looked up in the club type's source at once. */
const MATCH_CONCURRENCY = 8;

export interface MatchedEntry {
  entry: ImportedEntry;
  work: WorkSearchResult;
}

/** Entries the source knows as a kind of work this club type doesn't hold. */
export interface OtherKindEntries {
  /** The kind, as the source names one of them ("TV show"). */
  kind: string;
  entries: ImportedEntry[];
}

export interface MatchedHistory {
  finished: MatchedEntry[];
  wanted: MatchedEntry[];
  /** Entries of other kinds, one group per kind, in the order the first of each came. */
  otherKinds: OtherKindEntries[];
  /** Entries the source has nothing for, or could not be asked about. */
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
  const matches: (ImportMatch | undefined)[] = Array.from({ length: entries.length });
  let next = 0;
  let done = 0;

  const worker = async () => {
    while (next < entries.length) {
      const index = next++;
      try {
        matches[index] = await source.match(entries[index], signal);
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
      const match = matches[offset + index];
      return isDefined(match) && "work" in match ? [{ entry, work: match.work }] : [];
    });

  const otherKinds = new Map<string, ImportedEntry[]>();
  const unmatched: ImportedEntry[] = [];
  entries.forEach((entry, index) => {
    const match = matches[index];
    if (!isDefined(match)) unmatched.push(entry);
    else if ("otherKind" in match) {
      otherKinds.set(match.otherKind, [...(otherKinds.get(match.otherKind) ?? []), entry]);
    }
  });

  return {
    finished: matched(0, history.finished.length),
    wanted: matched(history.finished.length, history.wanted.length),
    otherKinds: [...otherKinds].map(([kind, kindEntries]) => ({ kind, entries: kindEntries })),
    unmatched,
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
