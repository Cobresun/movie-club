import { isDefined } from "../../../lib/checks/checks.js";
import { streamingServicesIn } from "../../../lib/streamingServices.js";
import { WorkType } from "../../../lib/types/generated/db";
import MovieDetailsRepository from "../repositories/MovieDetailsRepository";
import TvDetailsRepository from "../repositories/TvDetailsRepository";
import { dispatchByType } from "./providers";

/**
 * Where each work type's cached `streaming_services` are read from, keyed by
 * external id. A type left out (books) has no streaming source. A TV episode
 * has no row of its own: it streams wherever its show does.
 */
const storedStreamingServices: Partial<
  Record<WorkType, (externalIds: string[]) => Promise<Map<string, unknown>>>
> = {
  [WorkType.MOVIE]: (externalIds) => MovieDetailsRepository.getStreamingServices(externalIds),
  [WorkType.TV]: (externalIds) => TvDetailsRepository.getStreamingServices(externalIds),
};

/**
 * The subscription services each work streams on in `region`, keyed by external
 * id. A work streaming nowhere there is left out.
 */
export async function getStreamingServicesForWorks(
  works: { externalId: string | null; type: WorkType }[],
  region: string,
): Promise<Map<string, string[]>> {
  return dispatchByType(works, async (type, externalIds) => {
    const services = new Map<string, string[]>();
    const read = storedStreamingServices[type];
    if (!isDefined(read)) return services;

    for (const [externalId, stored] of await read(externalIds)) {
      const inRegion = streamingServicesIn(stored, region);
      if (inRegion.length > 0) services.set(externalId, inRegion);
    }
    return services;
  });
}
