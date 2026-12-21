import { ensure } from "../../../../lib/checks/checks.js";
import { WorkType } from "../../../../lib/types/generated/db";
import {
  computeCategoryStats,
  computeClubCurmudgeons,
  computeGuiltyPleasures,
  computeMemberLeaderboard,
  computeMonthlyCounts,
  computeTasteSimilarity,
  computeTopAuthors,
  computeTopDirectors,
  computeWorkRankings,
  rankCategoriesByScore,
} from "../statsComputers";
import { type WorkStatsData } from "../types";
import {
  makeBook,
  makeExternalBook as makeBookData,
  makeExternalMovie as makeExternalData,
  makeMember,
  makeMovie,
  person as p,
} from "./fixtures";

// ---------- categories ----------

const genresOf = (work: WorkStatsData) => (work.type === WorkType.MOVIE ? work.genres : []);

describe("computeCategoryStats", () => {
  it("counts and averages every category, most frequent first", () => {
    const movies = [
      makeMovie({ average: 4, genres: ["Drama"] }),
      makeMovie({ average: 8, genres: ["Drama", "Crime"] }),
    ];

    expect(computeCategoryStats(movies, genresOf)).toStrictEqual([
      { category: "Drama", count: 2, averageScore: 6 },
      { category: "Crime", count: 1, averageScore: 8 },
    ]);
  });

  it("uses a member's own scores, skipping works they did not score", () => {
    const movies = [
      makeMovie({ average: 4, genres: ["Drama"], userScores: { m1: 9 } }),
      makeMovie({ average: 4, genres: ["Drama"], userScores: { m2: 1 } }),
    ];

    expect(computeCategoryStats(movies, genresOf, "m1")).toStrictEqual([
      { category: "Drama", count: 1, averageScore: 9 },
    ]);
  });

  it("counts a score of zero", () => {
    const movies = [makeMovie({ average: 0, genres: ["Drama"] })];

    expect(computeCategoryStats(movies, genresOf)).toHaveLength(1);
  });
});

describe("rankCategoriesByScore", () => {
  it("drops one-work categories and puts the best-scored first", () => {
    const stats = [
      { category: "Action", count: 5, averageScore: 6 },
      { category: "Crime", count: 2, averageScore: 8 },
      { category: "Western", count: 1, averageScore: 10 },
    ];

    expect(rankCategoriesByScore(stats).map(({ category }) => category)).toStrictEqual([
      "Crime",
      "Action",
    ]);
  });
});

// ---------- computeMemberLeaderboard ----------

describe("computeMemberLeaderboard", () => {
  it("returns empty array for empty movie data", () => {
    const members = [makeMember({ id: "m1" })];
    const result = computeMemberLeaderboard([], members);
    expect(result).toStrictEqual([]);
  });

  it("returns empty array for empty members", () => {
    const movies = [makeMovie({ userScores: { m1: 8 } })];
    const result = computeMemberLeaderboard(movies, []);
    expect(result).toStrictEqual([]);
  });

  it("calculates average scores correctly", () => {
    const members = [makeMember({ id: "m1", name: "Alice" })];
    const movies = [
      makeMovie({ userScores: { m1: 8 } }),
      makeMovie({ userScores: { m1: 6 } }),
      makeMovie({ userScores: { m1: 10 } }),
    ];
    const result = computeMemberLeaderboard(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].averageScore).toBe(8);
    expect(result[0].reviewCount).toBe(3);
  });

  it("filters out members with no reviews", () => {
    const members = [
      makeMember({ id: "m1", name: "Active" }),
      makeMember({ id: "m2", name: "Inactive" }),
    ];
    const movies = [makeMovie({ userScores: { m1: 7 } })];
    const result = computeMemberLeaderboard(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].member.name).toBe("Active");
  });

  it("handles partial reviews (member missing scores on some movies)", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({ userScores: { m1: 8, m2: 6 } }),
      makeMovie({ userScores: { m1: 10, m2: undefined } }),
      makeMovie({ userScores: { m1: undefined, m2: 4 } }),
    ];
    const result = computeMemberLeaderboard(movies, members);
    const alice = ensure(result.find((e) => e.member.name === "Alice"));
    const bob = ensure(result.find((e) => e.member.name === "Bob"));
    expect(alice.reviewCount).toBe(2);
    expect(alice.averageScore).toBe(9);
    expect(bob.reviewCount).toBe(2);
    expect(bob.averageScore).toBe(5);
  });

  it("filters out NaN scores", () => {
    const members = [makeMember({ id: "m1" })];
    const movies = [makeMovie({ userScores: { m1: NaN } }), makeMovie({ userScores: { m1: 8 } })];
    const result = computeMemberLeaderboard(movies, members);
    expect(result[0].reviewCount).toBe(1);
    expect(result[0].averageScore).toBe(8);
  });

  it("sorts by average score descending", () => {
    const members = [
      makeMember({ id: "m1", name: "Low" }),
      makeMember({ id: "m2", name: "High" }),
      makeMember({ id: "m3", name: "Mid" }),
    ];
    const movies = [
      makeMovie({ userScores: { m1: 3, m2: 9, m3: 6 } }),
      makeMovie({ userScores: { m1: 4, m2: 8, m3: 5 } }),
    ];
    const result = computeMemberLeaderboard(movies, members);
    expect(result.map((e) => e.member.name)).toStrictEqual(["High", "Mid", "Low"]);
  });
});

