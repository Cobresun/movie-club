import { isDefined } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club";
import { type DetailedReviewListItem, type ReviewScores } from "../../../lib/types/lists";
import { roundScore } from "./scoreScale";

/** One score to show for a work: a member's, or the club's average. */
export interface ScoreEntry {
  id: string;
  /** The member's name, or "Average" for the club's aggregate. */
  name: string;
  image?: string;
  /** Absent on the club average. */
  memberId?: string;
  value: number;
  /** Not set by the member, but averaged from their scores on the child works. */
  averaged?: boolean;
}

/** A work's scores, each member's either set on it or averaged from their
 * scores on its child works. */
export interface LevelScores {
  scores: ReviewScores;
  /** Members whose score here is averaged from the level below, not set. */
  averagedMemberIds: ReadonlySet<string>;
}

export const AVERAGE_SCORE_ID = "score_average";

const MEMBER_SCORE_PREFIX = "member_";

export const memberScoreId = (memberId: string) => `${MEMBER_SCORE_PREFIX}${memberId}`;

export const scoreIdMemberId = (scoreId: string) =>
  scoreId.startsWith(MEMBER_SCORE_PREFIX) ? scoreId.slice(MEMBER_SCORE_PREFIX.length) : undefined;

/**
 * The scores a work actually has, in club-member order with the average last.
 * Members who have not scored the work are left out rather than shown blank,
 * and a club of one, such as a diary, has no average apart from its member's
 * own score.
 */
export const workScoreEntries = (work: DetailedReviewListItem, members: Member[]): ScoreEntry[] =>
  scoreEntries(work.scores, members);

/** {@link workScoreEntries} for a bare score map, whose
 * `averagedMemberIds` are marked as averaged rather than set. */
export const scoreEntries = (
  scores: ReviewScores,
  members: Pick<Member, "id" | "name" | "image">[],
  averagedMemberIds: ReadonlySet<string> = new Set(),
): ScoreEntry[] => {
  const entries = members.flatMap<ScoreEntry>((member) => {
    const score = scores[member.id]?.score;
    if (!isDefined(score)) return [];
    return [
      {
        id: memberScoreId(member.id),
        name: member.name,
        image: member.image,
        memberId: member.id,
        value: roundScore(score),
        averaged: averagedMemberIds.has(member.id),
      },
    ];
  });

  const average = scores.average?.score;
  if (isDefined(average) && members.length > 1) {
    entries.push({ id: AVERAGE_SCORE_ID, name: "Average", value: roundScore(average) });
  }

  return entries;
};

/**
 * A score the club hides until the reader has skin in the game — everyone
 * else's, and the average that would give them away. The reader's own score is
 * always theirs to see.
 */
export const isOthersScore = (entry: ScoreEntry, currentUserId?: string) =>
  !isDefined(currentUserId) || entry.memberId !== currentUserId;

/** Whether the reader has a score of their own in `scores` — set there, or
 * averaged from theirs one level down. */
export const hasOwnScore = (scores: ReviewScores, currentUserId?: string) =>
  isDefined(currentUserId) && isDefined(scores[currentUserId]);

export const isScoreBlurred = (
  entry: ScoreEntry,
  currentUserId: string | undefined,
  revealed: boolean,
) => !revealed && isOthersScore(entry, currentUserId);

/**
 * A score map with one member's score written in and the average recomputed,
 * mirroring the server's `buildReviewScores` — what a card shows while that
 * member's save is still in flight, under `reviewId` once it has one.
 */
export function withMemberScore(
  scores: ReviewScores,
  memberId: string,
  score: number,
  reviewId = "pending",
): ReviewScores {
  const createdDate = new Date().toISOString();
  const members: ReviewScores = Object.fromEntries(
    Object.entries(scores).filter(([key]) => key !== "average"),
  );
  members[memberId] = { id: reviewId, created_date: createdDate, score };
  const values = Object.values(members).map((review) => review.score);
  return {
    ...members,
    average: {
      id: "average",
      created_date: createdDate,
      score: values.reduce((total, value) => total + value, 0) / values.length,
    },
  };
}
