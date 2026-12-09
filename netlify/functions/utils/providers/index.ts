import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { ClubType, WorkType } from "../../../../lib/types/generated/db";
import { type DetailedWorkData, type WorkDataSummary } from "../../../../lib/types/lists";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import bookProvider from "./bookProvider";
import movieProvider from "./movieProvider";
import tvProvider from "./tvProvider";
import { type MediaProvider } from "./types";

/**
 * The provider registry. To support a new club type: add the enum value
 * (migration + codegen), implement a MediaProvider, and register it here. No
 * other part of the review/list/club core needs to change.
 */
const providers: Record<WorkType, MediaProvider> = {
  [WorkType.MOVIE]: movieProvider,
  [WorkType.BOOK]: bookProvider,
  [WorkType.TV]: tvProvider,
};

export function getProvider(type: WorkType): MediaProvider {
  return providers[type];
}

// A club's type maps 1:1 to the work type its works use.
const providersByClubType: Record<ClubType, MediaProvider> = {
  [ClubType.MOVIE]: movieProvider,
  [ClubType.BOOK]: bookProvider,
  [ClubType.TV]: tvProvider,
};

/** The provider for the works a club of `type` reviews. */
export function providerForClub(type: ClubType): MediaProvider {
  return providersByClubType[type];
}

/** Every registered provider — used by the scheduled refresh to sweep all types. */
export function allProviders(): MediaProvider[] {
  return Object.values(providers);
}

/**
 * Enrich a set of works with their cached external metadata, dispatching to the
 * right provider by each work's own {@link WorkType} rather than the club's.
 * Works are grouped by type so one call can span providers; the merged result
 * is keyed by external id (entries with no/absent external id are skipped).
 *
 * A club's works are all one type today, but keying enrichment on the work —
 * not the club — means a mixed-type list would Just Work, and it keeps the
 * generic list/review core from ever needing to know about club types.
 */
export async function getExternalDataForWorks(
  works: { externalId: string | null | undefined; type: WorkType }[],
): Promise<Map<string, DetailedWorkData>> {
  return dispatchByType(works, (type, ids) => getProvider(type).getExternalData(ids));
}

/**
 * Summary-shaped variant of {@link getExternalDataForWorks} for bulk list and
 * review payloads: omits heavyweight fields (movie cast lists and long-form
 * text) so response size stays proportional to the number of works.
 */
export async function getExternalSummariesForWorks(
  works: { externalId: string | null | undefined; type: WorkType }[],
): Promise<Map<string, WorkDataSummary>> {
  return dispatchByType(works, (type, ids) => getProvider(type).getExternalDataSummary(ids));
}

/** Billed-order cast names for a set of works, keyed by external id. */
export async function getCastNamesForWorks(
  works: { externalId: string | null | undefined; type: WorkType }[],
): Promise<Map<string, string[]>> {
  return dispatchByType(works, async (type, ids) => {
    const provider = getProvider(type);
    return isDefined(provider.getCastNames)
      ? provider.getCastNames(ids)
      : new Map<string, string[]>();
  });
}

/** The subscription services each work streams on in `region`, keyed by external id. */
export async function getStreamingServicesForWorks(
  works: { externalId: string | null | undefined; type: WorkType }[],
  region: string,
): Promise<Map<string, string[]>> {
  return dispatchByType(works, async (type, ids) => {
    const provider = getProvider(type);
    return isDefined(provider.getStreamingServices)
      ? provider.getStreamingServices(ids, region)
      : new Map<string, string[]>();
  });
}

/**
 * Works similar to each of `works`, keyed by the external id they are similar
 * to, with `excludedIds` left out — dispatched by each work's own type.
 */
export async function getSimilarWorksForWorks(
  works: { externalId: string; type: WorkType }[],
  excludedIds: ReadonlySet<string>,
): Promise<Map<string, SimilarWork[]>> {
  return dispatchByType(works, (type, ids) => getProvider(type).getSimilarWorks(ids, excludedIds));
}

async function dispatchByType<T>(
  works: { externalId: string | null | undefined; type: WorkType }[],
  fetch: (type: WorkType, externalIds: string[]) => Promise<Map<string, T>>,
): Promise<Map<string, T>> {
  const idsByType = new Map<WorkType, string[]>();
  for (const work of works) {
    if (!hasValue(work.externalId)) continue;
    const ids = idsByType.get(work.type) ?? [];
    ids.push(work.externalId);
    idsByType.set(work.type, ids);
  }

  const merged = new Map<string, T>();
  await Promise.all(
    Array.from(idsByType, async ([type, ids]) => {
      const data = await fetch(type, ids);
      for (const [externalId, value] of data) merged.set(externalId, value);
    }),
  );
  return merged;
}

export type { MediaProvider } from "./types";
