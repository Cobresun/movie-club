import { hasValue, isDefined, hasElements } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club.js";
import {
  type ClubConsensusEntry,
  type ClubRecordEntry,
  type ClubRecords,
  type CumulativeCountPoint,
  type HighestRatedByYearEntry,
  type MemberLeaderboardEntry,
  type MemberPairSimilarity,
  type MonthlyActivityPoint,
  type PickerLeaderboardEntry,
  type ScoreOutlier,
  type ScoreOutlierEntry,
  type ScoreTrendPoint,
  type ScoreVariancePoint,
  type TagCount,
  type TagScoreStats,
  type WorkAgreement,
  type WorkStatsData,
} from "./types";

/**
 * Tallies score sum + count per category label (genre, subject, …) across works,
 * using each work's member score when `memberId` is set or the club average
 * otherwise. Works without a score are skipped.
 */
export function accumulateCategoryScores(
  works: WorkStatsData[],
  getCategories: (work: WorkStatsData) => readonly string[],
  memberId?: string,
): Record<string, { count: number; totalScore: number }> {
  const categoryScores: Record<string, { count: number; totalScore: number }> = {};

  for (const work of works) {
    const score = isDefined(memberId) ? work.userScores[memberId] : work.average;
    if (!isDefined(score)) continue;
    for (const category of getCategories(work)) {
      const existing = categoryScores[category];
      if (isDefined(existing)) {
        existing.count++;
        existing.totalScore += score;
      } else {
        categoryScores[category] = { count: 1, totalScore: score };
      }
    }
  }

  return categoryScores;
}

// A work can carry a dozen tags, so require a couple of works before a tag counts
// and cap the widget to the top handful.
export const MIN_TAG_COUNT = 2;
const MAX_TAGS = 5;

/** Average club score per tag, top {@link MAX_TAGS} by score. */
export function computeTagStats(
  works: WorkStatsData[],
  tagsOf: (work: WorkStatsData) => readonly string[],
): TagScoreStats[] {
  const tagScores = accumulateCategoryScores(works, tagsOf);

  return Object.entries(tagScores)
    .filter(([, data]) => data.count >= MIN_TAG_COUNT)
    .map(([tag, data]) => ({
      tag,
      averageScore: Math.round((data.totalScore / data.count) * 100) / 100,
      count: data.count,
    }))
    .sort((a, b) => {
      const scoreDiff = b.averageScore - a.averageScore;
      return scoreDiff !== 0 ? scoreDiff : b.count - a.count;
    })
    .slice(0, MAX_TAGS);
}

/** How many works carry each tag, top {@link MAX_TAGS} by count. */
export function computeTagCounts(
  works: WorkStatsData[],
  tagsOf: (work: WorkStatsData) => readonly string[],
): TagCount[] {
  const counts: Record<string, number> = {};

  for (const work of works) {
    for (const tag of tagsOf(work)) {
      counts[tag] = (counts[tag] ?? 0) + 1;
    }
  }

  return Object.entries(counts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_TAGS);
}

export function computeMemberLeaderboard(
  workData: WorkStatsData[],
  members: Member[],
): MemberLeaderboardEntry[] {
  const entries: MemberLeaderboardEntry[] = members.map((member) => {
    const scores = workData
      .map((work) => work.userScores[member.id])
      .filter(isDefined)
      .filter((score) => !isNaN(score));

    const averageScore =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
        : 0;

    return { member, averageScore, reviewCount: scores.length };
  });

  const ranked = entries
    .filter((e) => e.reviewCount > 0)
    .sort((a, b) => b.averageScore - a.averageScore);

  if (ranked.length > 1) {
    ranked[0].title = "The Softie";
    ranked[ranked.length - 1].title = "The Hater";
  }

  return ranked;
}

const MIN_SHARED_REVIEWS = 3;
const MAX_RAW_SCORE_DIFF = 10;

/**
 * Puts `memberId` in the `memberA` slot, swapping the paired scores along with
 * the members so a caller rendering "A vs B" stays aligned.
 */
