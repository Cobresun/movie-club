import { sql, type SqlBool } from "kysely";
import { jsonBuildObject } from "kysely/helpers/postgres";

import { isDefined, hasValue } from "../../../../lib/checks/checks.js";
import { MAJOR_CAST_SIZE, STAR_POPULARITY } from "../../../../lib/movie/majorCast.js";
import { WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedWorkData,
  type ListInsertDto,
  type WorkDataSummary,
} from "../../../../lib/types/lists";
import { type MovieDataSummary } from "../../../../lib/types/movie";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import { type CastMember } from "../../../../lib/types/tmdb";
import { db } from "../database";
import { collectionFromRow, insertMovieDetails, updateMovieDetails } from "../movieDetailsUpdater";
import { getTMDBMovieData, getTMDBPosterUrlBuilder, getTMDBRecommendations } from "../tmdb";
import { funFactsPrompt } from "./funFactsPrompt";
import { movieDailyGame } from "./movieDailyGame";
import { type MediaProvider, numOrUndefined, type RefreshResult } from "./types";

/**
 * Builds the `movie_details` + junction aggregates for a set of external IDs,
 * leaving out the cast and the long-form text. Those dominate row size, so
 * keeping them out of this query keeps bulk list/review responses small and
 * avoids shipping megabytes from the database on every list load.
 *
 * A movie cached without an overview is treated as not cached at all.
 */
function summaryQuery(externalIds: string[]) {
  return db
    .with("genres_agg", (qb) =>
      qb
        .selectFrom("movie_genres")
        .select(["external_id", db.fn.agg<string[]>("array_agg", ["genre_name"]).as("genres")])
        .groupBy("external_id"),
    )
    .with("companies_agg", (qb) =>
      qb
        .selectFrom("movie_production_companies")
        .select([
          "external_id",
          db.fn.agg<string[]>("array_agg", ["company_name"]).as("production_companies"),
        ])
        .groupBy("external_id"),
    )
    .with("countries_agg", (qb) =>
      qb
        .selectFrom("movie_production_countries")
        .select([
          "external_id",
          db.fn.agg<string[]>("array_agg", ["country_name"]).as("production_countries"),
        ])
        .groupBy("external_id"),
    )
    .with("directors_agg", (qb) =>
      qb
        .selectFrom("movie_directors")
        .select((eb) => [
          "external_id",
          eb.fn
            .jsonAgg(
              jsonBuildObject({
                name: eb.ref("director_name"),
                profilePath: eb.ref("profile_path"),
              }),
            )
            .as("directors"),
        ])
        .groupBy("external_id"),
    )
    .with("cast_names_agg", (qb) =>
      qb
        .selectFrom("movie_actors")
        .select((eb) => [
          "external_id",
          // Major cast only (top-billed OR a popularity star), filtered in the
          // DB so the payload still ships names only — see lib/movie/majorCast.
          eb.fn
            .agg<string[]>("array_agg", ["actor_name"])
            .orderBy("cast_order")
            .filterWhere((fb) =>
              // cast_order (Int8) and popularity (Numeric) select as strings, so
              // Kysely rejects a numeric operand outright. Keep the column names
              // type-checked via fb.ref and bind the numeric thresholds as params.
              fb.or([
                sql<SqlBool>`${fb.ref("cast_order")} < ${MAJOR_CAST_SIZE}`,
                sql<SqlBool>`${fb.ref("popularity")} >= ${STAR_POPULARITY}`,
              ]),
            )
            .as("major_cast_names"),
        ])
        .groupBy("external_id"),
    )
    .selectFrom("movie_details")
    .where("movie_details.external_id", "in", externalIds)
    .where("movie_details.overview", "is not", null)
    .where("movie_details.overview", "!=", "")
    .leftJoin("genres_agg", "genres_agg.external_id", "movie_details.external_id")
    .leftJoin("companies_agg", "companies_agg.external_id", "movie_details.external_id")
    .leftJoin("countries_agg", "countries_agg.external_id", "movie_details.external_id")
    .leftJoin("directors_agg", "directors_agg.external_id", "movie_details.external_id")
    .leftJoin("cast_names_agg", "cast_names_agg.external_id", "movie_details.external_id")
    .select([
      "movie_details.external_id",
      "movie_details.tmdb_score",
      "movie_details.runtime",
      "movie_details.budget",
      "movie_details.revenue",
      "movie_details.release_date",
      "movie_details.adult",
      "movie_details.backdrop_path",
      "movie_details.imdb_id",
      "movie_details.original_language",
      "movie_details.original_title",
      "movie_details.popularity",
      "movie_details.poster_path",
      "movie_details.status",
      "movie_details.collection_id",
      "movie_details.collection_name",
      "genres_agg.genres",
      "companies_agg.production_companies",
      "countries_agg.production_countries",
      "directors_agg.directors",
      "cast_names_agg.major_cast_names",
    ]);
}

