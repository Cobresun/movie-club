import { screen } from "@testing-library/vue";

import { ClubType, WorkType } from "../../../../lib/types/generated/db";
import { type TvData } from "../types";
import InsightsView from "../views/InsightsView.vue";
import {
  makeExternalBook,
  makeExternalMovie,
  makeHistogram,
  makeMember,
  makeMovie,
  makeBook,
} from "./fixtures";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

vi.mock("ag-charts-vue3", () => import("@/mocks/agCharts"));

mockIntersectionObserver();

const members = [
  makeMember({ id: "m1", name: "Ada" }),
  makeMember({ id: "m2", name: "Alan" }),
  makeMember({ id: "m3", name: "Grace" }),
];

const histogramData = makeHistogram(["m1", "m2", "m3"]);

const movieData = [
  makeMovie({
    id: "1",
    title: "Dune",
    average: 8,
    genres: ["Sci-Fi"],
    userScores: { m1: 9, m2: 8, m3: 7 },
    externalData: makeExternalMovie({ vote_average: 6, release_date: "2021-10-22" }),
  }),
  makeMovie({
    id: "2",
    title: "Arrival",
    average: 7,
    genres: ["Sci-Fi"],
    userScores: { m1: 8, m2: 7, m3: 6 },
    externalData: makeExternalMovie({ vote_average: 8, release_date: "2016-11-11" }),
  }),
  // Taste similarity needs three works every pair has both scored before it
  // has anything to rank.
  makeMovie({
    id: "3",
    title: "Solaris",
    average: 6,
    genres: ["Sci-Fi"],
    userScores: { m1: 7, m2: 6, m3: 5 },
    externalData: makeExternalMovie({ vote_average: 7, release_date: "1972-03-20" }),
  }),
];

const bookData = [
  makeBook({
    id: "b1",
    title: "Dune",
    average: 9,
    userScores: { m1: 9, m2: 9, m3: 9 },
    externalData: makeExternalBook({ authors: ["Frank Herbert"], subjects: ["Science Fiction"] }),
  }),
  makeBook({
    id: "b2",
    title: "Kindred",
    average: 7,
    userScores: { m1: 7, m2: 7, m3: 7 },
    externalData: makeExternalBook({ authors: ["Octavia Butler"], subjects: ["Science Fiction"] }),
  }),
];

const headings = (level: number) =>
  screen.getAllByRole("heading", { level }).map((heading) => heading.textContent?.trim());

describe("InsightsView", () => {
  it("orders a movie club's page into sections", () => {
    render(InsightsView, {
      props: { workData: movieData, members, histogramData, clubType: ClubType.MOVIE },
    });

    expect(headings(2)).toStrictEqual(["Highs and lows", "How we score", "Genres and people"]);
    expect(headings(3)).toStrictEqual([
      "Overview",
      "Ranked movies",
      "Club vs TMDB",
      "Members",
      "Taste matches",
      "Scores",
      "Genres",
    ]);
  });

  it("gives a book club its own sections and copy", () => {
    render(InsightsView, {
      props: { workData: bookData, members, histogramData, clubType: ClubType.BOOK },
    });

    expect(headings(2)).toStrictEqual(["Highs and lows", "How we score", "Subjects and authors"]);
    expect(headings(3)).toStrictEqual([
      "Overview",
      "Ranked books",
      "Members",
      "Scores",
      "Subjects",
      "Most read authors",
    ]);
  });

  it("drops the subjects section when no book carries metadata", () => {
    render(InsightsView, {
      props: { workData: [makeBook()], members, histogramData, clubType: ClubType.BOOK },
    });

    expect(headings(2)).toStrictEqual(["Highs and lows", "How we score"]);
  });

  it("does not rank a TV club's members by whose show an episode came from", () => {
    const episodes = movieData.map(({ id, title, average, userScores }): TvData => ({
      ...makeBook({ id, title, average, userScores, addedBy: "m1" }),
      type: WorkType.TV,
      externalData: undefined,
    }));
    render(InsightsView, {
      props: { workData: episodes, members, histogramData, clubType: ClubType.TV },
    });

    expect(headings(2)).toStrictEqual(["Highs and lows", "How we score"]);
    expect(screen.getByText("The average score each member gives")).toBeInTheDocument();
    expect(screen.queryByText("Best pick")).not.toBeInTheDocument();
  });

  it("leaves the comparisons out of a one-member club", () => {
    render(InsightsView, {
      props: {
        workData: movieData,
        members: [members[0]],
        histogramData,
        clubType: ClubType.MOVIE,
      },
    });

    expect(headings(3)).not.toContain("Members");
    expect(headings(3)).not.toContain("Taste matches");
    expect(headings(3)).toContain("Scores");
  });

  it("compares members but not pairs in a two-member club", () => {
    render(InsightsView, {
      props: {
        workData: movieData,
        members: members.slice(0, 2),
        histogramData,
        clubType: ClubType.MOVIE,
      },
    });

    expect(headings(3)).toContain("Members");
    expect(headings(3)).not.toContain("Taste matches");
  });
});
