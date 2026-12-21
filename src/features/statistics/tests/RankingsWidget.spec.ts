import { screen } from "@testing-library/vue";

import { ClubType } from "../../../../lib/types/generated/db";
import RankingsWidget from "../components/RankingsWidget.vue";
import { makeMember, makeMovie } from "./fixtures";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

mockIntersectionObserver({ intersecting: true });

const members = [
  makeMember({ id: "m1", name: "Ada Lovelace" }),
  makeMember({ id: "m2", name: "Alan Turing" }),
];

const workData = [
  makeMovie({
    id: "1",
    title: "Paddington 2",
    average: 9,
    imageUrl: "https://image.tmdb.org/paddington.jpg",
    userScores: { m1: 9, m2: 9 },
  }),
  makeMovie({ id: "2", title: "Tenet", average: 6, userScores: { m1: 2, m2: 10 } }),
  makeMovie({ id: "3", title: "Cats", average: 2, userScores: { m1: 2, m2: 2 } }),
];

const props = { workData, members, clubType: ClubType.MOVIE };

const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent);

describe("RankingsWidget", () => {
  it("opens on the club's best averages, with who gave what", () => {
    render(RankingsWidget, { props });

    expect(screen.getByRole("heading", { name: "Ranked movies" })).toBeInTheDocument();
    const [first] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("Paddington 2");
    expect(first).toHaveTextContent("Ada 9");
    expect(first).toHaveTextContent("9.0");
    expect(screen.getByRole("img", { name: "Paddington 2" })).toHaveAttribute(
      "src",
      "https://image.tmdb.org/paddington.jpg",
    );
  });

  it("switches to the worst averages", async () => {
    const { user } = render(RankingsWidget, { props });

    await user.click(screen.getByRole("tab", { name: "Lowest" }));

    expect(rows()).toHaveLength(1);
    expect(screen.getByText("Cats")).toBeInTheDocument();
  });

  it("shows the spread that ranks the divisive works", async () => {
    const { user } = render(RankingsWidget, { props });

    await user.click(screen.getByRole("tab", { name: "Divisive" }));

    expect(rows()).toHaveLength(1);
    expect(screen.getByText("Tenet")).toBeInTheDocument();
    expect(screen.getByText("±4.0")).toBeInTheDocument();
  });

  it("offers no tab without works to rank", () => {
    render(RankingsWidget, { props: { ...props, workData: [workData[0]] } });

    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "Highest", selected: true })).toBeInTheDocument();
  });
});
