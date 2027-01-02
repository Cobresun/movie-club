/**
 * Integration tests for `netlify/functions/club/awards/`.
 *
 * The awards data is a single JSON blob updated inside a `SELECT … FOR UPDATE`
 * transaction, so every route here is a read-modify-write — exactly the shape a
 * mocked repository cannot check. Each write is asserted by reading the year
 * back through `GET /awards/:year`, which is the only view a client has.
 */

import { http, HttpResponse } from "msw";

import {
  AwardNomineeType,
  AwardsStep,
  type AwardYearPeople,
  type ClubAwards,
} from "../../../lib/types/awards";
import { handler } from "../club/index";
import { signIn, type TestSession } from "./helpers/auth";
import {
  addReviewedWork,
  addWork,
  createAwardsYear,
  createClub,
  nominate,
  rankAward,
  reviewMovieIn,
  type SeededClub,
  setAwardsStep,
} from "./helpers/factories";
import { requester } from "./helpers/http";
import { failOnRequest, server, TMDB } from "./setup/externalApis";

const api = requester(handler);

const YEAR = 2024;

/** The year as a client sees it. */
const awardsOf = (club: SeededClub, year = YEAR) =>
  api.get<ClubAwards>(`/api/club/${club.slug}/awards/${year}`);

/** Categories, in order, as returned by the awards endpoint. */
async function categoryTitles(club: SeededClub) {
  const res = await awardsOf(club);
  return res.body.awards.map((award) => award.title);
}

/** Each nominee of the first category as `nomineeId → nominatedBy`. */
async function nominees(club: SeededClub) {
  const res = await awardsOf(club);
  return Object.fromEntries(
    res.body.awards[0].nominations.map((nomination) => [
      nomination.nomineeId,
      nomination.nominatedBy,
    ]),
  );
}

async function clubWithTwoMembers() {
  const alice = await signIn("alice");
  const bob = await signIn("bob");
  const club = await createClub(alice, { members: [alice, bob] });
  return { alice, bob, club };
}

describe("GET /api/club/:clubSlug/awards/years", () => {
  it("returns the club's award years, newest first", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, 2022);
    await createAwardsYear(club, alice, 2024);
    await createAwardsYear(club, alice, 2023);

    const res = await api.get<number[]>(`/api/club/${club.slug}/awards/years`);

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual([2024, 2023, 2022]);
  });

  it("returns an empty array for a club with no awards", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.get<number[]>(`/api/club/${club.slug}/awards/years`);

    expect(res.body).toStrictEqual([]);
  });

  it("does not see another club's years", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const other = await createClub(alice);
    await createAwardsYear(other, alice, 2024);

    const res = await api.get<number[]>(`/api/club/${club.slug}/awards/years`);

    expect(res.body).toStrictEqual([]);
  });
});

describe("GET /api/club/:clubSlug/awards/available-years", () => {
  const availableYears = (club: SeededClub) =>
    api.get<number[]>(`/api/club/${club.slug}/awards/available-years`);

  it("offers each year the club reviewed a movie in, newest first", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await reviewMovieIn(club, alice, 2022);
    await reviewMovieIn(club, alice, 2024);
    await reviewMovieIn(club, alice, 2024);

    const res = await availableYears(club);

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual([2024, 2022]);
  });

  it("leaves out years that already have awards", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await reviewMovieIn(club, alice, 2023);
    await createAwardsYear(club, alice, 2024);

    expect((await availableYears(club)).body).toStrictEqual([2023]);
  });

  it("ignores movies still on a watch list and other clubs' reviews", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const other = await createClub(alice);
    await addWork(club, alice, { addedDate: new Date(Date.UTC(2021, 5, 15)) });
    await reviewMovieIn(other, alice, 2020);

    expect((await availableYears(club)).body).toStrictEqual([]);
  });
});

