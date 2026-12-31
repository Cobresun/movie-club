import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";
import { useRouter } from "vue-router";

import { type ClubPreview } from "../../../../lib/types/club";
import { ClubType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import StatisticsView from "../views/StatisticsView.vue";
import { SCORED_MOVIE_REVIEW } from "./fixtures";
import club from "@/mocks/data/club";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

vi.mock("ag-charts-vue3", () => import("@/mocks/agCharts"));

mockIntersectionObserver();

const noReviews = () =>
  http.get("/api/club/:id/list/reviews", () => HttpResponse.json<DetailedReviewListItem[]>([]));

const scoredReviews = () =>
  http.get("/api/club/:id/list/reviews", () =>
    HttpResponse.json<DetailedReviewListItem[]>([SCORED_MOVIE_REVIEW]),
  );

const bookClub = () =>
  http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>({ ...club, type: ClubType.BOOK }));

describe("StatisticsView", () => {
  it("renders the statistics widgets once the club's reviews load", async () => {
    server.use(scoredReviews());
    render(StatisticsView);

    await expect(screen.findByText("movie watched all time")).resolves.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scores" })).toBeInTheDocument();
  });

  describe("Club Wrapped", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** Where the Wrapped card sits relative to the first statistics widget. */
    const wrappedOffsetFromScores = () => {
      const headings = screen.getAllByRole("heading");
      return (
        headings.indexOf(screen.getByRole("heading", { name: "Club Wrapped" })) -
        headings.indexOf(screen.getByRole("heading", { name: "Scores" }))
      );
    };

    it("links to the club's Wrapped for each year it reviewed in", async () => {
      server.use(scoredReviews());
      render(StatisticsView);

      expect(await screen.findByRole("heading", { name: "Club Wrapped" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "2024 Wrapped" })).toBeInTheDocument();
    });

    it("sits below the statistics for most of the year", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2025-03-01T12:00:00.000Z"));
      server.use(scoredReviews());
      render(StatisticsView);

      await screen.findByRole("heading", { name: "Scores" });
      expect(wrappedOffsetFromScores()).toBeGreaterThan(0);
      expect(screen.getByText("Each year's highlights as shareable story cards.")).toBeVisible();
    });

    it("leads the page and announces the new year's Wrapped in early January", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2025-01-05T12:00:00.000Z"));
      server.use(scoredReviews());
      render(StatisticsView);

      await screen.findByRole("heading", { name: "Scores" });
      expect(wrappedOffsetFromScores()).toBeLessThan(0);
      expect(screen.getByText(/Your 2024 Wrapped is out/)).toBeVisible();
    });

    it("announces nothing new in January when the club scored nothing last year", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-01-05T12:00:00.000Z"));
      server.use(scoredReviews());
      render(StatisticsView);

      await screen.findByRole("heading", { name: "Scores" });
      expect(wrappedOffsetFromScores()).toBeGreaterThan(0);
      expect(screen.queryByText(/Wrapped is out/)).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "2024 Wrapped" })).toBeInTheDocument();
    });
  });

  it("shows the page header while loading", () => {
    render(StatisticsView);

    expect(screen.getByText("Statistics")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share statistics" })).not.toBeInTheDocument();
  });

  it("prompts an empty club to add its first review", async () => {
    server.use(noReviews());
    render(StatisticsView);

    await expect(screen.findByText("No Statistics Yet")).resolves.toBeInTheDocument();
    expect(
      screen.getByText(/Statistics will appear once your club has reviewed some movies/),
    ).toBeInTheDocument();
  });

  it("uses the club's own noun in the empty state", async () => {
    server.use(noReviews(), bookClub());
    render(StatisticsView);

    await expect(
      screen.findByText(/Statistics will appear once your club has reviewed some books/),
    ).resolves.toBeInTheDocument();
  });

  it("sends an empty club to the reviews page", async () => {
    server.use(noReviews());
    const { user } = render(StatisticsView);

    await user.click(await screen.findByRole("button", { name: /Go to Reviews/ }));

    const router = vi.mocked(useRouter());
    expect(router.push.mock.calls).toContainEqual([{ name: "Reviews" }]);
  });

  it("offers no share button for an empty club", async () => {
    server.use(noReviews());
    render(StatisticsView);

    await screen.findByText("No Statistics Yet");
    expect(screen.queryByRole("button", { name: "Share statistics" })).not.toBeInTheDocument();
  });

  it("copies the public statistics link when sharing", async () => {
    server.use(scoredReviews());
    const { user } = render(StatisticsView);

    // `userEvent.setup()` (inside render) installs the clipboard jsdom lacks,
    // so the link can be read back the way a user would paste it. jsdom's
    // desktop user agent keeps useShare on the copy-to-clipboard path.
    await user.click(await screen.findByRole("button", { name: "Share statistics" }));

    await expect(navigator.clipboard.readText()).resolves.toBe(
      `${window.location.origin}/share/club/test-club/statistics`,
    );
  });

  it("shows an empty state when the reviews request fails", async () => {
    server.use(
      http.get("/api/club/:id/list/reviews", () => new HttpResponse(null, { status: 500 })),
    );
    render(StatisticsView);

    await expect(screen.findByText("No Statistics Yet")).resolves.toBeInTheDocument();
  });
});
