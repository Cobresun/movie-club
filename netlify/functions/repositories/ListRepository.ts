import { sql, type Transaction } from "kysely";

import { ensure, hasElements, hasValue, isDefined } from "../../../lib/checks/checks";
import { type DB, WorkListSystemType, type WorkType } from "../../../lib/types/generated/db";
import { type ImportItem } from "../../../lib/types/lists";
import { db } from "../utils/database";

/** The ids of a club's lists, to scope a query on rows that name only their list. */
export const clubListIds = (clubId: string) =>
  db.selectFrom("work_list").select("id").where("club_id", "=", clubId);

/** `listId` if it is one of the club's lists; no row otherwise. */
export const clubListId = (clubId: string, listId: string) =>
  clubListIds(clubId).where("id", "=", listId);

function userListItemsQuery(clubId: string) {
  return db
    .selectFrom("work_list_item")
    .innerJoin("work_list", "work_list.id", "work_list_item.list_id")
    .innerJoin("work", "work.id", "work_list_item.work_id")
    .where("work_list.club_id", "=", clubId)
    .where("work_list.system_type", "is", null)
    .select([
      "work.id",
      "work.title",
      "work.type",
      "work.image_url",
      "work.external_id",
      "work_list_item.time_added",
      "work_list_item.added_by_user_id",
      "work_list_item.list_id",
      "work_list.title as list_title",
    ])
    .orderBy("work_list.position", "asc")
    .orderBy("work_list.id", "asc")
    .orderBy("work_list_item.position", "asc");
}

/**
 * A list's reviews of a work and of the work's children: a review references
 * its work and its list separately, so leaving the list does not cascade.
 */
async function deleteReviewsOfItem(
  trx: Transaction<DB>,
  clubId: string,
  listId: string,
  workId: string,
) {
  await trx
    .deleteFrom("review")
    .where("list_id", "=", clubListId(clubId, listId))
    .where((eb) =>
      eb.or([
        eb("work_id", "=", workId),
        eb(
          "work_id",
          "in",
          eb.selectFrom("work").select("id").where("parent_work_id", "=", workId),
        ),
      ]),
    )
    .execute();
}

class ListRepository {
  // -- List CRUD --------------------------------------------------------

  async getListsForClub(clubId: string) {
    return db
      .selectFrom("work_list")
      .leftJoin("work_list_item", "work_list_item.list_id", "work_list.id")
      .where("work_list.club_id", "=", clubId)
      .where("work_list.system_type", "is", null)
      .select((eb) => [
        "work_list.id",
        "work_list.title",
        "work_list.system_type",
        "work_list.position",
        eb.fn.count<string>("work_list_item.work_id").as("item_count"),
      ])
      .groupBy(["work_list.id", "work_list.title", "work_list.system_type", "work_list.position"])
      .orderBy("work_list.position", "asc")
      .orderBy("work_list.id", "asc")
      .execute();
  }

  async getListById(listId: string, clubId: string) {
    return db
      .selectFrom("work_list")
      .selectAll()
      .where("id", "=", listId)
      .where("club_id", "=", clubId)
      .executeTakeFirst();
  }

  async createList(clubId: string, title: string) {
    return db.transaction().execute(async (trx) => {
      const max = await trx
        .selectFrom("work_list")
        .where("club_id", "=", clubId)
        .select((eb) =>
          eb(eb.fn.coalesce(eb.fn.max("position"), eb.lit(-1)), "+", "1").as("next_position"),
        )
        .executeTakeFirstOrThrow();

      return trx
        .insertInto("work_list")
        .values({ club_id: clubId, title, position: max.next_position })
        .returning(["id", "title", "system_type", "club_id"])
        .executeTakeFirstOrThrow();
    });
  }

  async renameList(clubId: string, listId: string, title: string) {
    return db
      .updateTable("work_list")
      .set({ title })
      .where("id", "=", listId)
      .where("club_id", "=", clubId)
      .execute();
  }

  async deleteList(clubId: string, listId: string) {
    // The fk_work_list_item_list_id constraint cascades work_list_item rows.
    // system_type IS NULL ensures system lists (reviews, etc.) are never deleted.
    return db
      .deleteFrom("work_list")
      .where("id", "=", listId)
      .where("club_id", "=", clubId)
      .where("system_type", "is", null)
      .execute();
  }

  // -- System list lookups ----------------------------------------------

  async getSystemListId(clubId: string, systemType: WorkListSystemType) {
    const row = await db
      .selectFrom("work_list")
      .select("id")
      .where("club_id", "=", clubId)
      .where("system_type", "=", systemType)
      .executeTakeFirstOrThrow();
    return row.id;
  }

