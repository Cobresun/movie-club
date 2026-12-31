import { waitFor } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type Member } from "../../../../lib/types/club";
import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import { useStatisticsData } from "../composables/useStatisticsData";
import { server } from "@/mocks/server";
import { withSetup } from "@/tests/utils";

const members = [
  { id: "1", email: "dev@email.com", name: "dev" },
  { id: "2", email: "user@email.com", name: "user" },
];

function score(id: string, value: number) {
  return { id, created_date: "2024-05-01T00:00:00.000Z", score: value };
}

/** A reviews-list row as the API serves it, with summary movie metadata. */
function movieReview(overrides: Partial<DetailedReviewListItem> = {}): DetailedReviewListItem {
  return {
    id: "work-movie",
    title: "Inception",
    type: WorkType.MOVIE,
    createdDate: "2024-05-01T00:00:00.000Z",
    externalId: "27205",
    scores: { "1": score("r1", 8), "2": score("r2", 6), average: score("average", 7) },
    externalData: {
      kind: "movie",
      majorCastNames: [],
      directors: [],
      genres: ["Science Fiction"],
      production_companies: ["Warner Bros."],
      production_countries: ["United States of America"],
    },
    ...overrides,
  };
}

function bookReview(overrides: Partial<DetailedReviewListItem> = {}): DetailedReviewListItem {
  return {
    id: "work-book",
    title: "Dune",
    type: WorkType.BOOK,
    createdDate: "2024-06-01T00:00:00.000Z",
    externalId: "olid-1",
    scores: { "1": score("r3", 9), average: score("average", 9) },
    ...overrides,
  };
}

/**
 * Runs the composable against a club's reviews and settles its queries.
 *
 * The widget specs cover what a reader sees; what is left here is the shaping
 * the composable does before any widget gets a row — dropping works nothing
 * can be computed from.
 */
async function renderStats(reviews: DetailedReviewListItem[]) {
  server.use(
    http.get("/api/club/:id/list/reviews", () =>
      HttpResponse.json<DetailedReviewListItem[]>(reviews),
    ),
    http.get("/api/club/:id/members", () => HttpResponse.json<Member[]>(members)),
  );

  const { result } = withSetup(() => useStatisticsData());

  await waitFor(() => {
    expect(result.loading.value).toBe(false);
  });
  return result;
}

describe("useStatisticsData", () => {
  it("reports no reviews for an empty club", async () => {
    const stats = await renderStats([]);

    expect(stats.hasReviews.value).toBe(false);
    expect(stats.workData.value).toStrictEqual([]);
  });

  it("carries a movie's genres and metadata onto its stats row", async () => {
    const stats = await renderStats([movieReview()]);

    const [work] = stats.workData.value;
    expect(work?.title).toBe("Inception");
    expect(work?.externalData).toMatchObject({ kind: "movie", genres: ["Science Fiction"] });
    expect(work?.average).toBe(7);
  });

  it("keeps a book with no external metadata — book stats are score-only", async () => {
    const stats = await renderStats([bookReview({ externalData: undefined })]);

    expect(stats.workData.value.map((w) => w.title)).toStrictEqual(["Dune"]);
  });

  it("drops a movie with no external metadata, which movie stats depend on", async () => {
    const stats = await renderStats([movieReview({ externalData: undefined }), bookReview()]);

    expect(stats.workData.value.map((w) => w.title)).toStrictEqual(["Dune"]);
  });

  it("drops works nobody has scored", async () => {
    const stats = await renderStats([movieReview({ scores: {} })]);

    expect(stats.hasReviews.value).toBe(false);
  });

  it("excludes the synthetic average from per-member scores", async () => {
    const stats = await renderStats([movieReview()]);

    expect(stats.workData.value[0]?.userScores).toStrictEqual({ "1": 8, "2": 6 });
  });

  it("exposes the club's members alongside the work data", async () => {
    const stats = await renderStats([movieReview()]);

    expect(stats.members.value.map((m) => m.name)).toStrictEqual(["dev", "user"]);
  });
});