describe("POST /api/club/:clubSlug/awards", () => {
  it("opens the year on the categories step with the categories it was given", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await reviewMovieIn(club, alice, YEAR);

    const res = await api.post(`/api/club/${club.slug}/awards`, {
      body: { year: YEAR, categories: ["Best Picture", "  Funniest Movie "] },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const awards = await awardsOf(club);
    expect(awards.body.step).toBe(AwardsStep.CategorySelect);
    expect(awards.body.awards).toStrictEqual([
      { title: "Best Picture", nomineeType: AwardNomineeType.Movie, nominations: [] },
      { title: "Funniest Movie", nomineeType: AwardNomineeType.Movie, nominations: [] },
    ]);
  });

  it("refuses a year the club already has, leaving it untouched", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    const res = await api.post(`/api/club/${club.slug}/awards`, {
      body: { year: YEAR, categories: [] },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["Best Picture"]);
  });

  it.each([
    ["no body", undefined],
    ["a year out of range", { year: 24, categories: [] }],
    ["a blank category", { year: YEAR, categories: [" "] }],
    ["the same category twice", { year: YEAR, categories: ["Best Score", "best score"] }],
  ])("returns 400 with %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await reviewMovieIn(club, alice, YEAR);

    const res = await api.post(`/api/club/${club.slug}/awards`, { body, as: alice });

    expect(res.statusCode).toBe(400);
    expect((await api.get<number[]>(`/api/club/${club.slug}/awards/years`)).body).toStrictEqual([]);
  });

  it("refuses a year the club did not review a movie in", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await reviewMovieIn(club, alice, 2023);

    const res = await api.post(`/api/club/${club.slug}/awards`, {
      body: { year: YEAR, categories: [] },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await api.get<number[]>(`/api/club/${club.slug}/awards/years`)).body).toStrictEqual([]);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    await reviewMovieIn(club, alice, YEAR);

    const res = await api.post(`/api/club/${club.slug}/awards`, {
      body: { year: YEAR, categories: [] },
      as: bob,
    });

    expect(res.statusCode).toBe(401);
    expect((await api.get<number[]>(`/api/club/${club.slug}/awards/years`)).body).toStrictEqual([]);
  });
});

