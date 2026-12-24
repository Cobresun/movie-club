import { z } from "zod";

import { type DetailedBookData } from "./book";
import { type WorkListSystemType, WorkType } from "./generated/db";
import {
  type DetailedMovieData,
  type MovieDataSummary,
  type MovieDataWithCastNames,
} from "./movie";
import { type DetailedTvData, type TvDataSummary } from "./tv";
import { type DetailedVideoGameData, type VideoGameDataSummary } from "./videoGame";

/**
 * Discriminated union of all media metadata shapes. Discriminate on `.kind`
 * (or on the sibling `WorkListItem.type`). Add a member here when introducing
 * a new club type.
 */
export type DetailedWorkData =
  | DetailedMovieData
  | DetailedBookData
  | DetailedTvData
  | DetailedVideoGameData;

/**
 * The bulk-payload variant of {@link DetailedWorkData}: a movie leaves out its
 * cast and long-form text, a game its summary. List and reviews endpoints return this; the
 * per-work details endpoint returns the full shape. Book metadata is small
 * enough to double as its own summary. A movie gains its cast names in the
 * client once the cast filter has loaded them.
 */
export type WorkDataSummary =
  | MovieDataSummary
  | MovieDataWithCastNames
  | DetailedBookData
  | TvDataSummary
  | VideoGameDataSummary;

/** One entry in a club's list collection (`GET /api/club/:clubSlug/list`). */
export interface ClubListSummary {
  id: string;
  title: string;
  systemType: WorkListSystemType | null;
  itemCount: number;
}

export interface NextWorkResponse {
  workId?: string;
  /** The next work on the topmost user list it is on; absent when it is on none. */
  work?: UserListItemWithSource;
}

export interface WorkListItem {
  id: string;
  type: WorkType;
  title: string;
  createdDate: string;
  externalId?: string;
  imageUrl?: string;
  addedBy?: string;
}

export interface ReviewListItem extends WorkListItem {
  scores: ReviewScores;
  /** The work this one is a child of (a TV episode's show). A child is on the
   * reviews list only through its parent, and its reviewed date is when it
   * was first scored rather than a list item's added date. */
  parentId?: string;
}

/**
 * Per-user scores for a single work, keyed by user id. Includes a synthetic
 * `"average"` entry. Returned as-is by the lightweight per-work scores endpoint
 * (`GET /api/club/:clubSlug/reviews/:workId/scores`).
 */
export type ReviewScores = Record<string, Review>;

export interface Review {
  id: string;
  created_date: string;
  score: number;
}

export interface ExternalWorkData<T> {
  externalData?: T;
}

export type DetailedWorkListItem<T extends WorkDataSummary = WorkDataSummary> = WorkListItem &
  ExternalWorkData<T>;

export type DetailedReviewListItem<T extends WorkDataSummary = WorkDataSummary> = ReviewListItem &
  ExternalWorkData<T>;

/**
 * Billed-order cast names for every work on the club's lists, keyed by external
 * id (`GET /api/club/:clubSlug/list/cast-names`). Bulk list payloads leave cast
 * names out, so the cast filter reads them from here.
 */
export type CastNamesByExternalId = Record<string, string[]>;

/** An item from any of the club's user lists, tagged with the list it came from. */
export interface UserListItemWithSource extends DetailedWorkListItem {
  sourceListId: string;
  sourceListTitle: string;
}

/**
 * One work the signed-in member has scored, in any club they belong to.
 * Returned by `GET /api/member/scores` and fed to Score Assist so its
 * comparison pool can reach past the club currently being reviewed in.
 */
export interface MemberScoredWork {
  workId: string;
  clubId: string;
  clubName: string;
  clubSlug: string;
  type: WorkType;
  title: string;
  imageUrl?: string;
  externalId?: string;
  externalData?: WorkDataSummary;
  /** The member's own score, 0-10. */
  score: number;
  /** When they scored it — used to pick a winner when clubs disagree. */
  scoredDate: string;
}

export interface WorkCommentDto {
  id: string;
  workId: string;
  userId: string;
  userName: string;
  userImage?: string;
  /** Empty when the comment is only a GIF. */
  content: string;
  gifId?: string;
  createdDate: string;
  spoiler: boolean;
}

export interface DiscussionQuestionsResponse {
  questions: string[];
}

/**
 * `trivia` is about the work's making and reception; `revealed` is what its
 * creators or later material have disclosed about its story and characters.
 */
export const FUN_FACT_KINDS = ["trivia", "revealed"] as const;

export const funFactSchema = z.object({
  kind: z.enum(FUN_FACT_KINDS),
  text: z.string().min(1),
});

export type FunFact = z.infer<typeof funFactSchema>;

export interface FunFactsResponse {
  facts: FunFact[];
}

export const listInsertDtoSchema = z.object({
  type: z.enum(WorkType),
  title: z.string(),
  externalId: z.string().optional(),
  imageUrl: z.string().optional(),
});

export type ListInsertDto = z.infer<typeof listInsertDtoSchema>;

export interface SharedReviewResponse {
  members: {
    id: string;
    name: string;
    image?: string;
  }[];
  reviews: {
    user_id: string;
    score: number;
    created_date: string;
  }[];
  comments: WorkCommentDto[];
  // The shared-review page is a single work, so it keeps the full metadata
  // shape (including cast) rather than the bulk summary.
  work: Pick<WorkListItem, "id" | "type" | "title" | "imageUrl" | "externalId"> &
    ExternalWorkData<DetailedWorkData>;
  clubName: string;
}
