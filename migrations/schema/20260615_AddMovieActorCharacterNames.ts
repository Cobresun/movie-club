import axios from "axios";
import { type Kysely } from "kysely";

import { hasElements, type NonEmptyArray } from "../../lib/checks/checks";

interface TMDBCastMember {
  id: number;
  name: string;
  character: string;
  order: number;
}

interface TMDBCreditsResponse {
  id: number;
  cast: TMDBCastMember[];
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
  movie_actors: { external_id: string; actor_id: number; character_name: string | null };
};

async function updateCharacters(
  db: Kysely<MigrationTables>,
  externalId: string,
  cast: NonEmptyArray<TMDBCastMember>,
) {
  const [first, ...rest] = cast;
  await db
    .updateTable("movie_actors")
    .set((eb) => ({
      character_name: rest
        .reduce(
          (characters, actor) => characters.when(actor.id).then(actor.character),
          eb.case("actor_id").when(first.id).then(first.character),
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

async function up(db: Kysely<unknown>) {
  // IF NOT EXISTS keeps a rerun idempotent: CockroachDB has no transactional
  // DDL, so a mid-run failure leaves the column behind.
  await db.schema
    .alterTable("movie_actors")
    .addColumn("character_name", "varchar", (col) => col.ifNotExists())
    .execute();

  const typedDb = db.$extendTables<MigrationTables>();

  const movies = await typedDb
    .selectFrom("movie_details as md")
    .innerJoin("movie_actors as ma", "ma.external_id", "md.external_id")
    .where("ma.character_name", "is", null)
    .select(["md.external_id", "md.title"])
    .distinct()
    .execute();

  console.log(`Found ${movies.length} movies needing character name backfill`);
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

    // One UPDATE per movie: one per cast member would be thousands of round
    // trips per batch, enough to exceed the Netlify build time limit.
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
        updates.push(updateCharacters(typedDb, movie.external_id, credits.cast));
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
    .alterTable("movie_actors")
    .dropColumn("character_name", (col) => col.ifExists())
    .execute();
}

export default { name: "20260615_AddMovieActorCharacterNames", up, down };
