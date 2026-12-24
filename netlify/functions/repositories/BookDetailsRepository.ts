import { isDefined } from "../../../lib/checks/checks.js";
import { db } from "../utils/database";

/**
 * Matches legacy OpenLibrary work keys (e.g. "OL45804W") that the
 * books-to-Google data migration could not re-match. Google Books volume ids
 * never fit this shape, so it cleanly separates migrated from unmigrated rows.
 */
export const OPEN_LIBRARY_ID_PATTERN = "^OL[0-9]+[WM]$";

/** Parsed Google Books metadata for one work, ready to persist. */
export interface BookData {
  title: string | undefined;
  description: string | undefined;
  firstPublishYear: number | undefined;
  numberOfPages: number | undefined;
  coverUrl: string | undefined;
  authorNames: string[];
  subjects: string[];
}

export interface BookDetailRow {
  external_id: string;
  title: string | null;
  description: string | null;
  first_publish_year: string | null;
  number_of_pages: string | null;
  cover_url: string | null;
  authors: string[] | null;
  subjects: string[] | null;
}

function detailsValues(data: BookData) {
  return {
    title: data.title ?? null,
    description: data.description ?? null,
    first_publish_year: data.firstPublishYear ?? null,
    number_of_pages: data.numberOfPages ?? null,
    cover_url: data.coverUrl ?? null,
  };
}

/** Owns `book_details`, `book_authors` and `book_subjects`. */
class BookDetailsRepository {
  async exists(externalId: string): Promise<boolean> {
    const row = await db
      .selectFrom("book_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    return isDefined(row);
  }

  async getDetails(externalIds: string[]): Promise<BookDetailRow[]> {
    if (externalIds.length === 0) return [];
    return db
      .with("authors_agg", (qb) =>
        qb
          .selectFrom("book_authors")
          .select(["external_id", db.fn.agg<string[]>("array_agg", ["author_name"]).as("authors")])
          .groupBy("external_id"),
      )
      .with("subjects_agg", (qb) =>
        qb
          .selectFrom("book_subjects")
          .select(["external_id", db.fn.agg<string[]>("array_agg", ["subject"]).as("subjects")])
          .groupBy("external_id"),
      )
      .selectFrom("book_details")
      .where("book_details.external_id", "in", externalIds)
      .leftJoin("authors_agg", "authors_agg.external_id", "book_details.external_id")
      .leftJoin("subjects_agg", "subjects_agg.external_id", "book_details.external_id")
      .select([
        "book_details.external_id",
        "book_details.title",
        "book_details.description",
        "book_details.first_publish_year",
        "book_details.number_of_pages",
        "book_details.cover_url",
        "authors_agg.authors",
        "subjects_agg.subjects",
      ])
      .execute();
  }

  async getFirstPublishYear(externalId: string): Promise<string | undefined> {
    const row = await db
      .selectFrom("book_details")
      .where("external_id", "=", externalId)
      .select("first_publish_year")
      .executeTakeFirst();
    return row?.first_publish_year ?? undefined;
  }

  async getAuthorNames(externalId: string): Promise<string[]> {
    const rows = await db
      .selectFrom("book_authors")
      .where("external_id", "=", externalId)
      .select("author_name")
      .execute();
    return rows.map((row) => row.author_name);
  }

  /**
   * The `limit` books refreshed longest ago, skipping legacy OpenLibrary ids:
   * they would 404 against Google Books and eat the batch forever.
   */
  async getStalest(limit: number): Promise<string[]> {
    const rows = await db
      .selectFrom("book_details")
      .select("external_id")
      .where("external_id", "!~", OPEN_LIBRARY_ID_PATTERN)
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();
    return rows.map((row) => row.external_id);
  }

  /**
   * Cache a book first seen, in one transaction: a half-written book would
   * count as cached and keep its gaps. Leaves an already cached book as it is.
   */
  async insert(externalId: string, data: BookData): Promise<void> {
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto("book_details")
        .values({ external_id: externalId, ...detailsValues(data) })
        .onConflict((oc) => oc.column("external_id").doNothing())
        .execute();

      if (data.authorNames.length > 0) {
        await trx
          .insertInto("book_authors")
          .values(data.authorNames.map((name) => ({ external_id: externalId, author_name: name })))
          .onConflict((oc) => oc.columns(["external_id", "author_name"]).doNothing())
          .execute();
      }

      if (data.subjects.length > 0) {
        await trx
          .insertInto("book_subjects")
          .values(data.subjects.map((subject) => ({ external_id: externalId, subject })))
          .onConflict((oc) => oc.columns(["external_id", "subject"]).doNothing())
          .execute();
      }
    });
  }

  /**
   * Rewrite a cached book in one transaction, replacing its authors and
   * subjects so removed ones don't linger.
   */
  async replace(externalId: string, data: BookData): Promise<void> {
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable("book_details")
        .set({ ...detailsValues(data), updated_date: new Date() })
        .where("external_id", "=", externalId)
        .execute();

      await trx.deleteFrom("book_authors").where("external_id", "=", externalId).execute();
      if (data.authorNames.length > 0) {
        await trx
          .insertInto("book_authors")
          .values(data.authorNames.map((name) => ({ external_id: externalId, author_name: name })))
          .execute();
      }

      await trx.deleteFrom("book_subjects").where("external_id", "=", externalId).execute();
      if (data.subjects.length > 0) {
        await trx
          .insertInto("book_subjects")
          .values(data.subjects.map((subject) => ({ external_id: externalId, subject })))
          .execute();
      }
    });
  }
}

export default new BookDetailsRepository();
