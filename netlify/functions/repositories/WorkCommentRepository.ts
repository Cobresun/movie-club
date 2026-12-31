import { isDefined } from "../../../lib/checks/checks";
import { db } from "../utils/database";

/** A comment with the name and picture of whoever wrote it. */
export interface WorkCommentRow {
  id: string;
  work_id: string;
  user_id: string;
  user_name: string;
  user_image: string | null;
  content: string;
  gif_id: string | null;
  created_date: Date;
  spoiler: boolean;
}

class WorkCommentRepository {
  getByWorkAndClub(workId: string, clubId: string): Promise<WorkCommentRow[]> {
    return db
      .selectFrom("work_comment")
      .innerJoin("user", "user.id", "work_comment.user_id")
      .where("work_comment.work_id", "=", workId)
      .where("work_comment.club_id", "=", clubId)
      .select([
        "work_comment.id",
        "work_comment.work_id",
        "work_comment.user_id",
        "user.name as user_name",
        "user.image as user_image",
        "work_comment.content",
        "work_comment.gif_id",
        "work_comment.created_date",
        "work_comment.spoiler",
      ])
      .orderBy("work_comment.created_date", "asc")
      .execute();
  }

  insert(
    workId: string,
    clubId: string,
    userId: string,
    content: string,
    gifId: string | undefined,
    spoiler: boolean,
  ) {
    return db
      .insertInto("work_comment")
      .values({
        work_id: workId,
        club_id: clubId,
        user_id: userId,
        content,
        gif_id: gifId ?? null,
        spoiler,
      })
      .execute();
  }

  updateContent(
    clubId: string,
    commentId: string,
    userId: string,
    content: string,
    gifId: string | undefined,
    spoiler?: boolean,
  ) {
    let query = db
      .updateTable("work_comment")
      .set({ content, gif_id: gifId ?? null })
      .where("id", "=", commentId)
      .where("club_id", "=", clubId)
      .where("user_id", "=", userId);
    if (isDefined(spoiler)) {
      query = query.set("spoiler", spoiler);
    }
    return query.execute();
  }

  getById(clubId: string, commentId: string) {
    return db
      .selectFrom("work_comment")
      .select(["id", "user_id"])
      .where("id", "=", commentId)
      .where("club_id", "=", clubId)
      .executeTakeFirst();
  }

  deleteById(clubId: string, commentId: string, userId: string) {
    return db
      .deleteFrom("work_comment")
      .where("id", "=", commentId)
      .where("club_id", "=", clubId)
      .where("user_id", "=", userId)
      .execute();
  }
}

const workCommentRepository = new WorkCommentRepository();

export default workCommentRepository;
