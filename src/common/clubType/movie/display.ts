import { type WorkDisplay } from "../types";
import { asMovie } from "./data";
import { hasElements, isDefined } from "@/../lib/checks/checks";
import { listLabel } from "@/common/listLabel";
import { tmdbImageUrl } from "@/common/tmdbImages";
import { formatRuntime } from "@/common/workDisplay";

export const movieDisplay: WorkDisplay = {
  subtitle: (data) => {
    const date = asMovie(data)?.release_date;
    return isDefined(date) && date.length >= 4 ? date.slice(0, 4) : undefined;
  },
  metaLine: (data) => {
    const movie = asMovie(data);
    if (!isDefined(movie)) return undefined;
    const parts: string[] = [];
    if (isDefined(movie.runtime) && movie.runtime > 0) {
      parts.push(formatRuntime(movie.runtime));
    }
    if (hasElements(movie.genres)) parts.push(listLabel(movie.genres));
    return parts.length > 0 ? parts.join(" · ") : undefined;
  },
  // Only the full shape carries the overview.
  overview: (data) => {
    const movie = asMovie(data);
    return isDefined(movie) && "overview" in movie ? movie.overview : undefined;
  },
  // The cached path is rendered larger than the url stored on the work.
  poster: (data) => tmdbImageUrl("w500", asMovie(data)?.poster_path),
  backdropPath: (data) => asMovie(data)?.backdrop_path,
  actors: (details) => asMovie(details)?.actors,
};
