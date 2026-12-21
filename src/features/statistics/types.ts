import { type DetailedBookData } from "../../../lib/types/book";
import { WorkType } from "../../../lib/types/generated/db";
import { type MovieDataSummary } from "../../../lib/types/movie";
import { type TvDataSummary } from "../../../lib/types/tv";

/**
 * Score and review metadata shared by every reviewed work, regardless of
 * media type. Score-based widgets and computers should depend on this (via
 * WorkStatsData) so they work for any club type.
 */
export interface WorkStatsBase {
  id: string;
  title: string;
  createdDate: string;
  /** Provider id of the work — the join key for the bulk cast endpoint. */
  externalId: string | undefined;
  imageUrl: string | undefined;
  /** Member who put the work on a club list, when that was recorded. */
  addedBy?: string;
  average: number;
  userScores: Record<string, number | undefined>;
  scores: Record<string, { id: string; created_date: string; score: number }>;
  dateWatched: string;
}

export interface MovieData extends WorkStatsBase {
  type: WorkType.MOVIE;
  genres: string[];
  production_companies: string[];
  production_countries: string[];
  externalData: MovieDataSummary;
}

export interface BookData extends WorkStatsBase {
  type: WorkType.BOOK;
  // Optional: book stats are score-only in Phase 1, so a book review without
  // OpenLibrary metadata still counts toward statistics.
  externalData?: DetailedBookData;
}

export interface TvData extends WorkStatsBase {
  type: WorkType.TV;
  // Only episodes count (`isScoredUnit`), and a work reads as one only once
  // its metadata has cached — the same rule movie stats apply.
  externalData?: TvDataSummary;
}

export type WorkStatsData = MovieData | BookData | TvData;

export function isMovieStats(work: WorkStatsData): work is MovieData {
  return work.type === WorkType.MOVIE;
}

export function isBookStats(work: WorkStatsData): work is BookData {
  return work.type === WorkType.BOOK;
}

export type HistogramData = {
  bin: number;
  [index: string]: number;
};

/** How often a category (genre, subject) turns up, and how it scores. */
export interface CategoryStats {
  category: string;
  count: number;
  averageScore: number;
}

export interface MemberLeaderboardEntry {
  member: { id: string; name: string; image?: string; role?: string };
  averageScore: number;
  reviewCount: number;
}

export interface MovieAgreement {
  id: string;
  title: string;
  imageUrl: string | undefined;
  scoreA: number;
  scoreB: number;
  difference: number;
}

export interface TmdbDeviationEntry {
  id: string;
  title: string;
  imageUrl: string | undefined;
  clubScore: number;
  tmdbScore: number;
  deviation: number;
}

export interface ClubConsensusEntry {
  title: string;
  imageUrl: string | undefined;
  average: number;
  stdDev: number;
  scores: { name: string; score: number }[];
}

export interface RankedWork {
  id: string;
  title: string;
  imageUrl: string | undefined;
  average: number;
  /** Standard deviation of the scores; absent with fewer than two of them. */
  spread: number | undefined;
  /** Current members' scores, highest first. */
  scores: { memberId: string; name: string; score: number }[];
}

export interface WorkRankings {
  highest: RankedWork[];
  lowest: RankedWork[];
  divisive: RankedWork[];
}

export interface MonthlyCount {
  /** Short month name ("Mar"). */
  month: string;
  count: number;
}

export interface MemberPick {
  title: string;
  /** The work's club average. */
  value: number;
}

export interface PickerLeaderboardEntry {
  member: { id: string; name: string; image?: string };
  /** Mean club average across the works this member added. */
  averageScore: number;
  pickCount: number;
  best: MemberPick;
  worst: MemberPick;
}

export interface ScoreTrendPoint {
  date: Date;
  movieTitle: string;
  actualScore: number;
  rollingAverage: number;
}

/** A work one member scored well apart from the rest of the club. */
export interface ScoreOutlier {
  id: string;
  title: string;
  imageUrl: string | undefined;
  memberScore: number;
  clubAverage: number;
  difference: number;
}

export interface ScoreOutlierEntry {
  member: { id: string; name: string; image?: string };
  movies: ScoreOutlier[];
}

export interface MemberPairSimilarity {
  memberA: { id: string; name: string; image?: string };
  memberB: { id: string; name: string; image?: string };
  similarityPercent: number;
  avgDifference: number;
  sharedCount: number;
  bestAgreements: MovieAgreement[];
  worstAgreements: MovieAgreement[];
}
