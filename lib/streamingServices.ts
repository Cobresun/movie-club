import { z } from "zod";

import {
  type TMDBWatchProvider,
  type TMDBWatchProviderRegion,
  type TMDBWatchProviderResults,
} from "./types/tmdb";

/**
 * A country TMDB reports availability for: an ISO 3166-1 alpha-2 code. A
 * browser locale can name a wider region (`es-419`), which has no services.
 */
export const streamingRegionSchema = z.string().regex(/^[A-Z]{2}$/u);

/**
 * The subscription services a work streams on (TMDB's `flatrate` bucket), in
 * TMDB's display order. Free, ad-supported, rent and buy are left out: these
 * are the services you can actually stream the work on.
 */
export function subscriptionServices(
  availability: TMDBWatchProviderRegion | undefined,
): TMDBWatchProvider[] {
  return [...(availability?.flatrate ?? [])].sort(
    (a, b) => a.display_priority - b.display_priority,
  );
}

/** Subscription service names by country, as cached with a work's details. */
export const streamingServicesByRegionSchema = z.record(z.string(), z.array(z.string()));

export type StreamingServicesByRegion = z.infer<typeof streamingServicesByRegionSchema>;

/**
 * The compact form of TMDB's watch providers that a work's details cache: each
 * country's subscription service names, leaving out countries with none.
 */
export function streamingServicesByRegion(
  watchProviders: TMDBWatchProviderResults | undefined,
): StreamingServicesByRegion {
  const byRegion: StreamingServicesByRegion = {};
  for (const [region, availability] of Object.entries(watchProviders?.results ?? {})) {
    const names = subscriptionServices(availability).map((service) => service.provider_name);
    if (names.length > 0) byRegion[region] = names;
  }
  return byRegion;
}

/** The services in `region` from a cached `streaming_services` column. */
export function streamingServicesIn(stored: unknown, region: string): string[] {
  const parsed = streamingServicesByRegionSchema.safeParse(stored);
  return parsed.success ? (parsed.data[region] ?? []) : [];
}

/**
 * The subscription services each work on a club's lists streams on in one
 * country, keyed by external id
 * (`GET /api/club/:clubSlug/list/streaming-services?region=US`). A work
 * streaming nowhere there is left out.
 */
export type StreamingServicesByExternalId = Record<string, string[]>;
