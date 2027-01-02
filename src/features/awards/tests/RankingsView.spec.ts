import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { hasElements } from "../../../../lib/checks/checks.js";
import { AwardNomineeType, AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import YearView from "../views/YearView.vue";
import { awardCategory, awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import memberData from "@/mocks/data/member.json";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

const me = memberData.id;

function voting(awards: ClubAwards["awards"]) {
  server.use(...awardsApi([awardsYear(2024, { step: AwardsStep.Ratings, awards })]));
  const rendered = render(YearView, { props: { clubSlug: "test-club", year: "2024" } });
  logIn(rendered.pinia);
  return rendered;
}

const slate = (...rankings: number[]) =>
  [1, 2, 3].map((nomineeId, index) =>
    awardNominee(nomineeId, {
      nominatedBy: ["1"],
      ranking: hasElements(rankings) ? { [me]: rankings[index] } : {},
    }),
  );

const button = (name: string) => screen.findByRole("button", { name });

describe("voting", () => {
  it("ranks the nominees in the order they are tapped, filling in the last", async () => {
    const { user } = voting([awardCategory("Best Picture", { nominations: slate() })]);

    await user.click(await button("Rank Movie 3 #1"));
    expect(await button("Movie 3, ranked #1")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/Ballot saved/)).not.toBeInTheDocument();
    await user.click(await button("Rank Movie 1 #2"));

    expect(await screen.findByText(/Ballot saved/)).toBeInTheDocument();
    expect(await button("Movie 3, ranked #1")).toBeInTheDocument();
    expect(await button("Movie 1, ranked #2")).toBeInTheDocument();
    expect(await button("Movie 2, ranked #3")).toBeInTheDocument();
    expect(screen.getByText("You're all done!")).toBeInTheDocument();
  });

  it("uses actor wording and shows movie subtitles on Actor ballots", async () => {
    const { user } = voting([
      awardCategory("Best Actor", {
        nomineeType: AwardNomineeType.Actor,
        nominations: [
          awardNominee(101, {
            title: "Brad Pitt",
            subtitle: "Moneyball",
            posterUrl: "",
            nominatedBy: ["1"],
          }),
          awardNominee(102, {
            title: "Ethan Hawke",
            subtitle: "Before Sunrise, Before Sunset",
            posterUrl: "",
            nominatedBy: ["2"],
          }),
        ],
      }),
    ]);

    expect(
      await screen.findByText("Tap the actors in order, starting with your favorite"),
    ).toBeInTheDocument();
    expect(screen.getByText("Moneyball")).toBeInTheDocument();
    expect(screen.getByText("Before Sunrise, Before Sunset")).toBeInTheDocument();

    await user.click(await button("Rank Brad Pitt #1"));
    expect(
      await screen.findByText("Ballot saved. Tap an actor to re-rank from there."),
    ).toBeInTheDocument();
  });

  it("re-ranks from the movie tapped, keeping the ones above it", async () => {
    const { user } = voting([awardCategory("Best Picture", { nominations: slate(1, 2, 3) })]);

    await user.click(await button("Movie 2, ranked #2"));
    expect(
      await screen.findByText("Pick your #2. Your saved ballot counts until you finish."),
    ).toBeInTheDocument();
    await user.click(await button("Rank Movie 3 #2"));

    expect(await screen.findByText(/Ballot saved/)).toBeInTheDocument();
    expect(await button("Movie 1, ranked #1")).toBeInTheDocument();
    expect(await button("Movie 2, ranked #3")).toBeInTheDocument();
  });

  it("starts the ballot over", async () => {
    const { user } = voting([awardCategory("Best Picture", { nominations: slate(1, 2, 3) })]);

    await user.click(await button("Start over"));

    expect(await button("Rank Movie 1 #1")).toBeInTheDocument();
    expect(await button("Rank Movie 3 #1")).toBeInTheDocument();
  });

  it("puts the ballot back when it could not be saved", async () => {
    const { user } = voting([awardCategory("Best Picture", { nominations: slate() })]);
    server.use(
      http.post("/api/club/:id/awards/:year/ranking", () =>
        HttpResponse.json({ error: "Voting is closed" }, { status: 400 }),
      ),
    );

    await user.click(await button("Rank Movie 1 #1"));
    await user.click(await button("Rank Movie 2 #2"));

    expect(await screen.findAllByText("Voting is closed")).not.toHaveLength(0);
    expect(await button("Rank Movie 1 #1")).toBeInTheDocument();
    expect(screen.queryByText(/Ballot saved/)).not.toBeInTheDocument();
  });

  it("leaves a category with a lone nominee off the ballot", async () => {
    voting([
      awardCategory("Best Picture", { nominations: slate() }),
      awardCategory("Best Score", { nominations: [awardNominee(9, { nominatedBy: ["1"] })] }),
    ]);

    expect(
      await screen.findByText("Not on the ballot, with fewer than two nominees: Best Score"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Best Score" })).not.toBeInTheDocument();
  });

  it("says when there is nothing to vote on", async () => {
    voting([
      awardCategory("Best Score", { nominations: [awardNominee(9, { nominatedBy: ["1"] })] }),
    ]);

    expect(await screen.findByText(/there's nothing to vote on/)).toBeInTheDocument();
  });

  it("asks a visitor to log in", async () => {
    server.use(
      ...awardsApi([
        awardsYear(2024, {
          step: AwardsStep.Ratings,
          awards: [awardCategory("Best Picture", { nominations: slate() })],
        }),
      ]),
    );
    render(YearView, { props: { clubSlug: "test-club", year: "2024" } });

    expect(await screen.findByText("Log in to vote.")).toBeInTheDocument();
  });
});
