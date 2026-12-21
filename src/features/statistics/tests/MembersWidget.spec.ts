import { screen, within } from "@testing-library/vue";

import { ClubType } from "../../../../lib/types/generated/db";
import MembersWidget from "../components/MembersWidget.vue";
import { makeMember, makeMovie } from "./fixtures";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const members = [
  makeMember({ id: "m1", name: "Ada Lovelace" }),
  makeMember({ id: "m2", name: "Alan Turing" }),
  makeMember({ id: "m3", name: "Grace Hopper" }),
];

// Ada averages 8.3, Grace 6, Alan 4.3. Ada and Alan have each picked something.
const workData = [
  makeMovie({
    id: "1",
    title: "Speed Racer",
    average: 5,
    addedBy: "m1",
    genres: ["Action"],
    userScores: { m1: 9, m2: 3, m3: 3 },
  }),
  makeMovie({
    id: "2",
    title: "Cats",
    average: 6,
    addedBy: "m1",
    genres: ["Action", "Musical"],
    userScores: { m1: 7, m2: 4, m3: 7 },
  }),
  makeMovie({
    id: "3",
    title: "Heat",
    average: 7.7,
    addedBy: "m2",
    genres: ["Musical"],
    userScores: { m1: 9, m2: 6, m3: 8 },
  }),
];

const props = { workData, members, clubType: ClubType.MOVIE, ranksPickers: true };

const rowButton = (name: string) => screen.getByRole("button", { name: new RegExp(name, "u") });

describe("MembersWidget", () => {
  it("ranks members by the scores they give, beside how their picks did", () => {
    render(MembersWidget, { props });

    const rows = screen.getAllByRole("button");
    expect(rows[0]).toHaveTextContent("Ada Lovelace");
    expect(rows[0]).toHaveTextContent("8.3");
    expect(rows[0]).toHaveTextContent("3 reviews");
    expect(rows[0]).toHaveTextContent("5.5");
    expect(rows[0]).toHaveTextContent("2 picks");
    expect(rows[1]).toHaveTextContent("Grace Hopper");
    expect(rows[1]).toHaveTextContent("0 picks");
    expect(rows[2]).toHaveTextContent("1 pick");
  });

  it("names the extremes of both rankings", () => {
    render(MembersWidget, { props });

    expect(within(rowButton("Ada")).getByText("The Softie")).toBeInTheDocument();
    expect(within(rowButton("Ada")).getByText("Worst Taste")).toBeInTheDocument();
    expect(within(rowButton("Alan")).getByText("The Hater")).toBeInTheDocument();
    expect(within(rowButton("Alan")).getByText("Best Taste")).toBeInTheDocument();
  });

  it("opens on the first member for a visitor", () => {
    render(MembersWidget, { props });

    expect(rowButton("Ada")).toHaveAttribute("aria-expanded", "true");
    expect(rowButton("Alan")).toHaveAttribute("aria-expanded", "false");
  });

  it("opens on the viewer when they are a member", () => {
    render(MembersWidget, { props: { ...props, currentUserId: "m2" } });

    expect(rowButton("Alan")).toHaveAttribute("aria-expanded", "true");
    expect(rowButton("Ada")).toHaveAttribute("aria-expanded", "false");
  });

  it("gathers a member's picks, genres and matches in their profile", () => {
    render(MembersWidget, { props });

    expect(screen.getByText("Best pick")).toBeInTheDocument();
    expect(screen.getByText("Cats")).toBeInTheDocument();
    expect(screen.getByText("Worst pick")).toBeInTheDocument();
    expect(screen.getByText("Favorite genre")).toBeInTheDocument();
    expect(screen.getByText("Least favorite genre")).toBeInTheDocument();
    expect(screen.getByText("Scores most like")).toBeInTheDocument();
    expect(screen.getByText("Scores least like")).toBeInTheDocument();
  });

  it("lists the works a member alone loved", () => {
    render(MembersWidget, { props });

    const loved = within(screen.getByRole("list", { name: "Guilty pleasures" }));
    expect(loved.getByText("Speed Racer")).toBeInTheDocument();
    expect(loved.getByText("Gave it 9.0 · club 5.0")).toBeInTheDocument();
    expect(loved.getByText("+4.0")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Curmudgeon moments" })).not.toBeInTheDocument();
  });

  it("swaps to another member's profile, and closes it again", async () => {
    const { user } = render(MembersWidget, { props });

    await user.click(rowButton("Alan"));

    expect(rowButton("Ada")).toHaveAttribute("aria-expanded", "false");
    const disliked = within(screen.getByRole("list", { name: "Curmudgeon moments" }));
    expect(disliked.getByText("Cats")).toBeInTheDocument();
    expect(disliked.getByText("-2.0")).toBeInTheDocument();

    await user.click(rowButton("Alan"));

    expect(screen.queryByRole("list", { name: "Curmudgeon moments" })).not.toBeInTheDocument();
    expect(rowButton("Ada")).toHaveAttribute("aria-expanded", "false");
  });

  it("says nothing of picks when nobody's were recorded", () => {
    render(MembersWidget, {
      props: { ...props, workData: workData.map((work) => ({ ...work, addedBy: undefined })) },
    });

    expect(screen.getByText("The average score each member gives")).toBeInTheDocument();
    expect(screen.queryByText(/picks/)).not.toBeInTheDocument();
  });

  it("renders nothing until two members have scored", () => {
    render(MembersWidget, { props: { ...props, members: members.slice(0, 1) } });

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});
