import { hasValue } from "@/../lib/checks/checks";
import { streamingRegionSchema } from "@/../lib/streamingServices";
import { type TMDBWatchProviderRegion, type TMDBWatchProvidersResponse } from "@/../lib/types/tmdb";

/**
 * The viewer's country, from their browser locale. There is no fallback to
 * another country: its services would be wrong for the viewer, so a locale
 * without a country shows no availability at all.
 */
export function viewerRegion(): string | undefined {
  if (typeof navigator === "undefined" || !hasValue(navigator.language)) {
    return undefined;
  }
  try {
    const region = streamingRegionSchema.safeParse(new Intl.Locale(navigator.language).region);
    return region.success ? region.data : undefined;
  } catch {
    return undefined;
  }
}

/** A work's availability in the viewer's country, if TMDB has any. */
export function viewerAvailability(
  response: TMDBWatchProvidersResponse | undefined,
): TMDBWatchProviderRegion | undefined {
  const region = viewerRegion();
  return hasValue(region) ? response?.results[region] : undefined;
}
