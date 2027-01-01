import { type WorkDisplay } from "../types";
import { movieReleaseYear } from "./data";
import { isDefined } from "@/../lib/checks/checks";
import { asMovie, formatRuntime } from "@/common/workDisplay";

export const movieDisplay: WorkDisplay = {
  subtitle: (data) => movieReleaseYear(asMovie(data))?.toString(),
  metaLine: (data) => {
    const movie = asMovie(data);
    if (movie === undefined) return undefined;
    const parts: string[] = [];
    if (movie.runtime !== undefined && movie.runtime > 0) {
      parts.push(formatRuntime(movie.runtime));
    }
    if (movie.genres !== undefined && movie.genres.length > 0) {
      parts.push(movie.genres.join(", "));
    }
    return parts.length > 0 ? parts.join(" · ") : undefined;
  },
  // Only the full shape carries the overview.
  overview: (data) => {
    const movie = asMovie(data);
    return isDefined(movie) && "overview" in movie ? movie.overview : undefined;
  },
  actors: (details) => asMovie(details)?.actors,
};
