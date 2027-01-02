import { type Transaction } from "kysely";
import { jsonBuildObject } from "kysely/helpers/postgres";

import { hasValue, isDefined } from "../../../lib/checks/checks.js";
import { MAJOR_CAST_SIZE, STAR_POPULARITY } from "../../../lib/movie/majorCast.js";
import { streamingServicesByRegion } from "../../../lib/streamingServices.js";
import { type DB, WorkType } from "../../../lib/types/generated/db";
import { type TMDBMovieCollection, type TMDBMovieData } from "../../../lib/types/movie";
import { db } from "../utils/database";

/** A cached movie as lists and reviews show it: no cast and no long-form text. */
export interface MovieSummaryRow {
  external_id: string;
  tmdb_score: string | null;
  runtime: string | null;
  budget: string | null;
  revenue: string | null;
  release_date: Date | null;
  adult: boolean | null;
  backdrop_path: string | null;
  imdb_id: string | null;
  original_language: string | null;
  original_title: string | null;
  popularity: string | null;
  poster_path: string | null;
  status: string | null;
  title: string | null;
  collection: TMDBMovieCollection | undefined;
  genres: string[] | null;
  production_companies: string[] | null;
  production_countries: string[] | null;
  directors: { name: string; profilePath: string | null }[] | null;
  major_cast_names: string[] | null;
}

export interface MovieDetailRow extends MovieSummaryRow {
  homepage: string | null;
  overview: string | null;
  tagline: string | null;
}

export interface MovieCastRow {
  external_id: string;
  actor_id: string;
  actor_name: string;
  character_name: string | null;
  cast_order: string;
  popularity: string | null;
  profile_path: string | null;
}

export interface MovieDirectorRow {
  external_id: string;
  director_id: string;
  director_name: string;
  profile_path: string | null;
}

/** A daily-game catalog movie with the fields the game compares on. */
export interface MovieGameRow {
  external_id: string;
  title: string;
  release_date: Date | null;
  original_language: string | null;
  collection: TMDBMovieCollection | undefined;
  poster_path: string | null;
}

export interface MovieTagRow {
  external_id: string;
  tag: string;
}

export interface MovieGameData {
  movies: MovieGameRow[];
  directors: MovieTagRow[];
  cast: (MovieTagRow & { character_name: string | null })[];
  companies: MovieTagRow[];
  genres: MovieTagRow[];
}

/**
 * A row carries a collection only when both columns are set; the id is an
 * INT8, so Kysely returns a string.
 */
function toCollection(row: {
  collection_id: string | null;
  collection_name: string | null;
}): TMDBMovieCollection | undefined {
  return isDefined(row.collection_id) && hasValue(row.collection_name)
    ? { id: Number(row.collection_id), name: row.collection_name }
    : undefined;
}

function detailsValues(tmdbData: TMDBMovieData) {
  return {
    tmdb_score: tmdbData.vote_average,
    runtime: tmdbData.runtime,
    budget: tmdbData.budget,
    revenue: tmdbData.revenue,
    release_date: tmdbData.release_date ? new Date(tmdbData.release_date) : null,
    adult: tmdbData.adult,
    backdrop_path: tmdbData.backdrop_path,
    homepage: tmdbData.homepage,
    imdb_id: tmdbData.imdb_id,
    original_language: tmdbData.original_language,
    original_title: tmdbData.original_title,
    overview: tmdbData.overview,
    popularity: tmdbData.popularity,
    poster_path: tmdbData.poster_path,
    status: tmdbData.status,
    tagline: tmdbData.tagline,
    title: tmdbData.title,
    collection_id: tmdbData.belongs_to_collection?.id ?? null,
    collection_name: tmdbData.belongs_to_collection?.name ?? null,
    streaming_services: streamingServicesByRegion(tmdbData["watch/providers"]),
  };
}

function directorsOf(tmdbData: TMDBMovieData) {
  return (tmdbData.credits?.crew ?? []).filter((c) => c.job === "Director");
}

