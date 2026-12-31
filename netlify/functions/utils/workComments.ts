import { type WorkCommentDto } from "../../../lib/types/lists";
import { type WorkCommentRow } from "../repositories/WorkCommentRepository";

export const toWorkCommentDto = (row: WorkCommentRow): WorkCommentDto => ({
  id: row.id,
  workId: row.work_id,
  userId: row.user_id,
  userName: row.user_name,
  userImage: row.user_image ?? undefined,
  content: row.content,
  gifId: row.gif_id ?? undefined,
  createdDate: row.created_date.toISOString(),
  spoiler: row.spoiler,
});