// ---------- computeTasteSimilarity ----------

describe("computeTasteSimilarity", () => {
  it("returns nulls with fewer than 2 members", () => {
    const result = computeTasteSimilarity([], [makeMember()]);
    expect(result.mostSimilar).toBeNull();
    expect(result.leastSimilar).toBeNull();
  });

  it("returns nulls when no pair shares 3+ reviews", () => {
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 8 } }),
      makeMovie({ userScores: { m1: 6, m2: 5 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    expect(result.mostSimilar).toBeNull();
    expect(result.leastSimilar).toBeNull();
  });

  it("calculates 100% similarity for identical scores", () => {
    const members = [makeMember({ id: "m1", name: "A" }), makeMember({ id: "m2", name: "B" })];
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 7 } }),
      makeMovie({ userScores: { m1: 5, m2: 5 } }),
      makeMovie({ userScores: { m1: 9, m2: 9 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    const mostSimilar = ensure(result.mostSimilar);
    expect(mostSimilar.similarityPercent).toBe(100);
    expect(mostSimilar.avgDifference).toBe(0);
  });

  it("calculates similarity correctly for different scores", () => {
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];
    // Differences: 2, 2, 2 → avg diff = 2 → similarity = (1 - 2/10) * 100 = 80%
    const movies = [
      makeMovie({ userScores: { m1: 8, m2: 6 } }),
      makeMovie({ userScores: { m1: 5, m2: 7 } }),
      makeMovie({ userScores: { m1: 9, m2: 7 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    const mostSimilar = ensure(result.mostSimilar);
    expect(mostSimilar.similarityPercent).toBe(80);
    expect(mostSimilar.avgDifference).toBe(2);
  });

  it("identifies most and least similar pairs among 3+ members", () => {
    const members = [
      makeMember({ id: "m1", name: "A" }),
      makeMember({ id: "m2", name: "B" }),
      makeMember({ id: "m3", name: "C" }),
    ];
    // A and B: close scores. A and C / B and C: far apart.
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 7, m3: 1 } }),
      makeMovie({ userScores: { m1: 8, m2: 8, m3: 2 } }),
      makeMovie({ userScores: { m1: 6, m2: 6, m3: 1 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    const mostSimilar = ensure(result.mostSimilar);
    const leastSimilar = ensure(result.leastSimilar);
    expect(mostSimilar.memberA.name).toBe("A");
    expect(mostSimilar.memberB.name).toBe("B");
    expect(mostSimilar.similarityPercent).toBe(100);

    // Least similar should be one of the pairs involving C
    const leastNames = [leastSimilar.memberA.name, leastSimilar.memberB.name];
    expect(leastNames).toContain("C");
  });

  it("returns best and worst agreements sorted correctly", () => {
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];
    const movies = [
      makeMovie({ title: "Close", userScores: { m1: 7, m2: 7 } }),
      makeMovie({ title: "Medium", userScores: { m1: 5, m2: 8 } }),
      makeMovie({ title: "Far", userScores: { m1: 1, m2: 9 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    const pair = ensure(result.mostSimilar);

    // Best agreements: smallest difference first
    expect(pair.bestAgreements[0].title).toBe("Close");
    expect(pair.bestAgreements[0].difference).toBe(0);

    // Worst agreements: largest difference first
    expect(pair.worstAgreements[0].title).toBe("Far");
    expect(pair.worstAgreements[0].difference).toBe(8);
  });

  it("skips members with NaN or undefined scores for shared count", () => {
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 7 } }),
      makeMovie({ userScores: { m1: 5, m2: NaN } }),
      makeMovie({ userScores: { m1: 8, m2: 6 } }),
      makeMovie({ userScores: { m1: 9, m2: 4 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    expect(ensure(result.mostSimilar).sharedCount).toBe(3);
  });

  it("excludes members with undefined scores from shared count", () => {
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 7 } }),
      makeMovie({ userScores: { m1: 5, m2: undefined } }),
      makeMovie({ userScores: { m1: 8, m2: 6 } }),
      makeMovie({ userScores: { m1: 9, m2: 4 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    expect(ensure(result.mostSimilar).sharedCount).toBe(3);
  });

  it("with only 2 members, mostSimilar and leastSimilar are the same pair", () => {
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 5 } }),
      makeMovie({ userScores: { m1: 8, m2: 6 } }),
      makeMovie({ userScores: { m1: 6, m2: 4 } }),
    ];
    const result = computeTasteSimilarity(movies, members);
    const mostSimilar = ensure(result.mostSimilar);
    const leastSimilar = ensure(result.leastSimilar);
    expect(mostSimilar.memberA.id).toBe(leastSimilar.memberA.id);
    expect(mostSimilar.memberB.id).toBe(leastSimilar.memberB.id);
  });

  describe("scoped to a member", () => {
    const members = [
      makeMember({ id: "m1", name: "A" }),
      makeMember({ id: "m2", name: "B" }),
      makeMember({ id: "m3", name: "C" }),
    ];
    // A/B differ by 1 (90%), B/C by 4 (60%), A/C by 5 (50%).
    const movies = [
      makeMovie({ userScores: { m1: 7, m2: 6, m3: 2 } }),
      makeMovie({ userScores: { m1: 8, m2: 7, m3: 3 } }),
      makeMovie({ userScores: { m1: 6, m2: 5, m3: 1 } }),
    ];

    it("only considers pairs involving the given member", () => {
      const result = computeTasteSimilarity(movies, members, "m1");
      const mostSimilar = ensure(result.mostSimilar);
      const leastSimilar = ensure(result.leastSimilar);

      expect(mostSimilar.memberB.name).toBe("B");
      expect(leastSimilar.memberB.name).toBe("C");
    });

    it("scopes independently per member", () => {
      // C's closest is B (60%), even though B's own closest is A (90%).
      const result = computeTasteSimilarity(movies, members, "m3");
      expect(ensure(result.mostSimilar).memberB.name).toBe("B");
      expect(ensure(result.leastSimilar).memberB.name).toBe("A");
    });

    it("puts the scoped member in the memberA slot with their scores", () => {
      // m3 is memberB in the unscoped m2/m3 pair, so the pair gets flipped.
      const mostSimilar = ensure(computeTasteSimilarity(movies, members, "m3").mostSimilar);

      expect(mostSimilar.memberA.id).toBe("m3");
      expect(mostSimilar.bestAgreements[0].scoreA).toBe(2);
      expect(mostSimilar.bestAgreements[0].scoreB).toBe(6);
    });

    it("returns nulls for a member with no qualifying pairs", () => {
      const withNewcomer = [...members, makeMember({ id: "m4", name: "D" })];
      const result = computeTasteSimilarity(movies, withNewcomer, "m4");
      expect(result.mostSimilar).toBeNull();
      expect(result.leastSimilar).toBeNull();
    });
  });
});

// ---------- computeTopDirectors ----------

describe("computeTopDirectors", () => {
  it("returns empty for empty movie list", () => {
    expect(computeTopDirectors([])).toStrictEqual([]);
  });

  it("includes movies with average 0 (legitimate score)", () => {
    const movies = [
      makeMovie({
        average: 0,
        externalData: makeExternalData({ directors: [p("Spielberg")] }),
      }),
    ];
    const result = computeTopDirectors(movies);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Spielberg");
    expect(result[0].averageScore).toBe(0);
  });

  it("skips movies with no directors", () => {
    const movies = [
      makeMovie({
        average: 8,
        externalData: makeExternalData({ directors: [] }),
      }),
    ];
    expect(computeTopDirectors(movies)).toStrictEqual([]);
  });

  it("accumulates movies per director correctly", () => {
    const movies = [
      makeMovie({
        title: "Movie A",
        average: 8,
        externalData: makeExternalData({ directors: [p("Nolan")] }),
      }),
      makeMovie({
        title: "Movie B",
        average: 6,
        externalData: makeExternalData({ directors: [p("Nolan")] }),
      }),
    ];
    const result = computeTopDirectors(movies);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Nolan");
    expect(result[0].workCount).toBe(2);
    expect(result[0].averageScore).toBe(7);
    expect(result[0].works).toStrictEqual(["Movie A", "Movie B"]);
  });

  it("returns max 5 directors", () => {
    const directors = ["A", "B", "C", "D", "E", "F", "G"];
    const movies = directors.flatMap((dir) => [
      makeMovie({
        average: 7,
        externalData: makeExternalData({ directors: [p(dir)] }),
      }),
      makeMovie({
        average: 7,
        externalData: makeExternalData({ directors: [p(dir)] }),
      }),
    ]);
    expect(computeTopDirectors(movies)).toHaveLength(5);
  });

  it("sorts by movie count first, then by average score", () => {
    const movies = [
      // Director A: 3 movies, avg 5
      makeMovie({
        average: 5,
        externalData: makeExternalData({ directors: [p("A")] }),
      }),
      makeMovie({
        average: 5,
        externalData: makeExternalData({ directors: [p("A")] }),
      }),
      makeMovie({
        average: 5,
        externalData: makeExternalData({ directors: [p("A")] }),
      }),
      // Director B: 2 movies, avg 9
      makeMovie({
        average: 9,
        externalData: makeExternalData({ directors: [p("B")] }),
      }),
      makeMovie({
        average: 9,
        externalData: makeExternalData({ directors: [p("B")] }),
      }),
      // Director C: 2 movies, avg 7
      makeMovie({
        average: 7,
        externalData: makeExternalData({ directors: [p("C")] }),
      }),
      makeMovie({
        average: 7,
        externalData: makeExternalData({ directors: [p("C")] }),
      }),
    ];
    const result = computeTopDirectors(movies);
    expect(result[0].name).toBe("A"); // most movies
    expect(result[1].name).toBe("B"); // same count as C, higher avg
    expect(result[2].name).toBe("C");
  });

  it("handles movies with multiple directors", () => {
    const movies = [
      makeMovie({
        title: "Collab",
        average: 8,
        externalData: makeExternalData({ directors: [p("X"), p("Y")] }),
      }),
      makeMovie({
        title: "Solo X",
        average: 6,
        externalData: makeExternalData({ directors: [p("X")] }),
      }),
    ];
    const result = computeTopDirectors(movies);
    const x = ensure(result.find((d) => d.name === "X"));
    const y = ensure(result.find((d) => d.name === "Y"));
    expect(x.workCount).toBe(2);
    expect(x.averageScore).toBe(7);
    expect(y.workCount).toBe(1);
    expect(y.averageScore).toBe(8);
  });
});

// ---------- computeGuiltyPleasures ----------

describe("computeGuiltyPleasures", () => {
  it("returns empty array for empty movie list", () => {
    const members = [makeMember({ id: "m1" })];
    const result = computeGuiltyPleasures([], members);
    expect(result).toStrictEqual([]);
  });

  it("returns empty array when no scores are 2+ above average", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({ average: 7, userScores: { m1: 7.5, m2: 6.5 } }),
      makeMovie({ average: 5, userScores: { m1: 5.5, m2: 4.5 } }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toStrictEqual([]);
  });

  it("includes movie where exactly one member is 2+ above average", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Guilty Movie",
        average: 5,
        userScores: { m1: 8, m2: 2 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].member.name).toBe("Alice");
    expect(result[0].movies).toHaveLength(1);
    expect(result[0].movies[0].title).toBe("Guilty Movie");
    expect(result[0].movies[0].memberScore).toBe(8);
    expect(result[0].movies[0].clubAverage).toBe(5);
    expect(result[0].movies[0].difference).toBe(3);
  });

  it("excludes movie where two members are both 2+ above average", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Carol" }),
    ];
    const movies = [
      makeMovie({
        title: "Both Loved",
        average: 5,
        userScores: { m1: 8, m2: 7, m3: 0 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toStrictEqual([]);
  });

  it("skips movies with fewer than 2 scores", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Solo",
        average: 9,
        userScores: { m1: 9 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toStrictEqual([]);
  });

  it("skips members with undefined or NaN scores", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Carol" }),
    ];
    const movies = [
      makeMovie({
        title: "Test",
        average: 4,
        userScores: { m1: undefined, m2: NaN, m3: 7 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    // Only m3 has a valid score, but need 2+ valid scores
    expect(result).toStrictEqual([]);
  });

  it("sorts movies by difference descending within each member", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Small Gap",
        average: 5,
        userScores: { m1: 7, m2: 3 },
      }),
      makeMovie({
        title: "Big Gap",
        average: 4,
        userScores: { m1: 9, m2: -1 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].movies[0].title).toBe("Big Gap");
    expect(result[0].movies[1].title).toBe("Small Gap");
  });

  it("sorts members by number of guilty pleasures descending", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Carol" }),
    ];
    const movies = [
      makeMovie({
        title: "A1",
        average: 4,
        userScores: { m1: 7, m2: 2, m3: 3 },
      }),
      makeMovie({
        title: "B1",
        average: 3,
        userScores: { m1: 2, m2: 6, m3: 1 },
      }),
      makeMovie({
        title: "B2",
        average: 3,
        userScores: { m1: 1, m2: 7, m3: 1 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result[0].member.name).toBe("Bob");
    expect(result[0].movies).toHaveLength(2);
    expect(result[1].member.name).toBe("Alice");
    expect(result[1].movies).toHaveLength(1);
  });

  it("limits each member to top 3 movies", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = Array.from({ length: 7 }, (_, i) =>
      makeMovie({
        id: `movie-${i}`,
        title: `Movie ${i}`,
        average: 4,
        userScores: { m1: 7 + i * 0.1, m2: 1 },
      }),
    );
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].movies).toHaveLength(3);
    // Should keep the top 3 by difference (highest scores first)
    expect(result[0].movies[0].title).toBe("Movie 6");
  });

  it("includes movie at exactly 2 point threshold", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Exact Threshold",
        average: 5,
        userScores: { m1: 7, m2: 3 },
      }),
    ];
    const result = computeGuiltyPleasures(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].movies[0].difference).toBe(2);
  });
});

