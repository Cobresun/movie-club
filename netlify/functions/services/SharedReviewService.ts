import { hasValue, isDefined } from "../../../lib/checks/checks.js";
import { type SharedReviewResponse } from "../../../lib/types/lists";
import ClubRepository from "../repositories/ClubRepository";
import ReviewRepository from "../repositories/ReviewRepository";
import UserRepository from "../repositories/UserRepository";
import WorkCommentRepository from "../repositories/WorkCommentRepository";
import WorkRepository from "../repositories/WorkRepository";
import { getExternalDataForWorks } from "../utils/providers";
import { toWorkCommentDto } from "../utils/workComments";

class SharedReviewService {
  /**
   * Fetches all data needed for a shared review including:
   * - Review scores from all members
   * - Club member information
   * - The work with its external data
   * - Club name
   *
   * @param clubId - The ID of the club
   * @param workId - The ID of the work
   * @returns Shared review data, or undefined if the club has no such work
   */
  async getSharedReviewData(
    clubId: string,
    workId: string,
  ): Promise<SharedReviewResponse | undefined> {
    const [reviews, members, workDetails, club, comments] = await Promise.all([
      ReviewRepository.getReviewsByWorkId(clubId, workId),
      UserRepository.getMembersByClubId(clubId),
      WorkRepository.getById(clubId, workId),
      ClubRepository.getById(clubId),
      WorkCommentRepository.getByWorkAndClub(workId, clubId),
    ]);

    if (!workDetails || !club) {
      return undefined;
    }

    const externalData = hasValue(workDetails.external_id)
      ? (
          await getExternalDataForWorks([
            { externalId: workDetails.external_id, type: workDetails.type },
          ])
        ).get(workDetails.external_id)
      : undefined;

    const work = {
      id: workDetails.id,
      title: workDetails.title,
      type: workDetails.type,
      imageUrl: workDetails.image_url ?? undefined,
      externalId: workDetails.external_id ?? undefined,
      externalData,
    };

    return {
      // The work is left-joined to its reviews, so an unscored work reads back
      // as one all-null row.
      reviews: reviews.flatMap((review) =>
        isDefined(review.user_id) && isDefined(review.score) && isDefined(review.created_date)
          ? [
              {
                user_id: review.user_id,
                score: parseFloat(review.score),
                created_date: review.created_date.toISOString(),
              },
            ]
          : [],
      ),
      // This payload is public, so members carry only what the page shows.
      members: members.map((member) => ({
        id: member.id,
        name: member.name,
        image: member.image ?? undefined,
      })),
      comments: comments.map(toWorkCommentDto),
      work,
      clubName: club.name ?? "Movie Club",
    };
  }
}

const sharedReviewService = new SharedReviewService();

export default sharedReviewService;