function orientPairToMember(pair: MemberPairSimilarity, memberId: string): MemberPairSimilarity {
  if (pair.memberA.id === memberId) return pair;

  const swapScores = (agreement: WorkAgreement): WorkAgreement => ({
    ...agreement,
    scoreA: agreement.scoreB,
    scoreB: agreement.scoreA,
  });

  return {
    ...pair,
    memberA: pair.memberB,
    memberB: pair.memberA,
    bestAgreements: pair.bestAgreements.map(swapScores),
    worstAgreements: pair.worstAgreements.map(swapScores),
  };
}

/** Every pair of members who scored enough of the same works to compare. */
export function computeMemberPairSimilarities(
  workData: WorkStatsData[],
  members: Member[],
): MemberPairSimilarity[] {
  const pairs: MemberPairSimilarity[] = [];

  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const memberA = members[i];
      const memberB = members[j];

      const sharedWorks: {
        id: string;
        title: string;
        imageUrl: string | undefined;
        scoreA: number;
        scoreB: number;
      }[] = [];

      for (const work of workData) {
        const scores = work.userScores;
        const scoreA = scores[memberA.id];
        const scoreB = scores[memberB.id];
        if (isDefined(scoreA) && !isNaN(scoreA) && isDefined(scoreB) && !isNaN(scoreB)) {
          sharedWorks.push({
            id: work.id,
            title: work.title,
            imageUrl: work.imageUrl,
            scoreA,
            scoreB,
          });
        }
      }

      if (sharedWorks.length < MIN_SHARED_REVIEWS) continue;

      const totalDiff = sharedWorks.reduce((sum, m) => sum + Math.abs(m.scoreA - m.scoreB), 0);
      const avgDifference = Math.round((totalDiff / sharedWorks.length) * 100) / 100;
      const similarityPercent = Math.max(
        0,
        Math.round((1 - avgDifference / MAX_RAW_SCORE_DIFF) * 10000) / 100,
      );

      const withDiffs = sharedWorks.map((m) => ({
        ...m,
        difference: Math.abs(m.scoreA - m.scoreB),
      }));
      const sorted = [...withDiffs].sort((a, b) => a.difference - b.difference);

      pairs.push({
        memberA,
        memberB,
        similarityPercent,
        avgDifference,
        sharedCount: sharedWorks.length,
        bestAgreements: sorted.slice(0, 3),
        worstAgreements: sorted.slice(-3).sort((a, b) => b.difference - a.difference),
      });
    }
  }

  return pairs;
}

/**
 * The closest and furthest-apart member pairs by average score difference.
 * Passing `memberId` scopes the comparison to that member's own pairs (who
 * they're most and least alike), with them oriented into the `memberA` slot.
 */
export function computeTasteSimilarity(
  workData: WorkStatsData[],
  members: Member[],
  memberId?: string,
): {
  mostSimilar?: MemberPairSimilarity;
  leastSimilar?: MemberPairSimilarity;
} {
  const pairs = computeMemberPairSimilarities(workData, members);

  const scopedPairs = isDefined(memberId)
    ? pairs
        .filter((pair) => pair.memberA.id === memberId || pair.memberB.id === memberId)
        .map((pair) => orientPairToMember(pair, memberId))
    : pairs;

  if (scopedPairs.length === 0) {
    return {};
  }

  const sortedPairs = [...scopedPairs].sort((a, b) => b.similarityPercent - a.similarityPercent);

  return {
    mostSimilar: sortedPairs[0],
    leastSimilar: sortedPairs[sortedPairs.length - 1],
  };
}

const MIN_SCORES_FOR_CONSENSUS = 2;

