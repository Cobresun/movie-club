import { screen, within } from "@testing-library/vue";

import { AwardNomineeType, AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import YearView from "../views/YearView.vue";
import { awardCategory, awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

function ceremony(awards: ClubAwards["awards"], step = AwardsStep.Presentation) {
  server.use(...awardsApi([awardsYear(2024, { step, awards })]));
  return render(YearView, { props: { clubSlug: "test-club", year: "2024" } });
}

const bestPicture = awardCategory("Best Picture", {
  nominations: [
    awardNominee(1, { nominatedBy: ["1"], ranking: { "1": 1, "2": 2 } }),
    awardNominee(2, { nominatedBy: ["2"], ranking: { "1": 2, "2": 1, gone: 1 } }),
    awardNominee(3, { nominatedBy: ["2"], ranking: { "1": 3, "2": 3, gone: 2 } }),
  ],
});
const bestScore = awardCategory("Best Score", {
  nominations: [awardNominee(4, { nominatedBy: ["1"] })],
});
const bestActor = awardCategory("Best Actor", {
  nomineeType: AwardNomineeType.Actor,
  nominations: [
    awardNominee(101, {
      title: "Brad Pitt",
      subtitle: "Moneyball",
      posterUrl: "",
      nominatedBy: ["1"],
      ranking: { "1": 1, "2": 1 },
    }),
    awardNominee(102, {
      title: "Ethan Hawke",
      subtitle: "Before Sunrise, Before Sunset",
      posterUrl: "https://img.test/hawke.jpg",
      nominatedBy: ["2"],
      ranking: { "1": 2, "2": 2 },
    }),
  ],
});
const reveal = () => screen.findByRole("button", { name: "And the winner is…" });

describe("ceremony", () => {
  it("keeps the winner a surprise until it is revealed", async () => {
    const { user } = ceremony([bestPicture, bestScore]);

    const nominees = await screen.findByRole("list", { name: "Best Picture nominees" });
    expect(within(nominees).getByRole("img", { name: "Movie 2" })).toBeInTheDocument();
    expect(screen.queryByText(/winner$/i)).not.toBeInTheDocument();

    await user.click(await reveal());

    const results = screen.getByRole("list", { name: "Results" });
    expect(within(results).getByRole("listitem", { name: "Movie 2, winner" })).toHaveTextContent(
      "Ranked first on 2 of 3 ballots",
    );
    expect(within(results).getByRole("listitem", { name: "Movie 1" })).toBeInTheDocument();
  });

  it("shows names and movie subtitles for Actor nominees before and after reveal", async () => {
    const { user } = ceremony([bestActor]);

    const nominees = await screen.findByRole("list", { name: "Best Actor nominees" });
    expect(within(nominees).getByRole("img", { name: "Brad Pitt" })).toBeInTheDocument();
    expect(within(nominees).getByText("Brad Pitt")).toBeInTheDocument();
    expect(within(nominees).getByText("Moneyball")).toBeInTheDocument();

    await user.click(await reveal());

    const results = screen.getByRole("list", { name: "Results" });
    const winner = within(results).getByRole("listitem", { name: "Brad Pitt, winner" });
    expect(winner).toHaveTextContent("Moneyball");
  });

  it("goes through every category, then shows all the winners", async () => {
    const { user } = ceremony([bestPicture, bestScore, awardCategory("Best Villain")]);

    await user.click(await reveal());
    await user.click(await screen.findByRole("button", { name: /^Next: Best Score/ }));
    await user.click(await reveal());
    expect(screen.getByText("The only nominee")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "See all the winners" }));

    const winners = await screen.findByRole("list", { name: "Winners" });
    expect(within(winners).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("No winner: Best Villain")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Awards progress" })).not.toBeInTheDocument();
  });

  it("can still finish when nobody was nominated for anything", async () => {
    const { user } = ceremony([awardCategory("Best Villain")]);

    await user.click(await screen.findByRole("button", { name: "Finish the ceremony" }));

    expect(await screen.findByText("No winner: Best Villain")).toBeInTheDocument();
  });
});

describe("a finished year", () => {
  it("shows how everyone voted when a winner is opened", async () => {
    const { user } = ceremony([bestPicture], AwardsStep.Completed);

    await user.click(
      await screen.findByRole("button", { name: "Movie 2, see the Best Picture votes" }),
    );

    const winner = within(await screen.findByRole("dialog")).getByRole("listitem", {
      name: "Movie 2, winner",
    });
    expect(within(winner).getByRole("listitem", { name: "user ranked it #1" })).toBeInTheDocument();
    expect(
      within(winner).getByRole("listitem", { name: "Former member ranked it #1" }),
    ).toBeInTheDocument();
    // cole never voted, so there is no ballot of theirs to show.
    expect(within(winner).queryByRole("listitem", { name: /^cole/ })).not.toBeInTheDocument();
  });

  it("marks a nominee a voter never ranked", async () => {
    const { user } = ceremony([bestPicture], AwardsStep.Completed);

    await user.click(await screen.findByRole("button", { name: /see the Best Picture votes/ }));

    expect(
      within(await screen.findByRole("dialog")).getByRole("listitem", {
        name: "Former member ranked it unranked",
      }),
    ).toBeInTheDocument();
  });

  it("shows person winners with their movie subtitles on the winners wall", async () => {
    ceremony([bestActor], AwardsStep.Completed);

    const winners = await screen.findByRole("list", { name: "Winners" });
    expect(within(winners).getByText("Brad Pitt")).toBeInTheDocument();
    expect(within(winners).getByText("Moneyball")).toBeInTheDocument();
  });

  it("shows everyone who shares a tied award", async () => {
    ceremony(
      [
        awardCategory("Best Picture", {
          nominations: [
            awardNominee(1, { ranking: { "1": 1, "2": 2 } }),
            awardNominee(2, { ranking: { "1": 2, "2": 1 } }),
          ],
        }),
      ],
      AwardsStep.Completed,
    );

    const winners = await screen.findByRole("list", { name: "Winners" });
    expect(within(winners).getAllByRole("heading", { name: "Best Picture" })).toHaveLength(2);
  });
});