  async getReviewsListId(clubId: string) {
    return this.getSystemListId(clubId, WorkListSystemType.REVIEWS);
  }

  // -- List item operations ---------------------------------------------

  // Returns media-agnostic work + list-item columns. Type-specific metadata
  // (movie_details, book_details, …) is layered on by the caller via the
  // appropriate MediaProvider.getExternalData, keyed by external_id.
  async getListItems(clubId: string, listId: string) {
    return db
      .selectFrom("work_list_item")
      .where("work_list_item.list_id", "=", clubListId(clubId, listId))
      .innerJoin("work", "work.id", "work_list_item.work_id")
      .select([
        "work.id",
        "work.title",
        "work.type",
        "work.image_url",
        "work.external_id",
        "work_list_item.time_added",
        "work_list_item.added_by_user_id",
      ])
      .orderBy("work_list_item.position", "asc")
      .execute();
  }

  // Every item on every user (non-system) list of the club, tagged with its
  // source list, in one query. Ordered by list position then item position so
  // the response groups naturally by list.
  async getAllUserListItems(clubId: string) {
    return userListItemsQuery(clubId).execute();
  }

  /**
   * The club's next work as it sits on its user lists: the copy on the topmost
   * list when it is on several, or undefined when it is on none.
   */
  async getNextWorkItem(clubId: string) {
    return userListItemsQuery(clubId)
      .innerJoin("next_work", (join) =>
        join.onRef("next_work.work_id", "=", "work.id").on("next_work.club_id", "=", clubId),
      )
      .limit(1)
      .executeTakeFirst();
  }

  /** Every distinct work on any of the club's lists, the reviews list included. */
  async getClubWorks(clubId: string) {
    return db
      .selectFrom("work_list_item")
      .innerJoin("work_list", "work_list.id", "work_list_item.list_id")
      .innerJoin("work", "work.id", "work_list_item.work_id")
      .where("work_list.club_id", "=", clubId)
      .select(["work.external_id", "work.type"])
      .distinct()
      .execute();
  }

  /** Whether `workId` is on the list, either itself or through its parent. */
  async isOnList(clubId: string, listId: string, workId: string) {
    return isDefined(
      await db
        .selectFrom("work")
        .innerJoin("work_list_item", (join) =>
          join.on((eb) =>
            eb.or([
              eb("work_list_item.work_id", "=", eb.ref("work.id")),
              eb("work_list_item.work_id", "=", eb.ref("work.parent_work_id")),
            ]),
          ),
        )
        .where("work.id", "=", workId)
        .where("work_list_item.list_id", "=", clubListId(clubId, listId))
        .select("work_list_item.list_id")
        .executeTakeFirst(),
    );
  }

  async isItemInList(clubId: string, listId: string, workId: string) {
    return !!(await db
      .selectFrom("work_list_item")
      .select("list_id")
      .where("work_id", "=", workId)
      .where("list_id", "=", clubListId(clubId, listId))
      .executeTakeFirst());
  }

  /**
   * Append a work to a list in a single statement: the INSERT ... SELECT
   * computes the next position, and the (list_id, work_id) unique constraint
   * turns a duplicate into a no-op. Returns false when nothing was inserted:
   * the work was already on the list, or the club has no such list.
   */
  async insertItemInList(clubId: string, listId: string, workId: string, userId: string) {
    const result = await db
      .insertInto("work_list_item")
      .columns(["list_id", "work_id", "position", "added_by_user_id"])
      .expression((eb) =>
        eb
          .selectFrom("work_list")
          .leftJoin("work_list_item", "work_list_item.list_id", "work_list.id")
          .where("work_list.id", "=", listId)
          .where("work_list.club_id", "=", clubId)
          .groupBy("work_list.id")
          .select([
            "work_list.id as list_id",
            eb.val(workId).as("work_id"),
            eb(eb.fn.coalesce(eb.fn.max("work_list_item.position"), eb.lit(0)), "+", "1").as(
              "position",
            ),
            eb.val(userId).as("added_by_user_id"),
          ]),
      )
      .onConflict((oc) => oc.columns(["list_id", "work_id"]).doNothing())
      .executeTakeFirst();
    return (result.numInsertedOrUpdatedRows ?? 0n) > 0n;
  }