describe("DELETE /api/club/:clubSlug/awards/:year", () => {
  it("removes just that year", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, 2023);
    await createAwardsYear(club, alice, 2024);

    const res = await api.delete(`/api/club/${club.slug}/awards/2024`, { as: alice });

    expect(res.statusCode).toBe(200);
    expect((await api.get<number[]>(`/api/club/${club.slug}/awards/years`)).body).toStrictEqual([
      2023,
    ]);
  });

  it("returns 404 for a year the club does not have", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.delete(`/api/club/${club.slug}/awards/1999`, { as: alice });

    expect(res.statusCode).toBe(404);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    await createAwardsYear(club, alice, YEAR);

    const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}`, { as: bob });

    expect(res.statusCode).toBe(401);
    expect((await api.get<number[]>(`/api/club/${club.slug}/awards/years`)).body).toStrictEqual([
      YEAR,
    ]);
  });
});

describe("GET /api/club/:clubSlug/awards/:year", () => {
  it("describes each nominee from the club's own movies, without asking TMDB", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await addReviewedWork(club, alice, {
      title: "Parasite",
      externalId: "496243",
      imageUrl: "https://img.test/parasite.jpg",
    });
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 496243);
    failOnRequest("get", `${TMDB}/movie/:id`);

    const res = await awardsOf(club);

    expect(res.statusCode).toBe(200);
    expect(res.body.awards[0].nominations).toStrictEqual([
      {
        nomineeId: 496243,
        nominatedBy: [alice.userId],
        ranking: {},
        title: "Parasite",
        posterUrl: "https://img.test/parasite.jpg",
      },
    ]);
  });

  it("describes a nominee the club no longer lists from TMDB", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);

    const res = await awardsOf(club);

    expect(res.statusCode).toBe(200);
    expect(res.body.year).toBe(YEAR);
    expect(res.body.step).toBe(AwardsStep.Nominations);
    expect(res.body.awards[0].title).toBe("Best Picture");
    expect(res.body.awards[0].nominations[0]).toMatchObject({
      nomineeId: 27,
      title: "Movie 27",
      posterUrl: "https://image.tmdb.org/t/p/w154/poster-27.jpg",
    });
  });

  it("still describes the other nominees when TMDB fails on one", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 4041);
    await nominate(club, alice, YEAR, "Best Picture", 4042);
    server.use(http.get(`${TMDB}/movie/4041`, () => new HttpResponse(null, { status: 404 })));

    const res = await awardsOf(club);

    expect(res.statusCode).toBe(200);
    expect(res.body.awards[0].nominations).toMatchObject([
      { nomineeId: 4041, title: "Unknown movie", posterUrl: "" },
      { nomineeId: 4042, title: "Movie 4042" },
    ]);
  });

  it("asks TMDB again about a nominee it failed on, but not one it doesn't have", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 4043);
    await nominate(club, alice, YEAR, "Best Picture", 4044);
    server.use(
      http.get(`${TMDB}/movie/4043`, () => new HttpResponse(null, { status: 404 }), { once: true }),
      http.get(`${TMDB}/movie/4044`, () => new HttpResponse(null, { status: 500 }), { once: true }),
    );
    await awardsOf(club);

    const res = await awardsOf(club);

    expect(res.body.awards[0].nominations).toMatchObject([
      { nomineeId: 4043, title: "Unknown movie" },
      { nomineeId: 4044, title: "Movie 4044" },
    ]);
  });

  it("returns 404 for a year with no awards", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.get(`/api/club/${club.slug}/awards/1999`);

    expect(res.statusCode).toBe(404);
  });

  it("returns 404 for an unknown club", async () => {
    const res = await api.get(`/api/club/nope/awards/${YEAR}`);

    expect(res.statusCode).toBe(404);
  });
});

describe("POST /api/club/:clubSlug/awards/:year/category", () => {
  it("appends a category with no nominations", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Score"]);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body: { title: "Best Picture" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const awards = await awardsOf(club);
    expect(awards.body.awards.map((award) => award.title)).toStrictEqual([
      "Best Score",
      "Best Picture",
    ]);
    expect(awards.body.awards[1].nominations).toStrictEqual([]);
  });

  it.each([
    ["no body", undefined],
    ["a body without a title", { name: "Best Picture" }],
    ["a blank title", { title: "   " }],
    ["a title that is already a category", { title: "best score" }],
  ])("returns 400 with %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Score"]);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body,
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["Best Score"]);
  });

  it("returns 400 once nominations are open", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Score"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body: { title: "Best Picture" },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["Best Score"]);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    await createAwardsYear(club, alice, YEAR);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body: { title: "Best Picture" },
      as: bob,
    });

    expect(res.statusCode).toBe(401);
    expect(await categoryTitles(club)).toStrictEqual([]);
  });
});

describe("PUT /api/club/:clubSlug/awards/:year/category", () => {
  it("reorders the categories to match the payload", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["A", "B", "C"]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body: { categories: ["C", "A", "B"] },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(await categoryTitles(club)).toStrictEqual(["C", "A", "B"]);
  });

  it.each([
    ["names a category that does not exist", ["A", "Nonexistent"]],
    ["leaves a category out", ["B"]],
    ["repeats a category", ["A", "A"]],
  ])("returns 400 and leaves the order alone when the payload %s", async (_label, categories) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["A", "B"]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body: { categories },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["A", "B"]);
  });

  it.each([
    ["no body", undefined],
    ["categories that are not strings", { categories: [1, 2] }],
  ])("returns 400 with %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      body,
      as: alice,
    });

    expect(res.statusCode).toBe(400);
  });
});

describe("PUT /api/club/:clubSlug/awards/:year/category/name", () => {
  const rename = (club: SeededClub, as: TestSession, body: unknown) =>
    api.put(`/api/club/${club.slug}/awards/${YEAR}/category/name`, { body, as });

  it("renames the category in place, trimming the new name", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["A", "Best Film (Animated)", "C"]);

    const res = await rename(club, alice, {
      awardTitle: "Best Film (Animated)",
      title: "  Best Animation ",
    });

    expect(res.statusCode).toBe(200);
    expect(await categoryTitles(club)).toStrictEqual(["A", "Best Animation", "C"]);
  });

  it("can change only the case of the name", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["best score"]);

    const res = await rename(club, alice, { awardTitle: "best score", title: "Best Score" });

    expect(res.statusCode).toBe(200);
    expect(await categoryTitles(club)).toStrictEqual(["Best Score"]);
  });

  it("keeps the nominations and ballots the category already has", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Score"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Score", 27);
    await nominate(club, alice, YEAR, "Best Score", 28);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);
    await rankAward(club, alice, YEAR, "Best Score", [28, 27]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await setAwardsStep(club, alice, YEAR, AwardsStep.CategorySelect);
    const before = (await awardsOf(club)).body.awards[0].nominations;

    const res = await rename(club, alice, { awardTitle: "Best Score", title: "Best Soundtrack" });

    expect(res.statusCode).toBe(200);
    expect(before.map((nomination) => nomination.ranking)).toStrictEqual([
      { [alice.userId]: 2 },
      { [alice.userId]: 1 },
    ]);
    expect((await awardsOf(club)).body.awards).toStrictEqual([
      { title: "Best Soundtrack", nominations: before },
    ]);
  });

  it.each([
    ["no body", undefined],
    ["a blank name", { awardTitle: "A", title: "  " }],
    ["another category's name", { awardTitle: "A", title: "b" }],
    ["a category that does not exist", { awardTitle: "Nonexistent", title: "C" }],
  ])("returns 400 with %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["A", "B"]);

    const res = await rename(club, alice, body);

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["A", "B"]);
  });

  it("returns 400 once nominations are open", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["A"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);

    const res = await rename(club, alice, { awardTitle: "A", title: "B" });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["A"]);
  });
});

describe("DELETE /api/club/:clubSlug/awards/:year/category", () => {
  it.each(["Drop", "Best Villain", "Best Film (Animated)", "Sci-Fi/Fantasy", "100% Fun"])(
    "removes just the category titled %s",
    async (title) => {
      const alice = await signIn("alice");
      const club = await createClub(alice);
      await createAwardsYear(club, alice, YEAR, ["Keep", title]);

      const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}/category`, {
        query: { awardTitle: title },
        as: alice,
      });

      expect(res.statusCode).toBe(200);
      expect(await categoryTitles(club)).toStrictEqual(["Keep"]);
    },
  );

  it("returns 400 without a title", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Keep"]);

    const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}/category`, { as: alice });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["Keep"]);
  });

  it("returns 400 once nominations are open", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Keep", "Drop"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);

    const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}/category`, {
      query: { awardTitle: "Drop" },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await categoryTitles(club)).toStrictEqual(["Keep", "Drop"]);
  });
});