export function computeClubConsensus(
  workData: WorkStatsData[],
  members: Member[],
): {
  mostAgreed: ClubConsensusEntry[];
  mostDivisive: ClubConsensusEntry[];
} {
  const memberMap = new Map(members.map((m) => [m.id, m.name]));

  const entries: ClubConsensusEntry[] = [];

  for (const work of workData) {
    const scoreEntries: { memberId: string; name: string; score: number }[] = [];
    for (const [memberId, score] of Object.entries(work.userScores)) {
      if (isDefined(score) && !isNaN(score)) {
        scoreEntries.push({
          memberId,
          name: memberMap.get(memberId) ?? memberId,
          score,
        });
      }
    }

    if (scoreEntries.length < MIN_SCORES_FOR_CONSENSUS) continue;

    const mean = scoreEntries.reduce((sum, s) => sum + s.score, 0) / scoreEntries.length;
    const variance =
      scoreEntries.reduce((sum, s) => sum + (s.score - mean) ** 2, 0) / scoreEntries.length;
    const stdDev = Math.round(Math.sqrt(variance) * 100) / 100;

    entries.push({
      id: work.id,
      title: work.title,
      imageUrl: work.imageUrl,
      average: work.average,
      stdDev,
      scores: scoreEntries.sort((a, b) => b.score - a.score),
    });
  }

  const sorted = [...entries].sort((a, b) => a.stdDev - b.stdDev);

  return {
    mostAgreed: sorted.slice(0, 3),
    mostDivisive: sorted.slice(-3).sort((a, b) => b.stdDev - a.stdDev),
  };
}

export interface PersonStats {
  name: string;
  workCount: number;
  averageScore: number;
  works: string[];
  profileImageUrl?: string;
}

/** A person credited on a work, with an already-resolved avatar URL if they have one. */
interface CreditedPerson {
  name: string;
  profileImageUrl: string | undefined;
}

export function computeTopPeople(
  workData: WorkStatsData[],
  getPeople: (work: WorkStatsData) => readonly CreditedPerson[] | undefined,
): PersonStats[] {
  const peopleMap = new Map<
    string,
    {
      totalScore: number;
      count: number;
      works: string[];
      profileImageUrl: string | undefined;
    }
  >();

  for (const work of workData) {
    const people = getPeople(work);
    if (!hasElements(people)) continue;
    for (const person of people) {
      const existing = peopleMap.get(person.name);
      if (existing) {
        existing.totalScore += work.average;
        existing.count += 1;
        existing.works.push(work.title);
        if (!isDefined(existing.profileImageUrl) && isDefined(person.profileImageUrl)) {
          existing.profileImageUrl = person.profileImageUrl;
        }
      } else {
        peopleMap.set(person.name, {
          totalScore: work.average,
          count: 1,
          works: [work.title],
          profileImageUrl: person.profileImageUrl,
        });
      }
    }
  }

  return Array.from(peopleMap.entries())
    .map(([name, data]) => ({
      name,
      workCount: data.count,
      averageScore: data.totalScore / data.count,
      works: data.works,
      profileImageUrl: data.profileImageUrl,
    }))
    .sort((a, b) => {
      const countDiff = b.workCount - a.workCount;
      return countDiff !== 0 ? countDiff : b.averageScore - a.averageScore;
    })
    .slice(0, 5);
}

/** A leaderboard of people credited by name alone, so there is no avatar to show. */
export function computeTopNames(
  works: WorkStatsData[],
  namesOf: (work: WorkStatsData) => readonly string[],
): PersonStats[] {
  return computeTopPeople(works, (work) =>
    namesOf(work).map((name) => ({ name, profileImageUrl: undefined })),
  );
}

