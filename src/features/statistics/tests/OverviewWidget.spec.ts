import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/vue";

import { ClubType } from "../../../../lib/types/generated/db";
import OverviewWidget from "../components/OverviewWidget.vue";
import { makeBook, makeExternalBook, makeExternalMovie, makeMovie } from "./fixtures";
import { chartOptions } from "@/mocks/agCharts";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

vi.mock("ag-charts-vue3", () => import("@/mocks/agCharts"));

mockIntersectionObserver();

const movies = (...runtimes: number[]) =>
  runtimes.map((runtime, index) =>
    makeMovie({ id: String(index), externalData: makeExternalMovie({ runtime }) }),
  );

const row = (name: string) => within(screen.getByRole("group", { name }));

describe("OverviewWidget", () => {
  it("counts the works with the movie club's label and icon", () => {
    render(OverviewWidget, { props: { workData: movies(90, 120), clubType: ClubType.MOVIE } });

    expect(row("Movies in 2024").getByText("2")).toBeInTheDocument();
    expect(row("Movies in 2024").getByText("movies watched")).toBeInTheDocument();
  });

  it("counts the works with the book club's label", () => {
    render(OverviewWidget, {
      props: { workData: [makeBook({ id: "a" }), makeBook({ id: "b" })], clubType: ClubType.BOOK },
    });

    expect(row("Books in 2024").getByText("2")).toBeInTheDocument();
    expect(row("Books in 2024").getByText("books read")).toBeInTheDocument();
  });

  it("sums runtimes into hours and minutes for a movie club", () => {
    render(OverviewWidget, { props: { workData: movies(90, 45), clubType: ClubType.MOVIE } });

    expect(row("Movies in 2024").getByText("2h 15m")).toBeInTheDocument();
  });

  it("omits the day count until the club passes 24 hours of watch time", () => {
    render(OverviewWidget, { props: { workData: movies(120), clubType: ClubType.MOVIE } });

    expect(row("Movies in 2024").getByText("watch time")).toBeInTheDocument();
    expect(screen.queryByText(/day/)).not.toBeInTheDocument();
  });

  it("adds a rounded day count once watch time exceeds 24 hours", () => {
    // 30 × 120 min = 60h → 3 days (rounded from 2.5).
    render(OverviewWidget, {
      props: { workData: movies(...Array<number>(30).fill(120)), clubType: ClubType.MOVIE },
    });

    expect(row("Movies in 2024").getByText("60h 0m")).toBeInTheDocument();
    expect(row("Movies in 2024").getByText(/\(3 days\)/)).toBeInTheDocument();
  });

  it("singularizes a one-day watch time", () => {
    // 13 × 120 min = 26h → "1 day", the boundary just past 24 hours.
    render(OverviewWidget, {
      props: { workData: movies(...Array<number>(13).fill(120)), clubType: ClubType.MOVIE },
    });

    expect(row("Movies in 2024").getByText(/\(1 day\)/)).toBeInTheDocument();
  });

  it("treats a movie with no runtime as zero rather than NaN", () => {
    render(OverviewWidget, {
      props: {
        workData: [
          makeMovie({ id: "1", externalData: makeExternalMovie({ runtime: undefined }) }),
          makeMovie({ id: "2", externalData: makeExternalMovie({ runtime: 100 }) }),
        ],
        clubType: ClubType.MOVIE,
      },
    });

    expect(row("Movies in 2024").getByText("1h 40m")).toBeInTheDocument();
  });

  it("shows no watch-time tile for a book club", () => {
    render(OverviewWidget, { props: { workData: [makeBook()], clubType: ClubType.BOOK } });

    expect(screen.queryByText(/watch time/)).not.toBeInTheDocument();
  });

  it("sums page counts for a book club, with thousands separators", () => {
    render(OverviewWidget, {
      props: {
        workData: [
          makeBook({ id: "1", externalData: makeExternalBook({ numberOfPages: 800 }) }),
          makeBook({ id: "2", externalData: makeExternalBook({ numberOfPages: 450 }) }),
        ],
        clubType: ClubType.BOOK,
      },
    });

    expect(row("Books in 2024").getByText("1,250")).toBeInTheDocument();
    expect(row("Books in 2024").getByText("pages read")).toBeInTheDocument();
  });

  it("hides the pages tile when no book carries a page count", () => {
    render(OverviewWidget, {
      props: { workData: [makeBook(), makeBook({ id: "b2" })], clubType: ClubType.BOOK },
    });

    expect(screen.queryByText(/pages read/)).not.toBeInTheDocument();
  });

  it("shows the selected year beside the all-time totals", async () => {
    const user = userEvent.setup();
    render(OverviewWidget, {
      props: {
        workData: [
          makeMovie({ id: "1", createdDate: "2025-03-01T00:00:00.000Z" }),
          makeMovie({ id: "2", createdDate: "2025-06-01T00:00:00.000Z" }),
          makeMovie({ id: "3", createdDate: "2026-02-01T00:00:00.000Z" }),
        ],
        clubType: ClubType.MOVIE,
      },
    });

    expect(screen.getByRole("tab", { name: "2026", selected: true })).toBeInTheDocument();
    expect(row("Movies in 2026").getByText("1")).toBeInTheDocument();
    expect(row("Movies in 2026").getByText(/1 fewer than 2025 \(2\)/)).toBeInTheDocument();
    expect(row("Movies all time").getByText("3")).toBeInTheDocument();
    expect(row("Movies all time").getByText("6h 0m")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "2025" }));

    expect(row("Movies in 2025").getByText("2")).toBeInTheDocument();
    expect(row("Movies in 2025").getByText("4h 0m")).toBeInTheDocument();
    expect(row("Movies all time").getByText("3")).toBeInTheDocument();
  });

  it("follows the selected year with its best work and monthly chart", async () => {
    const user = userEvent.setup();
    render(OverviewWidget, {
      props: {
        workData: [
          makeMovie({
            id: "1",
            title: "Heat",
            average: 9,
            createdDate: "2025-03-01T00:00:00.000Z",
          }),
          makeMovie({
            id: "2",
            title: "Cats",
            average: 2,
            createdDate: "2025-06-01T00:00:00.000Z",
          }),
          makeMovie({
            id: "3",
            title: "Dune",
            average: 8,
            createdDate: "2026-02-01T00:00:00.000Z",
          }),
        ],
        clubType: ClubType.MOVIE,
      },
    });

    expect(screen.getByText("Best of 2026")).toBeInTheDocument();
    expect(screen.getByText("Dune")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "2025" }));

    expect(screen.getByText("Best of 2025")).toBeInTheDocument();
    expect(screen.getByText("Heat")).toBeInTheDocument();
    expect(screen.queryByText("Cats")).not.toBeInTheDocument();
    expect(chartOptions(screen.getByRole("img", { name: "chart" })).data).toContainEqual({
      month: "Mar",
      count: 1,
    });
  });

  it("offers no year picker when the club has reviewed in only one year", () => {
    render(OverviewWidget, { props: { workData: movies(90), clubType: ClubType.MOVIE } });

    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(row("Movies in 2024").getByText("1")).toBeInTheDocument();
    expect(row("Movies all time").getByText("1")).toBeInTheDocument();
  });

  it("tells a member how many works they rated, for the year and all time", () => {
    render(OverviewWidget, {
      props: {
        workData: [
          makeMovie({ id: "1", userScores: { me: 8 } }),
          makeMovie({ id: "2", userScores: { other: 6 } }),
          makeMovie({ id: "3", createdDate: "2023-01-01T00:00:00.000Z", userScores: { me: 5 } }),
        ],
        clubType: ClubType.MOVIE,
        currentUserId: "me",
      },
    });

    expect(row("Movies in 2024").getByText(/you rated 1/)).toBeInTheDocument();
    expect(row("Movies all time").getByText("you rated 2")).toBeInTheDocument();
  });

  it("says nothing about the viewer when they rated nothing in the club", () => {
    render(OverviewWidget, {
      props: { workData: movies(90), clubType: ClubType.MOVIE, currentUserId: "visitor" },
    });

    expect(screen.queryByText(/you rated/)).not.toBeInTheDocument();
  });

  it("reports zero works for an empty club", () => {
    render(OverviewWidget, { props: { workData: [], clubType: ClubType.MOVIE } });

    expect(row("Movies all time").getByText("0")).toBeInTheDocument();
    expect(row("Movies all time").getByText("0h 0m")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
});
