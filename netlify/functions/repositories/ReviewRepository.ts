import { WorkListSystemType } from "../../../lib/types/generated/db";
import { db } from "../utils/database";
import { clubListId, clubListIds } from "./ListRepository";

class ReviewRepository {
  // Media-agnostic: one row per (work, review), for every work on the
  // reviews list and every child of one. The handler groups by work and
  // assembles per-user scores, then enriches with MediaProvider.getExternalData.
  getReviewList(clubId: string) {
    return db
      .selectFrom("work_list")
      .where("work_list.club_id", "=", clubId)
      .where("work_list.system_type", "=", WorkListSystemType.REVIEWS)
      .innerJoin("work_list_item", "work_list_item.list_id", "work_list.id")
      .innerJoin("work", (join) =>
        join.on((eb) =>
          eb.or([
            eb("work.id", "=", eb.ref("work_list_item.work_id")),
            eb("work.parent_work_id", "=", eb.ref("work_list_item.work_id")),
          ]),
        ),
      )
      .leftJoin("review", (join) =>
        join.onRef("review.work_id", "=", "work.id").onRef("review.list_id", "=", "work_list.id"),
      )
      .select([
        "review.id as review_id",
        "work.id",
        "work.parent_work_id",
        "work.title",
        "work.type",
        "work.image_url",
        "work.external_id",
        "work_list_item.time_added",
        "work_list_item.added_by_user_id",
        "review.score",
        "review.user_id",
        "review.created_date",
      ])
      .execute();
  }

  /**
   * Every work `userId` has scored, across every club they are still a member
   * of — the cross-club comparison pool Score Assist draws on. Joining
   * `club_member` (rather than trusting the review rows alone) drops scores
   * left behind in clubs they have since left.
   */
  async getScoredWorksByUser(userId: string) {
    return db
      .selectFrom("review")
      .where("review.user_id", "=", userId)
      .innerJoin("work_list", "work_list.id", "review.list_id")
      .where("work_list.system_type", "=", WorkListSystemType.REVIEWS)
      .innerJoin("club", "club.id", "work_list.club_id")
      .innerJoin("club_member", (join) =>
        join.onRef("club_member.club_id", "=", "club.id").on("club_member.user_id", "=", userId),
      )
      .innerJoin("work", "work.id", "review.work_id")
      .select([
        "work.id as work_id",
        "work.title",
        "work.type",
        "work.image_url",
        "work.external_id",
        "club.id as club_id",
        "club.name as club_name",
        "club.slug as club_slug",
        "review.score",
        "review.created_date",
      ])
      .execute();
  }

  /** Every score given in the club's reviews — the taste signal recommendations are ranked from. */
  async getClubScores(clubId: string) {
    return db
      .selectFrom("work_list")
      .where("work_list.club_id", "=", clubId)
      .where("work_list.system_type", "=", WorkListSystemType.REVIEWS)
      .innerJoin("review", "review.list_id", "work_list.id")
      .innerJoin("work", "work.id", "review.work_id")
      .select(["review.user_id", "review.score", "work.external_id", "work.title", "work.type"])
      .execute();
  }

  /**
   * Write `userId`'s score to `workId`, updating the score they already gave
   * it if any. A child work created by the score itself has no review id the
   * client could update, so two quick saves both arrive here; they leave one
   * row, which keeps the date of the first.
   */
  async setScore(clubId: string, listId: string, workId: string, userId: string, score: number) {
    return db.transaction().execute(async (trx) => {
      const updated = await trx
        .updateTable("review")
        .set({ score })
        .where("list_id", "=", clubListId(clubId, listId))
        .where("user_id", "=", userId)
        .where("work_id", "=", workId)
        .executeTakeFirst();
      if (updated.numUpdatedRows > 0n) return;

      await trx
        .insertInto("review")

        .values({ list_id: clubListId(clubId, listId), work_id: workId, user_id: userId, score })
        .execute();
    });
  }

  // Scoped to the club through the review's list, so a review id from another
  // club reads as "not found" rather than as somebody else's row. `selectAll`
  // is scoped to `review`: work_list has an `id` of its own that would
  // otherwise shadow the review's.
  async findById(id: string, clubId: string) {
    return db
      .selectFrom("review")
      .selectAll("review")
      .innerJoin("work_list", "work_list.id", "review.list_id")
      .where("work_list.club_id", "=", clubId)
      .where("review.id", "=", id)
      .executeTakeFirst();
  }

  updateScore(clubId: string, id: string, score: number) {
    return db
      .updateTable("review")
      .set("score", score)
      .set("created_date", new Date())
      .where("id", "=", id)
      .where("list_id", "in", clubListIds(clubId))
      .execute();
  }

  async deleteById(clubId: string, id: string) {
    return db
      .deleteFrom("review")
      .where("id", "=", id)
      .where("list_id", "in", clubListIds(clubId))
      .execute();
  }

  async getReviewsByWorkId(clubId: string, workId: string) {
    return db
      .selectFrom("work_list")
      .where("work_list.club_id", "=", clubId)
      .where("work_list.system_type", "=", WorkListSystemType.REVIEWS)
      .innerJoin("work_list_item", "work_list_item.list_id", "work_list.id")
      .innerJoin("work", (join) =>
        join.on((eb) =>
          eb.or([
            eb("work.id", "=", eb.ref("work_list_item.work_id")),
            eb("work.parent_work_id", "=", eb.ref("work_list_item.work_id")),
          ]),
        ),
      )
      .where("work.id", "=", workId)
      .leftJoin("review", (join) =>
        join.onRef("review.work_id", "=", "work.id").onRef("review.list_id", "=", "work_list.id"),
      )
      .select(["review.id as review_id", "review.score", "review.user_id", "review.created_date"])
      .groupBy(["review.id", "work.id", "work_list_item.time_added"])
      .execute();
  }
}

const reviewRepository = new ReviewRepository();

export default reviewRepository;