export function computeScoreTrend(
  workData: WorkStatsData[],
  members: Member[],
): Map<string, ScoreTrendPoint[]> {
  const result = new Map<string, ScoreTrendPoint[]>();

  for (const member of members) {
    const reviews: { date: Date; title: string; score: number }[] = [];

    for (const work of workData) {
      const entry = work.scores[member.id];
      if (!isDefined(entry) || !hasValue(entry.created_date)) continue;

      const date = new Date(entry.created_date);
      if (isNaN(date.getTime())) continue;

      reviews.push({ date, title: work.title, score: entry.score });
    }

    if (reviews.length === 0) continue;

    reviews.sort((a, b) => a.date.getTime() - b.date.getTime());

    // Scale window to 20% of the member's reviews so the trend stays readable.
    // A fixed window over-smooths long-running clubs, making all lines converge.
    const windowSize = Math.max(5, Math.min(30, Math.round(reviews.length * 0.2)));

    const points: ScoreTrendPoint[] = [];
    for (let index = windowSize - 1; index < reviews.length; index++) {
      const review = reviews[index];
      const windowStart = index - windowSize + 1;
      const window = reviews.slice(windowStart, index + 1);
      const avg = window.reduce((sum, r) => sum + r.score, 0) / window.length;

      points.push({
        date: review.date,
        workTitle: review.title,
        actualScore: review.score,
        rollingAverage: Math.round(avg * 100) / 100,
      });
    }

    result.set(member.id, points);
  }

  return result;
}

const MIN_SCORES_FOR_VARIANCE = 2;

export function computeScoreVariance(workData: WorkStatsData[]): ScoreVariancePoint[] {
  const perWork: { date: Date; title: string; stdDev: number }[] = [];

  for (const work of workData) {
    const scores: number[] = [];
    for (const score of Object.values(work.userScores)) {
      if (isDefined(score) && !isNaN(score)) scores.push(score);
    }

    if (scores.length < MIN_SCORES_FOR_VARIANCE) continue;
    if (!hasValue(work.createdDate)) continue;

    const date = new Date(work.createdDate);
    if (isNaN(date.getTime())) continue;

    const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    const variance = scores.reduce((sum, s) => sum + (s - mean) ** 2, 0) / scores.length;
    const stdDev = Math.sqrt(variance);

    perWork.push({ date, title: work.title, stdDev });
  }

  if (perWork.length === 0) return [];

  perWork.sort((a, b) => a.date.getTime() - b.date.getTime());

  // Mirror computeScoreTrend's adaptive window: 20% of the data, clamped to
  // 5..30, so the line stays readable for both new and long-running clubs.
  const windowSize = Math.max(5, Math.min(30, Math.round(perWork.length * 0.2)));

  const points: ScoreVariancePoint[] = [];
  for (let index = windowSize - 1; index < perWork.length; index++) {
    const entry = perWork[index];
    const window = perWork.slice(index - windowSize + 1, index + 1);
    const avg = window.reduce((sum, m) => sum + m.stdDev, 0) / window.length;

    points.push({
      date: entry.date,
      workTitle: entry.title,
      workStdDev: Math.round(entry.stdDev * 100) / 100,
      rollingStdDev: Math.round(avg * 100) / 100,
    });
  }

  return points;
}

const MIN_SCORES_FOR_SCORE_OUTLIER = 2;

/**
 * Works where exactly one member's score diverged from the club average by
 * at least the threshold, grouped per member. `isOutlier` picks which side
 * of the average counts (above for guilty pleasures, below for curmudgeons);
 * `sortWorks` orders each member's list.
 */
function computeScoreOutliers(
  workData: WorkStatsData[],
  members: Member[],
  isOutlier: (score: number, average: number) => boolean,
  sortWorks: (a: ScoreOutlier, b: ScoreOutlier) => number,
  maxWorksPerMember: number,
): ScoreOutlierEntry[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const memberWorks = new Map<string, ScoreOutlier[]>();

  for (const work of workData) {
    const validScores: { memberId: string; score: number }[] = [];
    for (const [memberId, score] of Object.entries(work.userScores)) {
      if (isDefined(score) && !isNaN(score) && memberMap.has(memberId)) {
        validScores.push({ memberId, score });
      }
    }

    if (validScores.length < MIN_SCORES_FOR_SCORE_OUTLIER) continue;

    const outliers = validScores.filter((s) => isOutlier(s.score, work.average));

    if (outliers.length !== 1) continue;

    const [outlier] = outliers;
    const entry: ScoreOutlier = {
      id: work.id,
      title: work.title,
      imageUrl: work.imageUrl,
      memberScore: outlier.score,
      clubAverage: Math.round(work.average * 100) / 100,
      difference: Math.round((outlier.score - work.average) * 100) / 100,
    };

    const existing = memberWorks.get(outlier.memberId);
    if (isDefined(existing)) {
      existing.push(entry);
    } else {
      memberWorks.set(outlier.memberId, [entry]);
    }
  }

  const entries: ScoreOutlierEntry[] = [];
  for (const [memberId, works] of memberWorks) {
    const member = memberMap.get(memberId);
    if (!isDefined(member)) continue;

    works.sort(sortWorks);
    entries.push({
      member: { id: member.id, name: member.name, image: member.image },
      works: works.slice(0, maxWorksPerMember),
    });
  }

  return entries.sort((a, b) => b.works.length - a.works.length);
}