describe("computeClubCurmudgeons", () => {
  it("returns empty array for empty movie list", () => {
    const members = [makeMember({ id: "m1" })];
    const result = computeClubCurmudgeons([], members);
    expect(result).toStrictEqual([]);
  });

  it("returns empty array when no scores are 2+ below average", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({ average: 7, userScores: { m1: 7.5, m2: 6.5 } }),
      makeMovie({ average: 5, userScores: { m1: 5.5, m2: 4.5 } }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toStrictEqual([]);
  });

  it("includes movie where exactly one member is 2+ below average", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Panned Movie",
        average: 5,
        userScores: { m1: 2, m2: 8 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].member.name).toBe("Alice");
    expect(result[0].movies).toHaveLength(1);
    expect(result[0].movies[0].title).toBe("Panned Movie");
    expect(result[0].movies[0].memberScore).toBe(2);
    expect(result[0].movies[0].clubAverage).toBe(5);
    expect(result[0].movies[0].difference).toBe(-3);
  });

  it("excludes movie where two members are both 2+ below average", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Carol" }),
    ];
    const movies = [
      makeMovie({
        title: "Both Hated",
        average: 5,
        userScores: { m1: 2, m2: 3, m3: 10 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toStrictEqual([]);
  });

  it("skips movies with fewer than 2 scores", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Solo",
        average: 1,
        userScores: { m1: 1 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toStrictEqual([]);
  });

  it("skips members with undefined or NaN scores", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Carol" }),
    ];
    const movies = [
      makeMovie({
        title: "Test",
        average: 7,
        userScores: { m1: undefined, m2: NaN, m3: 4 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    // Only m3 has a valid score, but need 2+ valid scores
    expect(result).toStrictEqual([]);
  });

  it("sorts movies by difference ascending (most negative first) within each member", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Small Gap",
        average: 5,
        userScores: { m1: 3, m2: 7 },
      }),
      makeMovie({
        title: "Big Gap",
        average: 6,
        userScores: { m1: -1, m2: 9 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].movies[0].title).toBe("Big Gap");
    expect(result[0].movies[1].title).toBe("Small Gap");
  });

  it("sorts members by number of curmudgeon movies descending", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Carol" }),
    ];
    const movies = [
      makeMovie({
        title: "A1",
        average: 4,
        userScores: { m1: 1, m2: 6, m3: 5 },
      }),
      makeMovie({
        title: "B1",
        average: 5,
        userScores: { m1: 6, m2: 2, m3: 7 },
      }),
      makeMovie({
        title: "B2",
        average: 5,
        userScores: { m1: 7, m2: 1, m3: 7 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result[0].member.name).toBe("Bob");
    expect(result[0].movies).toHaveLength(2);
    expect(result[1].member.name).toBe("Alice");
    expect(result[1].movies).toHaveLength(1);
  });

  it("limits each member to top 3 movies", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = Array.from({ length: 7 }, (_, i) =>
      makeMovie({
        id: `movie-${i}`,
        title: `Movie ${i}`,
        average: 6,
        userScores: { m1: 1 - i * 0.1, m2: 9 },
      }),
    );
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].movies).toHaveLength(3);
    // Should keep the top 3 by difference (lowest scores first)
    expect(result[0].movies[0].title).toBe("Movie 6");
  });

  it("includes movie at exactly 2 point threshold", () => {
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];
    const movies = [
      makeMovie({
        title: "Exact Threshold",
        average: 5,
        userScores: { m1: 3, m2: 7 },
      }),
    ];
    const result = computeClubCurmudgeons(movies, members);
    expect(result).toHaveLength(1);
    expect(result[0].movies[0].difference).toBe(-2);
  });
});

