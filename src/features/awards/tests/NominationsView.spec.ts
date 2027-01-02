import { screen, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { isDefined } from "../../../../lib/checks/checks.js";
import {
  AwardNomineeType,
  AwardsStep,
  type AwardYearPeople,
  type ClubAwards,
} from "../../../../lib/types/awards";
import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import YearView from "../views/YearView.vue";
import { awardCategory, awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import memberData from "@/mocks/data/member.json";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

const me = memberData.id;

const review = (movieId: number, score?: number, year = 2024): DetailedReviewListItem => ({
  id: `work-${movieId}`,
  type: WorkType.MOVIE,
  title: `Movie ${movieId}`,
  createdDate: `${year}-06-15T00:00:00.000Z`,
  externalId: String(movieId),
  imageUrl: `https://img.test/${movieId}.jpg`,
  scores: isDefined(score)
    ? { [me]: { id: `r-${movieId}`, created_date: "2024-06-15", score } }
    : {},
});

function nominating(
  awards: ClubAwards["awards"],
  reviews: DetailedReviewListItem[] = [review(1, 6), review(2, 9), review(3)],
  people: AwardYearPeople = { actors: [], directors: [] },
) {
  server.use(
    ...awardsApi([awardsYear(2024, { step: AwardsStep.Nominations, awards })], [], people),
    http.get("/api/club/:id/list/reviews", () =>
      HttpResponse.json<DetailedReviewListItem[]>(reviews),
    ),
  );
  const rendered = render(YearView, { props: { clubSlug: "test-club", year: "2024" } });
  logIn(rendered.pinia);
  return rendered;
}

const pick = (movieId: number, award = "Best Picture") =>
  screen.findByRole("button", { name: `Nominate Movie ${movieId} for ${award}` });

describe("nominating", () => {
  it("offers the movies reviewed that year, the member's favorites first", async () => {
    nominating(
      [awardCategory("Best Picture")],
      [review(1, 6), review(2, 9), review(3), review(4, 10, 2023)],
    );

    const list = await screen.findByRole("list", { name: "Movies reviewed in 2024" });

    expect(
      within(list)
        .getAllByRole("heading")
        .map((heading) => heading.textContent?.trim()),
    ).toStrictEqual(["Movie 2", "Movie 1", "Movie 3"]);
    expect(within(list).getByText("You gave it 9")).toBeInTheDocument();
  });

  it("shows a movie reviewed twice in the year once, with its better score", async () => {
    nominating(
      [awardCategory("Best Picture")],
      [review(1, 6), { ...review(1, 9), id: "work-1-again" }],
    );

    const list = await screen.findByRole("list", { name: "Movies reviewed in 2024" });

    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("You gave it 9")).toBeInTheDocument();
  });

  it("nominates with a tap and takes it back with another", async () => {
    const { user } = nominating([awardCategory("Best Picture")]);

    await user.click(await pick(1));
    expect(await pick(1)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("You're all done!")).toBeInTheDocument();

    await user.click(await pick(1));
    expect(await pick(1)).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("You're all done!")).not.toBeInTheDocument();
  });

  it("stops at two picks until one is taken back", async () => {
    const { user } = nominating([awardCategory("Best Picture")]);

    await user.click(await pick(1));
    await user.click(await pick(2));

    expect(await screen.findByText(/2 of 2 picked/)).toBeInTheDocument();
    expect(await pick(3)).toBeDisabled();

    await user.click(await pick(1));
    expect(await pick(3)).toBeEnabled();
  });

  it("does not give away what other members picked", async () => {
    nominating([
      awardCategory("Best Picture", {
        nominations: [awardNominee(1, { nominatedBy: ["1"] })],
      }),
    ]);

    expect(await pick(1)).toHaveAttribute("aria-pressed", "false");
  });

  it("opens on the first category left to do and moves on from there", async () => {
    const { user } = nominating([
      awardCategory("Best Picture", {
        nominations: [awardNominee(1, { nominatedBy: [me] })],
      }),
      awardCategory("Best Score"),
      awardCategory("Best Villain"),
    ]);

    expect(await screen.findByRole("heading", { level: 2, name: "Best Score" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Next/ })).not.toBeInTheDocument();

    await user.click(await pick(2, "Best Score"));
    await user.click(await screen.findByRole("button", { name: /^Next: Best Villain/ }));

    expect(screen.getByRole("heading", { level: 2, name: "Best Villain" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Best Score (done)" })).toBeInTheDocument();
  });

  it("takes a member who is done back up to what the club is waiting for", async () => {
    const { user } = nominating([awardCategory("Best Picture")]);

    await user.click(await pick(1));
    await user.click(await screen.findByRole("button", { name: "Club progress" }));

    const overview = screen.getByRole("group", { name: "Season overview" });
    expect(overview).toHaveFocus();
    expect(within(overview).getByText("Waiting on dev and cole.")).toBeInTheDocument();
  });

  it("lets a member take back a movie the club has since stopped reviewing", async () => {
    const { user } = nominating(
      [
        awardCategory("Best Picture", {
          nominations: [awardNominee(7, { nominatedBy: [me] })],
        }),
      ],
      [review(1)],
    );

    await user.click(await pick(7));

    expect(
      screen.queryByRole("button", { name: "Nominate Movie 7 for Best Picture" }),
    ).not.toBeInTheDocument();
  });

  it("offers a movie no longer reviewed only where the member picked it", async () => {
    const { user } = nominating(
      [
        awardCategory("Best Picture", {
          nominations: [awardNominee(7, { nominatedBy: [me] })],
        }),
        awardCategory("Best Score"),
      ],
      [review(1)],
    );

    expect(await pick(1, "Best Score")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Nominate Movie 7 for Best Score" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Best Picture (done)" }));
    expect(await pick(7)).toBeInTheDocument();
  });

  it("filters a long year by title", async () => {
    const { user } = nominating(
      [awardCategory("Best Picture")],
      Array.from({ length: 13 }, (_, index) => review(index + 1)),
    );

    const field = await screen.findByRole("textbox", { name: "Find a movie" });
    await user.type(field, "movie 13");

    expect(await pick(13)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Nominate Movie 2 / })).not.toBeInTheDocument();

    await user.type(field, "zzz");
    expect(screen.getByText("No movie matches that.")).toBeInTheDocument();
  });

  it("starts the next category with every movie again", async () => {
    const { user } = nominating(
      [awardCategory("Best Picture"), awardCategory("Best Score")],
      Array.from({ length: 13 }, (_, index) => review(index + 1)),
    );

    await user.type(await screen.findByRole("textbox", { name: "Find a movie" }), "movie 13");
    await user.click(await pick(13));
    await user.click(await screen.findByRole("button", { name: /^Next: Best Score/ }));

    expect(screen.getByRole("textbox", { name: "Find a movie" })).toHaveValue("");
    expect(await pick(2, "Best Score")).toBeInTheDocument();
  });

  it("says so when the club reviewed nothing that year", async () => {
    nominating([awardCategory("Best Picture")], []);

    expect(
      await screen.findByText(
        "The club didn't review any movies in 2024, so there's nothing to nominate.",
      ),
    ).toBeInTheDocument();
  });

  it("shows main cast by default for Actor categories, sorted by highest movie score, and searches all cast by name, character, or movie", async () => {
    const people: AwardYearPeople = {
      actors: [
        {
          personId: 101,
          name: "Brad Pitt",
          posterUrl: "https://img.test/pitt.jpg",
          isMajor: true,
          bestOrder: 0,
          credits: [{ movieId: 1, movieTitle: "Movie 1", character: "Billy Beane" }],
        },
        {
          personId: 102,
          name: "Ethan Hawke",
          posterUrl: "",
          isMajor: true,
          bestOrder: 0,
          credits: [{ movieId: 2, movieTitle: "Movie 2", character: "Jesse" }],
        },
        {
          personId: 103,
          name: "Deep Supporting Actor",
          posterUrl: "",
          isMajor: false,
          bestOrder: 14,
          credits: [{ movieId: 1, movieTitle: "Movie 1", character: "Scout #3" }],
        },
      ],
      directors: [],
    };
    const { user } = nominating(
      [awardCategory("Best Actor", { nomineeType: AwardNomineeType.Actor })],
      [review(1, 6), review(2, 9)],
      people,
    );

    const list = await screen.findByRole("list", { name: "Actors from 2024 movies" });
    expect(
      within(list)
        .getAllByRole("heading")
        .map((heading) => heading.textContent?.trim()),
    ).toStrictEqual(["Ethan Hawke", "Brad Pitt"]);
    expect(screen.getByText(/Showing 2 main cast/)).toBeInTheDocument();

    const search = screen.getByRole("textbox", { name: "Find an actor, character, or movie" });
    await user.type(search, "Scout #3");

    const deepButton = await screen.findByRole("button", {
      name: "Nominate Deep Supporting Actor for Best Actor",
    });
    await user.click(deepButton);
    expect(deepButton).toHaveAttribute("aria-pressed", "true");

    // Clearing search still keeps a picked non-major actor visible so it can be taken back.
    await user.clear(search);
    expect(
      screen.getByRole("button", { name: "Nominate Deep Supporting Actor for Best Actor" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("offers directors from the year's movies with their movie titles", async () => {
    const people: AwardYearPeople = {
      actors: [],
      directors: [
        {
          personId: 201,
          name: "Richard Linklater",
          posterUrl: "https://img.test/linklater.jpg",
          isMajor: true,
          credits: [
            { movieId: 1, movieTitle: "Movie 1" },
            { movieId: 2, movieTitle: "Movie 2" },
          ],
        },
      ],
    };
    const { user } = nominating(
      [awardCategory("Best Director", { nomineeType: AwardNomineeType.Director })],
      [review(1, 6), review(2, 9)],
      people,
    );

    const list = await screen.findByRole("list", { name: "Directors from 2024 movies" });
    expect(within(list).getByText("Richard Linklater")).toBeInTheDocument();
    expect(within(list).getByText("Movie 1, Movie 2")).toBeInTheDocument();

    const pickDirector = screen.getByRole("button", {
      name: "Nominate Richard Linklater for Best Director",
    });
    await user.click(pickDirector);
    expect(pickDirector).toHaveAttribute("aria-pressed", "true");
  });
});
