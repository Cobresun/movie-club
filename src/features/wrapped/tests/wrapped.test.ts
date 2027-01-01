import { makeMember, makeMovie } from "../../statistics/tests/fixtures";
import {
  computeClosestMatches,
  computeHotTakes,
  computePicks,
  computeBusiestMonth,
  isWrappedSeason,
  layoutStrip,
  newWrappedYear,
  isYearReleased,
  worksInYear,
  wrappedYears,
} from "../wrapped";

const alice = makeMember({ id: "a", name: "Alice Smith" });
const bob = makeMember({ id: "b", name: "Bob Jones" });
const cara = makeMember({ id: "c", name: "Cara Lee" });

describe("wrappedYears", () => {
  it("lists each year the club reviewed in once, newest first", () => {
    const works = [
      makeMovie({ id: "1", createdDate: "2024-03-01T00:00:00.000Z" }),
      makeMovie({ id: "2", createdDate: "2025-06-01T00:00:00.000Z" }),
      makeMovie({ id: "3", createdDate: "2024-11-01T00:00:00.000Z" }),
    ];

    expect(wrappedYears(works)).toStrictEqual([2025, 2024]);
  });

  it("holds back the current year until its Wrapped comes out on January 1", () => {
    const works = [
      makeMovie({ id: "1", createdDate: "2025-06-01T00:00:00.000Z" }),
      makeMovie({ id: "2", createdDate: "2026-03-01T00:00:00.000Z" }),
    ];

    expect(wrappedYears(works, new Date("2026-12-31T23:59:59.000Z"))).toStrictEqual([2025]);
    expect(wrappedYears(works, new Date("2027-01-01T00:00:00.000Z"))).toStrictEqual([2026, 2025]);
  });

  it("files a review made at midnight UTC on New Year's Day under the new year", () => {
    const newYear = makeMovie({ id: "1", createdDate: "2025-01-01T00:00:00.000Z" });

    expect(worksInYear([newYear], 2025)).toStrictEqual([newYear]);
    expect(worksInYear([newYear], 2024)).toStrictEqual([]);
  });
});

describe("isYearReleased", () => {
  it("releases a year on January 1 of the next", () => {
    const newYearsEve = new Date("2026-12-31T23:59:59.000Z");
    const newYearsDay = new Date("2027-01-01T00:00:00.000Z");

    expect(isYearReleased(2025, newYearsEve)).toBe(true);
    expect(isYearReleased(2026, newYearsEve)).toBe(false);
    expect(isYearReleased(2026, newYearsDay)).toBe(true);
    expect(isYearReleased(2027, newYearsDay)).toBe(false);
  });
});

describe("isWrappedSeason", () => {
  it("runs from January 1 through January 14 (UTC)", () => {
    expect(isWrappedSeason(new Date("2026-12-31T23:59:59.000Z"))).toBe(false);
    expect(isWrappedSeason(new Date("2027-01-01T00:00:00.000Z"))).toBe(true);
    expect(isWrappedSeason(new Date("2027-01-14T23:59:59.000Z"))).toBe(true);
    expect(isWrappedSeason(new Date("2027-01-15T00:00:00.000Z"))).toBe(false);
  });
});

describe("newWrappedYear", () => {
  const works = [
    makeMovie({ id: "1", createdDate: "2024-06-01T00:00:00.000Z" }),
    makeMovie({ id: "2", createdDate: "2025-06-01T00:00:00.000Z" }),
  ];

  it("is last year's Wrapped during Wrapped season", () => {
    expect(newWrappedYear(works, new Date("2026-01-05T00:00:00.000Z"))).toBe(2025);
  });

  it("is nothing outside Wrapped season", () => {
    expect(newWrappedYear(works, new Date("2026-01-15T00:00:00.000Z"))).toBeUndefined();
  });

  it("is nothing when the club's newest Wrapped is older than last year", () => {
    expect(newWrappedYear(works, new Date("2027-01-05T00:00:00.000Z"))).toBeUndefined();
  });
});

describe("computePicks", () => {
  const works = (averages: number[]) =>
    averages.map((average, index) => makeMovie({ id: String(index), title: `W${index}`, average }));

  it("takes the three best and three worst of a full year", () => {
    const { top, bottom } = computePicks(works([5, 9, 1, 7, 3, 8, 2]));

    expect(top.map((work) => work.average)).toStrictEqual([9, 8, 7]);
    expect(bottom.map((work) => work.average)).toStrictEqual([1, 2, 3]);
  });

  it("never shows the same work as both a top and a bottom pick", () => {
    const { top, bottom } = computePicks(works([4, 8, 6]));

    expect(top.map((work) => work.average)).toStrictEqual([8]);
    expect(bottom.map((work) => work.average)).toStrictEqual([4]);
  });

  it("has no picks for a single work", () => {
    expect(computePicks(works([7]))).toStrictEqual({ top: [], bottom: [] });
  });
});

describe("computeHotTakes", () => {
  it("finds each member's score furthest from everyone else's", () => {
    const works = [
      makeMovie({ id: "1", title: "Cats", userScores: { a: 9, b: 2, c: 3 } }),
      makeMovie({ id: "2", title: "Heat", userScores: { a: 8, b: 8, c: 3 } }),
    ];

    const takes = computeHotTakes(works, [alice, bob, cara]);

    expect(takes.map((take) => [take.member.name, take.title, take.gap])).toStrictEqual([
      ["Alice Smith", "Cats", 6.5],
      ["Cara Lee", "Heat", -5],
      ["Bob Jones", "Cats", -4],
    ]);
  });

  it("gives no hot take to a member who always agreed", () => {
    const works = [makeMovie({ id: "1", userScores: { a: 7, b: 7 } })];

    expect(computeHotTakes(works, [alice, bob])).toStrictEqual([]);
  });

  it("skips works nobody else scored", () => {
    const works = [makeMovie({ id: "1", userScores: { a: 1 } })];

    expect(computeHotTakes(works, [alice, bob])).toStrictEqual([]);
  });
});

describe("computeClosestMatches", () => {
  it("lists a pair who picked each other once", () => {
    const works = ["1", "2", "3"].map((id) => makeMovie({ id, userScores: { a: 8, b: 7, c: 2 } }));

    const matches = computeClosestMatches(works, [alice, bob, cara]);

    expect(matches.map((m) => [m.member.name, m.match.name, m.mutual])).toStrictEqual([
      ["Alice Smith", "Bob Jones", true],
      ["Cara Lee", "Bob Jones", false],
    ]);
  });
});

describe("computeBusiestMonth", () => {
  it("files works under their UTC day, and takes the earlier of two tied months", () => {
    const works = ["2025-02-28", "2025-02-28", "2025-07-01", "2025-07-02"].map((date, index) =>
      makeMovie({ id: String(index), createdDate: `${date}T23:30:00.000Z` }),
    );

    const busiest = computeBusiestMonth(works);

    expect(busiest?.month).toStrictEqual(new Date("2025-02-01T00:00:00.000Z"));
    expect(busiest?.days).toHaveLength(28);
    expect(busiest?.days.at(-1)).toStrictEqual(works.slice(0, 2));
  });
});

describe("layoutStrip", () => {
  it("carries an amount past the end of a row on to the next", () => {
    expect(layoutStrip([30, 40, 30], 2)).toStrictEqual([
      [
        { index: 0, percent: 60 },
        { index: 1, percent: 40 },
      ],
      [
        { index: 1, percent: 40 },
        { index: 2, percent: 60 },
      ],
    ]);
  });
});