describe("score-based computers with book data", () => {
  it("computeMemberLeaderboard ranks members from book reviews", () => {
    const books = [
      makeBook({ id: "b1", userScores: { m1: 9, m2: 5 } }),
      makeBook({ id: "b2", userScores: { m1: 7, m2: 3 } }),
    ];
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
    ];

    const leaderboard = computeMemberLeaderboard(books, members);

    expect(leaderboard).toHaveLength(2);
    expect(leaderboard[0].member.id).toBe("m1");
    expect(leaderboard[0].averageScore).toBe(8);
    expect(leaderboard[1].averageScore).toBe(4);
  });

  it("computeGuiltyPleasures works for books without external metadata", () => {
    const books = [
      makeBook({
        id: "b1",
        title: "Divisive Book",
        average: 5,
        userScores: { m1: 8, m2: 4, m3: 3 },
      }),
    ];
    const members = [
      makeMember({ id: "m1", name: "Alice" }),
      makeMember({ id: "m2", name: "Bob" }),
      makeMember({ id: "m3", name: "Cleo" }),
    ];

    const entries = computeGuiltyPleasures(books, members);

    expect(entries).toHaveLength(1);
    expect(entries[0].member.id).toBe("m1");
    expect(entries[0].movies[0].title).toBe("Divisive Book");
  });

  it("computeTasteSimilarity compares members across book reviews", () => {
    const books = Array.from({ length: 3 }, (_, i) =>
      makeBook({ id: `b${i}`, userScores: { m1: 7, m2: 7 } }),
    );
    const members = [makeMember({ id: "m1" }), makeMember({ id: "m2" })];

    const { mostSimilar } = computeTasteSimilarity(books, members);

    expect(mostSimilar?.similarityPercent).toBe(100);
    expect(mostSimilar?.sharedCount).toBe(3);
  });
});

