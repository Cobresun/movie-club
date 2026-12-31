import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type ClubPreview } from "../../../../lib/types/club";
import { ClubType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import SharedStatisticsView from "../views/SharedStatisticsView.vue";
import { SCORED_MOVIE_REVIEW } from "./fixtures";
import club from "@/mocks/data/club";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

vi.mock("ag-charts-vue3", () => import("@/mocks/agCharts"));

mockIntersectionObserver();

const noReviews = () =>
  http.get("/api/club/:id/list/reviews", () => HttpResponse.json<DetailedReviewListItem[]>([]));

const bookClub = () =>
  http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>({ ...club, type: ClubType.BOOK }));

const scoredReviews = () =>
  http.get("/api/club/:id/list/reviews", () =>
    HttpResponse.json<DetailedReviewListItem[]>([SCORED_MOVIE_REVIEW]),
  );

describe("SharedStatisticsView", () => {
  it("heads the page with the club's name", async () => {
    server.use(scoredReviews());
    render(SharedStatisticsView);

    await expect(screen.findByText("Test club")).resolves.toBeInTheDocument();
    expect(screen.getByText("Statistics")).toBeInTheDocument();
  });

  it("renders the statistics widgets for a public visitor", async () => {
    server.use(scoredReviews());
    render(SharedStatisticsView);

    await expect(screen.findByText("movie watched all time")).resolves.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scores" })).toBeInTheDocument();
  });

  it("offers no share button, unlike the members-only view", async () => {
    server.use(scoredReviews());
    render(SharedStatisticsView);

    await screen.findByText("movie watched all time");
    expect(screen.queryByRole("button", { name: "Share statistics" })).not.toBeInTheDocument();
  });

  it("shows a visitor-facing empty state for a club with no reviews", async () => {
    server.use(noReviews());
    render(SharedStatisticsView);

    await expect(screen.findByText("No Statistics Yet")).resolves.toBeInTheDocument();
    expect(
      screen.getByText("Statistics will appear once this club has reviewed some movies."),
    ).toBeInTheDocument();
    // The public page has nothing to send a non-member to.
    expect(screen.queryByRole("button", { name: /Go to Reviews/ })).not.toBeInTheDocument();
  });

  it("uses the club's own noun in the empty state", async () => {
    server.use(noReviews(), bookClub());
    render(SharedStatisticsView);

    await expect(
      screen.findByText("Statistics will appear once this club has reviewed some books."),
    ).resolves.toBeInTheDocument();
  });

  it("falls back to the slug when the club fails to load", async () => {
    server.use(
      noReviews(),
      http.get("/api/club/:id", () => new HttpResponse(null, { status: 500 })),
    );
    render(SharedStatisticsView);

    await expect(screen.findByText("test-club")).resolves.toBeInTheDocument();
  });

  it("invites a logged-out visitor to start their own club", async () => {
    server.use(scoredReviews());
    render(SharedStatisticsView);

    expect(await screen.findByRole("link", { name: "Start your own club" })).toHaveAttribute(
      "href",
      "/newClub?utm_source=share&utm_medium=statistics&utm_campaign=start_club",
    );
  });
});
