import { z } from "zod";

import { hasElements, isDefined, isTrue } from "./checks/checks.js";
import { type DailyGameFinish, type DailyGameWork } from "./types/dailyGame";

export interface PoolWork<T> {
  id: string;
  title: string;
  imageUrl?: string;
  data: T;
}

/**
 * A clue as the ranking weighs it. Positive points are something the guess
 * shares with the answer, negative ones a way it differs, which only orders
 * guesses that share as much. The player sees the clue but not its points.
 */
export interface ScoredClue {
  text: string;
  points: number;
  /** The clue about when the work came out (`DailyGameClue.era`). */
  era?: boolean;
}

/**
 * What one club type's daily game needs to know about its media: how a guess
 * compares with the answer, and which works make a fair answer. `T` is that
 * media's own metadata shape.
 */
export interface DailyGameRules<T> {
  /**
   * What `guess` shares with `answer` and where it differs, each clue worth
   * whole points, never 0. A guess ranks by its clues and nothing else, so a
   * guess's chips always account for its rank. `pool` is every work in play,
   * for clues whose worth depends on how rare they are.
   */
  makeClues: (pool: readonly T[]) => (guess: T, answer: T) => ScoredClue[];
  /** Also breaks ties: of two guesses with the same score, the one released nearer the answer ranks higher. */
  year: (data: T) => number | undefined;
  /** Whether a work has enough metadata that the trail to it never runs cold. */
  canBeAnswer: (data: T) => boolean;
}

