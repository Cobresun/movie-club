import { type DetailedBookData } from "../../../../lib/types/book";
import { WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedReviewListItem,
  type DetailedWorkData,
  type MemberScoredWork,
} from "../../../../lib/types/lists";
import { type DetailedMovieData } from "../../../../lib/types/movie";
import { type VideoGameDataSummary } from "../../../../lib/types/videoGame";
import {
  answerComparison,
  buildCandidatePool,
  type ComparisonAnswer,
  isScoreAssistEligible,
  MAX_COMPARISONS,
  type ScoredCandidate,
  startSession,
} from "../composables/scoreAssistLogic";
import { makeWorkSimilarity, workSimilarity } from "@/common/clubType";

const CURRENT_CLUB_ID = "club-1";

function movieData(
  opts: {
    directors?: string[];
    genres?: string[];
    actors?: string[];
    companies?: string[];
    releaseDate?: string;
    language?: string;
    collection?: { id: number; name: string };
  } = {},
): DetailedMovieData {
  return {
    kind: "movie",
    actors: (opts.actors ?? []).map((name) => ({
      name,
      character: null,
      profilePath: null,
    })),
    majorCastNames: opts.actors ?? [],
    directors: (opts.directors ?? []).map((name) => ({
      name,
      profilePath: null,
    })),
    genres: opts.genres ?? [],
    production_companies: opts.companies ?? [],
    production_countries: [],
    release_date: opts.releaseDate,
    original_language: opts.language,
    collection: opts.collection,
  };
}

function bookData(
  opts: {
    authors?: string[];
    subjects?: string[];
    firstPublishYear?: number;
    numberOfPages?: number;
  } = {},
): DetailedBookData {
  return {
    kind: "book",
    title: "A Book",
    authors: opts.authors ?? [],
    subjects: opts.subjects ?? [],
    firstPublishYear: opts.firstPublishYear,
    numberOfPages: opts.numberOfPages,
  };
}

function candidate(
  workId: string,
  score: number,
  opts: { title?: string; externalData?: DetailedWorkData } = {},
): ScoredCandidate {
  return {
    workId,
    title: opts.title ?? `Work ${workId}`,
    score,
    externalData: opts.externalData,
    clubId: CURRENT_CLUB_ID,
    clubName: "This Club",
  };
}

/** The work being scored, as the club's reviews list carries it. */
function reviewItem(
  id: string,
  opts: {
    title?: string;
    type?: WorkType;
    externalId?: string;
    externalData?: DetailedWorkData;
  } = {},
): DetailedReviewListItem {
  return {
    id,
    type: opts.type ?? WorkType.MOVIE,
    title: opts.title ?? `Work ${id}`,
    createdDate: "2024-01-01",
    externalId: opts.externalId,
    scores: { average: { id: `avg-${id}`, created_date: "2024-01-01", score: 6 } },
    externalData: opts.externalData,
  };
}

/** A work the user scored in some club — the `GET /api/member/scores` shape. */
function memberScore(
  workId: string,
  score: number,
  opts: {
    title?: string;
    type?: WorkType;
    externalId?: string;
    clubId?: string;
    clubName?: string;
    scoredDate?: string;
    externalData?: DetailedWorkData;
  } = {},
): MemberScoredWork {
  return {
    workId,
    clubId: opts.clubId ?? "club-2",
    clubName: opts.clubName ?? "Other Club",
    clubSlug: "other-club",
    type: opts.type ?? WorkType.MOVIE,
    title: opts.title ?? `Work ${workId}`,
    externalId: opts.externalId,
    externalData: opts.externalData,
    score,
    scoredDate: opts.scoredDate ?? "2024-01-01T00:00:00.000Z",
  };
}

function target(externalData?: DetailedWorkData): DetailedReviewListItem {
  return reviewItem("target", { externalData });
}

/** Candidates scored 1..9, no metadata — the workhorse pool. */
const ladder = () => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((score) => candidate(`w${score}`, score));