const GUILTY_PLEASURE_THRESHOLD = 2;
const MAX_GUILTY_PLEASURES_PER_MEMBER = 5;

export function computeGuiltyPleasures(
  workData: WorkStatsData[],
  members: Member[],
): ScoreOutlierEntry[] {
  return computeScoreOutliers(
    workData,
    members,
    (score, average) => score - average >= GUILTY_PLEASURE_THRESHOLD,
    (a, b) => b.difference - a.difference,
    MAX_GUILTY_PLEASURES_PER_MEMBER,
  );
}

const CURMUDGEON_THRESHOLD = 2;
const MAX_CURMUDGEON_WORKS_PER_MEMBER = 5;

export function computeClubCurmudgeons(
  workData: WorkStatsData[],
  members: Member[],
): ScoreOutlierEntry[] {
  return computeScoreOutliers(
    workData,
    members,
    (score, average) => average - score >= CURMUDGEON_THRESHOLD,
    (a, b) => a.difference - b.difference,
    MAX_CURMUDGEON_WORKS_PER_MEMBER,
  );
}

export function computeHighestRatedByYear(workData: WorkStatsData[]): HighestRatedByYearEntry[] {
  const yearGroups = new Map<number, { best: WorkStatsData; count: number }>();

  for (const work of workData) {
    if (!hasValue(work.createdDate)) continue;

    const watchedDate = new Date(work.createdDate);
    if (isNaN(watchedDate.getTime())) continue;

    // createdDate is a UTC ISO timestamp; read the year in UTC so grouping is
    // timezone-independent (getFullYear() rolls a `...T00:00:00Z` date back a
    // year west of UTC).
    const year = watchedDate.getUTCFullYear();
    const group = yearGroups.get(year);
    if (isDefined(group)) {
      group.count++;
      if (work.average > group.best.average) {
        group.best = work;
      }
    } else {
      yearGroups.set(year, { best: work, count: 1 });
    }
  }

  const entries: HighestRatedByYearEntry[] = [];
  for (const [year, group] of yearGroups) {
    entries.push({
      year,
      title: group.best.title,
      imageUrl: group.best.imageUrl,
      average: Math.round(group.best.average * 100) / 100,
      workCount: group.count,
    });
  }

  return entries.sort((a, b) => b.year - a.year);
}

/** Parse a work's review timestamp, or undefined if missing/invalid. */
function reviewDate(work: WorkStatsData): Date | undefined {
  if (!hasValue(work.createdDate)) return undefined;
  const date = new Date(work.createdDate);
  return isNaN(date.getTime()) ? undefined : date;
}

const MONTH_LABEL_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
};

/**
 * Reviews per calendar month (UTC), with zero-count months filled in between
 * the club's first and last review so pace gaps are visible in the chart.
 */
