import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { type DeezerAlbum, type DetailedAlbumData } from "../../../../lib/types/album";
import { WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedWorkData,
  type ListInsertDto,
  type WorkDataSummary,
} from "../../../../lib/types/lists";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import { type CastMember } from "../../../../lib/types/tmdb";
import { db } from "../database";
import { getDeezerAlbum } from "./deezer";
import { funFactsPrompt } from "./funFactsPrompt";
import { type MediaProvider, numOrUndefined, type RefreshResult } from "./types";

/** Parsed Deezer metadata for one album, ready to persist. */
interface AlbumData {
  title: string;
  releaseYear: number | undefined;
  trackCount: number | undefined;
  durationSeconds: number | undefined;
  artistNames: string[];
  genres: string[];
}

/** "2001-03-07" → 2001. Deezer writes an unknown date as "0000-00-00". */
function releaseYear(releaseDate: string | null | undefined): number | undefined {
  const year = hasValue(releaseDate) ? Number.parseInt(releaseDate.slice(0, 4), 10) : Number.NaN;
  return Number.isFinite(year) && year > 0 ? year : undefined;
}

/**
 * The album's main artists in credit order. Deezer also credits featured
 * artists, who are not who the album is by; an album with no main credit
 * falls back to its headline artist.
 */
function mainArtists(album: DeezerAlbum): string[] {
  const main = (album.contributors ?? [])
    .filter((contributor) => contributor.role === "Main")
    .map((contributor) => contributor.name);
  if (hasElements(main)) return [...new Set(main)];
  return hasValue(album.artist?.name) ? [album.artist.name] : [];
}

/** A count or length, or undefined when Deezer has none (it writes an unknown one as 0). */
function positiveOrUndefined(value: number | null | undefined): number | undefined {
  return isDefined(value) && value > 0 ? value : undefined;
}

async function fetchAlbumData(externalId: string): Promise<AlbumData> {
  const album = await getDeezerAlbum(externalId);
  return {
    title: album.title,
    releaseYear: releaseYear(album.release_date),
    trackCount: positiveOrUndefined(album.nb_tracks),
    durationSeconds: positiveOrUndefined(album.duration),
    artistNames: mainArtists(album),
    genres: [...new Set((album.genres?.data ?? []).map((genre) => genre.name))],
  };
}

function detailsRow(data: AlbumData) {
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

function detailsQuery(externalIds: string[]) {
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
    ]);
}

class AlbumProvider implements MediaProvider {
  readonly type = WorkType.ALBUM;
  readonly dailyGame = undefined;
  readonly defaultListTitle = "Listening List";

  async fetchAndCacheDetails(externalId: string): Promise<void> {
    const cached = await db
      .selectFrom("album_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    if (isDefined(cached)) return;

    const data = await fetchAlbumData(externalId);

    await db
      .insertInto("album_details")
      .values({ external_id: externalId, ...detailsRow(data) })
      .onConflict((oc) => oc.column("external_id").doNothing())
      .execute();

    const artists = artistRows(externalId, data);
    if (hasElements(artists)) {
      await db
        .insertInto("album_artists")
        .values(artists)
        .onConflict((oc) => oc.columns(["external_id", "artist_name"]).doNothing())
        .execute();
    }

    const genres = genreRows(externalId, data);
    if (hasElements(genres)) {
      await db
        .insertInto("album_genres")
        .values(genres)
        .onConflict((oc) => oc.columns(["external_id", "genre_name"]).doNothing())
        .execute();
    }
  }

  async getExternalData(externalIds: string[]): Promise<Map<string, DetailedWorkData>> {
    const map = new Map<string, DetailedWorkData>();
    if (!hasElements(externalIds)) return map;

    const rows = await detailsQuery(externalIds).execute();
    for (const row of rows) {
      const durationSeconds = numOrUndefined(row.duration_seconds);
      const data: DetailedAlbumData = {
        kind: "album",
        title: row.title ?? "",
        artists: row.artists?.filter(hasValue) ?? [],
        genres: row.genres?.filter(hasValue) ?? [],
        releaseYear: numOrUndefined(row.release_year),
        trackCount: numOrUndefined(row.track_count),
        runtime: isDefined(durationSeconds) ? Math.round(durationSeconds / 60) : undefined,
      };
      map.set(row.external_id, data);
    }
    return map;
  }

  // Album metadata is small enough that the summary is the full shape.
  async getExternalDataSummary(externalIds: string[]): Promise<Map<string, WorkDataSummary>> {
    return this.getExternalData(externalIds);
  }

  // Albums have no cast; their artists ship in the summary payload.
  getCast(): Promise<Map<string, CastMember[]>> {
    return Promise.resolve(new Map<string, CastMember[]>());
  }

  resolveChild(): Promise<ListInsertDto | undefined> {
    return Promise.resolve(undefined);
  }

  async getDiscussionPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    const label = await this.promptLabel(work);
    return `Generate 3 to 5 discussion prompts for a music club discussing the album ${label}. Every prompt must be specific to THIS album — naming its actual songs, lyrics, sounds, production choices, or place in the artist's career — never a generic question that could apply to any album.

Order the prompts by depth: the first should be casual and easy to answer — a low-stakes entry point. Each subsequent prompt should be more thought-provoking than the last, with the final one being substantial — a real listening-club-worthy question.

Whenever the album supports it, frame prompts as debates: questions with defensible answers on more than one side, designed to spark disagreement among friends rather than consensus. Keep each prompt succinct — one clear, concise question with no preamble.

If you do not recognize this album or cannot confirm it is a real album, return 0 questions.`;
  }