// Pool-building and session-driving helpers. The conditionals they contain (a
// metadata swap, a while-loop safety guard) live at module scope so the tests
// themselves are free of conditionals that could skip their assertions.
function withExternalData(
  pool: ScoredCandidate[],
  workIds: string[],
  externalData: DetailedWorkData,
): ScoredCandidate[] {
  return pool.map((item) => (workIds.includes(item.workId) ? { ...item, externalData } : item));
}

function runToCompletion(pool: ScoredCandidate[], answer: ComparisonAnswer) {
  let session = startSession(target(), pool);
  const seen = new Set<string>();
  let guard = 0;
  while (session.pivot !== undefined && guard < 100) {
    expect(seen.has(session.pivot.workId)).toBe(false);
    seen.add(session.pivot.workId);
    session = answerComparison(session, answer);
    guard += 1;
  }
  return session;
}

describe("buildCandidatePool", () => {
  const targetItem = reviewItem("target", { externalId: "tt-target" });

  it("collects the user's scores from every club, tagged with the club each came from", () => {
    const pool = buildCandidatePool(
      [
        memberScore("here", 7, { clubId: CURRENT_CLUB_ID, clubName: "Movie Night" }),
        memberScore("elsewhere", 3, { externalId: "tt-1", clubName: "Sunday Cinema" }),
      ],
      targetItem,
    );
    expect(pool.map((item) => [item.workId, item.clubId, item.clubName])).toStrictEqual([
      ["elsewhere", "club-2", "Sunday Cinema"],
      ["here", CURRENT_CLUB_ID, "Movie Night"],
    ]);
  });

  it("excludes the target's own score", () => {
    const pool = buildCandidatePool(
      [
        memberScore("target", 8, { externalId: "tt-target", clubId: CURRENT_CLUB_ID }),
        memberScore("a", 7),
      ],
      targetItem,
    );
    expect(pool.map((item) => item.workId)).toStrictEqual(["a"]);
  });

  it("sorts ascending by score with a title tie-break", () => {
    const pool = buildCandidatePool(
      [
        memberScore("a", 7, { title: "Zulu" }),
        memberScore("b", 7, { title: "Alpha" }),
        memberScore("c", 2),
      ],
      targetItem,
    );
    expect(pool.map((item) => item.workId)).toStrictEqual(["c", "b", "a"]);
  });

  it("drops non-finite scores", () => {
    const pool = buildCandidatePool(
      [memberScore("a", Number.NaN), memberScore("b", 5)],
      targetItem,
    );
    expect(pool.map((item) => item.workId)).toStrictEqual(["b"]);
  });

  it("ignores works of a different media type than the target", () => {
    const pool = buildCandidatePool(
      [
        memberScore("a-book", 9, { type: WorkType.BOOK, externalId: "vol-1" }),
        memberScore("a-movie", 4, { externalId: "tt-1" }),
      ],
      targetItem,
    );
    expect(pool.map((item) => item.workId)).toStrictEqual(["a-movie"]);
  });

  it("keeps the most recent score when two clubs scored the same work", () => {
    const pool = buildCandidatePool(
      [
        memberScore("old", 3, { externalId: "tt-1", scoredDate: "2024-01-01T00:00:00.000Z" }),
        memberScore("new", 8, { externalId: "tt-1", scoredDate: "2025-06-01T00:00:00.000Z" }),
      ],
      targetItem,
    );
    expect(pool.map((item) => item.workId)).toStrictEqual(["new"]);
  });

  it("never offers another club's copy of the target back", () => {
    const pool = buildCandidatePool(
      [memberScore("target-elsewhere", 6, { externalId: "tt-target" })],
      targetItem,
    );
    expect(pool).toStrictEqual([]);
  });

  it("keeps works that carry no external id", () => {
    const pool = buildCandidatePool(
      [memberScore("no-id-1", 2), memberScore("no-id-2", 5)],
      targetItem,
    );
    expect(pool.map((item) => item.workId)).toStrictEqual(["no-id-1", "no-id-2"]);
  });
});

