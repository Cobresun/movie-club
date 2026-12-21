import { hasValue, isDefined, hasElements } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club.js";
import { type CastMember } from "../../../lib/types/tmdb.js";
import {
  type BookData,
  type CategoryStats,
  type ClubConsensusEntry,
  type MemberLeaderboardEntry,
  type MemberPairSimilarity,
  type MemberPick,
  type MonthlyCount,
  type MovieAgreement,
  type MovieData,
  type PickerLeaderboardEntry,
  type RankedWork,
  type ScoreOutlier,
  type ScoreOutlierEntry,
  type ScoreTrendPoint,
  type TmdbDeviationEntry,
  type WorkRankings,
  type WorkStatsData,
} from "./types";

/**
 * How often each category (genre, subject) turns up across the works, with the
 * average score it gets: the member's own when `memberId` is set, the club's
 * otherwise. Works without that score are skipped. Most frequent first.
 */
export function computeCategoryStats(
  works: WorkStatsData[],
  categoriesOf: (work: WorkStatsData) => readonly string[],
  memberId?: string,
): CategoryStats[] {
  const totals = new Map<string, { count: number; totalScore: number }>();

  for (const work of works) {
    const score = isDefined(memberId) ? work.userScores[memberId] : work.average;
    if (!isDefined(score)) continue;
    for (const category of categoriesOf(work)) {
      const total = totals.get(category) ?? { count: 0, totalScore: 0 };
      totals.set(category, { count: total.count + 1, totalScore: total.totalScore + score });
    }
  }

  return [...totals]
    .map(([category, { count, totalScore }]) => ({
      category,
      count,
      averageScore: totalScore / count,
    }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : b.averageScore - a.averageScore));
}

// One work says more about itself than about its genre.
const MIN_WORKS_TO_RANK_CATEGORY = 2;

/** The categories with enough works behind them to compare, best-scored first. */
export function rankCategoriesByScore(stats: CategoryStats[]): CategoryStats[] {
  return stats
    .filter(({ count }) => count >= MIN_WORKS_TO_RANK_CATEGORY)
    .sort((a, b) =>
      b.averageScore !== a.averageScore ? b.averageScore - a.averageScore : b.count - a.count,
    );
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

  return entries.filter((e) => e.reviewCount > 0).sort((a, b) => b.averageScore - a.averageScore);
}

const MIN_SHARED_REVIEWS = 3;
const MAX_RAW_SCORE_DIFF = 10;

/**
 * Puts `memberId` in the `memberA` slot, swapping the paired scores along with
 * the members so a caller rendering "A vs B" stays aligned.
 */
