import { screen, waitForElementToBeRemoved } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type ClubPreview } from "../../../../lib/types/club";
import { ClubType } from "../../../../lib/types/generated/db";
import { type WorkRecommendation } from "../../../../lib/types/recommendations";
import { type BrowsePage, type WorkSearchResult } from "../../../../lib/types/search";
import AddWorkModal from "../components/AddWorkModal.vue";
import club from "@/mocks/data/club";
import { gameClub } from "@/mocks/data/videoGames";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

// One representative title per TMDB collection so a tab switch is observable.
const titleByCollection: Record<string, string> = {
  popular: "Popular Pick",
  now_playing: "Now Playing Pick",
  upcoming: "Upcoming Pick",
  top_rated: "Top Rated Pick",
};

const recommendations: WorkRecommendation[] = [
  {
    externalId: "949",
    title: "Heat",
    subtitle: "1995",
    imageUrl: "https://image.tmdb.org/t/p/w154/heat.jpg",
    similarTo: ["Collateral", "Thief"],
  },
  {
    externalId: "11",
    title: "Ronin",
    subtitle: "1998",
    imageUrl: "https://image.tmdb.org/t/p/w154/ronin.jpg",
    similarTo: [],
  },
];

const respondWithRecommendations = (body: WorkRecommendation[]) =>
  server.use(http.get("/api/club/:id/recommendations", () => HttpResponse.json(body)));

beforeEach(() => {
  server.use(
    http.get("https://api.themoviedb.org/3/movie/:collection", ({ params }) => {
      const collection = String(params.collection);
      return HttpResponse.json({
        page: 1,
        total_pages: 1,
        total_results: 1,
        results: [
          {
            id: 100,
            title: titleByCollection[collection] ?? "Unknown",
            release_date: "2024-01-01",
            poster_path: "/p.jpg",
          },
        ],
      });
    }),
  );
});

describe("AddWorkModal", () => {
  it("opens on the club's recommendations, saying what each is similar to", async () => {
    respondWithRecommendations(recommendations);
    render(AddWorkModal, { props: { listId: "1" } });

    expect(await screen.findByRole("button", { name: /Heat/ })).toHaveTextContent(
      "Similar to Collateral and Thief",
    );
    expect(screen.getByRole("button", { name: /Ronin/ })).not.toHaveTextContent("Similar to");
    expect(screen.getByRole("button", { name: "Recommended" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("names every work a recommendation is similar to", async () => {
    respondWithRecommendations([
      { ...recommendations[0], similarTo: ["Collateral", "Thief", "Sicario"] },
    ]);
    render(AddWorkModal, { props: { listId: "1" } });

    expect(await screen.findByRole("button", { name: /Heat/ })).toHaveTextContent(
      "Similar to Collateral, Thief, and Sicario",
    );
  });

  it("switches between recommendations and a collection", async () => {
    respondWithRecommendations(recommendations);
    const { user } = render(AddWorkModal, { props: { listId: "1" } });

    await screen.findByText("Heat");
    await user.click(screen.getByRole("button", { name: "Now Playing" }));

    expect(await screen.findByText("Now Playing Pick")).toBeInTheDocument();
    expect(screen.queryByText("Heat")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recommended" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "Recommended" }));

    expect(await screen.findByText("Heat")).toBeInTheDocument();
  });

  it("explains where recommendations come from when there are none yet", async () => {
    respondWithRecommendations([]);
    render(AddWorkModal, { props: { listId: "1" } });

    expect(
      await screen.findByText(
        "No recommendations yet. They're drawn from the movies your club has scored.",
      ),
    ).toBeInTheDocument();
  });

  it("says so when recommendations cannot be loaded", async () => {
    server.use(
      http.get("/api/club/:id/recommendations", () => new HttpResponse(null, { status: 500 })),
    );
    render(AddWorkModal, { props: { listId: "1" } });

    expect(
      await screen.findByText("Recommendations couldn't be loaded. Try again later."),
    ).toBeInTheDocument();
  });

  it("offers book clubs their subject tabs without recommendations", async () => {
    server.use(
      http.get("/api/club/:id", () =>
        HttpResponse.json({ clubId: 1, clubName: "Test club", type: "book" }),
      ),
    );
    render(AddWorkModal, { props: { listId: "1" } });

    expect(await screen.findByRole("button", { name: "Fiction" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("button", { name: "Recommended" })).not.toBeInTheDocument();
  });

  describe("in a video game club", () => {
    beforeEach(() => {
      server.use(http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>(gameClub)));
    });

    it("recommends games like the ones the club has scored", async () => {
      respondWithRecommendations([
        {
          externalId: "119388",
          title: "The Legend of Zelda: Tears of the Kingdom",
          subtitle: "2023",
          similarTo: ["Elden Ring"],
        },
      ]);
      render(AddWorkModal, { props: { listId: "1" } });

      expect(await screen.findByRole("button", { name: /Tears of the Kingdom/ })).toHaveTextContent(
        "Similar to Elden Ring",
      );
    });

    it("browses recent releases a page at a time", async () => {
      respondWithRecommendations([]);
      const { user } = render(AddWorkModal, { props: { listId: "1" } });

      await user.click(await screen.findByRole("button", { name: "Recently released" }));

      expect(await screen.findByText("recent game 1")).toBeInTheDocument();
      expect(screen.queryByText("popular game 1")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Load More" }));

      expect(await screen.findByText("recent game 2")).toBeInTheDocument();
    });

    it("searches for a game to add", async () => {
      respondWithRecommendations([]);
      const { user } = render(AddWorkModal, { props: { listId: "1" } });

      await user.type(await screen.findByPlaceholderText("Type to filter or search"), "zelda");

      expect(await screen.findByRole("button", { name: /Tears of the Kingdom/ })).toHaveTextContent(
        "2023 · Switch",
      );
      expect(screen.getByRole("button", { name: /Breath of the Wild/ })).toBeInTheDocument();
    });

    it("finds nothing for a pasted query longer than the search accepts", async () => {
      respondWithRecommendations([]);
      const { user } = render(AddWorkModal, { props: { listId: "1" } });
      await user.type(await screen.findByPlaceholderText("Type to filter or search"), "zelda");
      expect(await screen.findByRole("button", { name: /Tears of the Kingdom/ })).toBeVisible();

      await user.paste(" zelda".repeat(40));

      await waitForElementToBeRemoved(() =>
        screen.queryByRole("button", { name: /Tears of the Kingdom/ }),
      );
    });
  });

  it("lets album clubs browse the charts and search for albums", async () => {
    server.use(
      http.get("/api/club/:id", () =>
        HttpResponse.json<ClubPreview>({ ...club, type: ClubType.ALBUM }),
      ),
      http.get("/api/work-search/album/browse/:tab", ({ params }) =>
        HttpResponse.json<BrowsePage>({
          results: [
            { externalId: "1", title: params.tab === "top" ? "Chart Topper" : "Staff Favourite" },
          ],
        }),
      ),
      http.get("/api/work-search/album", ({ request }) =>
        HttpResponse.json<WorkSearchResult[]>([
          {
            externalId: "2",
            title: `${new URL(request.url).searchParams.get("q")} (Deluxe)`,
            subtitle: "Some Artist",
          },
        ]),
      ),
    );
    const { user } = render(AddWorkModal, { props: { listId: "1" } });

    expect(await screen.findByText("Chart Topper")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editor's Picks" }));
    expect(await screen.findByText("Staff Favourite")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Type to filter or search"), "Blue");
    expect(await screen.findByText("Blue (Deluxe)")).toBeInTheDocument();
  });
});
