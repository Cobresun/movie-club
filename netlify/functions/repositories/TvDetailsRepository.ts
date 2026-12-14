import { type Transaction } from "kysely";

import { hasValue, isDefined } from "../../../lib/checks/checks.js";
import { streamingServicesByRegion } from "../../../lib/streamingServices.js";
import { type DB } from "../../../lib/types/generated/db";
import { formatTvAddress, type TMDBTvSeasonData, type TMDBTvShowData } from "../../../lib/types/tv";
import { db } from "../utils/database";

/** TMDB's season 0 holds specials, which the show's season list leaves out. */
const SPECIALS_SEASON = "0";

/** Show-level metadata plus its junction aggregates. */
export interface TvShowRow {
  external_id: string;
  name: string | null;
  overview: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date: Date | null;
  status: string | null;
  original_language: string | null;
  number_of_seasons: string | null;
  tmdb_score: string | null;
  genres: string[] | null;
  creators: string[] | null;
  networks: string[] | null;
  cast_names: string[] | null;
}

/** One season in its show's season list. */
export interface TvSeasonListingRow {
  show_external_id: string;
  season_number: string;
  name: string | null;
  episode_count: string;
  poster_path: string | null;
  air_date: Date | null;
}

export interface TvEpisodeRow {
  external_id: string;
  show_external_id: string;
  season_number: string;
  episode_number: string;
  name: string | null;
  overview: string | null;
  still_path: string | null;
  air_date: Date | null;
  runtime: string | null;
  tmdb_score: string | null;
}

export interface TvCastRow {
  external_id: string;
  actor_name: string;
  character_name: string | null;
  profile_path: string | null;
}

function toDate(value: string | undefined): Date | null {
  return hasValue(value) ? new Date(value) : null;
}

/**
 * Owns `tv_show_details`, its junction tables (genres, creators, networks,
 * cast), `tv_season_details` and `tv_episode_details`. Seasons and episodes
 * are keyed by their TV address.
 */
class TvDetailsRepository {
  async showExists(showId: string): Promise<boolean> {
    const row = await db
      .selectFrom("tv_show_details")
      .select("external_id")
      .where("external_id", "=", showId)
      .executeTakeFirst();
    return isDefined(row);
  }

  /**
   * Shows with their genres, creators, networks and cast names. Seasons and
   * episodes read from this too: those belong to the series, not to any one
   * episode of it.
   */
  async getShows(showIds: string[]): Promise<TvShowRow[]> {
    if (showIds.length === 0) return [];
    return db
      .with("genres_agg", (qb) =>
        qb
          .selectFrom("tv_show_genres")
          .select(["external_id", db.fn.agg<string[]>("array_agg", ["genre_name"]).as("genres")])
          .groupBy("external_id"),
      )
      .with("creators_agg", (qb) =>
        qb
          .selectFrom("tv_show_creators")
          .select((eb) => [
            "external_id",
            eb.fn.agg<string[]>("array_agg", ["creator_name"]).as("creators"),
          ])
          .groupBy("external_id"),
      )
      .with("networks_agg", (qb) =>
        qb
          .selectFrom("tv_show_networks")
          .select((eb) => [
            "external_id",
            eb.fn.agg<string[]>("array_agg", ["network_name"]).as("networks"),
          ])
          .groupBy("external_id"),
      )
      .with("cast_names_agg", (qb) =>
        qb
          .selectFrom("tv_show_cast")
          .select((eb) => [
            "external_id",
            eb.fn.agg<string[]>("array_agg", ["actor_name"]).orderBy("cast_order").as("cast_names"),
          ])
          .groupBy("external_id"),
      )
      .selectFrom("tv_show_details")
      .where("tv_show_details.external_id", "in", showIds)
      .leftJoin("genres_agg", "genres_agg.external_id", "tv_show_details.external_id")
      .leftJoin("creators_agg", "creators_agg.external_id", "tv_show_details.external_id")
      .leftJoin("networks_agg", "networks_agg.external_id", "tv_show_details.external_id")
      .leftJoin("cast_names_agg", "cast_names_agg.external_id", "tv_show_details.external_id")
      .select([
        "tv_show_details.external_id",
        "tv_show_details.name",
        "tv_show_details.overview",
        "tv_show_details.poster_path",
        "tv_show_details.backdrop_path",
        "tv_show_details.first_air_date",
        "tv_show_details.status",
        "tv_show_details.original_language",
        "tv_show_details.number_of_seasons",
        "tv_show_details.tmdb_score",
        "genres_agg.genres",
        "creators_agg.creators",
        "networks_agg.networks",
        "cast_names_agg.cast_names",
      ])
      .execute();
  }

  /** Each show's season list in order, without its specials. */
  async getSeasonListings(showIds: string[]): Promise<TvSeasonListingRow[]> {
    if (showIds.length === 0) return [];
    return db
      .selectFrom("tv_season_details")
      .where("show_external_id", "in", showIds)
      .where("season_number", "!=", SPECIALS_SEASON)
      .select([
        "show_external_id",
        "season_number",
        "name",
        "episode_count",
        "poster_path",
        "air_date",
      ])
      .orderBy("season_number")
      .execute();
  }