type MovieSummaryRow = Awaited<ReturnType<ReturnType<typeof summaryQuery>["execute"]>>[number];

/** Enough candidates per seed for its pull to reach past what the club already has. */
const SIMILAR_PER_SEED = 20;
/** TMDB's recommendations rarely run past two pages of relevant titles. */
const MAX_SIMILAR_PAGES = 2;

async function similarMovies(
  externalId: string,
  excludedIds: ReadonlySet<string>,
  posterUrl: (posterPath: string) => string,
): Promise<SimilarWork[]> {
  const similar: SimilarWork[] = [];
  for (let page = 1; page <= MAX_SIMILAR_PAGES; page++) {
    const response = await getTMDBRecommendations(Number.parseInt(externalId, 10), page);
    for (const movie of response.results) {
      // Adult titles are excluded to match search (`include_adult=false`). A
      // posterless card reads as broken in the add grid, and TMDB's posterless
      // recommendations are overwhelmingly obscure entries nobody is looking for.
      if (movie.adult || !hasValue(movie.poster_path)) continue;
      if (excludedIds.has(String(movie.id))) continue;
      similar.push({
        externalId: String(movie.id),
        title: movie.title,
        subtitle: hasValue(movie.release_date) ? movie.release_date.slice(0, 4) : undefined,
        imageUrl: posterUrl(movie.poster_path),
      });
    }
    if (similar.length >= SIMILAR_PER_SEED || page >= response.total_pages) break;
  }
  return similar;
}

/**
 * Maps a raw `movie_details` aggregate row to the public {@link MovieDataSummary}
 * shape: nullable Int8/decimal columns become `number | undefined`, dates become
 * ISO strings, and aggregate arrays default to `[]`. Exported for unit testing.
 */
export function toMovieDataSummary(row: MovieSummaryRow): MovieDataSummary {
  return {
    kind: "movie",
    majorCastNames: row.major_cast_names?.filter(Boolean) ?? [],
    directors: row.directors?.filter(isDefined) ?? [],
    genres: row.genres?.filter(Boolean) ?? [],
    production_companies: row.production_companies?.filter(Boolean) ?? [],
    production_countries: row.production_countries?.filter(Boolean) ?? [],
    adult: row.adult ?? undefined,
    backdrop_path: row.backdrop_path ?? undefined,
    budget: numOrUndefined(row.budget),
    collection: collectionFromRow(row),
    imdb_id: row.imdb_id ?? undefined,
    original_language: row.original_language ?? undefined,
    original_title: row.original_title ?? undefined,
    popularity: numOrUndefined(row.popularity),
    poster_path: row.poster_path ?? undefined,
    release_date: row.release_date?.toISOString(),
    revenue: numOrUndefined(row.revenue),
    runtime: numOrUndefined(row.runtime),
    status: row.status ?? undefined,
    vote_average: numOrUndefined(row.tmdb_score),
  };
}

class MovieProvider implements MediaProvider {
  readonly type = WorkType.MOVIE;
  readonly defaultListTitle = "Watch List";
  readonly dailyGame = movieDailyGame;

