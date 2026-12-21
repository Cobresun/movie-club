import { ClubType } from "../../../lib/types/generated/db";
import { isBookStats, isMovieStats, type WorkStatsData } from "./types";

/** The grouping a medium's works carry in their metadata. */
export interface CategorySource {
  /** Capitalized plural, for the widget's title. */
  title: string;
  /** Lowercase singular, for "Favorite genre". */
  noun: string;
  /** Label for ranking the categories by how often they turn up. */
  mostLabel: string;
  of: (work: WorkStatsData) => readonly string[];
}

export const CATEGORY_SOURCES: Record<ClubType, CategorySource | undefined> = {
  [ClubType.MOVIE]: {
    title: "Genres",
    noun: "genre",
    mostLabel: "Most watched",
    of: (work) => (isMovieStats(work) ? work.genres : []),
  },
  [ClubType.BOOK]: {
    title: "Subjects",
    noun: "subject",
    mostLabel: "Most read",
    of: (work) => (isBookStats(work) ? (work.externalData?.subjects ?? []) : []),
  },
  [ClubType.TV]: undefined,
};
