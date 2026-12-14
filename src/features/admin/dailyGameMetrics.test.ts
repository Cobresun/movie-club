import { type DailyGamePuzzleStats } from "../../../lib/types/metrics";
import {
  formatGuesses,
  guessQuartiles,
  hardestFirst,
  rateDifficulty,
  solveBands,
} from "./dailyGameMetrics";

const puzzle = (
  puzzleNumber: number,
  players: number,
  solved: number,
  medianGuesses?: number,
): DailyGamePuzzleStats => ({
  date: `2026-12-${String(puzzleNumber).padStart(2, "0")}`,
  puzzle: puzzleNumber,
  answer: null,
  players,
  solved,
  medianGuesses,
  hinted: 0,
});

describe("rateDifficulty", () => {
  it("leaves a puzzle too few people finished unrated", () => {
    expect(rateDifficulty(2, 0, undefined)).toBeUndefined();
  });

  it("calls a puzzle hard when players give up or take a long trail", () => {
    expect(rateDifficulty(10, 5, 4)).toBe("hard");
    expect(rateDifficulty(10, 10, 12)).toBe("hard");
    expect(rateDifficulty(4, 0, undefined)).toBe("hard");
  });

  it("calls a puzzle easy only when nearly everyone solves it quickly", () => {
    expect(rateDifficulty(10, 9, 5)).toBe("easy");
    expect(rateDifficulty(10, 9, 6)).toBe("fair");
    expect(rateDifficulty(10, 8, 3)).toBe("fair");
  });
});

describe("hardestFirst", () => {
  it("orders by solve rate, then the longer trail, with unrated puzzles last", () => {
    const sorted = [
      puzzle(1, 2, 0),
      puzzle(2, 10, 10, 4),
      puzzle(3, 10, 5, 6),
      puzzle(4, 10, 10, 9),
      puzzle(5, 4, 0),
    ].toSorted(hardestFirst);

    expect(sorted.map((entry) => entry.puzzle)).toStrictEqual([5, 3, 4, 2, 1]);
  });
});

describe("guessQuartiles", () => {
  it("reads solves and give-ups apart", () => {
    const counts = [
      { guesses: 2, solved: 1, gaveUp: 0 },
      { guesses: 5, solved: 2, gaveUp: 1 },
      { guesses: 9, solved: 1, gaveUp: 3 },
    ];
    expect(guessQuartiles(counts, "solved").median).toBe(5);
    expect(guessQuartiles(counts, "gaveUp").median).toBe(9);
  });
});

describe("solveBands", () => {
  it("counts solves in every band, empty ones included", () => {
    const bands = solveBands([
      { guesses: 3, solved: 2, gaveUp: 5 },
      { guesses: 4, solved: 1, gaveUp: 0 },
      { guesses: 40, solved: 1, gaveUp: 0 },
    ]);
    expect(bands).toStrictEqual([
      { label: "1–3", games: 2 },
      { label: "4–6", games: 1 },
      { label: "7–10", games: 0 },
      { label: "11–15", games: 0 },
      { label: "16–25", games: 0 },
      { label: "26+", games: 1 },
    ]);
  });
});

describe("formatGuesses", () => {
  it("drops the decimal from whole numbers", () => {
    expect(formatGuesses(7)).toBe("7");
    expect(formatGuesses(7.25)).toBe("7.3");
    expect(formatGuesses(undefined)).toBe("—");
  });
});
