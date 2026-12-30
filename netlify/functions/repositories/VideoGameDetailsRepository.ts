import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { db } from "../utils/database";

/** Parsed IGDB metadata for one game, ready to persist. */
export interface VideoGameData {
  title: string;
  summary: string | undefined;
  firstReleaseDate: Date | undefined;
  criticRating: number | undefined;
  genres: string[];
  platforms: string[];
  developers: string[];
  publishers: string[];
}

export interface VideoGameSummaryRow {
  external_id: string;
  title: string | null;
  first_release_date: Date | null;
  critic_rating: string | null;
  genres: string[] | null;
  platforms: string[] | null;
  developers: string[] | null;
  publishers: string[] | null;
}

export interface VideoGameDetailRow extends VideoGameSummaryRow {
  summary: string | null;
}

/** `video_game_details` and its junction aggregates, without the long-form summary. */
function summaryQuery(externalIds: string[]) {
  return db
    .with("genres_agg", (qb) =>
      qb
        .selectFrom("video_game_genres")
        .where("external_id", "in", externalIds)
        .select([
          "external_id",
          db.fn.agg<string[]>("array_agg", ["genre_name"]).orderBy("genre_name").as("genres"),
        ])
        .groupBy("external_id"),
    )
    .with("platforms_agg", (qb) =>
      qb
        .selectFrom("video_game_platforms")
        .where("external_id", "in", externalIds)
        .select([
          "external_id",
          db.fn
            .agg<string[]>("array_agg", ["platform_name"])
            .orderBy("platform_name")
            .as("platforms"),
        ])
        .groupBy("external_id"),
    )
    .with("developers_agg", (qb) =>
      qb
        .selectFrom("video_game_developers")
        .where("external_id", "in", externalIds)
        .select([
          "external_id",
          db.fn
            .agg<string[]>("array_agg", ["company_name"])
            .orderBy("company_name")
            .as("developers"),
        ])
        .groupBy("external_id"),
    )
    .with("publishers_agg", (qb) =>
      qb
        .selectFrom("video_game_publishers")
        .where("external_id", "in", externalIds)
        .select([
          "external_id",
          db.fn
            .agg<string[]>("array_agg", ["company_name"])
            .orderBy("company_name")
            .as("publishers"),
        ])
        .groupBy("external_id"),
    )
    .selectFrom("video_game_details")
    .where("video_game_details.external_id", "in", externalIds)
    .leftJoin("genres_agg", "genres_agg.external_id", "video_game_details.external_id")
    .leftJoin("platforms_agg", "platforms_agg.external_id", "video_game_details.external_id")
    .leftJoin("developers_agg", "developers_agg.external_id", "video_game_details.external_id")
    .leftJoin("publishers_agg", "publishers_agg.external_id", "video_game_details.external_id")
    .select([
      "video_game_details.external_id",
      "video_game_details.title",
      "video_game_details.first_release_date",
      "video_game_details.critic_rating",
      "genres_agg.genres",
      "platforms_agg.platforms",
      "developers_agg.developers",
      "publishers_agg.publishers",
    ]);
}

/** Owns `video_game_details` and its genre, platform, developer and publisher tables. */
class VideoGameDetailsRepository {
  async exists(externalId: string): Promise<boolean> {
    const row = await db
      .selectFrom("video_game_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    return isDefined(row);
  }

  async getSummaries(externalIds: string[]): Promise<VideoGameSummaryRow[]> {
    if (!hasElements(externalIds)) return [];
    return summaryQuery(externalIds).execute();
  }

  /** {@link getSummaries} with the long-form summary. */
  async getDetails(externalIds: string[]): Promise<VideoGameDetailRow[]> {
    if (!hasElements(externalIds)) return [];
    return summaryQuery(externalIds).select("video_game_details.summary").execute();
  }

  /** The `limit` games refreshed longest ago. */
  async getStalest(limit: number): Promise<string[]> {
    const rows = await db
      .selectFrom("video_game_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();
    return rows.map((row) => row.external_id);
  }

  /**
   * Cache one game in one transaction. Upserts the row and replaces its
   * junction rows, so the scheduled refresh shares this path and a genre or
   * platform IGDB drops doesn't linger.
   */
  async save(externalId: string, data: VideoGameData): Promise<void> {
    const values = {
      title: data.title,
      summary: data.summary ?? null,
      first_release_date: data.firstReleaseDate ?? null,
      critic_rating: data.criticRating ?? null,
    };
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto("video_game_details")
        .values({ external_id: externalId, ...values })
        .onConflict((oc) =>
          oc.column("external_id").doUpdateSet({ ...values, updated_date: new Date() }),
        )
        .execute();

      // One after another: a transaction is one connection, and statements
      // pipelined on it turn a single failure or retry into a cascade of aborts.
      await trx.deleteFrom("video_game_genres").where("external_id", "=", externalId).execute();
      await trx.deleteFrom("video_game_platforms").where("external_id", "=", externalId).execute();
      await trx.deleteFrom("video_game_developers").where("external_id", "=", externalId).execute();
      await trx.deleteFrom("video_game_publishers").where("external_id", "=", externalId).execute();

      if (hasElements(data.genres)) {
        await trx
          .insertInto("video_game_genres")
          .values(data.genres.map((genre_name) => ({ external_id: externalId, genre_name })))
          .execute();
      }
      if (hasElements(data.platforms)) {
        await trx
          .insertInto("video_game_platforms")
          .values(
            data.platforms.map((platform_name) => ({ external_id: externalId, platform_name })),
          )
          .execute();
      }
      if (hasElements(data.developers)) {
        await trx
          .insertInto("video_game_developers")
          .values(
            data.developers.map((company_name) => ({ external_id: externalId, company_name })),
          )
          .execute();
      }
      if (hasElements(data.publishers)) {
        await trx
          .insertInto("video_game_publishers")
          .values(
            data.publishers.map((company_name) => ({ external_id: externalId, company_name })),
          )
          .execute();
      }
    });
  }

  /** Move games to the back of the refresh queue without changing them. */
  async markRefreshed(externalIds: string[]): Promise<void> {
    if (!hasElements(externalIds)) return;
    await db
      .updateTable("video_game_details")
      .set({ updated_date: new Date() })
      .where("external_id", "in", externalIds)
      .execute();
  }
}

export default new VideoGameDetailsRepository();
