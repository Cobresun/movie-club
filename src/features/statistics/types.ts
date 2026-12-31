import { type WorkDataSummary } from "../../../lib/types/lists";

/**
 * One reviewed work, whatever its media type. A widget that needs a type's own
 * metadata reads it through that type's module in `metadata/`.
 */
export interface WorkStatsData {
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
  /** Absent until the provider's metadata has been cached for the work. */
  externalData?: WorkDataSummary;
}

export type HistogramData = {
  bin: number;
  [index: string]: number;
};

export interface GenreStats {
  genre: string;
  averageScore: number;
  count: number;
}

export interface GenreWatchCount {
  genre: string;
  count: number;
}

/** The average score of the works carrying one tag (a subject, a genre, a platform). */
export interface TagScoreStats {
  tag: string;
  averageScore: number;
  count: number;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface MemberLeaderboardEntry {
  member: { id: string; name: string; image?: string; role?: string };
  averageScore: number;
  reviewCount: number;
  title?: string;
}

export interface WorkAgreement {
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
  id: string;
  title: string;
  imageUrl: string | undefined;
  average: number;
  stdDev: number;
  scores: { memberId: string; name: string; score: number }[];
}

export interface HighestRatedByYearEntry {
  year: number;
  title: string;
  imageUrl: string | undefined;
  average: number;
  workCount: number;
}

export interface MonthlyActivityPoint {
  /** First day of the month (UTC) — plotted on a time axis. */
  month: Date;
  /** Preformatted "Mar 2024" for tooltips. */
  label: string;
  count: number;
}

export interface CumulativeCountPoint {
  date: Date;
  /** Title of the work reviewed at this point, for tooltips. */
  title: string;
  /** Works reviewed up to and including this one. */
  total: number;
}

export interface ClubRecordEntry {
  title: string;
  imageUrl: string | undefined;
  /** The record's headline number (average score, or score spread). */
  value: number;
}

export interface PickerLeaderboardEntry {
  member: { id: string; name: string; image?: string };
  /** Mean club average across the works this member added. */
  averageScore: number;
  pickCount: number;
  best: ClubRecordEntry;
  worst: ClubRecordEntry;
}

export interface ClubRecords {
  highest?: ClubRecordEntry;
  lowest?: ClubRecordEntry;
  /** Work with the widest member score spread (std dev as `value`). */
  mostDivisive?: ClubRecordEntry;
}

export interface ScoreTrendPoint {
  date: Date;
  workTitle: string;
  actualScore: number;
  rollingAverage: number;
}

export interface ScoreVariancePoint {
  date: Date;
  workTitle: string;
  workStdDev: number;
  rollingStdDev: number;
}

/** A work one member scored far from the club average. */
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
  works: ScoreOutlier[];
}

export interface MemberPairSimilarity {
  memberA: { id: string; name: string; image?: string };
  memberB: { id: string; name: string; image?: string };
  similarityPercent: number;
  avgDifference: number;
  sharedCount: number;
  bestAgreements: WorkAgreement[];
  worstAgreements: WorkAgreement[];
}