// ---------- computeTopAuthors ----------

describe("computeTopAuthors", () => {
  it("returns empty for an empty book list", () => {
    expect(computeTopAuthors([])).toStrictEqual([]);
  });

  it("skips books without external metadata", () => {
    const books = [makeBook({ average: 8 })];
    expect(computeTopAuthors(books)).toStrictEqual([]);
  });

  it("accumulates books per author with no avatar", () => {
    const books = [
      makeBook({
        title: "Book A",
        average: 8,
        externalData: makeBookData({ authors: ["Le Guin"] }),
      }),
      makeBook({
        title: "Book B",
        average: 6,
        externalData: makeBookData({ authors: ["Le Guin"] }),
      }),
    ];
    const result = computeTopAuthors(books);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Le Guin");
    expect(result[0].workCount).toBe(2);
    expect(result[0].averageScore).toBe(7);
    expect(result[0].works).toStrictEqual(["Book A", "Book B"]);
    expect(result[0].profileImageUrl).toBeUndefined();
  });

  it("handles books with multiple authors", () => {
    const books = [
      makeBook({
        title: "Collab",
        average: 8,
        externalData: makeBookData({ authors: ["Gaiman", "Pratchett"] }),
      }),
      makeBook({
        title: "Solo",
        average: 6,
        externalData: makeBookData({ authors: ["Gaiman"] }),
      }),
    ];
    const result = computeTopAuthors(books);
    const gaiman = ensure(result.find((a) => a.name === "Gaiman"));
    const pratchett = ensure(result.find((a) => a.name === "Pratchett"));
    expect(gaiman.workCount).toBe(2);
    expect(gaiman.averageScore).toBe(7);
    expect(pratchett.workCount).toBe(1);
  });

  it("returns at most 5 authors", () => {
    const authors = ["A", "B", "C", "D", "E", "F", "G"];
    const books = authors.flatMap((author) => [
      makeBook({
        average: 7,
        externalData: makeBookData({ authors: [author] }),
      }),
      makeBook({
        average: 7,
        externalData: makeBookData({ authors: [author] }),
      }),
    ]);
    expect(computeTopAuthors(books)).toHaveLength(5);
  });
});