export function computeMonthlyActivity(workData: WorkStatsData[]): MonthlyActivityPoint[] {
  const counts = new Map<number, number>();

  for (const work of workData) {
    const date = reviewDate(work);
    if (!isDefined(date)) continue;
    const monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
    counts.set(monthStart, (counts.get(monthStart) ?? 0) + 1);
  }

  if (counts.size === 0) return [];

  const monthStarts = [...counts.keys()];
  const first = new Date(Math.min(...monthStarts));
  const last = new Date(Math.max(...monthStarts));

  const points: MonthlyActivityPoint[] = [];
  const cursor = new Date(first);
  while (cursor.getTime() <= last.getTime()) {
    const month = new Date(cursor);
    points.push({
      month,
      label: month.toLocaleString("en-US", MONTH_LABEL_FORMAT),
      count: counts.get(month.getTime()) ?? 0,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return points;
}

/** Running total of works reviewed, in review order. */
export function computeCumulativeCounts(workData: WorkStatsData[]): CumulativeCountPoint[] {
  const dated: { date: Date; title: string }[] = [];

  for (const work of workData) {
    const date = reviewDate(work);
    if (!isDefined(date)) continue;
    dated.push({ date, title: work.title });
  }

  dated.sort((a, b) => a.date.getTime() - b.date.getTime());

  return dated.map((entry, index) => ({
    date: entry.date,
    title: entry.title,
    total: index + 1,
  }));
}

// Records need some history to mean anything: a "highest rated" among one
// work is just that work, and a spread needs at least two scorers.
const MIN_WORKS_FOR_RECORDS = 2;
const MIN_SCORES_FOR_DIVISIVE_RECORD = 2;

/** All-time club records: best, worst, and widest-spread work. */
export function computeClubRecords(workData: WorkStatsData[]): ClubRecords {
  if (workData.length < MIN_WORKS_FOR_RECORDS) {
    return {};
  }

  const byAverage = [...workData].sort((a, b) => b.average - a.average);
  const [best] = byAverage;
  const worst = byAverage[byAverage.length - 1];

  let mostDivisive: ClubRecordEntry | undefined;
  let widestSpread = -1;
  for (const work of workData) {
    const scores = Object.values(work.userScores).filter(
      (score): score is number => isDefined(score) && !isNaN(score),
    );
    if (scores.length < MIN_SCORES_FOR_DIVISIVE_RECORD) continue;

    const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    const variance = scores.reduce((sum, s) => sum + (s - mean) ** 2, 0) / scores.length;
    const stdDev = Math.sqrt(variance);

    if (stdDev > widestSpread) {
      widestSpread = stdDev;
      mostDivisive = {
        title: work.title,
        imageUrl: work.imageUrl,
        value: Math.round(stdDev * 100) / 100,
      };
    }
  }

  return {
    highest: {
      title: best.title,
      imageUrl: best.imageUrl,
      value: Math.round(best.average * 100) / 100,
    },
    lowest: {
      title: worst.title,
      imageUrl: worst.imageUrl,
      value: Math.round(worst.average * 100) / 100,
    },
    mostDivisive,
  };
}

function toRecordEntry(work: WorkStatsData): ClubRecordEntry {
  return {
    title: work.title,
    imageUrl: work.imageUrl,
    value: Math.round(work.average * 100) / 100,
  };
}

/**
 * Ranks members by how well the club scored the works they added, with each
 * member's best and worst pick. Works with no recorded adder, or added by
 * someone who has since left, are skipped.
 */
export function computePickerLeaderboard(
  workData: WorkStatsData[],
  members: Member[],
): PickerLeaderboardEntry[] {
  return members
    .map((member) => {
      const picks = workData
        .filter((work) => work.addedBy === member.id)
        .sort((a, b) => b.average - a.average);
      if (!hasElements(picks)) return undefined;

      const total = picks.reduce((sum, work) => sum + work.average, 0);
      return {
        member,
        averageScore: Math.round((total / picks.length) * 100) / 100,
        pickCount: picks.length,
        best: toRecordEntry(picks[0]),
        worst: toRecordEntry(picks[picks.length - 1]),
      };
    })
    .filter(isDefined)
    .sort((a, b) => b.averageScore - a.averageScore);
}