function actorsOf(tmdbData: TMDBMovieData) {
  return (tmdbData.credits?.cast ?? []).sort((a, b) => a.order - b.order);
}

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
              // the thresholds are bound as strings too.
              fb.or([
                fb("cast_order", "<", String(MAJOR_CAST_SIZE)),
                fb("popularity", ">=", String(STAR_POPULARITY)),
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
      "movie_details.title",
      "movie_details.collection_id",
      "movie_details.collection_name",
      "genres_agg.genres",
      "companies_agg.production_companies",
      "countries_agg.production_countries",
      "directors_agg.directors",
      "cast_names_agg.major_cast_names",
    ]);
}

const catalogued = () =>
  db.selectFrom("daily_game_catalog").select("external_id").where("work_type", "=", WorkType.MOVIE);

/** Owns `movie_details` and its junction tables (genres, companies, countries, directors, actors). */
class MovieDetailsRepository {
  async exists(externalId: string): Promise<boolean> {
    const row = await db
      .selectFrom("movie_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    return isDefined(row);
  }

  async getSummaries(externalIds: string[]): Promise<MovieSummaryRow[]> {
    if (externalIds.length === 0) return [];
    const rows = await summaryQuery(externalIds).execute();
    return rows.map(({ collection_id, collection_name, ...row }) => ({
      ...row,
      collection: toCollection({ collection_id, collection_name }),
    }));
  }

  /** {@link getSummaries} with the long-form text. */
  async getDetails(externalIds: string[]): Promise<MovieDetailRow[]> {
    if (externalIds.length === 0) return [];
    const rows = await summaryQuery(externalIds)
      .select(["movie_details.homepage", "movie_details.overview", "movie_details.tagline"])
      .execute();
    return rows.map(({ collection_id, collection_name, ...row }) => ({
      ...row,
      collection: toCollection({ collection_id, collection_name }),
    }));
  }

  /** Every cached cast member, in billing order per movie. */
  async getCast(externalIds: string[]): Promise<MovieCastRow[]> {
    if (externalIds.length === 0) return [];
    return db
      .selectFrom("movie_actors")
      .where("external_id", "in", externalIds)
      .select([
        "external_id",
        "actor_id",
        "actor_name",
        "character_name",
        "cast_order",
        "popularity",
        "profile_path",
      ])
      .orderBy("external_id")
      .orderBy("cast_order")
      .execute();
  }

  /** Every cached director with a TMDB person id for the given movies. */
  async getDirectors(externalIds: string[]): Promise<MovieDirectorRow[]> {
    if (externalIds.length === 0) return [];
    const rows = await db
      .selectFrom("movie_directors")
      .where("external_id", "in", externalIds)
      .where("director_id", "is not", null)
      .select(["external_id", "director_id", "director_name", "profile_path"])
      .execute();
    return rows.flatMap((row) =>
      hasValue(row.director_id) ? [{ ...row, director_id: row.director_id }] : [],
    );
  }

  /** Cached cast rows for `actorIds` within the given `externalIds` (uses the `external_id` index). */
  async getActorsForMovies(externalIds: string[], actorIds: string[]): Promise<MovieCastRow[]> {
    if (externalIds.length === 0 || actorIds.length === 0) return [];
    return db
      .selectFrom("movie_actors")
      .where("external_id", "in", externalIds)
      .where("actor_id", "in", actorIds)
      .select([
        "external_id",
        "actor_id",
        "actor_name",
        "character_name",
        "cast_order",
        "popularity",
        "profile_path",
      ])
      .orderBy("cast_order")
      .execute();
  }

  /** Cached director rows for `directorIds` within the given `externalIds` (uses the `external_id` index). */
  async getDirectorsForMovies(
    externalIds: string[],
    directorIds: string[],
  ): Promise<MovieDirectorRow[]> {
    if (externalIds.length === 0 || directorIds.length === 0) return [];
    const rows = await db
      .selectFrom("movie_directors")
      .where("external_id", "in", externalIds)
      .where("director_id", "in", directorIds)
      .select(["external_id", "director_id", "director_name", "profile_path"])
      .execute();
    return rows.flatMap((row) =>
      hasValue(row.director_id) ? [{ ...row, director_id: row.director_id }] : [],
    );
  }

  /** Each movie's cast names in billing order. */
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
    for (const row of rows) map.set(row.external_id, row.cast_names);
    return map;
  }

  async getReleaseDate(externalId: string): Promise<Date | undefined> {
    const row = await db
      .selectFrom("movie_details")
      .where("external_id", "=", externalId)
      .select("release_date")
      .executeTakeFirst();
    return row?.release_date ?? undefined;
  }

