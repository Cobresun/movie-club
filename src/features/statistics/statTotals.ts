import { ClubType } from "../../../lib/types/generated/db";
import { totalListeningMinutes } from "./metadata/album";
import { totalPages } from "./metadata/book";
import { totalWatchMinutes } from "./metadata/movie";
import { type WorkStatsData } from "./types";
import { countLabel } from "@/common/countLabel";

/** A total shown beside the work count, for media that have one to add up. */
interface SecondaryTotal {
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
  return days > 0 ? `${noun} (${countLabel(days, "day")})` : noun;
};

const watchTime: SecondaryTotal = {
  icon: "clock-outline",
  sum: totalWatchMinutes,
  format: formatMinutes,
  label: timeLabel("watch time"),
  hideWhenZero: false,
};

const listeningTime: SecondaryTotal = {
  icon: "clock-outline",
  sum: totalListeningMinutes,
  format: formatMinutes,
  label: timeLabel("listening time"),
  hideWhenZero: true,
};

const pagesRead: SecondaryTotal = {
  icon: "file-document-outline",
  sum: totalPages,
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