  async getEpisodes(episodeIds: string[]): Promise<TvEpisodeRow[]> {
    if (episodeIds.length === 0) return [];
    return db
      .selectFrom("tv_episode_details")
      .where("external_id", "in", episodeIds)
      .select([
        "external_id",
        "show_external_id",
        "season_number",
        "episode_number",
        "name",
        "overview",
        "still_path",
        "air_date",
        "runtime",
        "tmdb_score",
      ])
      .execute();
  }

  /** Each show's recurring cast, in billing order per show. */
  async getCast(showIds: string[]): Promise<TvCastRow[]> {
    if (showIds.length === 0) return [];
    return db
      .selectFrom("tv_show_cast")
      .where("external_id", "in", showIds)
      .select(["external_id", "actor_name", "character_name", "profile_path"])
      .orderBy("external_id")
      .orderBy("cast_order")
      .execute();
  }

  /** Whether the show's cached season list includes `seasonId`. */
  async seasonListed(seasonId: string): Promise<boolean> {
    const row = await db
      .selectFrom("tv_season_details")
      .where("external_id", "=", seasonId)
      .select("external_id")
      .executeTakeFirst();
    return isDefined(row);
  }

  async getShowUpdatedDate(showId: string): Promise<Date | undefined> {
    const row = await db
      .selectFrom("tv_show_details")
      .where("external_id", "=", showId)
      .select("updated_date")
      .executeTakeFirst();
    return row?.updated_date;
  }

  /**
   * When the season's episodes were last cached, if ever. A season TMDB lists
   * with no episodes yet (announced, not aired) stores none, so its own row
   * stands in until the show's listing gives it some.
   */
  async getSeasonCachedDate(seasonId: string): Promise<Date | undefined> {
    const row = await db
      .selectFrom("tv_season_details as season")
      .leftJoin("tv_episode_details as episode", "episode.season_external_id", "season.external_id")
      .where("season.external_id", "=", seasonId)
      .groupBy(["season.episode_count", "season.updated_date"])
      .select((eb) => [
        "season.episode_count",
        "season.updated_date",
        eb.fn.max("episode.updated_date").as("episodes_updated_date"),
      ])
      .executeTakeFirst();
    if (!isDefined(row)) return undefined;
    if (isDefined(row.episodes_updated_date)) return row.episodes_updated_date;
    return Number(row.episode_count) === 0 ? row.updated_date : undefined;
  }

