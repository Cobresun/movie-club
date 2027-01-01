import { isDefined } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club";
import { computeMonthlyActivity, computeTasteSimilarity } from "../statistics/statsComputers";
import { type MonthlyActivityPoint, type WorkStatsData } from "../statistics/types";

/**
 * The calendar year a work belongs to in Wrapped: the UTC year it was added to
 * the club's reviews, the same grouping `computeHighestRatedByYear` uses.
 */
export function reviewYear(work: WorkStatsData): number | undefined {
  const date = new Date(work.createdDate);
  return isNaN(date.getTime()) ? undefined : date.getUTCFullYear();
}

/**
 * Whether `year`'s Wrapped is out: it comes out on January 1 (UTC) of the next
 * year, once every review that belongs in it is in.
 */
export function isYearReleased(year: number, now = new Date()): boolean {
  return year < now.getUTCFullYear();
}

/** How many days into January a newly released Wrapped is promoted for. */
const WRAPPED_SEASON_DAYS = 14;

/**
 * Whether `now` is in Wrapped season: the first two weeks of January (UTC),
 * right after last year's Wrapped comes out.
 */
export function isWrappedSeason(now = new Date()): boolean {
  return now.getUTCMonth() === 0 && now.getUTCDate() <= WRAPPED_SEASON_DAYS;
}

/** Every year the club reviewed something in whose Wrapped is out, newest first. */
export function wrappedYears(workData: WorkStatsData[], now = new Date()): number[] {
  const years = new Set(workData.map(reviewYear).filter(isDefined));
  return [...years].filter((year) => isYearReleased(year, now)).sort((a, b) => b - a);
}

/**
 * The Wrapped to announce: last year's, during Wrapped season, if the club
 * scored something then. A club whose newest Wrapped is older has nothing new.
 */
export function newWrappedYear(workData: WorkStatsData[], now = new Date()): number | undefined {
  if (!isWrappedSeason(now)) return undefined;
  const lastYear = now.getUTCFullYear() - 1;
  return wrappedYears(workData, now).includes(lastYear) ? lastYear : undefined;
}

export function worksInYear<T extends WorkStatsData>(workData: T[], year: number): T[] {
  return workData.filter((work) => reviewYear(work) === year);
}

function scoredValues(work: WorkStatsData): [string, number][] {
  return Object.entries(work.userScores).filter(
    (entry): entry is [string, number] => isDefined(entry[1]) && !isNaN(entry[1]),
  );
}

/** Members who scored at least one of these works. */
export function activeMembers(workData: WorkStatsData[], members: Member[]): Member[] {
  return members.filter((member) => workData.some((work) => isDefined(work.userScores[member.id])));
}

const MAX_PICKS = 3;

/**
 * The year's best- and worst-rated works. A short year splits its works between
 * the two lists rather than showing the same film as both a top and bottom pick.
 */
export function computePicks(workData: WorkStatsData[]): {
  top: WorkStatsData[];
  bottom: WorkStatsData[];
} {
  const size = Math.min(MAX_PICKS, Math.floor(workData.length / 2));
  const byAverage = [...workData].sort((a, b) =>
    b.average !== a.average ? b.average - a.average : a.title.localeCompare(b.title),
  );
  return {
    top: byAverage.slice(0, size),
    bottom: byAverage.slice(byAverage.length - size).reverse(),
  };
}

export interface HotTake {
  member: { id: string; name: string; image?: string };
  title: string;
  imageUrl: string | undefined;
  memberScore: number;
  /** Mean of everyone else's score on the same work. */
  othersAverage: number;
  /** `memberScore - othersAverage`: positive when they liked it more than the club did. */
  gap: number;
}

/**
 * Each member's single score furthest from the rest of the club, biggest gap
 * first. The comparison is against the *other* scorers so a member's own score
 * does not pull the club average towards it. A member who never differed from
 * anyone has no hot take.
 */
export function computeHotTakes(workData: WorkStatsData[], members: Member[]): HotTake[] {
  const takes: HotTake[] = [];

  for (const member of members) {
    let best: HotTake | undefined;
    for (const work of workData) {
      const scores = scoredValues(work);
      const own = scores.find(([id]) => id === member.id)?.[1];
      const others = scores.filter(([id]) => id !== member.id).map(([, score]) => score);
      if (!isDefined(own) || others.length === 0) continue;

      const othersAverage = others.reduce((sum, score) => sum + score, 0) / others.length;
      const gap = own - othersAverage;
      if (Math.abs(gap) > Math.abs(best?.gap ?? 0)) {
        best = {
          member: { id: member.id, name: member.name, image: member.image },
          title: work.title,
          imageUrl: work.imageUrl,
          memberScore: own,
          othersAverage,
          gap,
        };
      }
    }
    if (isDefined(best)) takes.push(best);
  }

  return takes.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}

