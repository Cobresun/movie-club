import { hasValue } from "@/../lib/checks/checks";
import { type MovieDataSummary } from "@/../lib/types/movie";

/** The year a movie was first released. */
export function movieReleaseYear(movie: MovieDataSummary | undefined): number | undefined {
  if (!hasValue(movie?.release_date)) return undefined;
  const year = Number.parseInt(movie.release_date.slice(0, 4), 10);
  return Number.isFinite(year) ? year : undefined;
}