describe("POST /api/club/:clubSlug/awards/:year/nomination", () => {
  it("creates a nomination attributed to the signed-in member", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/nomination`, {
      body: { awardTitle: "Best Picture", nomineeId: 27 },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const awards = await awardsOf(club);
    expect(awards.body.awards[0].nominations).toHaveLength(1);
    expect(awards.body.awards[0].nominations[0]).toMatchObject({
      nomineeId: 27,
      nominatedBy: [alice.userId],
      ranking: {},
    });
  });

  it("adds a second nominator to an existing nomination", async () => {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, bob, YEAR, "Best Picture", 27);

    await nominate(club, alice, YEAR, "Best Picture", 27);

    expect(await nominees(club)).toStrictEqual({ 27: [bob.userId, alice.userId] });
  });

  it("leaves other categories untouched", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture", "Best Score"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);

    await nominate(club, alice, YEAR, "Best Picture", 27);

    const awards = await awardsOf(club);
    expect(awards.body.awards[1].nominations).toStrictEqual([]);
  });

  it("refuses a movie the member already nominated in that category", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/nomination`, {
      body: { awardTitle: "Best Picture", nomineeId: 27 },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await nominees(club)).toStrictEqual({ 27: [alice.userId] });
  });

  it("refuses a nomination past the per-member limit", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await nominate(club, alice, YEAR, "Best Picture", 2);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/nomination`, {
      body: { awardTitle: "Best Picture", nomineeId: 3 },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(Object.keys(await nominees(club))).toStrictEqual(["1", "2"]);
  });

  it("returns 400 before nominations open", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/nomination`, {
      body: { awardTitle: "Best Picture", nomineeId: 27 },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await nominees(club)).toStrictEqual({});
  });

  it.each([
    ["no body", undefined],
    ["a nomineeId that is not a number", { awardTitle: "Best Picture", nomineeId: "27" }],
    ["a category that does not exist", { awardTitle: "Best Sound", nomineeId: 27 }],
  ])("returns 400 with %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/nomination`, {
      body,
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await awardsOf(club)).body.awards[0].nominations).toStrictEqual([]);
  });
});

