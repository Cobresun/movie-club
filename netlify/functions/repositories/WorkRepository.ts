import { hasElements, hasValue } from "../../../lib/checks/checks.js";
import { WorkType } from "../../../lib/types/generated/db.js";
import { type ListInsertDto } from "../../../lib/types/lists.js";
import { db } from "../utils/database";

class WorkRepository {
  async getNextWork(clubId: string) {
    return db
      .selectFrom("next_work")
      .where("club_id", "=", clubId)
      .select(["work_id"])
      .executeTakeFirst();
  }

  async setNextWork(clubId: string, workId: string) {
    return db.insertInto("next_work").values({ club_id: clubId, work_id: workId }).execute();
  }

  async deleteNextWork(clubId: string) {
    return db.deleteFrom("next_work").where("club_id", "=", clubId).execute();
  }

  async insert(clubId: string, work: ListInsertDto) {
    return db
      .insertInto("work")
      .values({
        club_id: clubId,
        title: work.title,
        type: work.type,
        external_id: work.externalId,
        image_url: work.imageUrl,
      })
      .onConflict(
        (oc) => oc.constraint("uq_club_id_type_external_id").doUpdateSet({ club_id: clubId }), // This is a no-op, but required for the query to return the id
      )
      .returning("id")
      .executeTakeFirstOrThrow();
  }

  /**
   * Upsert `child` as a part of `parentId` (a TV episode of its show). The
   * child is listed through its parent, never on a list of its own.
   */
  async insertChild(clubId: string, parentId: string, child: ListInsertDto) {
    return db
      .insertInto("work")
      .values({
        club_id: clubId,
        parent_work_id: parentId,
        title: child.title,
        type: child.type,
        external_id: child.externalId,
        image_url: child.imageUrl,
      })
      .onConflict((oc) =>
        oc.constraint("uq_club_id_type_external_id").doUpdateSet({ parent_work_id: parentId }),
      )
      .returning("id")
      .executeTakeFirstOrThrow();
  }

  async getById(clubId: string, workId: string) {
    return db
      .selectFrom("work")
      .where("id", "=", workId)
      .where("club_id", "=", clubId)
      .select(["title", "type", "external_id"])
      .executeTakeFirst();
  }

  /** External ids of every work the club holds, on any of its lists. */
  async getExternalIds(clubId: string): Promise<string[]> {
    const rows = await db
      .selectFrom("work")
      .where("club_id", "=", clubId)
      .select("external_id")
      .execute();
    return rows.map((row) => row.external_id).filter(hasValue);
  }

  /** Title and poster of the club's movies among `externalIds`. */
  async getMovieCards(clubId: string, externalIds: string[]) {
    if (!hasElements(externalIds)) return [];
    return db
      .selectFrom("work")
      .where("club_id", "=", clubId)
      .where("type", "=", WorkType.MOVIE)
      .where("external_id", "in", externalIds)
      .select(["external_id", "title", "image_url"])
      .execute();
  }

  async delete(clubId: string, workId: string) {
    return db.deleteFrom("work").where("id", "=", workId).where("club_id", "=", clubId).execute();
  }
}

export default new WorkRepository();
