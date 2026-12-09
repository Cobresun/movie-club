import axios from "axios";
import { type Kysely, sql } from "kysely";

import { hasValue } from "../../lib/checks/checks";
import {
  type StreamingServicesByRegion,
  streamingServicesByRegion,
} from "../../lib/streamingServices";
import { type TMDBWatchProvidersResponse } from "../../lib/types/tmdb";

interface DetailsWithStreaming {
  external_id: string;
  streaming_services: StreamingServicesByRegion | null;
}

type MigrationTables = {
  movie_details: DetailsWithStreaming;
  tv_show_details: DetailsWithStreaming;
};

/** The TMDB resource each details table caches, keyed by its external id. */
const TMDB_MEDIA: Record<keyof MigrationTables, string> = {
  movie_details: "movie",
  tv_show_details: "tv",
};

/** 40 requests a second, under TMDB's limit of about 50. */
const BATCH_SIZE = 40;
const BATCH_DELAY_MS = 1000;

async function fetchStreamingServices(media: string, externalId: string) {
  const response = await axios.get<TMDBWatchProvidersResponse>(
    `https://api.themoviedb.org/3/${media}/${externalId}/watch/providers?api_key=${process.env.TMDB_API_KEY}`,
  );
  return streamingServicesByRegion(response.data);
}

async function backfill(db: Kysely<MigrationTables>, table: keyof MigrationTables) {
  const rows = await db
    .selectFrom(table)
    .where("streaming_services", "is", null)
    .select("external_id")
    .execute();

  if (rows.length > 0 && !hasValue(process.env.TMDB_API_KEY)) {
    throw new Error("TMDB_API_KEY is not set; it is needed to backfill streaming services");
  }

  console.log(`Backfilling streaming services for ${rows.length} rows of ${table}`);
  let errors = 0;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async ({ external_id }) => ({
        externalId: external_id,
        services: await fetchStreamingServices(TMDB_MEDIA[table], external_id),
      })),
    );
    const fetched = [];
    for (const result of results) {
      if (result.status === "fulfilled") {
        fetched.push(result.value);
        continue;
      }
      errors++;
      console.error(
        `Error fetching watch providers: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
      );
    }
    if (fetched.length > 0) {
      // Every row already exists, so the upsert only ever updates.
      await db
        .insertInto(table)
        .values(
          fetched.map(({ externalId, services }) => ({
            external_id: externalId,
            streaming_services: services,
          })),
        )
        .onConflict((oc) =>
          oc
            .column("external_id")
            .doUpdateSet((eb) => ({ streaming_services: eb.ref("excluded.streaming_services") })),
        )
        .execute();
    }
    if (i + BATCH_SIZE < rows.length) {
      await new Promise((resolve) => {
        setTimeout(resolve, BATCH_DELAY_MS);
      });
    }
    console.log(`Progress: ${Math.min(i + BATCH_SIZE, rows.length)}/${rows.length}`);
  }
  if (rows.length > 0 && errors === rows.length) {
    // Every request failing means a missing key or TMDB outage, not bad data.
    // Throwing keeps the migration unapplied so the backfill runs again.
    throw new Error(`Streaming services backfill failed for all ${rows.length} rows of ${table}`);
  }
  console.log(`${table} backfill done with ${errors} errors`);
}

/**
 * Each movie's and show's subscription streaming services, by country, so the
 * lists filter reads them from the database instead of asking TMDB once per
 * work. The details fetch and the scheduled refresh keep them current; the
 * backfill fills what is already cached. A work streaming nowhere stores an
 * empty map, so only NULL means "not fetched" and a rerun picks up where a
 * failed one stopped.
 */
async function up(db: Kysely<unknown>) {
  // ADD COLUMN IF NOT EXISTS has no builder form, and a rerun after a partial
  // backfill relies on it (CockroachDB has no transactional DDL).
  await sql`ALTER TABLE movie_details ADD COLUMN IF NOT EXISTS streaming_services JSONB`.execute(
    db,
  );
  await sql`ALTER TABLE tv_show_details ADD COLUMN IF NOT EXISTS streaming_services JSONB`.execute(
    db,
  );

  const typedDb = db.$extendTables<MigrationTables>();
  await backfill(typedDb, "movie_details");
  await backfill(typedDb, "tv_show_details");
}

async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("movie_details").dropColumn("streaming_services").execute();
  await db.schema.alterTable("tv_show_details").dropColumn("streaming_services").execute();
}

export default { name: "AddStreamingServices", up, down };