describe("DELETE /api/club/:clubSlug/awards/:year/nomination/:nomineeId", () => {
  it("drops the signed-in member but keeps the nomination for the others", async () => {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);
    await nominate(club, bob, YEAR, "Best Picture", 27);

    const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}/nomination/27`, {
      query: { awardTitle: "Best Picture" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(await nominees(club)).toStrictEqual({ 27: [bob.userId] });
  });

  it("removes the nomination entirely once its last nominator leaves", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);

    await api.delete(`/api/club/${club.slug}/awards/${YEAR}/nomination/27`, {
      query: { awardTitle: "Best Picture" },
      as: alice,
    });

    expect(await nominees(club)).toStrictEqual({});
  });

  it("cannot withdraw another member's nomination", async () => {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);

    await api.delete(`/api/club/${club.slug}/awards/${YEAR}/nomination/27`, {
      query: { awardTitle: "Best Picture", userId: alice.userId },
      as: bob,
    });

    expect(await nominees(club)).toStrictEqual({ 27: [alice.userId] });
  });

  it("returns 400 when the awardTitle query parameter is missing", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);

    const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}/nomination/27`, {
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await nominees(club)).toStrictEqual({ 27: [alice.userId] });
  });

  it("returns 400 once voting has started", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 27);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);

    const res = await api.delete(`/api/club/${club.slug}/awards/${YEAR}/nomination/27`, {
      query: { awardTitle: "Best Picture" },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(await nominees(club)).toStrictEqual({ 27: [alice.userId] });
  });
});

describe("nominations reopened after voting", () => {
  /** Best Picture with nominees 1 and 2, ranked by alice, back in nominations. */
  async function reopenedYear() {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture", "Best Score"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await nominate(club, bob, YEAR, "Best Picture", 2);
    await nominate(club, alice, YEAR, "Best Score", 3);
    await nominate(club, bob, YEAR, "Best Score", 4);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);
    await rankAward(club, alice, YEAR, "Best Picture", [2, 1]);
    await rankAward(club, alice, YEAR, "Best Score", [3, 4]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    return { alice, bob, club };
  }

  const ballots = async (club: SeededClub) =>
    (await awardsOf(club)).body.awards.map((award) =>
      award.nominations.map((nomination) => nomination.ranking),
    );

  it("clears a category's ballots once a new nominee joins it, and only that category's", async () => {
    const { alice, bob, club } = await reopenedYear();

    await nominate(club, bob, YEAR, "Best Picture", 5);

    expect(await ballots(club)).toStrictEqual([
      [{}, {}, {}],
      [{ [alice.userId]: 1 }, { [alice.userId]: 2 }],
    ]);
  });

  it("clears a category's ballots once a nominee drops out of it", async () => {
    const { bob, club } = await reopenedYear();

    await api.delete(`/api/club/${club.slug}/awards/${YEAR}/nomination/2`, {
      query: { awardTitle: "Best Picture" },
      as: bob,
    });

    expect((await ballots(club))[0]).toStrictEqual([{}]);
  });

  it("keeps the ballots when a member backs a movie already nominated", async () => {
    const { alice, bob, club } = await reopenedYear();

    await nominate(club, bob, YEAR, "Best Picture", 1);

    expect((await ballots(club))[0]).toStrictEqual([{ [alice.userId]: 2 }, { [alice.userId]: 1 }]);
  });
});

