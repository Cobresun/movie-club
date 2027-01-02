import { screen, waitFor, within } from "@testing-library/vue";
import { delay, http, HttpResponse } from "msw";

import { AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import YearView from "../views/YearView.vue";
import { awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

const props = { clubSlug: "test-club", year: "2024" };

const withYear = (overrides: Partial<ClubAwards>) =>
  server.use(...awardsApi([awardsYear(2024, overrides)]));

const currentPhase = async () =>
  within(await screen.findByRole("list", { name: "Awards progress" })).getByRole("listitem", {
    current: "step",
  });

describe("YearView", () => {
  it("shows where the year is and what to do next", async () => {
    withYear({ awards: [{ title: "Best Picture", nominations: [] }] });

    render(YearView, { props });

    expect(await currentPhase()).toHaveTextContent("Categories");
    expect(screen.getByText(/Choose the awards you're handing out/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Open nominations/ })).toBeEnabled();
  });

  it("renames a category in place and hands focus back to its row", async () => {
    withYear({
      awards: [
        { title: "Best Picture", nominations: [] },
        { title: "Best Score", nominations: [] },
      ],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Rename Best Picture" }));
    await user.keyboard(" of the Year{Enter}");

    expect(
      await screen.findByRole("button", { name: "Rename Best Picture of the Year" }),
    ).toHaveFocus();
    const [first, second] = within(screen.getByRole("list", { name: "Categories" })).getAllByRole(
      "listitem",
    );
    expect(first).toHaveTextContent("Best Picture of the Year");
    expect(second).toHaveTextContent("Best Score");
  });

  it("puts the old name back when the server refuses a rename", async () => {
    withYear({ awards: [{ title: "Best Picture", nominations: [] }] });
    server.use(
      http.put("/api/club/:slug/awards/:year/category/name", () =>
        HttpResponse.json({ error: "Nominations are already open" }, { status: 400 }),
      ),
    );

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Rename Best Picture" }));
    await user.keyboard(" of the Year{Enter}");

    expect(await screen.findAllByText("Nominations are already open")).not.toHaveLength(0);
    expect(screen.getByRole("button", { name: "Rename Best Picture" })).toBeInTheDocument();
  });

  it("will not open nominations until there is a category", async () => {
    withYear({ awards: [] });

    render(YearView, { props });

    expect(await screen.findByRole("button", { name: /Open nominations/ })).toBeDisabled();
    expect(
      screen.getByText("Add at least one category before opening nominations."),
    ).toBeInTheDocument();
  });

  it("opens nominations and takes everyone to them", async () => {
    withYear({ awards: [{ title: "Best Picture", nominations: [] }] });

    const { user, pinia } = render(YearView, { props });
    logIn(pinia);

    await user.click(await screen.findByRole("button", { name: /Open nominations/ }));

    await waitFor(async () => expect(await currentPhase()).toHaveTextContent("Nominations"));
    const [categories] = within(screen.getByRole("list", { name: "Awards progress" })).getAllByRole(
      "listitem",
    );
    expect(categories).toHaveTextContent("Categories (done)");
    expect(await currentPhase()).not.toHaveTextContent("(done)");
    expect(await screen.findByRole("region", { name: "Your nominations" })).toBeInTheDocument();
  });

  it("moves to the next phase before the server confirms the advance", async () => {
    withYear({ awards: [{ title: "Best Picture", nominations: [] }] });
    server.use(
      http.put("/api/club/:slug/awards/:year/step", async () => {
        await new Promise(() => {
          /* never resolves */
        });
        return new HttpResponse(null, { status: 200 });
      }),
    );

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: /Open nominations/ }));

    await waitFor(async () => expect(await currentPhase()).toHaveTextContent("Nominations"));
  });

  it("holds nominations open until every member has a nominee in every category", async () => {
    withYear({
      step: AwardsStep.Nominations,
      awards: [
        { title: "Best Picture", nominations: [awardNominee(1, { nominatedBy: ["1", "2"] })] },
        { title: "Best Score", nominations: [awardNominee(2, { nominatedBy: ["1", "3"] })] },
      ],
    });

    const { pinia } = render(YearView, { props });
    logIn(pinia);

    // The member signed in is "user".
    expect(await screen.findByText("Waiting on you and cole.")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "dev, done" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "cole, still nominating" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start voting/ })).toBeDisabled();
  });

  it("doesn't call the phase finished before it knows who the members are", async () => {
    withYear({
      step: AwardsStep.Nominations,
      awards: [{ title: "Best Picture", nominations: [] }],
    });
    server.use(
      http.get("/api/club/:slug/members", async () => {
        await delay("infinite");
      }),
    );

    render(YearView, { props });

    expect(await currentPhase()).toHaveTextContent("Nominations");
    expect(screen.queryByText(/Everyone's picks are in/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start voting/ })).not.toBeInTheDocument();
  });

  it("says so when the year can't be loaded", async () => {
    server.use(...awardsApi([]));

    render(YearView, { props });

    expect(await screen.findByText("The 2024 awards couldn't be loaded.")).toBeInTheDocument();
  });

  it("asks before opening voting, once everyone has nominated", async () => {
    const everyone = ["1", "2", "3"];
    withYear({
      step: AwardsStep.Nominations,
      awards: [
        { title: "Best Picture", nominations: [awardNominee(1, { nominatedBy: everyone })] },
        { title: "Best Score", nominations: [awardNominee(2, { nominatedBy: everyone })] },
      ],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: /Start voting/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Everyone sees the nominees/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Start voting" }));

    await waitFor(async () => expect(await currentPhase()).toHaveTextContent("Voting"));
  });

  it("counts a member as done voting once every contested category is ranked", async () => {
    withYear({
      step: AwardsStep.Ratings,
      awards: [
        {
          title: "Best Picture",
          nominations: [
            awardNominee(1, { nominatedBy: ["1"], ranking: { "1": 1, "3": 2 } }),
            awardNominee(2, { nominatedBy: ["3"], ranking: { "1": 2 } }),
          ],
        },
        // A single nominee wins by default, so nobody has to rank it.
        { title: "Best Score", nominations: [awardNominee(3, { nominatedBy: ["2"] })] },
      ],
    });

    render(YearView, { props });

    expect(await screen.findByText("Waiting on user and cole.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start the ceremony/ })).toBeDisabled();
  });

  it("stays put when the member backs out of the confirmation", async () => {
    withYear({
      step: AwardsStep.Nominations,
      awards: [{ title: "Best Picture", nominations: [] }],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Back to categories" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await currentPhase()).toHaveTextContent("Nominations");
  });

  it("reopens nominations from voting without waiting on anyone", async () => {
    withYear({
      step: AwardsStep.Ratings,
      awards: [
        {
          title: "Best Picture",
          nominations: [awardNominee(1, { nominatedBy: ["1"] }), awardNominee(2)],
        },
      ],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Reopen nominations" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Saved ballots are kept/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Reopen nominations" }));

    await waitFor(async () => expect(await currentPhase()).toHaveTextContent("Nominations"));
  });

  it("goes back to categories from nominations", async () => {
    withYear({
      step: AwardsStep.Nominations,
      awards: [{ title: "Best Picture", nominations: [] }],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Back to categories" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Back to categories" }),
    );

    await waitFor(async () => expect(await currentPhase()).toHaveTextContent("Categories"));
  });

  it("warns that the ceremony is the one step that can't be undone", async () => {
    withYear({ step: AwardsStep.Ratings, awards: [{ title: "Best Picture", nominations: [] }] });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: /Start the ceremony/ }));

    expect(
      within(await screen.findByRole("dialog")).getByText(/the one step that can't be undone/),
    ).toBeInTheDocument();
  });

  it("removes an empty category straight away", async () => {
    withYear({
      awards: [
        { title: "Best Picture", nominations: [] },
        { title: "Best Score", nominations: [] },
      ],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Remove Best Score" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("list", { name: "Categories" })).not.toHaveTextContent("Best Score"),
    );
  });

  it("asks before removing a category members nominated in before the club stepped back", async () => {
    withYear({
      awards: [
        { title: "Best Picture", nominations: [] },
        { title: "Best Score", nominations: [awardNominee(1, { nominatedBy: ["2"] })] },
      ],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Remove Best Score" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/removes their nominations too/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(screen.getByRole("list", { name: "Categories" })).not.toHaveTextContent("Best Score"),
    );
  });

  it("warns that removing a category voted in before the club stepped back loses the votes", async () => {
    withYear({
      awards: [
        { title: "Best Picture", nominations: [] },
        {
          title: "Best Score",
          nominations: [awardNominee(1, { nominatedBy: ["2"], ranking: { "2": 1 } })],
        },
      ],
    });

    const { user } = render(YearView, { props });

    await user.click(await screen.findByRole("button", { name: "Remove Best Score" }));
    expect(
      within(await screen.findByRole("dialog")).getByText(
        /removes their nominations and votes too/,
      ),
    ).toBeInTheDocument();
  });

  it("has nobody to wait on during the ceremony", async () => {
    withYear({ step: AwardsStep.Presentation });

    render(YearView, { props });

    expect(await currentPhase()).toHaveTextContent("Ceremony");
    expect(screen.queryByRole("region", { name: "Club progress" })).not.toBeInTheDocument();
  });
});
