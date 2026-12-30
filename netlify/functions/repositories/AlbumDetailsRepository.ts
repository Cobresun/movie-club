import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { db } from "../utils/database";

/** Parsed Deezer metadata for one album, ready to persist. */
export interface AlbumData {
  title: string;
  releaseYear: number | undefined;
  trackCount: number | undefined;
  durationSeconds: number | undefined;
  artistNames: string[];
  genres: string[];
}

export interface AlbumDetailRow {
  external_id: string;
  title: string | null;
  release_year: string | null;
  track_count: string | null;
  duration_seconds: string | null;
  artists: string[] | null;
  genres: string[] | null;
}

function detailsValues(data: AlbumData) {
  return {
    title: data.title,
    release_year: data.releaseYear ?? null,
    track_count: data.trackCount ?? null,
    duration_seconds: data.durationSeconds ?? null,
  };
}

function artistRows(externalId: string, data: AlbumData) {
  return data.artistNames.map((name, index) => ({
    external_id: externalId,
    artist_name: name,
    artist_order: index,
  }));
}

function genreRows(externalId: string, data: AlbumData) {
  return data.genres.map((genre) => ({ external_id: externalId, genre_name: genre }));
}

/** Owns `album_details`, `album_artists` and `album_genres`. */
class AlbumDetailsRepository {
  async exists(externalId: string): Promise<boolean> {
    const row = await db
      .selectFrom("album_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    return isDefined(row);
  }

  async getDetails(externalIds: string[]): Promise<AlbumDetailRow[]> {
    if (!hasElements(externalIds)) return [];
    return db
      .with("artists_agg", (qb) =>
        qb
          .selectFrom("album_artists")
          .select((eb) => [
            "external_id",
            eb.fn.agg<string[]>("array_agg", ["artist_name"]).orderBy("artist_order").as("artists"),
          ])
          .where("external_id", "in", externalIds)
          .groupBy("external_id"),
      )
      .with("genres_agg", (qb) =>
        qb
          .selectFrom("album_genres")
          .select((eb) => [
            "external_id",
            eb.fn.agg<string[]>("array_agg", ["genre_name"]).orderBy("genre_name").as("genres"),
          ])
          .where("external_id", "in", externalIds)
          .groupBy("external_id"),
      )
      .selectFrom("album_details")
      .where("album_details.external_id", "in", externalIds)
      .leftJoin("artists_agg", "artists_agg.external_id", "album_details.external_id")
      .leftJoin("genres_agg", "genres_agg.external_id", "album_details.external_id")
      .select([
        "album_details.external_id",
        "album_details.title",
        "album_details.release_year",
        "album_details.track_count",
        "album_details.duration_seconds",
        "artists_agg.artists",
        "genres_agg.genres",
      ])
      .execute();
  }

  async getReleaseYear(externalId: string): Promise<string | undefined> {
    const row = await db
      .selectFrom("album_details")
      .where("external_id", "=", externalId)
      .select("release_year")
      .executeTakeFirst();
    return row?.release_year ?? undefined;
  }

  /** The album's artists in credit order. */
  async getArtistNames(externalId: string): Promise<string[]> {
    const rows = await db
      .selectFrom("album_artists")
      .where("external_id", "=", externalId)
      .orderBy("artist_order")
      .select("artist_name")
      .execute();
    return rows.map((row) => row.artist_name);
  }

  /** The `limit` albums refreshed longest ago. */
  async getStalest(limit: number): Promise<string[]> {
    const rows = await db
      .selectFrom("album_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();
    return rows.map((row) => row.external_id);
  }

  /**
   * Cache an album first seen, in one transaction: a half-written album would
   * count as cached and keep its gaps. Leaves an already cached album as it is.
   */
  async insert(externalId: string, data: AlbumData): Promise<void> {
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto("album_details")
        .values({ external_id: externalId, ...detailsValues(data) })
        .onConflict((oc) => oc.column("external_id").doNothing())
        .execute();

      const artists = artistRows(externalId, data);
      if (hasElements(artists)) {
        await trx
          .insertInto("album_artists")
          .values(artists)
          .onConflict((oc) => oc.columns(["external_id", "artist_name"]).doNothing())
          .execute();
      }

      const genres = genreRows(externalId, data);
      if (hasElements(genres)) {
        await trx
          .insertInto("album_genres")
          .values(genres)
          .onConflict((oc) => oc.columns(["external_id", "genre_name"]).doNothing())
          .execute();
      }
    });
  }

  /**
   * Rewrite a cached album in one transaction, replacing its artists and
   * genres so a dropped one doesn't linger.
   */
  async replace(externalId: string, data: AlbumData): Promise<void> {
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable("album_details")
        .set({ ...detailsValues(data), updated_date: new Date() })
        .where("external_id", "=", externalId)
        .execute();

      await trx.deleteFrom("album_artists").where("external_id", "=", externalId).execute();
      const artists = artistRows(externalId, data);
      if (hasElements(artists)) {
        await trx.insertInto("album_artists").values(artists).execute();
      }

      await trx.deleteFrom("album_genres").where("external_id", "=", externalId).execute();
      const genres = genreRows(externalId, data);
      if (hasElements(genres)) {
        await trx.insertInto("album_genres").values(genres).execute();
      }
    });
  }
}

export default new AlbumDetailsRepository();
