import { isDefined } from "../../../lib/checks/checks.js";
import { ClubType } from "../../../lib/types/generated/db";
import { isBookStats, isMovieStats, type WorkStatsData } from "./types";
import { asAlbum } from "@/common/clubType/album/data";

/** A total shown beside the work count, for media that have one to add up. */
export interface SecondaryTotal {
  icon: string;
  sum: (works: WorkStatsData[]) => number;
  format: (value: number) => string;
  label: (total: number) => string;
  /** Hide the tile when the sum is zero, i.e. no work carried the figure. */
  hideWhenZero: boolean;
}

const formatMinutes = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

/** "watch time", or "watch time (3 days)" once the total passes a day. */
const timeLabel = (noun: string) => (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const days = hours > 24 ? Math.round(hours / 24) : 0;
  return days > 0 ? `${noun} (${days} ${days === 1 ? "day" : "days"})` : noun;
};

const watchTime: SecondaryTotal = {
  icon: "clock-outline",
  sum: (works) =>
    works.filter(isMovieStats).reduce((sum, movie) => {
      const runtime = Number(movie.externalData.runtime);
      return sum + (isNaN(runtime) ? 0 : runtime);
    }, 0),
  format: formatMinutes,
  label: timeLabel("watch time"),
  hideWhenZero: false,
};

const listeningTime: SecondaryTotal = {
  icon: "clock-outline",
  sum: (works) => works.reduce((sum, work) => sum + (asAlbum(work.externalData)?.runtime ?? 0), 0),
  format: formatMinutes,
  label: timeLabel("listening time"),
  hideWhenZero: true,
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
  [ClubType.ALBUM]: listeningTime,
};