  /** The `limit` shows refreshed longest ago. */
  async getStalestShows(limit: number): Promise<string[]> {
    const rows = await db
      .selectFrom("tv_show_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();
    return rows.map((row) => row.external_id);
  }

  /** The numbers of the show's seasons whose episodes are cached. */
  async getCachedSeasonNumbers(showId: string): Promise<number[]> {
    const rows = await db
      .selectFrom("tv_episode_details")
      .where("show_external_id", "=", showId)
      .select("season_number")
      .distinct()
      .execute();
    return rows.map((row) => Number(row.season_number));
  }

  /** Each show's stored `streaming_services`, unparsed. */
  async getStreamingServices(showIds: string[]): Promise<Map<string, unknown>> {
    if (showIds.length === 0) return new Map();
    const rows = await db
      .selectFrom("tv_show_details")
      .where("external_id", "in", showIds)
      .select(["external_id", "streaming_services"])
      .execute();
    return new Map(rows.map((row) => [row.external_id, row.streaming_services]));
  }

  /**
   * Cache a show and its season list. Upserts rather than doing nothing on
   * conflict, so the scheduled refresh reuses this path to pick up a currently
   * airing show's new seasons and episode counts.
   */
  async upsertShow(showId: string, data: TMDBTvShowData): Promise<void> {
    await db.transaction().execute((trx) => upsertShowIn(trx, showId, data));
  }

  /**
   * Cache every episode TMDB lists for one season. The season row is upserted
   * alongside so its `episode_count` matches the episodes actually stored — a
   * currently airing season's count moves, and coverage counts read from it.
   */
  async upsertSeason(showId: string, data: TMDBTvSeasonData): Promise<void> {
    await db.transaction().execute((trx) => upsertSeasonIn(trx, showId, data));
  }
}

async function upsertShowIn(trx: Transaction<DB>, showId: string, data: TMDBTvShowData) {
  const showValues = {
    name: data.name,
    overview: data.overview,
    poster_path: data.poster_path,
    backdrop_path: data.backdrop_path,
    first_air_date: toDate(data.first_air_date),
    last_air_date: toDate(data.last_air_date),
    status: data.status,
    number_of_seasons: data.number_of_seasons,
    number_of_episodes: data.number_of_episodes,
    original_language: data.original_language,
    tmdb_score: data.vote_average,
    streaming_services: streamingServicesByRegion(data["watch/providers"]),
  };

  await trx
    .insertInto("tv_show_details")
    .values({ external_id: showId, ...showValues })
    .onConflict((oc) =>
      oc.column("external_id").doUpdateSet({ ...showValues, updated_date: new Date() }),
    )
    .execute();

  const junctionInserts: Promise<unknown>[] = [];

  const genres = data.genres ?? [];
  if (genres.length > 0) {
    junctionInserts.push(
      trx
        .insertInto("tv_show_genres")
        .values(genres.map((genre) => ({ external_id: showId, genre_name: genre.name })))
        .onConflict((oc) => oc.columns(["external_id", "genre_name"]).doNothing())
        .execute(),
    );
  }

  const creators = data.created_by ?? [];
  if (creators.length > 0) {
    junctionInserts.push(
      trx
        .insertInto("tv_show_creators")
        .values(
          creators.map((creator) => ({
            external_id: showId,
            creator_name: creator.name,
            profile_path: creator.profile_path,
          })),
        )
        .onConflict((oc) => oc.columns(["external_id", "creator_name"]).doNothing())
        .execute(),
    );
  }

  const networks = data.networks ?? [];
  if (networks.length > 0) {
    junctionInserts.push(
      trx
        .insertInto("tv_show_networks")
        .values(
          networks.map((network) => ({
            external_id: showId,
            network_name: network.name,
            logo_path: network.logo_path,
          })),
        )
        .onConflict((oc) => oc.columns(["external_id", "network_name"]).doNothing())
        .execute(),
    );
  }

  const cast = data.aggregate_credits?.cast ?? [];
  if (cast.length > 0) {
    junctionInserts.push(
      trx
        .insertInto("tv_show_cast")
        .values(
          cast.map((member) => ({
            external_id: showId,
            actor_id: member.id,
            actor_name: member.name,
            character_name: member.roles?.[0]?.character ?? null,
            cast_order: member.order,
            profile_path: member.profile_path,
            popularity: member.popularity,
          })),
        )
        .onConflict((oc) => oc.columns(["external_id", "actor_id"]).doNothing())
        .execute(),
    );
  }

  const seasons = data.seasons ?? [];
  if (seasons.length > 0) {
    junctionInserts.push(
      trx
        .insertInto("tv_season_details")
        .values(
          seasons.map((season) => ({
            external_id: formatTvAddress({ showId, seasonNumber: season.season_number }),
            show_external_id: showId,
            season_number: season.season_number,
            name: season.name,
            overview: season.overview,
            poster_path: season.poster_path,
            air_date: toDate(season.air_date),
            episode_count: season.episode_count ?? 0,
          })),
        )
        .onConflict((oc) =>
          oc.column("external_id").doUpdateSet((eb) => ({
            name: eb.ref("excluded.name"),
            overview: eb.ref("excluded.overview"),
            poster_path: eb.ref("excluded.poster_path"),
            air_date: eb.ref("excluded.air_date"),
            episode_count: eb.ref("excluded.episode_count"),
            updated_date: new Date(),
          })),
        )
        .execute(),
    );
  }

  await Promise.all(junctionInserts);
}

async function upsertSeasonIn(trx: Transaction<DB>, showId: string, data: TMDBTvSeasonData) {
  const seasonId = formatTvAddress({ showId, seasonNumber: data.season_number });
  const episodes = data.episodes ?? [];

  const seasonValues = {
    show_external_id: showId,
    season_number: data.season_number,
    name: data.name,
    overview: data.overview,
    poster_path: data.poster_path,
    air_date: toDate(data.air_date),
    episode_count: episodes.length,
  };

  await trx
    .insertInto("tv_season_details")
    .values({ external_id: seasonId, ...seasonValues })
    .onConflict((oc) =>
      oc.column("external_id").doUpdateSet({ ...seasonValues, updated_date: new Date() }),
    )
    .execute();

  if (episodes.length === 0) return;

  await trx
    .insertInto("tv_episode_details")
    .values(
      episodes.map((episode) => ({
        external_id: formatTvAddress({
          showId,
          seasonNumber: data.season_number,
          episodeNumber: episode.episode_number,
        }),
        show_external_id: showId,
        season_external_id: seasonId,
        season_number: data.season_number,
        episode_number: episode.episode_number,
        name: episode.name,
        overview: episode.overview,
        still_path: episode.still_path,
        air_date: toDate(episode.air_date),
        runtime: episode.runtime,
        tmdb_score: episode.vote_average,
      })),
    )
    .onConflict((oc) =>
      oc.column("external_id").doUpdateSet((eb) => ({
        name: eb.ref("excluded.name"),
        overview: eb.ref("excluded.overview"),
        still_path: eb.ref("excluded.still_path"),
        air_date: eb.ref("excluded.air_date"),
        runtime: eb.ref("excluded.runtime"),
        tmdb_score: eb.ref("excluded.tmdb_score"),
        updated_date: new Date(),
      })),
    )
    .execute();
}

export default new TvDetailsRepository();
