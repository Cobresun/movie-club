import axios from "axios";
import { type Kysely } from "kysely";

import { hasElements, type NonEmptyArray } from "../../lib/checks/checks";

interface TMDBCastMember {
  id: number;
  name: string;
  order: number;
  profile_path: string | null;
}

interface TMDBCrewMember {
  id: number;
  name: string;
  job: string;
  profile_path: string | null;
}

interface TMDBCreditsResponse {
  id: number;
  cast: TMDBCastMember[];
  crew: TMDBCrewMember[];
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
  movie_actors: { external_id: string; actor_id: number; profile_path: string | null };
  movie_directors: {
    external_id: string;
    director_name: string;
    director_id: number | null;
    profile_path: string | null;
  };
};

async function updateActors(
  db: Kysely<MigrationTables>,
  externalId: string,
  cast: NonEmptyArray<TMDBCastMember>,
) {
  const [first, ...rest] = cast;
  await db
    .updateTable("movie_actors")
    .set((eb) => ({
      profile_path: rest
        .reduce(
          (paths, actor) => paths.when(actor.id).then(actor.profile_path),
          eb.case("actor_id").when(first.id).then(first.profile_path),
        )
        .end(),
    }))
    .where("external_id", "=", externalId)
    .where(
      "actor_id",
      "in",
      cast.map((actor) => actor.id),
    )
    .execute();
}

async function updateDirectors(
  db: Kysely<MigrationTables>,
  externalId: string,
  directors: NonEmptyArray<TMDBCrewMember>,
) {
  const [first, ...rest] = directors;
  await db
    .updateTable("movie_directors")
    .set((eb) => ({
      director_id: rest
        .reduce(
          (ids, director) => ids.when(director.name).then(director.id),
          eb.case("director_name").when(first.name).then(first.id),
        )
        .end(),
      profile_path: rest
        .reduce(
          (paths, director) => paths.when(director.name).then(director.profile_path),
          eb.case("director_name").when(first.name).then(first.profile_path),
        )
        .end(),
    }))
    .where("external_id", "=", externalId)
    .where(
      "director_name",
      "in",
      directors.map((director) => director.name),
    )
    .execute();
}

async function up(db: Kysely<unknown>) {
  // IF NOT EXISTS keeps a rerun idempotent: CockroachDB has no transactional
  // DDL, so a mid-run failure leaves the columns behind.
  await db.schema
    .alterTable("movie_actors")
    .addColumn("profile_path", "varchar", (col) => col.ifNotExists())
    .execute();
  await db.schema
    .alterTable("movie_directors")
    .addColumn("director_id", "int8", (col) => col.ifNotExists())
    .addColumn("profile_path", "varchar", (col) => col.ifNotExists())
    .execute();

  const typedDb = db.$extendTables<MigrationTables>();

  const movies = await typedDb
    .selectFrom("movie_details")
    .innerJoin("movie_actors", "movie_actors.external_id", "movie_details.external_id")
    .where("movie_actors.profile_path", "is", null)
    .select(["movie_details.external_id", "movie_details.title"])
    .distinct()
    .execute();

  console.log(`Found ${movies.length} movies needing profile path backfill`);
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

    // One UPDATE per movie and table: one per person would be thousands of
    // round trips per batch, enough to exceed the Netlify build time limit.
    const updates: Promise<void>[] = [];

    for (const result of results) {
      if (result.status === "rejected") {
        const message =
          result.reason instanceof Error ? result.reason.message : String(result.reason);
        console.error(`Error fetching credits: ${message}`);
        errors++;
        continue;
      }

      const { movie, credits } = result.value;

      if (hasElements(credits.cast)) {
        updates.push(updateActors(typedDb, movie.external_id, credits.cast));
      }

      const directors = credits.crew.filter((c) => c.job === "Director");
      if (hasElements(directors)) {
        updates.push(updateDirectors(typedDb, movie.external_id, directors));
      }

      processed++;
      console.log(`Processed: ${movie.title ?? movie.external_id}`);
    }

    await Promise.all(updates);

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
    .alterTable("movie_directors")
    .dropColumn("profile_path", (col) => col.ifExists())
    .dropColumn("director_id", (col) => col.ifExists())
    .execute();
  await db.schema
    .alterTable("movie_actors")
    .dropColumn("profile_path", (col) => col.ifExists())
    .execute();
}

export default { name: "20260315_AddPersonProfilePaths", up, down };
