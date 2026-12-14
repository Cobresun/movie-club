import { screen, within } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type ClubPreview } from "../../../../lib/types/club";
import { type DetailedReviewListItem, type DetailedWorkData } from "../../../../lib/types/lists";
import ReviewView from "../views/ReviewView.vue";
import { eldenRingDetails, gameClub, gameReviews } from "@/mocks/data/videoGames";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const TITLES = gameReviews.map((review) => review.title);

function shownTitles() {
  return TITLES.filter((title) => screen.queryAllByText(title).length > 0);
}

beforeEach(() => {
  server.use(
    http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>(gameClub)),
    http.get("/api/club/:id/list/reviews", () =>
      HttpResponse.json<DetailedReviewListItem[]>(gameReviews),
    ),
    http.get("/api/club/:id/work/:workId/details", ({ params }) =>
      HttpResponse.json<DetailedWorkData | null>(
        params.workId === "119133" ? eldenRingDetails : null,
      ),
    ),
  );
});

async function openFilters() {
  const view = render(ReviewView, { props: { clubSlug: "test-club" } });
  await view.user.click(await screen.findByRole("button", { name: /^Filters/ }));
  return { ...view, panel: within(await screen.findByRole("dialog")) };
}

describe("Video game reviews", () => {
  it("offers a section for each thing the club's games can be narrowed by", async () => {
    const { panel } = await openFilters();

    for (const heading of [
      "Genre",
      "Platform",
      "Club score",
      "Release year",
      "Critic rating",
      "Developer",
      "Publisher",
    ]) {
      expect(panel.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
  });

  it("narrows the reviews to one developer's games", async () => {
    const { user, panel } = await openFilters();

    const developers = within(panel.getByRole("region", { name: "Developer" }));
    await user.click(developers.getByRole("button", { name: /^FromSoftware/ }));

    expect(shownTitles()).toStrictEqual(["Sekiro: Shadows Die Twice", "Elden Ring"]);
    expect(panel.getByRole("button", { name: "Show 2 games" })).toBeInTheDocument();
  });

  it("narrows the reviews to a platform and the games critics loved", async () => {
    const { user, panel } = await openFilters();

    await user.click(panel.getByRole("button", { name: /^Nintendo Switch/ }));
    expect(shownTitles()).toStrictEqual(["Balatro", "Outer Wilds"]);

    await user.click(panel.getByRole("button", { name: /^Acclaimed/ }));
    expect(shownTitles()).toStrictEqual(["Balatro"]);
  });

  it("lays out a game's details in its drawer", async () => {
    const { user } = render(ReviewView, { props: { clubSlug: "test-club" } });

    await user.click(await screen.findByRole("button", { name: "Elden Ring" }));

    expect(
      await screen.findByText(
        "Rise, Tarnished, and be guided by grace to brandish the power of the Elden Ring.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Elden Ring/, level: 2 })).toHaveTextContent(
      "Elden Ring (2022)",
    );
    expect(screen.getByText("FromSoftware · Role-playing (RPG), Adventure")).toBeInTheDocument();
    expect(screen.getByText("Release date")).toBeInTheDocument();
    expect(screen.getByText("Feb 25, 2022")).toBeInTheDocument();
    expect(screen.getByText("Publishers")).toBeInTheDocument();
    expect(screen.getByText("Bandai Namco Entertainment and FromSoftware")).toBeInTheDocument();
    expect(
      screen.getByText("PC (Microsoft Windows), PlayStation 5, and Xbox Series X|S"),
    ).toBeInTheDocument();
  });
});
