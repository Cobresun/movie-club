import { hasValue } from "../../lib/checks/checks";

/** The widths TMDB serves that this app uses. */
type TmdbImageSize = "w92" | "w154" | "w185" | "w300" | "w500" | "w780" | "w1280";

/** A ready-to-render url for a TMDB image path, or undefined when there is no path. */
export function tmdbImageUrl(size: TmdbImageSize, path: string | null | undefined) {
  return hasValue(path) ? `https://image.tmdb.org/t/p/${size}${path}` : undefined;
}

/** A cast or crew headshot, or undefined so callers can show initials instead. */
export function profileImageUrl(profilePath: string | undefined): string | undefined {
  return tmdbImageUrl("w185", profilePath);
}