  async fetchAndCacheDetails(externalId: string): Promise<void> {
    // Details are immutable enough that a cached row means the TMDB round
    // trip can be skipped entirely — the scheduled refresh keeps rows fresh.
    // This makes re-adding a known movie (the common case) a single query.
    const cached = await db
      .selectFrom("movie_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    if (isDefined(cached)) return;

    const { data } = await getTMDBMovieData(Number.parseInt(externalId, 10));
    await insertMovieDetails(externalId, data, db);
  }

  async getExternalData(externalIds: string[]): Promise<Map<string, DetailedWorkData>> {
    const map = new Map<string, DetailedWorkData>();
    if (externalIds.length === 0) return map;

    const [rows, casts] = await Promise.all([
      summaryQuery(externalIds)
        .select(["movie_details.homepage", "movie_details.overview", "movie_details.tagline"])
        .execute(),
      this.getCast(externalIds),
    ]);
    for (const row of rows) {
      map.set(row.external_id, {
        ...toMovieDataSummary(row),
        homepage: row.homepage ?? undefined,
        overview: row.overview ?? undefined,
        tagline: row.tagline ?? undefined,
        actors: casts.get(row.external_id) ?? [],
      });
    }
    return map;
  }

  async getExternalDataSummary(externalIds: string[]): Promise<Map<string, WorkDataSummary>> {
    const map = new Map<string, WorkDataSummary>();
    if (externalIds.length === 0) return map;

    const rows = await summaryQuery(externalIds).execute();
    for (const row of rows) {
      map.set(row.external_id, toMovieDataSummary(row));
    }
    return map;
  }

  async getCast(externalIds: string[]): Promise<Map<string, CastMember[]>> {
    const map = new Map<string, CastMember[]>();
    if (externalIds.length === 0) return map;

    const rows = await db
      .selectFrom("movie_actors")
      .where("external_id", "in", externalIds)
      .select(["external_id", "actor_name", "character_name", "profile_path"])
      .orderBy("external_id")
      .orderBy("cast_order")
      .execute();
    for (const row of rows) {
      const cast = map.get(row.external_id) ?? [];
      cast.push({
        name: row.actor_name,
        character: row.character_name,
        profilePath: row.profile_path,
      });
      map.set(row.external_id, cast);
    }
    return map;
  }

  async getCastNames(externalIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (externalIds.length === 0) return map;

    const rows = await db
      .selectFrom("movie_actors")
      .where("external_id", "in", externalIds)
      .select((eb) => [
        "external_id",
        eb.fn.agg<string[]>("array_agg", ["actor_name"]).orderBy("cast_order").as("cast_names"),
      ])
      .groupBy("external_id")
      .execute();
    for (const row of rows) {
      map.set(row.external_id, row.cast_names.filter(Boolean));
    }
    return map;
  }

  resolveChild(): Promise<ListInsertDto | undefined> {
    return Promise.resolve(undefined);
  }

  async getDiscussionPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    const label = await this.promptLabel(work);
    return `Generate 3 to 5 discussion prompts for a movie club rewatching "${label}". Every prompt must be specific to THIS film — naming its actual characters, scenes, lines, or moments — never a generic question that could apply to any movie.

Order the prompts by depth: the first should be casual and easy to answer — a low-stakes entry point. Each subsequent prompt should be more thought-provoking than the last, with the final one being substantial — a real book-club-worthy question, adapted for film.

Whenever the film supports it, frame prompts as debates: questions with defensible answers on more than one side, designed to spark disagreement among friends rather than consensus. Keep each prompt succinct — one clear, concise question with no preamble.

If you do not recognize this film or cannot confirm it is a real movie, return 0 questions.`;
  }

  async getFunFactsPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    return funFactsPrompt({
      label: `"${await this.promptLabel(work)}"`,
      unit: "film",
      club: "movie club",
      finished: "watched",
      spoilers: "Spoilers for this film are fine: everyone has seen it.",
      trivia:
        "how the film was made and received — casting, production stories, filming locations, improvised lines, hidden details, box office and awards.",
      revealed:
        "what the filmmakers or cast have disclosed since about its story and characters — what a scene or the ending meant, a character's backstory or fate, cut storylines, alternate endings, or an ambiguity they settled.",
    });
  }

  /** The title with its release year, so the model can tell remakes apart. */
  private async promptLabel(work: { title: string; externalId: string | null }): Promise<string> {
    if (!hasValue(work.externalId)) return work.title;
    const details = await db
      .selectFrom("movie_details")
      .where("external_id", "=", work.externalId)
      .select("release_date")
      .executeTakeFirst();
    const releaseYear = details?.release_date?.getFullYear().toString();
    return hasValue(releaseYear) ? `${work.title} (${releaseYear})` : work.title;
  }

  async getSimilarWorks(
    externalIds: string[],
    excludedIds: ReadonlySet<string>,
  ): Promise<Map<string, SimilarWork[]>> {
    const posterUrl = await getTMDBPosterUrlBuilder();
    const similar = await Promise.all(
      externalIds.map(async (externalId) => {
        try {
          return [externalId, await similarMovies(externalId, excludedIds, posterUrl)] as const;
        } catch (error) {
          console.error(`Failed to fetch works similar to ${externalId}: ${String(error)}`);
          return undefined;
        }
      }),
    );
    return new Map(similar.filter(isDefined));
  }

  async refreshStaleDetails(limit: number): Promise<RefreshResult> {
    const stale = await db
      .selectFrom("movie_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();

    const result: RefreshResult = { processed: 0, updated: 0, errors: [] };
    for (const { external_id } of stale) {
      result.processed++;
      try {
        const { data } = await getTMDBMovieData(Number.parseInt(external_id, 10));
        await db.transaction().execute((trx) => updateMovieDetails(external_id, data, trx));
        result.updated++;
      } catch (error) {
        result.errors.push({
          externalId: external_id,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }
    return result;
  }
}

export default new MovieProvider();