// ---------- computeWorkRankings ----------

describe("computeWorkRankings", () => {
  const titles = (works: { title: string }[]) => works.map(({ title }) => title);

  it("ranks the best and worst averages from their own end", () => {
    const movies = [9, 3, 7, 5].map((average) =>
      makeMovie({ id: String(average), title: `Rated ${average}`, average }),
    );

    const { highest, lowest } = computeWorkRankings(movies, []);

    expect(titles(highest)).toStrictEqual(["Rated 9", "Rated 7"]);
    expect(titles(lowest)).toStrictEqual(["Rated 3", "Rated 5"]);
  });

  it("never lists a work as both best and worst", () => {
    const rankings = computeWorkRankings([makeMovie({ title: "Only" })], []);

    expect(titles(rankings.highest)).toStrictEqual(["Only"]);
    expect(rankings.lowest).toStrictEqual([]);
  });

  it("lists at most five works a side", () => {
    const movies = Array.from({ length: 12 }, (_unused, index) =>
      makeMovie({ id: String(index), average: index / 2 }),
    );

    const { highest, lowest } = computeWorkRankings(movies, []);

    expect(highest).toHaveLength(5);
    expect(lowest).toHaveLength(5);
  });

  it("orders divisive works by spread, leaving out unanimous and single-score ones", () => {
    const movies = [
      makeMovie({ id: "1", title: "Agreed", userScores: { m1: 7, m2: 7 } }),
      makeMovie({ id: "2", title: "Solo", userScores: { m1: 10 } }),
      makeMovie({ id: "3", title: "Close", userScores: { m1: 6, m2: 7 } }),
      makeMovie({ id: "4", title: "Split", userScores: { m1: 2, m2: 10 } }),
    ];

    const { divisive } = computeWorkRankings(movies, []);

    expect(titles(divisive)).toStrictEqual(["Split", "Close"]);
    expect(divisive[0].spread).toBe(4);
  });

  it("names current members' scores only, highest first", () => {
    const members = [makeMember({ id: "m1", name: "Ada" }), makeMember({ id: "m2", name: "Alan" })];
    const movies = [makeMovie({ userScores: { m1: 4, m2: 8, left: 10 } })];

    const [work] = computeWorkRankings(movies, members).highest;

    expect(work.scores.map(({ name, score }) => [name, score])).toStrictEqual([
      ["Alan", 8],
      ["Ada", 4],
    ]);
  });
});

// ---------- computeMonthlyCounts ----------

describe("computeMonthlyCounts", () => {
  it("covers the whole year, with zeros for the quiet months", () => {
    const months = computeMonthlyCounts([
      makeMovie({ createdDate: "2024-01-05T00:00:00.000Z" }),
      makeMovie({ createdDate: "2024-01-31T23:59:00.000Z" }),
      makeMovie({ createdDate: "2024-12-10T00:00:00.000Z" }),
    ]);

    expect(months).toHaveLength(12);
    expect(months[0]).toStrictEqual({ month: "Jan", count: 2 });
    expect(months[1]).toStrictEqual({ month: "Feb", count: 0 });
    expect(months[11]).toStrictEqual({ month: "Dec", count: 1 });
  });
});