  async getFunFactsPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    return funFactsPrompt({
      label: await this.promptLabel(work),
      unit: "album",
      club: "music club",
      finished: "listened to",
      spoilers: "Everyone has heard the whole album, so any track is fair game.",
      trivia:
        "how the album was written, recorded and received — the sessions, studios and producers, samples and guest players, songs cut or reworked, its release, chart run and awards.",
      revealed:
        "what the artist has disclosed since about its songs, in interviews, liner notes, documentaries or later work — what a lyric is about, who a song was written for, or a meaning they settled.",
    });
  }

  /** The quoted title with its artists and release year. */
  private async promptLabel(work: { title: string; externalId: string | null }): Promise<string> {
    if (!hasValue(work.externalId)) return `"${work.title}"`;
    const details = await db
      .selectFrom("album_details")
      .where("external_id", "=", work.externalId)
      .select("release_year")
      .executeTakeFirst();
    const credits = await db
      .selectFrom("album_artists")
      .where("external_id", "=", work.externalId)
      .orderBy("artist_order")
      .select("artist_name")
      .execute();
    const artists = credits.map((row) => row.artist_name);
    const byline = hasElements(artists) ? ` by ${artists.join(" and ")}` : "";
    const year = details?.release_year;
    return `"${work.title}"${byline}${hasValue(year) ? ` (${year})` : ""}`;
  }

  // Deezer's related-artists signal is per artist, not per album.
  getSimilarWorks(): Promise<Map<string, SimilarWork[]>> {
    return Promise.resolve(new Map<string, SimilarWork[]>());
  }

  async refreshStaleDetails(limit: number): Promise<RefreshResult> {
    const stale = await db
      .selectFrom("album_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();

    const result: RefreshResult = { processed: 0, updated: 0, errors: [] };
    for (const { external_id } of stale) {
      result.processed++;
      try {
        const data = await fetchAlbumData(external_id);
        await db.transaction().execute(async (trx) => {
          await trx
            .updateTable("album_details")
            .set({ ...detailsRow(data), updated_date: new Date() })
            .where("external_id", "=", external_id)
            .execute();

          // Replace the junction rows so a dropped artist or genre doesn't linger.
          await trx.deleteFrom("album_artists").where("external_id", "=", external_id).execute();
          const artists = artistRows(external_id, data);
          if (hasElements(artists)) {
            await trx.insertInto("album_artists").values(artists).execute();
          }

          await trx.deleteFrom("album_genres").where("external_id", "=", external_id).execute();
          const genres = genreRows(external_id, data);
          if (hasElements(genres)) {
            await trx.insertInto("album_genres").values(genres).execute();
          }
        });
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

export default new AlbumProvider();
