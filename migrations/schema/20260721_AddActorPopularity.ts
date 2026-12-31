import axios from "axios";
import { type Kysely } from "kysely";

import { hasElements, type NonEmptyArray } from "../../lib/checks/checks";

interface TMDBCastMember {
  id: number;
  order: number;
  popularity: number;
}

interface TMDBCreditsResponse {
  id: number;
  cast: TMDBCastMember[];
}

interface ActorPopularity {
  actorId: number;
  popularity: number;
}

function toActorPopularity(castMember: TMDBCastMember): ActorPopularity {
  return { actorId: castMember.id, popularity: castMember.popularity };
}

const BATCH_SIZE = 40;
const BATCH_DELAY_MS = 1000;

async function fetchCredits(externalId: string): Promise<TMDBCreditsResponse> {
  const tmdbApiKey = process.env.TMDB_API_KEY;
  const response = await axios.get<TMDBCreditsResponse>(
    `https://api.themoviedb.org/3/movie/${externalId}/credits?api_key=${tmdbApiKey}`,
  );
  return response.data;
}

type MigrationTables = {
  movie_details: { external_id: string; title: string | null };
  movie_actors: {
    external_id: string;
    actor_id: number;
    popularity: number | null;
  };
};

/**
 * Adds a per-actor `popularity` column to `movie_actors` and backfills it from
 * TMDB. The reviews-spotlight "Familiar face" fact uses it as a recognizability
 * signal so a genuinely famous actor billed just outside a large ensemble's
 * top-billed slice (e.g. Tom Holland in an Avengers movie) still counts as a
 * major presence.
 */
async function up(db: Kysely<unknown>) {
  // IF NOT EXISTS keeps re-runs idempotent: CockroachDB has no transactional
  // DDL, so a mid-run failure leaves the column behind.
  await db.schema
    .alterTable("movie_actors")
    .addColumn("popularity", "numeric", (col) => col.ifNotExists())
    .execute();

  const typedDb = db.$extendTables<MigrationTables>();

  const movies = await typedDb
    .selectFrom("movie_details")
    .innerJoin("movie_actors", "movie_actors.external_id", "movie_details.external_id")
    .where("movie_actors.popularity", "is", null)
    .select(["movie_details.external_id", "movie_details.title"])
    .distinct()
    .execute();

  console.log(`Found ${movies.length} movies needing popularity backfill`);
  let processed = 0;
  let errors = 0;

  for (let i = 0; i < movies.length; i += BATCH_SIZE) {
    const batch = movies.slice(i, i + BATCH_SIZE);

    const results = await Promise.allSettled(
      batch.map((movie) =>
        fetchCredits(movie.external_id).then((credits) => ({
          movie,
          credits,
        })),
      ),
    );

    const actorUpdates = new Map<string, NonEmptyArray<ActorPopularity>>();

    for (const result of results) {
      if (result.status === "rejected") {
        const message =
          result.reason instanceof Error ? result.reason.message : String(result.reason);
        console.error(`Error fetching credits: ${message}`);
        errors++;
        continue;
      }

      const { movie, credits } = result.value;

      // An empty cast would render an invalid `CASE actor_id END` / `IN ()`.
      if (hasElements(credits.cast)) {
        const [firstCastMember, ...restOfCast] = credits.cast;
        actorUpdates.set(movie.external_id, [
          toActorPopularity(firstCastMember),
          ...restOfCast.map(toActorPopularity),
        ]);
      }

      processed++;
      console.log(`Processed: ${movie.title ?? movie.external_id}`);
    }

    // One UPDATE per movie: one per cast member would be thousands of round
    // trips per batch, enough to exceed the Netlify build time limit.
    await Promise.all(
      [...actorUpdates].map(([externalId, actors]) =>
        typedDb
          .updateTable("movie_actors")
          .set((eb) => {
            const [firstActor, ...restOfActors] = actors;
            let popularityCase = eb
              .case("actor_id")
              .when(firstActor.actorId)
              .then(firstActor.popularity);
            for (const actor of restOfActors) {
              popularityCase = popularityCase.when(actor.actorId).then(actor.popularity);
            }
            return { popularity: popularityCase.end() };
          })
          .where("external_id", "=", externalId)
          .where(
            "actor_id",
            "in",
            actors.map((a) => a.actorId),
          )
          .execute(),
      ),
    );

    // TMDB allows 40 requests per 10 seconds.
    if (i + BATCH_SIZE < movies.length) {
      await new Promise((resolve) => {
        setTimeout(resolve, BATCH_DELAY_MS);
      });
    }

    console.log(`Progress: ${Math.min(i + BATCH_SIZE, movies.length)}/${movies.length}`);
  }

  console.log("\n=== Backfill Summary ===");
  console.log(`Total movies: ${movies.length}`);
  console.log(`Successfully processed: ${processed}`);
  console.log(`Errors: ${errors}`);
}

async function down(db: Kysely<unknown>) {
  await db.schema
    .alterTable("movie_actors")
    .dropColumn("popularity", (col) => col.ifExists())
    .execute();
}

export default { name: "20260721_AddActorPopularity", up, down };
