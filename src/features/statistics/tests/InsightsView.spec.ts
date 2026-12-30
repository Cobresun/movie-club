import { screen } from "@testing-library/vue";

import { ClubType } from "../../../../lib/types/generated/db";
import InsightsView from "../views/InsightsView.vue";
import {
  makeAlbum,
  makeExternalAlbum,
  makeExternalBook,
  makeExternalGame,
  makeExternalMovie,
  makeGame,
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

const gameData = [
  makeGame({
    id: "g1",
    title: "Elden Ring",
    average: 9,
    userScores: { m1: 9, m2: 9, m3: 9 },
    externalData: makeExternalGame({
      genres: ["Role-playing (RPG)"],
      platforms: ["PlayStation 5"],
      developers: ["FromSoftware"],
    }),
  }),
  makeGame({
    id: "g2",
    title: "Sekiro: Shadows Die Twice",
    average: 7,
    userScores: { m1: 7, m2: 7, m3: 7 },
    externalData: makeExternalGame({
      genres: ["Adventure"],
      platforms: ["PlayStation 5"],
      developers: ["FromSoftware"],
    }),
  }),
];

const albumData = [
  makeAlbum({
    id: "a1",
    title: "Kid A",
    average: 9,
    userScores: { m1: 9, m2: 9, m3: 9 },
    externalData: makeExternalAlbum({ artists: ["Radiohead"], genres: ["Alternative"] }),
  }),
  makeAlbum({
    id: "a2",
    title: "In Rainbows",
    average: 8,
    userScores: { m1: 8, m2: 8, m3: 8 },
    externalData: makeExternalAlbum({ artists: ["Radiohead"], genres: ["Alternative"] }),
  }),
];

describe("InsightsView", () => {
  it("renders the movie club's widget set", () => {
    render(InsightsView, {
      props: { workData: movieData, members, histogramData, clubType: ClubType.MOVIE },
    });

    expect(screen.getByText("movies watched all time")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Club Records" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scores" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Club Activity" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Genres" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reviewer Stats" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Club Consensus" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Club vs TMDB" })).toBeInTheDocument();
    // Similarity between exactly two members is a single pair, not a ranking,
    // so it only appears once the club is bigger than that.
    expect(screen.getByRole("heading", { name: /Taste Similarity/ })).toBeInTheDocument();
  });

  it("omits the book-only widgets from a movie club", () => {
    render(InsightsView, {
      props: { workData: movieData, members, histogramData, clubType: ClubType.MOVIE },
    });

    expect(screen.queryByRole("heading", { name: /Subjects/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Most Read Authors/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^books read/)).not.toBeInTheDocument();
  });

  it("renders the book club's widget set", () => {
    render(InsightsView, {
      props: { workData: bookData, members, histogramData, clubType: ClubType.BOOK },
    });

    expect(screen.getByText("books read all time")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Subjects" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Most Read Authors" })).toBeInTheDocument();
  });

  it("omits the movie-only widgets from a book club", () => {
    render(InsightsView, {
      props: { workData: bookData, members, histogramData, clubType: ClubType.BOOK },
    });

    expect(screen.queryByRole("heading", { name: /Genres/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Filmmakers/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Club vs TMDB/ })).not.toBeInTheDocument();
  });

  it("renders the video game club's widget set", () => {
    render(InsightsView, {
      props: { workData: gameData, members, histogramData, clubType: ClubType.VIDEO_GAME },
    });

    expect(screen.getByText("games played all time")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Genres" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Platforms" })).toBeInTheDocument();
    expect(screen.getByText("Average score per platform (2+ games)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Most Played Developers" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /FromSoftware/ })).toHaveTextContent("2 games");
    expect(screen.queryByRole("heading", { name: /Club vs TMDB/ })).not.toBeInTheDocument();
  });

  it("renders the album club's widget set", () => {
    render(InsightsView, {
      props: { workData: albumData, members, histogramData, clubType: ClubType.ALBUM },
    });

    expect(screen.getByRole("heading", { name: "Genres" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Most Heard Artists" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Radiohead/ })).toHaveTextContent("2 albums");
  });

  it("hides the comparison widgets in a one-member club", () => {
    render(InsightsView, {
      props: {
        workData: movieData,
        members: [members[0]],
        histogramData,
        clubType: ClubType.MOVIE,
      },
    });

    expect(screen.queryByRole("heading", { name: /Reviewer Stats/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Guilty Pleasures/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Taste Similarity/ })).not.toBeInTheDocument();
    // Widgets that work for any club size still render.
    expect(screen.getByRole("heading", { name: "Club Records" })).toBeInTheDocument();
  });

  it("shows the reviewer leaderboard but no similarity widget in a two-member club", () => {
    render(InsightsView, {
      props: {
        workData: movieData,
        members: members.slice(0, 2),
        histogramData,
        clubType: ClubType.MOVIE,
      },
    });

    expect(screen.getByRole("heading", { name: "Reviewer Stats" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Taste Similarity/ })).not.toBeInTheDocument();
  });

  it("renders the always-on widgets even with no reviews", () => {
    render(InsightsView, {
      props: { workData: [], members, histogramData, clubType: ClubType.MOVIE },
    });

    expect(screen.getByText("movies watched all time")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scores" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Club Records/ })).not.toBeInTheDocument();
  });
});