  /**
   * Add a member's history from elsewhere to a list, back-dated, in one
   * transaction: a failure leaves none of the batch behind, so sending it
   * again brings in the scores and notes too. Works go after the list's last
   * item in the order given. A work already on the list, or earlier in the
   * batch, is left as it is and gets no score or note. Returns whether each
   * item was added, in order.
   */
  async importItems(
    clubId: string,
    listId: string,
    userId: string,
    items: readonly ImportItem[],
  ): Promise<boolean[]> {
    const workKey = (type: WorkType, externalId: string | null) => `${type}:${externalId}`;
    const works = [
      ...new Map(items.map(({ work }) => [workKey(work.type, work.externalId), work])).values(),
    ];
    return db.transaction().execute(async (trx) => {
      await trx
        .selectFrom("work_list")
        .select("id")
        .where("id", "=", listId)
        .where("club_id", "=", clubId)
        .executeTakeFirstOrThrow();
      const saved = await trx
        .insertInto("work")
        .values(
          works.map((work) => ({
            club_id: clubId,
            title: work.title,
            type: work.type,
            external_id: work.externalId,
            image_url: work.imageUrl,
          })),
        )
        // A no-op update, so that a work the club already has returns its id.
        .onConflict((oc) =>
          oc.constraint("uq_club_id_type_external_id").doUpdateSet({ club_id: clubId }),
        )
        .returning(["id", "type", "external_id"])
        .execute();
      const workIds = new Map(saved.map((work) => [workKey(work.type, work.external_id), work.id]));

      const listed = await trx
        .selectFrom("work_list_item")
        .where("list_id", "=", listId)
        .where("work_id", "in", [...workIds.values()])
        .select("work_id")
        .execute();
      const taken = new Set(listed.map((item) => item.work_id));
      const added = items.map((item) => {
        const workId = ensure(workIds.get(workKey(item.work.type, item.work.externalId)));
        if (taken.has(workId)) return undefined;
        taken.add(workId);
        return { ...item, workId, addedAt: new Date(item.addedDate) };
      });
      const toAdd = added.filter(isDefined);
      if (!hasElements(toAdd)) return added.map(isDefined);

      const last = await trx
        .selectFrom("work_list_item")
        .where("list_id", "=", listId)
        .select((eb) => eb.fn.max("position").as("position"))
        .executeTakeFirst();
      const start = Number(last?.position ?? 0);
      await trx
        .insertInto("work_list_item")
        .values(
          toAdd.map((item, index) => ({
            list_id: listId,
            work_id: item.workId,
            position: start + index + 1,
            added_by_user_id: userId,
            time_added: item.addedAt,
          })),
        )
        .execute();

      const reviews = toAdd.flatMap(({ workId, score, addedAt }) =>
        isDefined(score)
          ? [{ list_id: listId, work_id: workId, user_id: userId, score, created_date: addedAt }]
          : [],
      );
      if (hasElements(reviews)) await trx.insertInto("review").values(reviews).execute();

      const comments = toAdd.flatMap(({ workId, note, addedAt }) =>
        hasValue(note)
          ? [
              {
                work_id: workId,
                club_id: clubId,
                user_id: userId,
                content: note,
                created_date: addedAt,
              },
            ]
          : [],
      );
      if (hasElements(comments)) await trx.insertInto("work_comment").values(comments).execute();

      return added.map(isDefined);
    });
  }

  /** Take a work off a list, along with the list's reviews of it and of its children. */
  async deleteItemFromList(clubId: string, listId: string, workId: string) {
    return db.transaction().execute(async (trx) => {
      await deleteReviewsOfItem(trx, clubId, listId, workId);
      await trx
        .deleteFrom("work_list_item")
        .where("work_id", "=", workId)
        .where("list_id", "=", clubListId(clubId, listId))
        .execute();
    });
  }

