import { computed, type MaybeRefOrGetter, ref, toValue, watch } from "vue";
import { z } from "zod";

import {
  type GuessClue,
  guessClues,
  hintRank,
  nextDate,
  previousDate,
  shareText,
  temperature,
  type Temperature,
} from "./game";
import { hasElements, isDefined, isTrue } from "@/../lib/checks/checks";
import {
  type DailyGameFinish,
  type DailyGamePuzzle,
  type DailyGameWork,
} from "@/../lib/types/dailyGame";
import { type ClubType } from "@/../lib/types/generated/db";

const entrySchema = z.object({ id: z.string(), hint: z.boolean() });
const daySchema = z.object({
  entries: z.array(entrySchema),
  solved: z.boolean(),
  gaveUp: z.boolean(),
  /** Played after its day was over, so it counts for nothing in a streak. */
  fromArchive: z.boolean().default(false),
});
const storedSchema = z.object({ days: z.record(z.string(), daySchema) });

type DayRecord = z.infer<typeof daySchema>;
type Stored = z.infer<typeof storedSchema>;

const storageKey = (clubType: ClubType) => `movieclub:daily-game:${clubType}`;

const readStored = (key: string): Stored => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { days: {} };
    const result = storedSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : { days: {} };
  } catch {
    return { days: {} };
  }
};

export type DayProgress = "solved" | "gaveUp" | "started";

/** How far the player got with each day's puzzle on this device, by date. */
export function dailyGameProgress(clubType: ClubType): Map<string, DayProgress> {
  const progress = new Map<string, DayProgress>();
  for (const [date, day] of Object.entries(readStored(storageKey(clubType)).days)) {
    if (day.solved) progress.set(date, "solved");
    else if (day.gaveUp) progress.set(date, "gaveUp");
    else if (hasElements(day.entries)) progress.set(date, "started");
  }
  return progress;
}

export interface RankedGuess {
  work: DailyGameWork;
  temperature: Temperature;
  /** 1 for the answer, falling to 0 for the least alike work in the pool. */
  closeness: number;
  hint: boolean;
  clues: GuessClue[];
}

export function rankGuess(
  work: DailyGameWork,
  poolSize: number,
  hint: boolean,
  answerYear: number | undefined,
): RankedGuess {
  return {
    work,
    temperature: temperature(work.rank, poolSize),
    closeness: poolSize < 2 ? 1 : 1 - (work.rank - 1) / (poolSize - 1),
    hint,
    clues: guessClues(work, answerYear),
  };
}

export type GuessOutcome = "added" | "duplicate";

/**
 * `today` is the player's own date; a puzzle from before it is played from the
 * archive. `history` is what a signed-in player finished on other devices.
 */
