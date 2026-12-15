import { isDefined } from "../../../lib/checks/checks.js";
import { ClubType } from "../../../lib/types/generated/db";
import { isBookStats, isMovieStats, type WorkStatsData } from "./types";

/** A total shown beside the work count, for media that have one to add up. */
export interface SecondaryTotal {
  icon: string;
  sum: (works: WorkStatsData[]) => number;
  format: (value: number) => string;
  label: (total: number) => string;
  /** Hide the tile when the sum is zero, i.e. no work carried the figure. */
  hideWhenZero: boolean;
}

const watchTime: SecondaryTotal = {
  icon: "clock-outline",
  sum: (works) =>
    works.filter(isMovieStats).reduce((sum, movie) => {
      const runtime = Number(movie.externalData.runtime);
      return sum + (isNaN(runtime) ? 0 : runtime);
    }, 0),
  format: (minutes) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`,
  label: (minutes) => {
    const hours = Math.floor(minutes / 60);
    const days = hours > 24 ? Math.round(hours / 24) : 0;
    return days > 0 ? `watch time (${days} ${days === 1 ? "day" : "days"})` : "watch time";
  },
  hideWhenZero: false,
};

const pagesRead: SecondaryTotal = {
  icon: "file-document-outline",
  sum: (works) =>
    works.filter(isBookStats).reduce((sum, book) => {
      const pages = book.externalData?.numberOfPages;
      return sum + (isDefined(pages) && !isNaN(pages) ? pages : 0);
    }, 0),
  format: (pages) => pages.toLocaleString(),
  label: () => "pages read",
  hideWhenZero: true,
};

export const SECONDARY_TOTALS: Record<ClubType, SecondaryTotal | undefined> = {
  [ClubType.MOVIE]: watchTime,
  [ClubType.BOOK]: pagesRead,
  [ClubType.TV]: undefined,
  [ClubType.VIDEO_GAME]: undefined,
  [ClubType.ALBUM]: undefined,
};