export interface ClosestMatch {
  member: { id: string; name: string; image?: string };
  match: { id: string; name: string; image?: string };
  similarityPercent: number;
  /** Both members are each other's closest match, so the pair is listed once. */
  mutual: boolean;
}

/**
 * Each member's most like-minded clubmate, closest pairs first. A pair who
 * picked each other collapses into a single mutual entry rather than appearing
 * once from each side.
 */
export function computeClosestMatches(
  workData: WorkStatsData[],
  members: Member[],
): ClosestMatch[] {
  const closest = new Map(
    members
      .map((member) => computeTasteSimilarity(workData, members, member.id).mostSimilar)
      .filter(isDefined)
      .map((pair) => [pair.memberA.id, pair] as const),
  );

  return [...closest.values()]
    .flatMap((pair) => {
      const mutual = closest.get(pair.memberB.id)?.memberB.id === pair.memberA.id;
      // Keep one side of a mutual pair.
      if (mutual && pair.memberA.id > pair.memberB.id) return [];
      return [
        {
          member: pair.memberA,
          match: pair.memberB,
          similarityPercent: pair.similarityPercent,
          mutual,
        },
      ];
    })
    .sort((a, b) => b.similarityPercent - a.similarityPercent);
}

export interface BusiestMonth {
  /** First day of the month (UTC). */
  month: Date;
  count: number;
  /** One entry per day of the month, holding the works reviewed on it. */
  days: WorkStatsData[][];
}

/** The month (UTC) with the most works; the earliest one when months tie. */
export function computeBusiestMonth(workData: WorkStatsData[]): BusiestMonth | undefined {
  const busiest = computeMonthlyActivity(workData).reduce<MonthlyActivityPoint | undefined>(
    (best, point) => (!isDefined(best) || point.count > best.count ? point : best),
    undefined,
  );
  if (!isDefined(busiest)) return undefined;
  const { month, count } = busiest;
  const year = month.getUTCFullYear();
  const dayCount = new Date(Date.UTC(year, month.getUTCMonth() + 1, 0)).getUTCDate();
  const days: WorkStatsData[][] = Array.from({ length: dayCount }, () => []);
  for (const work of workData) {
    const date = new Date(work.createdDate);
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month.getUTCMonth()) {
      days[date.getUTCDate() - 1].push(work);
    }
  }
  return { month, count, days };
}

export interface ScoreSpread {
  average: number;
  /** How many scores were given. */
  count: number;
  /** Scores rounded to each whole number, 0 to 10. */
  buckets: number[];
  /** The whole number given most often; the higher one when two tie. */
  mostOften: number;
}

/** How every score given to these works is spread over the scale. */
export function computeScoreSpread(workData: WorkStatsData[]): ScoreSpread | undefined {
  const scores = workData.flatMap((work) => scoredValues(work).map(([, score]) => score));
  if (scores.length === 0) return undefined;
  const buckets = Array.from({ length: 11 }, () => 0);
  for (const score of scores) buckets[Math.round(score)] += 1;
  return {
    average: scores.reduce((sum, score) => sum + score, 0) / scores.length,
    count: scores.length,
    buckets,
    mostOften: buckets.lastIndexOf(Math.max(...buckets)),
  };
}

/** Works per decade, newest first, leaving out decades with none. */
export function computeDecades(years: number[]): { decade: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const year of years) {
    const decade = Math.floor(year / 10) * 10;
    counts.set(decade, (counts.get(decade) ?? 0) + 1);
  }
  return [...counts]
    .map(([decade, count]) => ({ decade, count }))
    .sort((a, b) => b.decade - a.decade);
}

export interface StripPiece {
  /** Which amount this is a piece of. */
  index: number;
  /** Its share of the row, 0 to 100. */
  percent: number;
}

/**
 * Lays amounts end to end over rows of equal length. An amount that runs past
 * the end of a row carries on at the start of the next.
 */
export function layoutStrip(amounts: number[], rowCount: number): StripPiece[][] {
  const rowLength = amounts.reduce((sum, amount) => sum + amount, 0) / rowCount;
  const rows: StripPiece[][] = Array.from({ length: rowCount }, () => []);
  let start = 0;
  amounts.forEach((amount, index) => {
    const end = start + amount;
    rows.forEach((row, rowIndex) => {
      const from = Math.max(start, rowIndex * rowLength);
      const to = Math.min(end, (rowIndex + 1) * rowLength);
      const percent = ((to - from) / rowLength) * 100;
      // Slivers this thin are rounding at a row's end.
      if (percent > 0.01) row.push({ index, percent });
    });
    start = end;
  });
  return rows;
}