describe("POST /api/club/:clubSlug/awards/:year/ranking", () => {
  /** A year in voting with three nominees for Best Picture. */
  async function votingYear() {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await nominate(club, alice, YEAR, "Best Picture", 2);
    await nominate(club, bob, YEAR, "Best Picture", 3);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);
    return { alice, bob, club };
  }

  it("records the signed-in member's ranking as the position of each movie", async () => {
    const { alice, club } = await votingYear();

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/ranking`, {
      body: { awardTitle: "Best Picture", nominees: [3, 1, 2] },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const awards = await awardsOf(club);
    expect(awards.body.awards[0].nominations.map((nomination) => nomination.ranking)).toStrictEqual(
      [{ [alice.userId]: 2 }, { [alice.userId]: 3 }, { [alice.userId]: 1 }],
    );
  });

  it("keeps other voters' rankings", async () => {
    const { alice, bob, club } = await votingYear();
    await rankAward(club, bob, YEAR, "Best Picture", [1, 2, 3]);

    await rankAward(club, alice, YEAR, "Best Picture", [3, 2, 1]);

    const awards = await awardsOf(club);
    expect(awards.body.awards[0].nominations[0].ranking).toStrictEqual({
      [bob.userId]: 1,
      [alice.userId]: 3,
    });
  });

  it.each([
    ["no body", undefined],
    ["nominees that are not numbers", { awardTitle: "Best Picture", nominees: ["a"] }],
    ["a ballot missing a nominee", { awardTitle: "Best Picture", nominees: [3, 1] }],
    ["a ballot naming a nominee twice", { awardTitle: "Best Picture", nominees: [1, 1, 2] }],
    ["a category that does not exist", { awardTitle: "Best Sound", nominees: [1, 2, 3] }],
  ])("returns 400 with %s", async (_label, body) => {
    const { alice, club } = await votingYear();

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/ranking`, {
      body,
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    const awards = await awardsOf(club);
    expect(awards.body.awards[0].nominations.map((nomination) => nomination.ranking)).toStrictEqual(
      [{}, {}, {}],
    );
  });

  it("returns 400 outside of voting", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/ranking`, {
      body: { awardTitle: "Best Picture", nominees: [1] },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
  });
});

describe("POST /api/club/:clubSlug/awards/:year/reveal", () => {
  /** A ceremony with two categories, each with a lone nominee. */
  async function ceremonyYear() {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture", "Best Score"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    for (const member of [alice, bob]) {
      await nominate(club, member, YEAR, "Best Picture", 1);
      await nominate(club, member, YEAR, "Best Score", 2);
    }
    await setAwardsStep(club, alice, YEAR, AwardsStep.Presentation);
    return { alice, bob, club };
  }
  const reveal = (club: SeededClub, as: TestSession, awardTitle: string) =>
    api.post(`/api/club/${club.slug}/awards/${YEAR}/reveal`, { body: { awardTitle }, as });

  it("reveals winners to the whole club, in the order members reveal them", async () => {
    const { alice, bob, club } = await ceremonyYear();

    expect((await reveal(club, alice, "Best Score")).statusCode).toBe(200);
    expect((await reveal(club, bob, "Best Picture")).statusCode).toBe(200);

    expect((await awardsOf(club)).body.revealed).toStrictEqual(["Best Score", "Best Picture"]);
  });

  it("accepts two members revealing the same winner", async () => {
    const { alice, bob, club } = await ceremonyYear();
    await reveal(club, alice, "Best Picture");

    expect((await reveal(club, bob, "Best Picture")).statusCode).toBe(200);
    expect((await awardsOf(club)).body.revealed).toStrictEqual(["Best Picture"]);
  });

  it("ends the ceremony only once every winner is out", async () => {
    const { alice, bob, club } = await ceremonyYear();
    const finish = () =>
      api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
        body: { step: AwardsStep.Completed },
        as: bob,
      });
    await reveal(club, alice, "Best Picture");

    expect((await finish()).statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Presentation);

    await reveal(club, alice, "Best Score");

    expect((await finish()).statusCode).toBe(200);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Completed);
  });

  it.each([
    ["no body", undefined],
    ["a category that does not exist", { awardTitle: "Best Sound" }],
  ])("returns 400 with %s", async (_label, body) => {
    const { alice, club } = await ceremonyYear();

    const res = await api.post(`/api/club/${club.slug}/awards/${YEAR}/reveal`, { body, as: alice });

    expect(res.statusCode).toBe(400);
    expect((await awardsOf(club)).body.revealed).toStrictEqual([]);
  });

  it("returns 400 before the ceremony", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    expect((await reveal(club, alice, "Best Picture")).statusCode).toBe(400);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    expect((await reveal(club, bob, "Best Picture")).statusCode).toBe(401);
  });
});

describe("PUT /api/club/:clubSlug/awards/:year/step", () => {
  it("advances the awards to the next step", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Nominations },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Nominations);
  });

  it("reopens nominations from voting, keeping every ballot", async () => {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await nominate(club, bob, YEAR, "Best Picture", 2);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);
    await rankAward(club, alice, YEAR, "Best Picture", [2, 1]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Nominations },
      as: bob,
    });

    expect(res.statusCode).toBe(200);
    const awards = await awardsOf(club);
    expect(awards.body.step).toBe(AwardsStep.Nominations);
    expect(awards.body.awards[0].nominations.map((nomination) => nomination.ranking)).toStrictEqual(
      [{ [alice.userId]: 2 }, { [alice.userId]: 1 }],
    );
  });

  it("goes back to categories while members are still nominating, keeping their picks", async () => {
    const { alice, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.CategorySelect },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.CategorySelect);
    expect(await nominees(club)).toStrictEqual({ 1: [alice.userId] });
  });

  it("refuses to go back once the ceremony has started", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Presentation);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Ratings },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Presentation);
  });

  it("refuses to start voting until every member has nominated in every category", async () => {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture", "Best Score"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await nominate(club, alice, YEAR, "Best Score", 2);
    await nominate(club, bob, YEAR, "Best Picture", 1);

    const blocked = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Ratings },
      as: alice,
    });

    expect(blocked.statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Nominations);

    await nominate(club, bob, YEAR, "Best Score", 2);

    const opened = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Ratings },
      as: alice,
    });

    expect(opened.statusCode).toBe(200);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Ratings);
  });

  it("refuses to start the ceremony until every member has voted", async () => {
    const { alice, bob, club } = await clubWithTwoMembers();
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Picture", 1);
    await nominate(club, bob, YEAR, "Best Picture", 2);
    await setAwardsStep(club, alice, YEAR, AwardsStep.Ratings);
    await rankAward(club, alice, YEAR, "Best Picture", [1, 2]);

    const blocked = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Presentation },
      as: alice,
    });

    expect(blocked.statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Ratings);

    await rankAward(club, bob, YEAR, "Best Picture", [2, 1]);

    const started = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Presentation },
      as: alice,
    });

    expect(started.statusCode).toBe(200);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.Presentation);
  });

  it("refuses to skip a step", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Presentation },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.CategorySelect);
  });

  it("refuses to open nominations with no categories", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Nominations },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.CategorySelect);
  });

  it.each([
    ["no body", undefined],
    ["a step that is not a number", { step: "Presentation" }],
    ["a step that does not exist", { step: 9 }],
  ])("returns 400 with %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, { body, as: alice });

    expect(res.statusCode).toBe(400);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.CategorySelect);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    await createAwardsYear(club, alice, YEAR, ["Best Picture"]);

    const res = await api.put(`/api/club/${club.slug}/awards/${YEAR}/step`, {
      body: { step: AwardsStep.Nominations },
      as: bob,
    });

    expect(res.statusCode).toBe(401);
    expect((await awardsOf(club)).body.step).toBe(AwardsStep.CategorySelect);
  });
});

describe("actor and director awards", () => {
  it("lists actors and directors from the year's reviewed movies", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await addReviewedWork(club, alice, {
      title: "Parasite",
      externalId: "496243",
      addedDate: new Date(Date.UTC(YEAR, 5, 15)),
    });

    const res = await api.get<AwardYearPeople>(`/api/club/${club.slug}/awards/${YEAR}/people`);

    expect(res.statusCode).toBe(200);
    expect(res.body.actors.length).toBeGreaterThan(0);
    expect(res.body.directors.length).toBeGreaterThan(0);
    expect(res.body.actors[0].credits[0].movieTitle).toBe("Parasite");
    expect(res.body.directors[0].credits[0].movieTitle).toBe("Parasite");
  });

  it("supports creating, nominating, hydrating, and ranking an Actor category", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await addReviewedWork(club, alice, {
      title: "Parasite",
      externalId: "496243",
      addedDate: new Date(Date.UTC(YEAR, 5, 15)),
    });
    const opened = await api.post(`/api/club/${club.slug}/awards`, {
      body: {
        year: YEAR,
        categories: [{ title: "Best Actor", nomineeType: AwardNomineeType.Actor }],
      },
      as: alice,
    });
    expect(opened.statusCode).toBe(200);

    const people = await api.get<AwardYearPeople>(`/api/club/${club.slug}/awards/${YEAR}/people`);
    const [firstActor] = people.body.actors;
    expect(firstActor).toBeDefined();

    await setAwardsStep(club, alice, YEAR, AwardsStep.Nominations);
    await nominate(club, alice, YEAR, "Best Actor", firstActor.personId);

    failOnRequest("get", `${TMDB}/person/:id`);
    const loaded = await awardsOf(club);
    expect(loaded.body.awards[0]).toMatchObject({
      title: "Best Actor",
      nomineeType: AwardNomineeType.Actor,
      nominations: [
        {
          nomineeId: firstActor.personId,
          title: firstActor.name,
          subtitle: "Parasite",
          nominatedBy: [alice.userId],
        },
      ],
    });

    // Stepping back to Categories locks the type once nominations exist.
    await setAwardsStep(club, alice, YEAR, AwardsStep.CategorySelect);
    const blocked = await api.put(`/api/club/${club.slug}/awards/${YEAR}/category/name`, {
      body: {
        awardTitle: "Best Actor",
        title: "Best Actor",
        nomineeType: AwardNomineeType.Director,
      },
      as: alice,
    });
    expect(blocked.statusCode).toBe(400);
  });
});