describe("isScoreAssistEligible", () => {
  const targetItem = reviewItem("target", { externalId: "tt-target" });

  it("requires five scored works besides the target, counting every club", () => {
    const four = [1, 2, 3, 4].map((n) => memberScore(`w${n}`, n, { externalId: `tt-${n}` }));
    expect(isScoreAssistEligible(four, targetItem)).toBe(false);
    const fifth = memberScore("w5", 5, { clubId: CURRENT_CLUB_ID, externalId: "tt-5" });
    expect(isScoreAssistEligible([...four, fifth], targetItem)).toBe(true);
  });

  it("is false without scores or a target", () => {
    expect(isScoreAssistEligible(undefined, targetItem)).toBe(false);
    expect(isScoreAssistEligible([], undefined)).toBe(false);
  });
});

describe("pivot selection", () => {
  it("starts from the rank-middle of the pool", () => {
    const session = startSession(target(), ladder());
    expect(session.pivot?.score).toBe(5);
  });

  it("prefers a similar work over the score-midpoint within the window", () => {
    const nolan = movieData({ directors: ["Nolan"] });
    const pool = withExternalData(ladder(), ["w4"], nolan);
    const session = startSession(target(nolan), pool);
    expect(session.pivot?.workId).toBe("w4");
  });

  it("prefers a sequel over an unrelated work of the same genre", () => {
    const lotr = { id: 119, name: "The Lord of the Rings Collection" };
    const fellowship = movieData({ genres: ["Fantasy"], collection: lotr });
    const pool = withExternalData(
      withExternalData(ladder(), ["w4"], movieData({ genres: ["Fantasy"] })),
      ["w6"],
      movieData({ genres: ["Fantasy"], collection: lotr }),
    );
    const session = startSession(target(fellowship), pool);
    expect(session.pivot?.workId).toBe("w6");
  });

  it("breaks similarity ties towards the bracket's score midpoint", () => {
    const drama = movieData({ genres: ["Drama"] });
    const pool = withExternalData(ladder(), ["w4", "w5"], drama);
    const session = startSession(target(drama), pool);
    expect(session.pivot?.workId).toBe("w5");
  });
});

describe("answerComparison", () => {
  it("narrows the bracket on more/less and records the bracketing works", () => {
    let session = startSession(target(), ladder());
    expect(session.pivot?.score).toBe(5);

    session = answerComparison(session, "more");
    expect(session.lo).toBe(5);
    expect(session.lowerWork?.workId).toBe("w5");
    expect(session.comparisons).toBe(1);
    expect(session.pivot?.score).toBe(7);

    session = answerComparison(session, "less");
    expect(session.hi).toBe(7);
    expect(session.upperWork?.workId).toBe("w7");
    expect(session.pivot?.score).toBe(6);

    session = answerComparison(session, "less");
    expect(session.result).toMatchObject({
      kind: "converged",
      suggestedScore: 5.5,
    });
    expect(session.result?.lowerWork?.workId).toBe("w5");
    expect(session.result?.upperWork?.workId).toBe("w6");
  });

  it("finishes immediately at the pivot's score on 'about the same'", () => {
    let session = startSession(target(), [candidate("a", 7.3)]);
    session = answerComparison(session, "same");
    expect(session.result?.kind).toBe("matched");
    expect(session.result?.suggestedScore).toBe(7.3);
    expect(session.result?.matchedWork?.workId).toBe("a");
  });

  it("discards a skipped pivot without narrowing or counting", () => {
    let session = startSession(target(), ladder());
    session = answerComparison(session, "skip");
    expect(session.comparisons).toBe(0);
    expect(session.lo).toBe(0);
    expect(session.hi).toBe(10);
    expect(session.askedWorkIds).toContain("w5");
    expect(session.pivot?.workId).not.toBe("w5");
    expect(session.pivot).toBeDefined();
  });

  it("never re-offers works scored the same as an answered pivot", () => {
    const dupes = [0, 1, 2, 3, 4].map((n) => candidate(`w${n}`, 7));
    let session = startSession(target(), dupes);
    session = answerComparison(session, "more");
    expect(session.result).toMatchObject({
      kind: "aboveAll",
      suggestedScore: 7.5,
    });
  });
});

