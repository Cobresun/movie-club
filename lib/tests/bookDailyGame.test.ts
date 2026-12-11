import { type BookGameData, bookDailyGameRules } from "../book/dailyGame";
import { rankPool } from "../dailyGame";

const book = (overrides: Partial<BookGameData> = {}): BookGameData => ({
  authors: ["Some Author"],
  genres: [],
  year: 1950,
  ...overrides,
});

/** Ranks `books` against the first, which is the answer. */
const rank = (books: Record<string, BookGameData>) =>
  rankPool(
    Object.keys(books)[0] ?? "",
    Object.entries(books).map(([title, data]) => ({ id: title, title, data })),
    bookDailyGameRules,
  );

const cluesOf = (ranking: ReturnType<typeof rank>, title: string) =>
  ranking.find((work) => work.title === title)?.clues;

/** Other books in the pool, so it is big enough for the tags under test to be rare. */
const filler = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `Filler ${i + 1}`,
      book({ authors: [`Filler author ${i + 1}`], genres: ["Memoir"], year: 1900 }),
    ]),
  );

describe("book daily-game clues", () => {
  it("ranks a book in the answer's series above the author's other books", () => {
    const ranking = rank({
      Answer: book({ authors: ["Suzanne Collins"], series: "The Hunger Games", year: 2008 }),
      "Same author": book({ authors: ["Suzanne Collins"], year: 2003 }),
      Sequel: book({ authors: ["Suzanne Collins"], series: "The Hunger Games", year: 2009 }),
      ...filler(4),
    });

    expect(ranking.map((work) => work.title).slice(0, 3)).toStrictEqual([
      "Answer",
      "Sequel",
      "Same author",
    ]);
    expect(cluesOf(ranking, "Sequel")).toStrictEqual([
      { text: "Same series: The Hunger Games", shared: true },
      { text: "Same author: Suzanne Collins", shared: true },
      { text: "Also published in the 2000s", shared: true, era: true },
    ]);
  });

  it("counts co-authors once, naming each it shares", () => {
    const ranking = rank({
      Answer: book({ authors: ["Terry Pratchett", "Neil Gaiman"] }),
      "Both authors": book({ authors: ["Neil Gaiman", "Terry Pratchett"] }),
      "One author": book({ authors: ["Neil Gaiman"] }),
      ...filler(4),
    });

    expect(cluesOf(ranking, "Both authors")).toContainEqual({
      text: "Same author: Neil Gaiman & Terry Pratchett",
      shared: true,
    });
    expect(cluesOf(ranking, "One author")).toContainEqual({
      text: "Same author: Neil Gaiman",
      shared: true,
    });
  });

  it("ranks a guess with the answer's genres above one with the same genres and more", () => {
    const ranking = rank({
      Answer: book({ authors: ["A"], genres: ["Dystopian", "Young adult"] }),
      "With romance": book({ authors: ["B"], genres: ["Dystopian", "Young adult", "Romance"] }),
      Exact: book({ authors: ["C"], genres: ["Dystopian", "Young adult"] }),
      ...filler(4),
    });

    expect(ranking.map((work) => work.title).slice(0, 3)).toStrictEqual([
      "Answer",
      "Exact",
      "With romance",
    ]);
    expect(cluesOf(ranking, "With romance")).toContainEqual({
      text: "Not Romance",
      shared: false,
    });
  });
});