function orientPairToMember(pair: MemberPairSimilarity, memberId: string): MemberPairSimilarity {
  if (pair.memberA.id === memberId) return pair;

  const swapScores = (agreement: MovieAgreement): MovieAgreement => ({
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

      const sharedMovies: {
        id: string;
        title: string;
        imageUrl: string | undefined;
        scoreA: number;
        scoreB: number;
      }[] = [];

      for (const movie of workData) {
        const scores = movie.userScores;
        const scoreA = scores[memberA.id];
        const scoreB = scores[memberB.id];
        if (isDefined(scoreA) && !isNaN(scoreA) && isDefined(scoreB) && !isNaN(scoreB)) {
          sharedMovies.push({
            id: movie.id,
            title: movie.title,
            imageUrl: movie.imageUrl,
            scoreA,
            scoreB,
          });
        }
      }

      if (sharedMovies.length < MIN_SHARED_REVIEWS) continue;

      const totalDiff = sharedMovies.reduce((sum, m) => sum + Math.abs(m.scoreA - m.scoreB), 0);
      const avgDifference = Math.round((totalDiff / sharedMovies.length) * 100) / 100;
      const similarityPercent = Math.max(
        0,
        Math.round((1 - avgDifference / MAX_RAW_SCORE_DIFF) * 10000) / 100,
      );

      const withDiffs = sharedMovies.map((m) => ({
        ...m,
        difference: Math.abs(m.scoreA - m.scoreB),
      }));
      const sorted = [...withDiffs].sort((a, b) => a.difference - b.difference);

      pairs.push({
        memberA,
        memberB,
        similarityPercent,
        avgDifference,
        sharedCount: sharedMovies.length,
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
  mostSimilar: MemberPairSimilarity | null;
  leastSimilar: MemberPairSimilarity | null;
} {
  const pairs = computeMemberPairSimilarities(workData, members);

  const scopedPairs = isDefined(memberId)
    ? pairs
        .filter((pair) => pair.memberA.id === memberId || pair.memberB.id === memberId)
        .map((pair) => orientPairToMember(pair, memberId))
    : pairs;

  if (scopedPairs.length === 0) {
    return { mostSimilar: null, leastSimilar: null };
  }

  const sortedPairs = [...scopedPairs].sort((a, b) => b.similarityPercent - a.similarityPercent);

  return {
    mostSimilar: sortedPairs[0],
    leastSimilar: sortedPairs[sortedPairs.length - 1],
  };
}

const MIN_SCORES_FOR_CONSENSUS = 2;

/** Population standard deviation of a work's scores; needs two to compare. */
function scoreSpread(work: WorkStatsData): number | undefined {
  const scores = Object.values(work.userScores).filter(isDefined);
  if (scores.length < MIN_SCORES_FOR_CONSENSUS) return undefined;
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return Math.sqrt(scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length);
}

export function computeClubConsensus(
  workData: WorkStatsData[],
  members: Member[],
): {
  mostAgreed: ClubConsensusEntry[];
  mostDivisive: ClubConsensusEntry[];
} {
  const memberMap = new Map(members.map((m) => [m.id, m.name]));

  const entries: ClubConsensusEntry[] = [];

  for (const movie of workData) {
    const scoreEntries: { name: string; score: number }[] = [];
    for (const [memberId, score] of Object.entries(movie.userScores)) {
      if (isDefined(score) && !isNaN(score)) {
        scoreEntries.push({
          name: memberMap.get(memberId) ?? memberId,
          score,
        });
      }
    }

    const spread = scoreSpread(movie);
    if (!isDefined(spread)) continue;

    entries.push({
      title: movie.title,
      imageUrl: movie.imageUrl,
      average: movie.average,
      stdDev: Math.round(spread * 100) / 100,
      scores: scoreEntries.sort((a, b) => b.score - a.score),
    });
  }

  const sorted = [...entries].sort((a, b) => a.stdDev - b.stdDev);

  return {
    mostAgreed: sorted.slice(0, 3),
    mostDivisive: sorted.slice(-3).sort((a, b) => b.stdDev - a.stdDev),
  };
}

const MAX_RANKED_WORKS = 5;

/**
 * The club's best- and worst-scored works, and the ones that split it most. A
 * club with few works divides them between best and worst, so no work is both.
 */
export function computeWorkRankings(workData: WorkStatsData[], members: Member[]): WorkRankings {
  const works = workData.map((work): RankedWork => ({
    id: work.id,
    title: work.title,
    imageUrl: work.imageUrl,
    average: work.average,
    spread: scoreSpread(work),
    scores: members
      .flatMap((member) => {
        const score = work.userScores[member.id];
        return isDefined(score) ? [{ memberId: member.id, name: member.name, score }] : [];
      })
      .sort((a, b) => b.score - a.score),
  }));
  const byAverage = [...works].sort((a, b) => b.average - a.average);
  const lowestCount = Math.min(MAX_RANKED_WORKS, Math.floor(works.length / 2));

  return {
    highest: byAverage.slice(0, Math.min(MAX_RANKED_WORKS, works.length - lowestCount)),
    lowest: byAverage.reverse().slice(0, lowestCount),
    divisive: works
      .filter(({ spread = 0 }) => spread > 0)
      .sort((a, b) => (b.spread ?? 0) - (a.spread ?? 0))
      .slice(0, MAX_RANKED_WORKS),
  };
}

const TMDB_PROFILE_BASE_URL = "https://image.tmdb.org/t/p/w185";

export interface PersonStats {
  name: string;
  workCount: number;
  averageScore: number;
  works: string[];
  profileImageUrl?: string;
}

/** A person credited on a work, with an already-resolved avatar URL (movies
 * carry a TMDB profile image; book authors have none). */
interface CreditedPerson {
  name: string;
  profileImageUrl: string | undefined;
}

function computeTopPeople<T extends WorkStatsData>(
  workData: T[],
  getPeople: (work: T) => readonly CreditedPerson[] | undefined,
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

function tmdbProfileImageUrl(profilePath: string | null): string | undefined {
  return isDefined(profilePath) ? `${TMDB_PROFILE_BASE_URL}${profilePath}` : undefined;
}

export function computeTopDirectors(movieData: MovieData[]): PersonStats[] {
  return computeTopPeople(movieData, (m) =>
    m.externalData.directors.map((d) => ({
      name: d.name,
      profileImageUrl: tmdbProfileImageUrl(d.profilePath),
    })),
  );
}

/**
 * Top-actors leaderboard. Cast lists are not part of the bulk reviews payload,
 * so the caller supplies them separately (from the `/reviews/cast` endpoint),
 * keyed by external id.
 */
export function computeTopActors(
  movieData: MovieData[],
  castByExternalId: Record<string, CastMember[]> | undefined,
): PersonStats[] {
  if (!isDefined(castByExternalId)) return [];
  return computeTopPeople(movieData, (m) =>
    (isDefined(m.externalId) ? castByExternalId[m.externalId] : undefined)?.map((a) => ({
      name: a.name,
      profileImageUrl: tmdbProfileImageUrl(a.profilePath),
    })),
  );
}

/** Most-read authors leaderboard. Authors are plain strings from Google Books,
 * so there is no avatar to show. */
export function computeTopAuthors(bookData: BookData[]): PersonStats[] {
  return computeTopPeople(bookData, (book) =>
    book.externalData?.authors.map((name) => ({
      name,
      profileImageUrl: undefined,
    })),
  );
}

export function computeTmdbDeviation(movieData: MovieData[]): {
  clubRatedHigher: TmdbDeviationEntry[];
  clubRatedLower: TmdbDeviationEntry[];
} {
  const entries: TmdbDeviationEntry[] = [];

  for (const movie of movieData) {
    const tmdbScore = movie.externalData?.vote_average;
    if (!isDefined(tmdbScore) || tmdbScore === 0) continue;

    const deviation = Math.round((movie.average - tmdbScore) * 100) / 100;

    entries.push({
      id: movie.id,
      title: movie.title,
      imageUrl: movie.imageUrl,
      clubScore: Math.round(movie.average * 100) / 100,
      tmdbScore: Math.round(tmdbScore * 100) / 100,
      deviation,
    });
  }

  const sorted = [...entries].sort((a, b) => b.deviation - a.deviation);

  return {
    clubRatedHigher: sorted.slice(0, 5).filter((e) => e.deviation > 0),
    clubRatedLower: sorted
      .slice(-5)
      .filter((e) => e.deviation < 0)
      .sort((a, b) => a.deviation - b.deviation),
  };
}

export function computeScoreTrend(
  workData: WorkStatsData[],
  members: Member[],
): Map<string, ScoreTrendPoint[]> {
  const result = new Map<string, ScoreTrendPoint[]>();

  for (const member of members) {
    const reviews: { date: Date; title: string; score: number }[] = [];

    for (const movie of workData) {
      const entry = movie.scores[member.id];
      if (!isDefined(entry) || !hasValue(entry.created_date)) continue;

      const date = new Date(entry.created_date);
      if (isNaN(date.getTime())) continue;

      reviews.push({ date, title: movie.title, score: entry.score });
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
        movieTitle: review.title,
        actualScore: review.score,
        rollingAverage: Math.round(avg * 100) / 100,
      });
    }

    result.set(member.id, points);
  }

  return result;
}

const MIN_SCORES_FOR_SCORE_OUTLIER = 2;

/**
 * Movies where exactly one member's score diverged from the club average by
 * at least the threshold, grouped per member. `isOutlier` picks which side
 * of the average counts (above for guilty pleasures, below for curmudgeons);
 * `sortMovies` orders each member's list.
 */
function computeScoreOutliers(
  workData: WorkStatsData[],
  members: Member[],
  isOutlier: (score: number, average: number) => boolean,
  sortMovies: (a: ScoreOutlier, b: ScoreOutlier) => number,
  maxMoviesPerMember: number,
): ScoreOutlierEntry[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const memberMovies = new Map<string, ScoreOutlier[]>();

  for (const movie of workData) {
    const validScores: { memberId: string; score: number }[] = [];
    for (const [memberId, score] of Object.entries(movie.userScores)) {
      if (isDefined(score) && !isNaN(score) && memberMap.has(memberId)) {
        validScores.push({ memberId, score });
      }
    }

    if (validScores.length < MIN_SCORES_FOR_SCORE_OUTLIER) continue;

    const outliers = validScores.filter((s) => isOutlier(s.score, movie.average));

    if (outliers.length !== 1) continue;

    const [outlier] = outliers;
    const entry: ScoreOutlier = {
      id: movie.id,
      title: movie.title,
      imageUrl: movie.imageUrl,
      memberScore: outlier.score,
      clubAverage: Math.round(movie.average * 100) / 100,
      difference: Math.round((outlier.score - movie.average) * 100) / 100,
    };

    const existing = memberMovies.get(outlier.memberId);
    if (isDefined(existing)) {
      existing.push(entry);
    } else {
      memberMovies.set(outlier.memberId, [entry]);
    }
  }

  const entries: ScoreOutlierEntry[] = [];
  for (const [memberId, movies] of memberMovies) {
    const member = memberMap.get(memberId);
    if (!isDefined(member)) continue;

    movies.sort(sortMovies);
    entries.push({
      member: { id: member.id, name: member.name, image: member.image },
      movies: movies.slice(0, maxMoviesPerMember),
    });
  }

  return entries.sort((a, b) => b.movies.length - a.movies.length);
}

const GUILTY_PLEASURE_THRESHOLD = 2;
const MAX_GUILTY_PLEASURES_PER_MEMBER = 3;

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
const MAX_CURMUDGEON_MOVIES_PER_MEMBER = 3;

export function computeClubCurmudgeons(
  workData: WorkStatsData[],
  members: Member[],
): ScoreOutlierEntry[] {
  return computeScoreOutliers(
    workData,
    members,
    (score, average) => average - score >= CURMUDGEON_THRESHOLD,
    (a, b) => a.difference - b.difference,
    MAX_CURMUDGEON_MOVIES_PER_MEMBER,
  );
}

const MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/** Works reviewed in each month of the year, January to December (UTC). */
export function computeMonthlyCounts(worksInYear: WorkStatsData[]): MonthlyCount[] {
  const months = worksInYear.map((work) => new Date(work.createdDate).getUTCMonth());
  return Array.from({ length: 12 }, (_unused, index) => ({
    month: MONTH_FORMAT.format(Date.UTC(2000, index)),
    count: months.filter((month) => month === index).length,
  }));
}

function toPick(work: WorkStatsData): MemberPick {
  return {
    title: work.title,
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
        best: toPick(picks[0]),
        worst: toPick(picks[picks.length - 1]),
      };
    })
    .filter(isDefined)
    .sort((a, b) => b.averageScore - a.averageScore);
}