/** How many works in `pool` have each tag. */
export function tagCounts<T>(
  pool: readonly T[],
  extract: (data: T) => readonly string[],
): (tag: string) => number {
  const counts = new Map<string, number>();
  for (const data of pool) {
    for (const tag of new Set(extract(data))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return (tag) => counts.get(tag) ?? 0;
}

/**
 * How many whole points a shared tag is worth, from how rare it is in `pool`:
 * `ln(pool size / works with the tag)`, rounded and held within `min`–`max`.
 * With `dropMajority`, a tag more than half the pool has (English) is worth
 * nothing, so it is no clue at all. A field whose misses are shown as clues
 * keeps its majority tags, or a hit would show nothing where a miss shows.
 */
export function rarityPoints<T>(
  pool: readonly T[],
  extract: (data: T) => readonly string[],
  { min, max, dropMajority }: { min: number; max: number; dropMajority: boolean },
): (tag: string) => number {
  const count = tagCounts(pool, extract);
  return (tag) => {
    const share = count(tag) / pool.length;
    if (share === 0 || (dropMajority && share > 0.5)) return 0;
    return Math.min(max, Math.max(min, Math.round(Math.log(1 / share))));
  };
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** `ko` → `Korean`; undefined for a code with no name, such as TMDB's `xx`. */
export function languageName(code: string): string | undefined {
  try {
    return languageNames.of(code);
  } catch {
    return undefined;
  }
}

/**
 * `["1990"]` for a work from 1995. The decade is the era clue because the
 * player can check it at a glance: 1999 and 2001 are close, but share no clue.
 */
export const decadeTags = (year: number | undefined): string[] =>
  isDefined(year) ? [String(Math.floor(year / 10) * 10)] : [];

/** The tags `guess` has that `answer` has too, each once. */
export const sharedTags = (guess: readonly string[], answer: readonly string[]) =>
  [...new Set(guess)].filter((tag) => answer.includes(tag));

/** One clue per tag the guess shares with the answer, leaving out tags worth nothing. */
export function sharedClues(
  guess: readonly string[],
  answer: readonly string[],
  points: (tag: string) => number,
  text: (tag: string) => string,
): ScoredClue[] {
  return sharedTags(guess, answer)
    .map((tag) => ({ text: text(tag), points: points(tag) }))
    .filter((clue) => clue.points > 0);
}

/** One chip for a whole field, so a row of shared stars or missing genres reads as one clue. */
export function groupedClue(
  names: readonly string[],
  points: (count: number) => number,
  text: (names: readonly string[]) => string,
): ScoredClue[] {
  return hasElements(names) ? [{ text: text(names), points: points(names.length) }] : [];
}

const sumPoints = (clues: readonly ScoredClue[], include: (points: number) => boolean) =>
  clues.reduce((total, clue) => (include(clue.points) ? total + clue.points : total), 0);

/**
 * Every work in the pool, ranked by the points of what it shares with the
 * answer, so a guess that shares anything ranks above one that shares
 * nothing. Among guesses that share as much, the one that differs least ranks
 * higher, then the one released nearer the answer, then by title. The answer
 * is rank 1.
 */
export function rankPool<T>(
  answerId: string,
  pool: readonly PoolWork<T>[],
  rules: DailyGameRules<T>,
): DailyGameWork[] {
  const answer = pool.find((work) => work.id === answerId);
  if (answer === undefined) return [];
  const answerYear = rules.year(answer.data);
  const yearGap = (data: T) => {
    const year = rules.year(data);
    return year === undefined || answerYear === undefined
      ? Number.MAX_SAFE_INTEGER
      : Math.abs(year - answerYear);
  };
  const cluesFor = rules.makeClues(pool.map((work) => work.data));
  const others = pool
    .filter((work) => work.id !== answerId)
    .map((work) => {
      const clues = cluesFor(work.data, answer.data).sort((a, b) => b.points - a.points);
      return {
        work,
        clues,
        shared: sumPoints(clues, (points) => points > 0),
        differs: sumPoints(clues, (points) => points < 0),
        yearGap: yearGap(work.data),
      };
    })
    .sort((a, b) => {
      if (a.shared !== b.shared) return b.shared - a.shared;
      if (a.differs !== b.differs) return b.differs - a.differs;
      if (a.yearGap !== b.yearGap) return a.yearGap - b.yearGap;
      return a.work.title.localeCompare(b.work.title);
    });
  const answerClues: ScoredClue[] = [];
  return [{ work: answer, clues: answerClues }, ...others].map(({ work, clues }, index) => ({
    id: work.id,
    title: work.title,
    year: rules.year(work.data),
    imageUrl: work.imageUrl,
    rank: index + 1,
    clues: clues.map((clue) => ({
      text: clue.text,
      shared: clue.points > 0,
      ...(isTrue(clue.era) ? { era: true } : {}),
    })),
  }));
}

/**
 * The next answer: a random work that has never been one, or the work whose
 * last turn was longest ago once every work has had one. `pastAnswers` is
 * oldest first.
 */
export function pickAnswer(
  candidates: readonly string[],
  pastAnswers: readonly string[],
  random: () => number = Math.random,
): string | undefined {
  const used = new Set(pastAnswers);
  const fresh = candidates.filter((id) => !used.has(id));
  if (hasElements(fresh)) return fresh[Math.floor(random() * fresh.length)];
  const lastTurn = new Map(pastAnswers.map((id, index) => [id, index]));
  return [...candidates].sort((a, b) => (lastTurn.get(a) ?? 0) - (lastTurn.get(b) ?? 0))[0];
}

/** A real calendar date, `YYYY-MM-DD` — `2026-02-31` is refused. */
export const puzzleDateSchema = z.iso.date();

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Players ask for their own local date, and time zones run from UTC−12 to
 * UTC+14, so a date within a day of the server's UTC date is somebody's today.
 * Anything further out would let a player read ahead.
 */
export function isSomebodysToday(date: string, now: Date): boolean {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.abs(Date.parse(`${date}T00:00:00Z`) - today) <= DAY_MS;
}

const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The furthest-ahead date that is still somebody's today: tomorrow in UTC. */
export function latestPuzzleDate(now: Date): string {
  return isoDate(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + DAY_MS);
}

/**
 * Today and tomorrow in UTC, the days a scheduled run records an answer for.
 * Tomorrow is already today east of UTC.
 */
export function upcomingPuzzleDates(now: Date): string[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return [isoDate(today), isoDate(today + DAY_MS)];
}

/**
 * The puzzle's number: calendar days since the game's first puzzle, which is
 * #1. A day nobody played still counts.
 */
export function puzzleNumber(firstDate: string, date: string): number {
  return Math.round((Date.parse(date) - Date.parse(firstDate)) / DAY_MS) + 1;
}

/**
 * Generous enough for any pool a game draws on, small enough that a request
 * cannot make the server read an unbounded body.
 */
const MAX_RESULT_ENTRIES = 5000;

/**
 * `POST /api/daily-game/:clubType/:date/result` — a player finished the day's
 * puzzle. `guesses` are the external ids the player guessed themselves, in
 * order; whether they solved it is worked out from those against the answer.
 */
export const dailyGameResultBodySchema = z.object({
  /** A random id the player's browser keeps, so a day counts once per browser. */
  playerId: z.uuid(),
  guesses: z.array(z.string().min(1)).max(MAX_RESULT_ENTRIES),
  hints: z.number().int().min(0).max(MAX_RESULT_ENTRIES),
});
export type DailyGameResultBody = z.infer<typeof dailyGameResultBodySchema>;

/**
 * `POST /api/daily-game/:clubType/:date/cta-click` — a signed-out player who
 * finished the day's puzzle followed its call to start a club.
 */
export const dailyGameCtaClickBodySchema = dailyGameResultBodySchema.pick({ playerId: true });
export type DailyGameCtaClickBody = z.infer<typeof dailyGameCtaClickBodySchema>;

/**
 * Whether `a` is a better game than `b`: a solve beats a give-up, then fewer
 * entries win, guesses and hints together so a hint never comes cheaper than
 * a guess, then fewer hints.
 */
function scoresHigher(a: DailyGameFinish, b: DailyGameFinish): boolean {
  if (a.solved !== b.solved) return a.solved;
  const entries = (finish: DailyGameFinish) => finish.guesses + finish.hints;
  if (entries(a) !== entries(b)) return entries(a) < entries(b);
  return a.hints < b.hints;
}

/**
 * One day played twice, on two devices or once more from the archive: the
 * better game stands, and the day counts for a streak if either was solved on
 * the day.
 */
export function mergeFinishes(a: DailyGameFinish, b: DailyGameFinish): DailyGameFinish {
  const best = scoresHigher(b, a) ? b : a;
  return { ...best, solvedOnTheDay: a.solvedOnTheDay || b.solvedOnTheDay };
}

/** Whether `next` changes what the account holds for its day, `current`. */
export function improvesOn(next: DailyGameFinish, current: DailyGameFinish | undefined): boolean {
  if (!isDefined(current)) return true;
  return scoresHigher(next, current) || (next.solvedOnTheDay && !current.solvedOnTheDay);
}

/**
 * How many days one `PUT /api/daily-game/:clubType/history` takes; the client
 * sends a longer history in batches.
 */
export const MAX_HISTORY_DAYS = 100;

/**
 * `PUT /api/daily-game/:clubType/history` — days the signed-in player
 * finished on this device. As with a result, whether a day was solved is
 * worked out from its guesses against that day's answer.
 */
export const dailyGameHistoryBodySchema = z.object({
  finishes: z
    .array(
      z.object({
        date: puzzleDateSchema,
        guesses: dailyGameResultBodySchema.shape.guesses,
        hints: dailyGameResultBodySchema.shape.hints,
        /** Played on the puzzle's own day, rather than from the archive. */
        onTheDay: z.boolean(),
      }),
    )
    .max(MAX_HISTORY_DAYS),
});
export type DailyGameHistoryBody = z.infer<typeof dailyGameHistoryBodySchema>;
