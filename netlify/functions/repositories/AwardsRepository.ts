import { type AwardsRejection } from "../../../lib/awards";
import { hasElements, hasValue, isDefined } from "../../../lib/checks/checks.js";
import { isMajorCastMember } from "../../../lib/movie/majorCast.js";
import { profileImageUrl } from "../../../lib/movie/tmdbImages.js";
import {
  type AwardPersonCandidate,
  type AwardsData,
  awardsDataSchema,
  type AwardYearPeople,
} from "../../../lib/types/awards";
import { WorkListSystemType, WorkType } from "../../../lib/types/generated/db";
import { db } from "../utils/database";

export interface PersonNomineeRecord {
  personId: number;
  name: string;
  posterUrl: string;
  movieTitles: string[];
}

class AwardsRepository {
  /**
   * Get all years that have awards for a club
   */
  async getYears(clubId: string): Promise<number[]> {
    const rows = await db
      .selectFrom("awards_temp")
      .select("year")
      .where("club_id", "=", clubId)
      .orderBy("year", "desc")
      .execute();

    return rows.map((row) => Number(row.year));
  }

  /**
   * Years a club can open awards for: years it reviewed a movie in that has
   * no awards yet, newest first. A movie counts toward the year it joined the
   * reviews list (UTC), and only movies with an external id can be nominated.
   */
  async getAvailableYears(clubId: string): Promise<number[]> {
    const [reviews, taken] = await Promise.all([
      db
        .selectFrom("work_list")
        .innerJoin("work_list_item", "work_list_item.list_id", "work_list.id")
        .innerJoin("work", "work.id", "work_list_item.work_id")
        .select("work_list_item.time_added")
        .where("work_list.club_id", "=", clubId)
        .where("work_list.system_type", "=", WorkListSystemType.REVIEWS)
        .where("work.type", "=", WorkType.MOVIE)
        .where("work.external_id", "is not", null)
        .execute(),
      this.getYears(clubId),
    ]);

    const reviewed = new Set(reviews.map((row) => new Date(row.time_added).getUTCFullYear()));
    return [...reviewed].filter((year) => !taken.includes(year)).sort((a, b) => b - a);
  }

