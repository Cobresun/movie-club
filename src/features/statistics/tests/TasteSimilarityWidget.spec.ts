import { screen, within } from "@testing-library/vue";

import TasteSimilarityWidget from "../components/TasteSimilarityWidget.vue";
import { makeMember, makeMovie } from "./fixtures";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const pairMembers = [
  makeMember({ id: "m1", name: "Ada Lovelace" }),
  makeMember({ id: "m2", name: "Alan Turing" }),
  makeMember({ id: "m3", name: "Grace Hopper" }),
];

// Ada and Alan score identically; Grace disagrees with both by a wide margin.
// Three shared reviews is the minimum a pair needs to be compared at all.
const pairWorkData = [
  makeMovie({ id: "1", title: "Agreed On", userScores: { m1: 8, m2: 8, m3: 1 } }),
  makeMovie({ id: "2", title: "Also Agreed", userScores: { m1: 7, m2: 7, m3: 2 } }),
  makeMovie({ id: "3", title: "Agreed Again", userScores: { m1: 9, m2: 9, m3: 3 } }),
];

const pairProps = { workData: pairWorkData, members: pairMembers };

describe("TasteSimilarityWidget", () => {
  it("shows the closest pair with their gap and what they agreed on", () => {
    render(TasteSimilarityWidget, { props: pairProps });

    const closest = within(screen.getByRole("region", { name: "Closest match" }));
    expect(closest.getByText("Ada & Alan")).toBeInTheDocument();
    expect(closest.getByText("100%")).toBeInTheDocument();
    expect(
      closest.getByText("0.0 points apart on average across 3 shared reviews"),
    ).toBeInTheDocument();
    expect(closest.getByText("8 vs 8")).toBeInTheDocument();
  });

  it("shows the furthest pair beside it, widest gap first", () => {
    render(TasteSimilarityWidget, { props: pairProps });

    const furthest = within(screen.getByRole("region", { name: "Furthest apart" }));
    expect(furthest.getByText("Alan & Grace")).toBeInTheDocument();
    expect(furthest.getByText("40%")).toBeInTheDocument();
    expect(furthest.getAllByRole("listitem")[0]).toHaveTextContent("Agreed On8 vs 1");
  });

  it("shows a lone comparable pair once", () => {
    render(TasteSimilarityWidget, {
      props: { ...pairProps, members: pairMembers.slice(0, 2) },
    });

    expect(screen.getByRole("region", { name: "Closest match" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Furthest apart" })).not.toBeInTheDocument();
  });

  it("renders nothing when no pair shares the three-review minimum", () => {
    render(TasteSimilarityWidget, {
      props: { members: pairMembers, workData: pairWorkData.slice(0, 2) },
    });

    expect(screen.queryByRole("heading", { name: "Taste matches" })).not.toBeInTheDocument();
  });
});