  /**
   * Move a work from one list to another atomically. Used by the "move to..."
   * UI and by the review flow (which moves from any source list into the
   * `reviews` system list). The destination insert is a no-op if the work is
   * already on the target list, so a work can safely be on multiple lists.
   *
   * The original "added by" user and "time added" are carried forward to the
   * destination so attribution survives a move rather than resetting to the
   * mover and the current time.
   *
   * Exception: the reviews system list reuses `time_added` as the "date
   * reviewed", so a move into reviews must stamp the current time (the column
   * default) rather than carry the source list's added-date forward, which
   * would back-date the review.
   *
   * Returns false, without moving anything, when the destination list does not
   * exist in this club or the work is not on the club's source list.
   */
  async moveItem(sourceListId: string, destinationListId: string, workId: string, clubId: string) {
    return db.transaction().execute(async (trx) => {
      const [max, source, destination] = await Promise.all([
        trx
          .selectFrom("work_list_item")
          .where("list_id", "=", destinationListId)
          .select((eb) =>
            eb(eb.fn.coalesce(eb.fn.max("position"), eb.lit(0)), "+", "1").as("next_position"),
          )
          .executeTakeFirstOrThrow(),
        trx
          .selectFrom("work_list_item")
          .where("list_id", "=", clubListId(clubId, sourceListId))
          .where("work_id", "=", workId)
          .select(["added_by_user_id", "time_added"])
          .executeTakeFirst(),
        trx
          .selectFrom("work_list")
          .where("id", "=", destinationListId)
          .where("club_id", "=", clubId)
          .select("system_type")
          .executeTakeFirst(),
      ]);

      if (!isDefined(destination) || !isDefined(source)) {
        return false;
      }

      const isMoveIntoReviews = destination.system_type === WorkListSystemType.REVIEWS;

      await trx
        .insertInto("work_list_item")
        .values({
          list_id: destinationListId,
          work_id: workId,
          position: max.next_position,
          added_by_user_id: source.added_by_user_id,
          ...(isMoveIntoReviews ? {} : { time_added: source.time_added }),
        })
        .onConflict((oc) => oc.columns(["list_id", "work_id"]).doNothing())
        .execute();

      await deleteReviewsOfItem(trx, clubId, sourceListId, workId);
      await trx
        .deleteFrom("work_list_item")
        .where("list_id", "=", sourceListId)
        .where("work_id", "=", workId)
        .execute();

      return true;
    });
  }

  // -- Reordering -------------------------------------------------------

  /**
   * Reorder the lists themselves within a club. `listIds` must be the full
   * set of lists (system lists included) in the desired order. Positions are
   * reassigned to the index within the array.
   */
  async reorderLists(clubId: string, listIds: string[]) {
    if (listIds.length === 0) return;

    return db.transaction().execute(async (trx) => {
      // Fetch ALL user lists for this club to verify ownership and completeness.
      const owned = await trx
        .selectFrom("work_list")
        .select("id")
        .where("club_id", "=", clubId)
        .where("system_type", "is", null)
        .execute();

      const ownedIds = new Set(owned.map((r) => r.id));
      const valid = listIds.filter((id) => ownedIds.has(id));

      // Payload must include every user list — partial reorders are rejected.
      // Use Set to detect duplicates: ["a","a"] with owned ["a","b"] would
      // pass a plain length check but miss "b".
      if (new Set(valid).size !== owned.length) {
        throw new Error("Reorder payload must include all user lists for the club");
      }
      if (valid.length === 0) return;

      const whenClauses = valid.map((id, i) => sql`WHEN ${id} THEN ${i}`);

      await trx
        .updateTable("work_list")
        .set({
          position: sql`CASE id ${sql.join(whenClauses, sql` `)} END`,
        })
        .where("club_id", "=", clubId)
        .where("id", "in", valid)
        .execute();
    });
  }

  // The frontend may send a subset of IDs (e.g. the user filtered/searched the
  // list and is reordering only the visible subset). This method assigns the
  // reordered items to the same position slots they previously occupied, so
  // non-reordered items keep their positions.
  async reorderList(clubId: string, listId: string, workIds: string[]) {
    const currentPositions = await db
      .selectFrom("work_list_item")
      .where("list_id", "=", clubListId(clubId, listId))
      .where("work_id", "in", workIds)
      .select(["work_id", "position"])
      .execute();

    const foundIds = new Set(currentPositions.map((row) => row.work_id));
    const validWorkIds = workIds.filter((id) => foundIds.has(id));

    if (validWorkIds.length === 0) return;

    const slots = currentPositions.map((row) => Number(row.position)).sort((a, b) => a - b);

    const whenClauses = validWorkIds.map((id, i) => sql`WHEN ${id} THEN ${slots[i]}`);

    await db
      .updateTable("work_list_item")
      .set({
        position: sql`CASE work_id ${sql.join(whenClauses, sql` `)} END`,
      })
      .where("list_id", "=", clubListId(clubId, listId))
      .where("work_id", "in", validWorkIds)
      .execute();
  }

  async updateAddedDate(clubId: string, listId: string, workId: string, addedDate: Date) {
    return db
      .updateTable("work_list_item")
      .set("time_added", addedDate)
      .where("work_id", "=", workId)
      .where("list_id", "=", clubListId(clubId, listId))
      .execute();
  }

  async updateAddedBy(clubId: string, listId: string, workId: string, userId?: string) {
    return db
      .updateTable("work_list_item")
      .set("added_by_user_id", userId ?? null)
      .where("work_id", "=", workId)
      .where("list_id", "=", clubListId(clubId, listId))
      .execute();
  }
}

export default new ListRepository();