describe("termination and suggestions", () => {
  it("terminates within MAX_COMPARISONS without repeating pivots, whatever the user answers", () => {
    const pool = [0, 1, 2, 3, 3.3, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.7, 8, 9, 10].map((score, i) =>
      candidate(`w${i}`, score),
    );
    for (const answer of ["more", "less", "skip", "same"] as const) {
      const session = runToCompletion(pool, answer);
      expect(session.result).toBeDefined();
      expect(session.comparisons).toBeLessThanOrEqual(MAX_COMPARISONS);
    }
  });

  it("rounds the converged midpoint to two decimal places", () => {
    let session = startSession(target(), [candidate("a", 6), candidate("b", 8.5)]);
    session = answerComparison(session, "more"); // pivot a (6)
    session = answerComparison(session, "less"); // pivot b (8.5)
    // Bracket (6, 8.5) -> midpoint 7.25, kept as-is rather than snapped to 7.5.
    expect(session.result).toMatchObject({
      kind: "converged",
      suggestedScore: 7.25,
    });

    // A midpoint with more than two decimals is rounded to two.
    let odd = startSession(target(), [candidate("c", 6), candidate("d", 8.55)]);
    odd = answerComparison(odd, "more"); // pivot c (6)
    odd = answerComparison(odd, "less"); // pivot d (8.55)
    // Bracket (6, 8.55) -> midpoint 7.275 -> 7.28
    expect(odd.result).toMatchObject({
      kind: "converged",
      suggestedScore: 7.28,
    });
  });

  it("suggests just above the top-rated work, capped at 10", () => {
    let session = startSession(target(), [candidate("a", 9.8)]);
    session = answerComparison(session, "more");
    expect(session.result).toMatchObject({
      kind: "aboveAll",
      suggestedScore: 10,
    });
    expect(session.result?.lowerWork?.workId).toBe("a");
  });

  it("suggests just below the lowest-rated work, floored at 0", () => {
    let low = startSession(target(), [candidate("a", 2)]);
    low = answerComparison(low, "less");
    expect(low.result).toMatchObject({ kind: "belowAll", suggestedScore: 1.5 });

    let floor = startSession(target(), [candidate("a", 0.2)]);
    floor = answerComparison(floor, "less");
    expect(floor.result).toMatchObject({ kind: "belowAll", suggestedScore: 0 });
  });

  it("falls back to the scale midpoint when every pivot is skipped", () => {
    let session = startSession(target(), [candidate("a", 3), candidate("b", 8)]);
    session = answerComparison(session, "skip");
    session = answerComparison(session, "skip");
    expect(session.result).toMatchObject({
      kind: "converged",
      suggestedScore: 5,
    });
    expect(session.result?.lowerWork).toBeUndefined();
    expect(session.result?.upperWork).toBeUndefined();
  });

  it("resolves immediately for an empty pool", () => {
    const session = startSession(target(), []);
    expect(session.pivot).toBeUndefined();
    expect(session.result).toMatchObject({
      kind: "converged",
      suggestedScore: 5,
    });
  });
});

