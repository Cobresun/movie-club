import axios from "axios";
import { type Kysely } from "kysely";

import { hasElements, hasValue, isDefined } from "../../lib/checks/checks";

interface TMDBMovieCollectionResponse {
  belongs_to_collection: { id: number; name: string } | null;
}

type MigrationTables = {
  movie_details: {
    external_id: string;
    collection_id: number | null;
    collection_name: string | null;
  };
};

/** 40 requests a second, under TMDB's limit of about 50. */
const BATCH_SIZE = 40;
const BATCH_DELAY_MS = 1000;

async function fetchCollection(externalId: string) {
  const response = await axios.get<TMDBMovieCollectionResponse>(
    `https://api.themoviedb.org/3/movie/${externalId}?api_key=${process.env.TMDB_API_KEY}`,
  );
  return response.data.belongs_to_collection;
}

/**
 * The TMDB collection (franchise) a movie belongs to, which the similarity
 * scorer treats as a strong signal that two movies are alike. Backfilled from
 * TMDB because the daily stale-details refresh would take months to reach
 * every cached movie. A movie with no collection stays NULL, so a rerun
 * refetches those too.
 */
async function up(db: Kysely<unknown>) {
  // IF NOT EXISTS keeps a rerun idempotent: CockroachDB has no transactional
  // DDL, so a mid-run failure leaves the columns behind.
  await db.schema
    .alterTable("movie_details")
    .addColumn("collection_id", "int8", (col) => col.ifNotExists())
    .addColumn("collection_name", "text", (col) => col.ifNotExists())
    .execute();

  const typedDb = db.$extendTables<MigrationTables>();
  const movies = await typedDb
    .selectFrom("movie_details")
    .where("collection_id", "is", null)
    .select("external_id")
    .execute();

  if (movies.length > 0 && !hasValue(process.env.TMDB_API_KEY)) {
    throw new Error("TMDB_API_KEY is not set; it is needed to backfill movie collections");
  }

  console.log(`Backfilling collections for ${movies.length} movies`);
  let errors = 0;
  for (let i = 0; i < movies.length; i += BATCH_SIZE) {
    const batch = movies.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async ({ external_id }) => ({
        externalId: external_id,
        collection: await fetchCollection(external_id),
      })),
    );
    const fetched: MigrationTables["movie_details"][] = [];
    for (const result of results) {
      if (result.status === "rejected") {
        errors++;
        console.error(
          `Error fetching movie: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
        );
        continue;
      }
      const { externalId, collection } = result.value;
      if (!isDefined(collection)) continue;
      fetched.push({
        external_id: externalId,
        collection_id: collection.id,
        collection_name: collection.name,
      });
    }
    if (hasElements(fetched)) {
      // Every movie already exists, so the upsert only ever updates.
      await typedDb
        .insertInto("movie_details")
        .values(fetched)
        .onConflict((oc) =>
          oc.column("external_id").doUpdateSet((eb) => ({
            collection_id: eb.ref("excluded.collection_id"),
            collection_name: eb.ref("excluded.collection_name"),
          })),
        )
        .execute();
    }
    if (i + BATCH_SIZE < movies.length) {
      await new Promise((resolve) => {
        setTimeout(resolve, BATCH_DELAY_MS);
      });
    }
    console.log(`Progress: ${Math.min(i + BATCH_SIZE, movies.length)}/${movies.length}`);
  }
  if (movies.length > 0 && errors === movies.length) {
    // Every request failing means a missing key or TMDB outage, not bad data.
    // Throwing keeps the migration unapplied so the backfill runs again.
    throw new Error(`Collection backfill failed for all ${movies.length} movies`);
  }
  console.log(`Collection backfill done with ${errors} errors`);
}

async function down(db: Kysely<unknown>) {
  await db.schema
    .alterTable("movie_details")
    .dropColumn("collection_name")
    .dropColumn("collection_id")
    .execute();
}

export default { name: "AddMovieCollection", up, down };