  /** The `limit` movies refreshed longest ago. */
  async getStalest(limit: number): Promise<string[]> {
    const rows = await db
      .selectFrom("movie_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();
    return rows.map((row) => row.external_id);
  }

  /** Each movie's stored `streaming_services`, unparsed. */
  async getStreamingServices(externalIds: string[]): Promise<Map<string, unknown>> {
    if (externalIds.length === 0) return new Map();
    const rows = await db
      .selectFrom("movie_details")
      .where("external_id", "in", externalIds)
      .select(["external_id", "streaming_services"])
      .execute();
    return new Map(rows.map((row) => [row.external_id, row.streaming_services]));
  }

  /**
   * The daily-game catalog's movies and their clues. A movie without an
   * overview has no cached details worth ranking and is left out, as it is
   * from every list. The cast is the major cast only.
   */
  async getDailyGameData(): Promise<MovieGameData> {
    const [details, directors, cast, companies, genres] = await Promise.all([
      db
        .selectFrom("movie_details")
        .innerJoin(
          "daily_game_catalog",
          "daily_game_catalog.external_id",
          "movie_details.external_id",
        )
        .select([
          "movie_details.external_id",
          "daily_game_catalog.title",
          "movie_details.release_date",
          "movie_details.original_language",
          "movie_details.collection_id",
          "movie_details.collection_name",
          "movie_details.poster_path",
        ])
        .where("daily_game_catalog.work_type", "=", WorkType.MOVIE)
        .where("movie_details.overview", "is not", null)
        .where("movie_details.overview", "!=", "")
        .execute(),
      db
        .selectFrom("movie_directors")
        .select(["external_id", "director_name as tag"])
        .where("external_id", "in", catalogued())
        .execute(),
      db
        .selectFrom("movie_actors")
        .select(["external_id", "actor_name as tag", "character_name"])
        .where("external_id", "in", catalogued())
        // cast_order (Int8) and popularity (Numeric) select as strings, so the
        // thresholds are bound as strings too.
        .where((eb) =>
          eb.or([
            eb("cast_order", "<", String(MAJOR_CAST_SIZE)),
            eb("popularity", ">=", String(STAR_POPULARITY)),
          ]),
        )
        .orderBy("external_id")
        .orderBy("cast_order")
        .execute(),
      db
        .selectFrom("movie_production_companies")
        .select(["external_id", "company_name as tag"])
        .where("external_id", "in", catalogued())
        .execute(),
      db
        .selectFrom("movie_genres")
        .select(["external_id", "genre_name as tag"])
        .where("external_id", "in", catalogued())
        .execute(),
    ]);
    return {
      movies: details.map(({ collection_id, collection_name, ...row }) => ({
        ...row,
        collection: toCollection({ collection_id, collection_name }),
      })),
      directors,
      cast,
      companies,
      genres,
    };
  }

  /**
   * Cache a movie first seen, in one transaction: a half-written movie would
   * count as cached and keep its gaps. Leaves an already cached movie as it is:
   * the scheduled refresh rewrites it through {@link replace}.
   */
  async insert(externalId: string, tmdbData: TMDBMovieData): Promise<void> {
    await db.transaction().execute((trx) => insertIn(trx, externalId, tmdbData));
  }

  /**
   * Rewrite a cached movie from fresh TMDB data in one transaction. Junction
   * rows are deleted and re-inserted so anything TMDB dropped goes too.
   */
  async replace(externalId: string, tmdbData: TMDBMovieData): Promise<void> {
    await db.transaction().execute((trx) => replaceIn(trx, externalId, tmdbData));
  }
}

async function insertIn(trx: Transaction<DB>, externalId: string, tmdbData: TMDBMovieData) {
  await trx
    .insertInto("movie_details")
    .values({ external_id: externalId, ...detailsValues(tmdbData) })
    .onConflict((oc) => oc.column("external_id").doNothing())
    .execute();

  if (tmdbData.genres.length > 0) {
    await trx
      .insertInto("movie_genres")
      .values(tmdbData.genres.map((g) => ({ external_id: externalId, genre_name: g.name })))
      .onConflict((oc) => oc.columns(["external_id", "genre_name"]).doNothing())
      .execute();
  }

  if (tmdbData.production_companies.length > 0) {
    await trx
      .insertInto("movie_production_companies")
      .values(
        tmdbData.production_companies.map((c) => ({
          external_id: externalId,
          company_name: c.name,
          logo_path: c.logo_path,
          origin_country: c.origin_country,
        })),
      )
      .onConflict((oc) => oc.columns(["external_id", "company_name"]).doNothing())
      .execute();
  }

  if (tmdbData.production_countries.length > 0) {
    await trx
      .insertInto("movie_production_countries")
      .values(
        tmdbData.production_countries.map((c) => ({
          external_id: externalId,
          country_code: c.iso_3166_1,
          country_name: c.name,
        })),
      )
      .onConflict((oc) => oc.columns(["external_id", "country_code"]).doNothing())
      .execute();
  }

  const directors = directorsOf(tmdbData);
  if (directors.length > 0) {
    await trx
      .insertInto("movie_directors")
      .values(
        directors.map((c) => ({
          external_id: externalId,
          director_name: c.name,
          director_id: c.id,
          profile_path: c.profile_path,
        })),
      )
      .onConflict((oc) => oc.columns(["external_id", "director_name"]).doNothing())
      .execute();
  }

  const actors = actorsOf(tmdbData);
  if (actors.length > 0) {
    await trx
      .insertInto("movie_actors")
      .values(
        actors.map((c) => ({
          external_id: externalId,
          actor_id: c.id,
          actor_name: c.name,
          character_name: c.character,
          cast_order: c.order,
          profile_path: c.profile_path,
          popularity: c.popularity,
        })),
      )
      .onConflict((oc) => oc.columns(["external_id", "actor_id"]).doNothing())
      .execute();
  }
}

async function replaceIn(trx: Transaction<DB>, externalId: string, tmdbData: TMDBMovieData) {
  await trx
    .updateTable("movie_details")
    .set({ ...detailsValues(tmdbData), updated_date: new Date() })
    .where("external_id", "=", externalId)
    .execute();

  await trx.deleteFrom("movie_genres").where("external_id", "=", externalId).execute();
  if (tmdbData.genres.length > 0) {
    await trx
      .insertInto("movie_genres")
      .values(tmdbData.genres.map((g) => ({ external_id: externalId, genre_name: g.name })))
      .execute();
  }

  await trx.deleteFrom("movie_directors").where("external_id", "=", externalId).execute();
  const directors = directorsOf(tmdbData);
  if (directors.length > 0) {
    await trx
      .insertInto("movie_directors")
      .values(
        directors.map((c) => ({
          external_id: externalId,
          director_name: c.name,
          director_id: c.id,
          profile_path: c.profile_path,
        })),
      )
      .execute();
  }

  await trx.deleteFrom("movie_actors").where("external_id", "=", externalId).execute();
  const actors = actorsOf(tmdbData);
  if (actors.length > 0) {
    await trx
      .insertInto("movie_actors")
      .values(
        actors.map((c) => ({
          external_id: externalId,
          actor_id: c.id,
          actor_name: c.name,
          character_name: c.character,
          cast_order: c.order,
          profile_path: c.profile_path,
          popularity: c.popularity,
        })),
      )
      .execute();
  }

  await trx
    .deleteFrom("movie_production_companies")
    .where("external_id", "=", externalId)
    .execute();
  if (tmdbData.production_companies.length > 0) {
    const uniqueCompanies = Array.from(
      new Map(tmdbData.production_companies.map((c) => [c.name, c])).values(),
    );
    await trx
      .insertInto("movie_production_companies")
      .values(
        uniqueCompanies.map((c) => ({
          external_id: externalId,
          company_name: c.name,
          logo_path: c.logo_path,
          origin_country: c.origin_country,
        })),
      )
      .execute();
  }

  await trx
    .deleteFrom("movie_production_countries")
    .where("external_id", "=", externalId)
    .execute();
  if (tmdbData.production_countries.length > 0) {
    await trx
      .insertInto("movie_production_countries")
      .values(
        tmdbData.production_countries.map((c) => ({
          external_id: externalId,
          country_code: c.iso_3166_1,
          country_name: c.name,
        })),
      )
      .execute();
  }
}

export default new MovieDetailsRepository();