describe("workSimilarity", () => {
  it("normalises every score into [0,1]", () => {
    const nolan = movieData({ directors: ["Nolan"] });
    const score = workSimilarity(WorkType.MOVIE, nolan, nolan);
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(1);
  });

  it("weights a shared director above shared genres", () => {
    const t = movieData({
      directors: ["Nolan"],
      genres: ["Drama", "Thriller"],
    });
    const sharedDirector = workSimilarity(WorkType.MOVIE, t, movieData({ directors: ["Nolan"] }));
    const sharedGenres = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ genres: ["Drama", "Thriller"] }),
    );
    expect(sharedDirector).toBeGreaterThan(sharedGenres);
    expect(sharedGenres).toBeGreaterThan(0);
  });

  it("accumulates independent signals - director plus genre beats either alone", () => {
    const t = movieData({ directors: ["Nolan"], genres: ["Drama"] });
    const both = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ directors: ["Nolan"], genres: ["Drama"] }),
    );
    const directorOnly = workSimilarity(WorkType.MOVIE, t, movieData({ directors: ["Nolan"] }));
    expect(both).toBeGreaterThan(directorOnly);
  });

  it("uses Jaccard overlap, so a broad tag set is not spuriously similar", () => {
    const t = movieData({ genres: ["Drama"] });
    const focused = workSimilarity(WorkType.MOVIE, t, movieData({ genres: ["Drama"] }));
    const diluted = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ genres: ["Drama", "Action", "Comedy", "Horror"] }),
    );
    // Same shared genre, but the diluted candidate's larger union lowers overlap.
    expect(focused).toBeGreaterThan(diluted);
  });

  it("ranks a sequel above an unrelated work, matching the collection by id", () => {
    const t = movieData({ collection: { id: 10, name: "Star Wars Collection" } });
    const sequel = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ collection: { id: 10, name: "Star Wars Collection" } }),
    );
    const sameName = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ collection: { id: 11, name: "Star Wars Collection" } }),
    );
    const unrelated = workSimilarity(WorkType.MOVIE, t, movieData());
    expect(sequel).toBeGreaterThan(unrelated);
    expect(sameName).toBe(unrelated);
  });

  it("rewards a shared lead actor, but less than a shared director", () => {
    const t = movieData({ directors: ["Nolan"], actors: ["Bale"] });
    const sharedActor = workSimilarity(WorkType.MOVIE, t, movieData({ actors: ["Bale"] }));
    const sharedDirector = workSimilarity(WorkType.MOVIE, t, movieData({ directors: ["Nolan"] }));
    expect(sharedActor).toBeGreaterThan(0);
    expect(sharedActor).toBeLessThan(sharedDirector);
  });

  it("ranks a sequel in the same collection above a movie that only shares the lead", () => {
    const starWars = { id: 10, name: "Star Wars Collection" };
    const t = movieData({ directors: ["Lucas"], actors: ["Hamill"], collection: starWars });
    const sequel = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ directors: ["Kershner"], collection: starWars }),
    );
    const sharedLead = workSimilarity(WorkType.MOVIE, t, movieData({ actors: ["Hamill"] }));
    const otherSeries = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ collection: { id: 11, name: "Indiana Jones Collection" } }),
    );
    expect(sequel).toBeGreaterThan(sharedLead);
    expect(otherSeries).toBe(0);
  });

  it("ranks the next film in a series above another film by the same director", () => {
    const starWars = { id: 10, name: "Star Wars Collection" };
    const t = movieData({ directors: ["Abrams"], collection: starWars });
    const sequel = workSimilarity(
      WorkType.MOVIE,
      t,
      movieData({ directors: ["Johnson"], collection: starWars }),
    );
    const sameDirector = workSimilarity(WorkType.MOVIE, t, movieData({ directors: ["Abrams"] }));
    expect(sequel).toBeGreaterThan(sameDirector);
  });

  it("decays the era signal continuously with release-year distance", () => {
    const t = movieData({ releaseDate: "2000-01-01" });
    const sameYear = workSimilarity(WorkType.MOVIE, t, movieData({ releaseDate: "2000-06-01" }));
    const nearYear = workSimilarity(WorkType.MOVIE, t, movieData({ releaseDate: "2005-01-01" }));
    const farYear = workSimilarity(WorkType.MOVIE, t, movieData({ releaseDate: "1960-01-01" }));
    expect(sameYear).toBeGreaterThan(nearYear);
    expect(nearYear).toBeGreaterThan(farYear);
  });

  it("adds a small bump for a shared original language", () => {
    const t = movieData({ language: "ja" });
    const sameLanguage = workSimilarity(WorkType.MOVIE, t, movieData({ language: "ja" }));
    const otherLanguage = workSimilarity(WorkType.MOVIE, t, movieData({ language: "en" }));
    expect(sameLanguage).toBeGreaterThan(otherLanguage);
  });

  it("matches book authors and subjects case-insensitively", () => {
    const t = bookData({
      authors: ["Ursula K. Le Guin"],
      subjects: ["Science Fiction"],
    });
    const sharedSubject = workSimilarity(
      WorkType.BOOK,
      t,
      bookData({ subjects: ["science fiction"] }),
    );
    const sharedAuthor = workSimilarity(
      WorkType.BOOK,
      t,
      bookData({ authors: ["ursula k. le guin"] }),
    );
    expect(sharedSubject).toBeGreaterThan(0);
    expect(sharedAuthor).toBeGreaterThan(sharedSubject);
  });

  it("decays book era and length signals with distance", () => {
    const t = bookData({ firstPublishYear: 1990, numberOfPages: 300 });
    const closeEra = workSimilarity(WorkType.BOOK, t, bookData({ firstPublishYear: 1992 }));
    const farEra = workSimilarity(WorkType.BOOK, t, bookData({ firstPublishYear: 1900 }));
    expect(closeEra).toBeGreaterThan(farEra);

    const closeLength = workSimilarity(WorkType.BOOK, t, bookData({ numberOfPages: 320 }));
    const farLength = workSimilarity(WorkType.BOOK, t, bookData({ numberOfPages: 900 }));
    expect(closeLength).toBeGreaterThan(farLength);
  });

  it("weighs a shared game developer above a shared genre, and a genre above a platform", () => {
    const game = (overrides: Partial<VideoGameDataSummary>): VideoGameDataSummary => ({
      kind: "videoGame",
      title: "A Game",
      genres: [],
      platforms: [],
      developers: [],
      publishers: [],
      ...overrides,
    });
    const t = game({
      developers: ["FromSoftware"],
      genres: ["Role-playing (RPG)"],
      platforms: ["PlayStation 5"],
    });
    const sharedDeveloper = workSimilarity(
      WorkType.VIDEO_GAME,
      t,
      game({ developers: ["fromsoftware"] }),
    );
    const sharedGenre = workSimilarity(
      WorkType.VIDEO_GAME,
      t,
      game({ genres: ["Role-playing (RPG)"] }),
    );
    const sharedPlatform = workSimilarity(
      WorkType.VIDEO_GAME,
      t,
      game({ platforms: ["PlayStation 5"] }),
    );
    expect(sharedDeveloper).toBeGreaterThan(sharedGenre);
    expect(sharedGenre).toBeGreaterThan(sharedPlatform);
    expect(sharedPlatform).toBeGreaterThan(0);
  });

  it("scores 0 for missing or mismatched metadata", () => {
    expect(workSimilarity(WorkType.MOVIE, undefined, movieData())).toBe(0);
    expect(workSimilarity(WorkType.MOVIE, movieData(), bookData())).toBe(0);
    expect(workSimilarity(WorkType.BOOK, bookData(), undefined)).toBe(0);
    // Two works that each list no genres share no signal - not "identical".
    expect(workSimilarity(WorkType.MOVIE, movieData(), movieData())).toBe(0);
  });
});