  /** Movies on the club's reviews list added in `year` (UTC), keyed by external id. */
  private async getYearReviewedMovies(clubId: string, year: number): Promise<Map<string, string>> {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year + 1, 0, 1));

    const rows = await db
      .selectFrom("work_list")
      .innerJoin("work_list_item", "work_list_item.list_id", "work_list.id")
      .innerJoin("work", "work.id", "work_list_item.work_id")
      .select(["work.external_id", "work.title"])
      .where("work_list.club_id", "=", clubId)
      .where("work_list.system_type", "=", WorkListSystemType.REVIEWS)
      .where("work.type", "=", WorkType.MOVIE)
      .where("work.external_id", "is not", null)
      .where("work_list_item.time_added", ">=", start)
      .where("work_list_item.time_added", "<", end)
      .orderBy("work_list_item.time_added", "asc")
      .execute();

    const movies = new Map<string, string>();
    for (const row of rows) {
      if (hasValue(row.external_id) && !movies.has(row.external_id)) {
        movies.set(row.external_id, row.title);
      }
    }
    return movies;
  }

  /** Title and poster of the club's own copy of each movie among `externalIds`. */
  async getNomineeCards(clubId: string, externalIds: string[]) {
    if (!hasElements(externalIds)) return [];
    return db
      .selectFrom("work")
      .where("club_id", "=", clubId)
      .where("type", "=", WorkType.MOVIE)
      .where("external_id", "in", externalIds)
      .select(["external_id", "title", "image_url"])
      .execute();
  }

  /**
   * Every actor and director from the movies the club reviewed in `year`,
   * aggregated per TMDB person id with their year's credits and major-cast flag.
   */
  async getYearPeople(clubId: string, year: number): Promise<AwardYearPeople> {
    const movies = await this.getYearReviewedMovies(clubId, year);
    const externalIds = [...movies.keys()];
    if (!hasElements(externalIds)) return { actors: [], directors: [] };

    const [actorRows, directorRows] = await Promise.all([
      db
        .selectFrom("movie_actors")
        .select([
          "actor_id",
          "actor_name",
          "character_name",
          "cast_order",
          "popularity",
          "profile_path",
          "external_id",
        ])
        .where("external_id", "in", externalIds)
        .orderBy("cast_order", "asc")
        .execute(),
      db
        .selectFrom("movie_directors")
        .select(["director_id", "director_name", "profile_path", "external_id"])
        .where("external_id", "in", externalIds)
        .where("director_id", "is not", null)
        .execute(),
    ]);

    const actors = new Map<number, AwardPersonCandidate>();
    for (const row of actorRows) {
      const personId = Number(row.actor_id);
      const movieId = Number(row.external_id);
      const movieTitle = movies.get(row.external_id);
      if (!Number.isFinite(personId) || !Number.isFinite(movieId) || !hasValue(movieTitle)) {
        continue;
      }
      const order = Number(row.cast_order);
      const popularity = hasValue(row.popularity) ? Number(row.popularity) : undefined;
      const major = isMajorCastMember(order, popularity);
      const posterUrl = profileImageUrl(row.profile_path) ?? "";
      const character = hasValue(row.character_name) ? row.character_name : undefined;

      const existing = actors.get(personId);
      if (existing) {
        if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
        if (major) existing.isMajor = true;
        if (!isDefined(existing.bestOrder) || order < existing.bestOrder) {
          existing.bestOrder = order;
        }
        if (!existing.credits.some((credit) => credit.movieId === movieId)) {
          existing.credits.push({ movieId, movieTitle, character });
        }
      } else {
        actors.set(personId, {
          personId,
          name: row.actor_name,
          posterUrl,
          isMajor: major,
          bestOrder: order,
          credits: [{ movieId, movieTitle, character }],
        });
      }
    }

    const directors = new Map<number, AwardPersonCandidate>();
    for (const row of directorRows) {
      if (!hasValue(row.director_id)) continue;
      const personId = Number(row.director_id);
      const movieId = Number(row.external_id);
      const movieTitle = movies.get(row.external_id);
      if (!Number.isFinite(personId) || !Number.isFinite(movieId) || !hasValue(movieTitle)) {
        continue;
      }
      const posterUrl = profileImageUrl(row.profile_path) ?? "";

      const existing = directors.get(personId);
      if (existing) {
        if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
        if (!existing.credits.some((credit) => credit.movieId === movieId)) {
          existing.credits.push({ movieId, movieTitle });
        }
      } else {
        directors.set(personId, {
          personId,
          name: row.director_name,
          posterUrl,
          isMajor: true,
          credits: [{ movieId, movieTitle }],
        });
      }
    }

    return {
      actors: [...actors.values()],
      directors: [...directors.values()],
    };
  }

  /**
   * Name, portrait, and that year's movie titles for nominated actors or
   * directors. Falls back to any cached credit row if the movie was since
   * removed from the club's reviews.
   */
  async getPersonNomineeCards(
    clubId: string,
    year: number,
    { actorIds, directorIds }: { actorIds: number[]; directorIds: number[] },
  ): Promise<{
    actors: Map<number, PersonNomineeRecord>;
    directors: Map<number, PersonNomineeRecord>;
  }> {
    const actors = new Map<number, PersonNomineeRecord>();
    const directors = new Map<number, PersonNomineeRecord>();
    if (!hasElements(actorIds) && !hasElements(directorIds)) return { actors, directors };

    const movies = await this.getYearReviewedMovies(clubId, year);
    const yearExternalIds = [...movies.keys()];
    const actorIdStrings = actorIds.map(String);
    const directorIdStrings = directorIds.map(String);

    const [actorRows, directorRows] = await Promise.all([
      hasElements(actorIdStrings)
        ? db
            .selectFrom("movie_actors")
            .select(["actor_id", "actor_name", "profile_path", "external_id"])
            .where("actor_id", "in", actorIdStrings)
            .execute()
        : Promise.resolve([]),
      hasElements(directorIdStrings)
        ? db
            .selectFrom("movie_directors")
            .select(["director_id", "director_name", "profile_path", "external_id"])
            .where("director_id", "in", directorIdStrings)
            .execute()
        : Promise.resolve([]),
    ]);

    const yearSet = new Set(yearExternalIds);

    for (const row of actorRows) {
      const personId = Number(row.actor_id);
      const posterUrl = profileImageUrl(row.profile_path) ?? "";
      const movieTitle = yearSet.has(row.external_id) ? movies.get(row.external_id) : undefined;
      const existing = actors.get(personId);
      if (existing) {
        if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
        if (hasValue(movieTitle) && !existing.movieTitles.includes(movieTitle)) {
          existing.movieTitles.push(movieTitle);
        }
      } else {
        actors.set(personId, {
          personId,
          name: row.actor_name,
          posterUrl,
          movieTitles: hasValue(movieTitle) ? [movieTitle] : [],
        });
      }
    }

    for (const row of directorRows) {
      if (!hasValue(row.director_id)) continue;
      const personId = Number(row.director_id);
      const posterUrl = profileImageUrl(row.profile_path) ?? "";
      const movieTitle = yearSet.has(row.external_id) ? movies.get(row.external_id) : undefined;
      const existing = directors.get(personId);
      if (existing) {
        if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
        if (hasValue(movieTitle) && !existing.movieTitles.includes(movieTitle)) {
          existing.movieTitles.push(movieTitle);
        }
      } else {
        directors.set(personId, {
          personId,
          name: row.director_name,
          posterUrl,
          movieTitles: hasValue(movieTitle) ? [movieTitle] : [],
        });
      }
    }

    return { actors, directors };
  }

  /**
   * Check if awards exist for a specific year
   */
  async existsByYear(clubId: string, year: number): Promise<boolean> {
    const row = await db
      .selectFrom("awards_temp")
      .select("year")
      .where("club_id", "=", clubId)
      .where("year", "=", year.toString())
      .executeTakeFirst();

    return row !== undefined;
  }

  /**
   * Open a year. Returns false, writing nothing, when the year already exists.
   */
  async create(clubId: string, year: number, data: AwardsData): Promise<boolean> {
    const row = await db
      .insertInto("awards_temp")
      .values({ club_id: clubId, year: year.toString(), data: JSON.stringify(data) })
      .onConflict((oc) => oc.columns(["club_id", "year"]).doNothing())
      .returning("year")
      .executeTakeFirst();

    return row !== undefined;
  }

  async deleteByYear(clubId: string, year: number): Promise<void> {
    await db
      .deleteFrom("awards_temp")
      .where("club_id", "=", clubId)
      .where("year", "=", year.toString())
      .execute();
  }

  /**
   * Get awards data for a specific year (for read-only use)
   */
  async getByYear(clubId: string, year: number): Promise<AwardsData | null> {
    const row = await db
      .selectFrom("awards_temp")
      .select("data")
      .where("club_id", "=", clubId)
      .where("year", "=", year.toString())
      .executeTakeFirst();

    if (!row) {
      return null;
    }

    const parsed = awardsDataSchema.safeParse(row.data);
    if (!parsed.success) {
      console.error("Invalid awards data in database:", parsed.error);
      return null;
    }

    return parsed.data;
  }

  /**
   * Update awards data for a specific year using a transactional callback.
   * The callback receives the current data and returns the new data, or a
   * rejection to leave the row untouched; the rejection is returned.
   * Uses SELECT ... FOR UPDATE to lock the row during the transaction.
   */
  async updateByYear(
    clubId: string,
    year: number,
    updater: (currentData: AwardsData) => AwardsData | AwardsRejection,
  ): Promise<AwardsRejection | undefined> {
    return db.transaction().execute(async (trx) => {
      // Lock the row with FOR UPDATE
      const row = await trx
        .selectFrom("awards_temp")
        .select("data")
        .where("club_id", "=", clubId)
        .where("year", "=", year.toString())
        .forUpdate()
        .executeTakeFirst();

      if (!row) {
        throw new Error(`Awards not found for club ${clubId} year ${year}`);
      }

      // Validate current data
      const parsed = awardsDataSchema.safeParse(row.data);
      if (!parsed.success) {
        throw new Error(`Invalid awards data in database: ${parsed.error}`);
      }

      // Apply the update
      const result = updater(parsed.data);
      if ("rejected" in result) return result;

      // Write back
      await trx
        .updateTable("awards_temp")
        .set({ data: JSON.stringify(result) })
        .where("club_id", "=", clubId)
        .where("year", "=", year.toString())
        .execute();

      return undefined;
    });
  }
}

export default new AwardsRepository();
