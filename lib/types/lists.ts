import { z } from "zod";

import { MAX_COMMENT_LENGTH } from "../comments.js";
import { type DetailedAlbumData } from "./album";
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
  | DetailedVideoGameData
  | DetailedAlbumData;

/**
 * The bulk-payload variant of {@link DetailedWorkData}: a movie leaves out its
 * cast and long-form text, a game its summary. List and reviews endpoints return this; the
 * per-work details endpoint returns the full shape. Book and album metadata
 * are small enough to double as their own summaries. A movie gains its cast names in the
 * client once the cast filter has loaded them.
 */
export type WorkDataSummary =
  | MovieDataSummary
  | MovieDataWithCastNames
  | DetailedBookData
  | TvDataSummary
  | VideoGameDataSummary
  | DetailedAlbumData;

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

/** The most works one import request carries. */
export const MAX_IMPORT_BATCH = 50;

/**
 * One work brought in from the member's history elsewhere, with when it
 * happened there. A score and a note are the member's own and go only to the
 * reviews list.
 */
export const importItemSchema = z.object({
  /** Matched in the work's source, so it always has the source's id. */
  work: listInsertDtoSchema.required({ externalId: true }),
  /** When the work joined the list: when it was watched or read, for the reviews list. */
  addedDate: z.iso.datetime({ offset: true }),
  score: z.number().min(0).max(10).optional(),
  /** The member's own review text, kept as their comment on the work. */
  note: z.string().trim().min(1).max(MAX_COMMENT_LENGTH).optional(),
});

export type ImportItem = z.infer<typeof importItemSchema>;

export const importItemsSchema = z.object({
  items: z.array(importItemSchema).min(1).max(MAX_IMPORT_BATCH),
});

/** Whether each imported work was added, or was on the list already and left as it was. */
export type ImportItemResult = "added" | "existing";

/** `POST /api/club/:clubSlug/list/:listId/import`, one result per item, in order. */
export interface ImportItemsResponse {
  results: ImportItemResult[];
}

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
