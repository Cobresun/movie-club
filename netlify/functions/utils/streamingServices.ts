import { isDefined } from "../../../lib/checks/checks.js";
import { streamingServicesIn } from "../../../lib/streamingServices.js";
import { WorkType } from "../../../lib/types/generated/db";
import { db } from "./database";
import { dispatchByType } from "./providers";

/**
 * The details table that caches each work type's `streaming_services`. A type
 * left out (books) has no streaming source. A TV episode has no row of its own:
 * it streams wherever its show does.
 */
const streamingTables: Partial<Record<WorkType, "movie_details" | "tv_show_details">> = {
  [WorkType.MOVIE]: "movie_details",
  [WorkType.TV]: "tv_show_details",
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
    const table = streamingTables[type];
    if (!isDefined(table)) return services;

    const rows = await db
      .selectFrom(table)
      .where("external_id", "in", externalIds)
      .select(["external_id", "streaming_services"])
      .execute();
    for (const row of rows) {
      const inRegion = streamingServicesIn(row.streaming_services, region);
      if (inRegion.length > 0) services.set(row.external_id, inRegion);
    }
    return services;
  });
}