export function useDailyGame(
  puzzle: DailyGamePuzzle,
  name: string,
  today: string,
  history: MaybeRefOrGetter<readonly DailyGameFinish[] | undefined>,
) {
  const poolSize = puzzle.works.length;
  const worksById = new Map(puzzle.works.map((work) => [work.id, work]));
  const answer = puzzle.works.find((work) => work.rank === 1);
  const key = storageKey(puzzle.clubType);
  const fromArchive = puzzle.date < today;

  const stored = ref<Stored>(readStored(key));

  watch(
    stored,
    (next) => {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // localStorage unavailable (private mode, quota) — progress lasts the visit.
      }
    },
    { deep: true },
  );

  const record = computed<DayRecord>(
    () =>
      stored.value.days[puzzle.date] ?? {
        entries: [],
        solved: false,
        gaveUp: false,
        fromArchive: false,
      },
  );

  const update = (next: DayRecord) => {
    stored.value = {
      days: {
        ...stored.value.days,
        [puzzle.date]: { ...next, fromArchive: next.fromArchive || fromArchive },
      },
    };
  };

  const toGuess = (id: string, hint: boolean): RankedGuess | undefined => {
    const work = worksById.get(id);
    return isDefined(work) ? rankGuess(work, poolSize, hint, answer?.year) : undefined;
  };

  const guesses = computed(() =>
    record.value.entries.map((entry) => toGuess(entry.id, entry.hint)).filter(isDefined),
  );
  const guessesByRank = computed(() =>
    [...guesses.value].sort((a, b) => a.work.rank - b.work.rank),
  );
  const latestGuess = computed(() => guesses.value.at(-1));
  const ownGuesses = computed(() => guesses.value.filter((guess) => !guess.hint));
  const guessCount = computed(() => ownGuesses.value.length);
  const hintCount = computed(() => guesses.value.length - guessCount.value);

  const solved = computed(() => record.value.solved);
  const gaveUp = computed(() => record.value.gaveUp && !solved.value);
  const finished = computed(() => solved.value || gaveUp.value);

  const addEntry = (id: string, hint: boolean) => {
    update({
      ...record.value,
      entries: [...record.value.entries, { id, hint }],
      solved: record.value.solved || id === answer?.id,
    });
  };

  const guess = (id: string): GuessOutcome => {
    if (record.value.entries.some((entry) => entry.id === id)) return "duplicate";
    addEntry(id, false);
    return "added";
  };

  const nextHint = computed(() => {
    const rank = hintRank(new Set(guesses.value.map((g) => g.work.rank)), poolSize);
    return isDefined(rank) ? puzzle.works.find((work) => work.rank === rank) : undefined;
  });

  const takeHint = () => {
    if (isDefined(nextHint.value)) addEntry(nextHint.value.id, true);
  };

  const giveUp = () => {
    update({ ...record.value, gaveUp: true });
  };

  // Every finished day, from this device and the account. The server only
  // takes results on a puzzle's own day, so each of its solves counts for a
  // streak; a day solved here from the archive doesn't, even if it was given
  // up on the day elsewhere.
  const finishes = computed(() => {
    const byDate = new Map<string, { solved: boolean; solvedOnTheDay: boolean }>();
    for (const [date, day] of Object.entries(stored.value.days)) {
      if (day.solved || day.gaveUp) {
        byDate.set(date, { solved: day.solved, solvedOnTheDay: day.solved && !day.fromArchive });
      }
    }
    for (const finish of toValue(history) ?? []) {
      const local = byDate.get(finish.date);
      byDate.set(finish.date, {
        solved: finish.solved || isTrue(local?.solved),
        solvedOnTheDay: finish.solved || isTrue(local?.solvedOnTheDay),
      });
    }
    return byDate;
  });

  /** Whether the day's puzzle was solved or given up on, here or on another device. */
  const finishedOn = (date: string) => finishes.value.has(date);

  const stats = computed(() => {
    const days = [...finishes.value.values()];
    const played = days.length;
    const won = days.filter((day) => day.solved).length;
    // Own guesses per solve, hints left out, as "Solved in N guesses" counts
    // them. Only this device's solves carry their guesses.
    const localSolves = Object.values(stored.value.days).filter((day) => day.solved);
    const averageGuesses = hasElements(localSolves)
      ? localSolves.reduce(
          (total, day) => total + day.entries.filter((entry) => !entry.hint).length,
          0,
        ) / localSolves.length
      : undefined;
    // The streak runs back from the player's today, whichever day's puzzle is
    // open, and only through days solved on the day. Today's unfinished puzzle
    // doesn't break a streak that ran through yesterday.
    const solvedOnTheDay = (date: string) => isTrue(finishes.value.get(date)?.solvedOnTheDay);
    const runEndingOn = (last: string) => {
      let length = 0;
      for (let date = last; solvedOnTheDay(date); date = previousDate(date)) length++;
      return length;
    };
    const finishedToday = finishedOn(today);
    const streak = runEndingOn(finishedToday ? today : previousDate(today));
    // Every run ends on a day solved on the day whose next day wasn't, so the
    // longest is the longest run counted back from one of those.
    const best = [...finishes.value.keys()]
      .filter((date) => solvedOnTheDay(date) && !solvedOnTheDay(nextDate(date)))
      .reduce((longest, date) => Math.max(longest, runEndingOn(date)), 0);
    return { played, won, streak, best, averageGuesses, finishedToday };
  });

  const share = (url: string) =>
    shareText({
      name,
      puzzle: puzzle.puzzle,
      trail: guesses.value.map((g) => ({ rank: g.work.rank, hint: g.hint })),
      poolSize,
      solved: solved.value,
      streak: fromArchive ? 0 : stats.value.streak,
      url,
    });

  return {
    puzzle: puzzle.puzzle,
    fromArchive,
    answer,
    pool: puzzle.works,
    poolSize,
    guesses,
    guessesByRank,
    latestGuess,
    guessCount,
    hintCount,
    solved,
    gaveUp,
    finished,
    canHint: computed(() => isDefined(nextHint.value)),
    guess,
    takeHint,
    giveUp,
    stats,
    finishedOn,
    share,
  };
}