describe("makeWorkSimilarity IDF weighting", () => {
  it("weights a rare shared genre above a ubiquitous one", () => {
    // A catalogue where every film is a Drama but only one is Film-Noir.
    const corpus = [
      movieData({ genres: ["Drama"] }),
      movieData({ genres: ["Drama"] }),
      movieData({ genres: ["Drama"] }),
      movieData({ genres: ["Drama", "Film-Noir"] }),
    ];
    const scorer = makeWorkSimilarity(WorkType.MOVIE, corpus);
    const targetFilm = movieData({ genres: ["Drama", "Film-Noir"] });

    const sharedRare = scorer(targetFilm, movieData({ genres: ["Film-Noir"] }));
    const sharedCommon = scorer(targetFilm, movieData({ genres: ["Drama"] }));
    expect(sharedRare).toBeGreaterThan(sharedCommon);
  });

  it("falls back to equal weighting with an empty catalogue", () => {
    const scorer = makeWorkSimilarity(WorkType.MOVIE, []);
    const targetMovie = movieData({ genres: ["Drama"] });
    // With no corpus, IDF is 1 for every tag, matching the workSimilarity helper.
    expect(scorer(targetMovie, movieData({ genres: ["Drama"] }))).toBeCloseTo(
      workSimilarity(WorkType.MOVIE, targetMovie, movieData({ genres: ["Drama"] })),
    );
  });
});
