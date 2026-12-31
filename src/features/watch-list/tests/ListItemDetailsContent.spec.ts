import { screen } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { type ClubPreview, type Member } from "../../../../lib/types/club";
import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedWorkListItem } from "../../../../lib/types/lists";
import ListItemDetailsContent from "../components/ListItemDetailsContent.vue";
import club from "@/mocks/data/club";
import { gameClub, gameReviews } from "@/mocks/data/videoGames";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const movie: DetailedWorkListItem = {
  id: "w1",
  type: WorkType.MOVIE,
  title: "Inception",
  createdDate: "2024-05-01T00:00:00.000Z",
  externalId: "27205",
  imageUrl: "https://test.com/poster.jpg",
  externalData: {
    kind: "movie",
    castNames: [],
    majorCastNames: [],
    directors: [],
    genres: [],
    production_companies: [],
    production_countries: [],
  },
};

const baseProps = {
  work: movie,
  clubSlug: "test-club",
  isNextWork: false,
  isDesktop: true,
  canReview: true,
  otherLists: [],
  members: [],
};

// The panel embeds CommentThread and WatchProviders, which both fetch.
beforeEach(() => {
  server.use(
    http.get("/api/club/:id/reviews/:workId/comments", () => HttpResponse.json([])),
    http.get("https://api.themoviedb.org/3/movie/:movieId/watch/providers", () =>
      HttpResponse.json({ id: 27205, results: {} }),
    ),
  );
});

const streamingOn = (providerName: string) => {
  Object.defineProperty(window.navigator, "language", {
    value: "en-US",
    configurable: true,
  });
  server.use(
    http.get("https://api.themoviedb.org/3/movie/:movieId/watch/providers", () =>
      HttpResponse.json({
        id: 27205,
        results: {
          US: {
            link: "https://www.themoviedb.org/movie/27205/watch?locale=US",
            flatrate: [
              {
                provider_id: 8,
                provider_name: providerName,
                logo_path: "/n.jpg",
                display_priority: 1,
              },
            ],
          },
        },
      }),
    ),
  );
};

describe("ListItemDetailsContent", () => {
  it("shows the overview from the work's details, which the list payload leaves out", async () => {
    server.use(
      http.get("/api/club/:id/work/:workId/details", () =>
        HttpResponse.json({
          ...movie.externalData,
          overview: "A thief who steals secrets through dreams.",
          actors: [],
        }),
      ),
    );
    render(ListItemDetailsContent, { props: baseProps });

    expect(
      await screen.findByText("A thief who steals secrets through dreams."),
    ).toBeInTheDocument();
  });

  it("renders the work title", async () => {
    render(ListItemDetailsContent, { props: baseProps });

    await expect(screen.findByText("Inception")).resolves.toBeInTheDocument();
  });

  it("shows who added the item when addedByMember is provided", async () => {
    const adder: Member = {
      id: "user-1",
      email: "alice@example.com",
      name: "Alice",
      image: "https://test.com/alice.jpg",
    };

    render(ListItemDetailsContent, {
      props: { ...baseProps, addedByMember: adder },
    });

    await expect(screen.findByText(/Added by Alice on/)).resolves.toBeInTheDocument();
  });

  it("omits the attribution line when no addedByMember is provided", async () => {
    render(ListItemDetailsContent, { props: baseProps });

    await screen.findByText("Inception");
    expect(screen.queryByText(/Added by/)).not.toBeInTheDocument();
  });

  it("emits set-next-work from the 'Up next' toggle", async () => {
    const rendered = render(ListItemDetailsContent, {
      props: baseProps,
    });

    const toggle = screen.getByRole("button", { name: "Up next" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await rendered.user.click(toggle);

    expect(rendered.emitted()["set-next-work"]).toHaveLength(1);
  });

  it("emits clear-next-work from the pressed 'Up next' toggle", async () => {
    const rendered = render(ListItemDetailsContent, {
      props: { ...baseProps, isNextWork: true },
    });

    const toggle = screen.getByRole("button", { name: "Up next" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await rendered.user.click(toggle);

    expect(rendered.emitted()["clear-next-work"]).toHaveLength(1);
  });

  it("explains that marking as watched moves the item to reviews", async () => {
    render(ListItemDetailsContent, { props: baseProps });

    expect(
      await screen.findByRole("button", { name: "Mark as watched" }),
    ).toHaveAccessibleDescription("Moves it to Reviews so the club can score it.");
  });

  it("emits review from the 'Mark as watched' action", async () => {
    const rendered = render(ListItemDetailsContent, {
      props: baseProps,
    });

    await rendered.user.click(await screen.findByRole("button", { name: "Mark as watched" }));

    expect(rendered.emitted().review).toHaveLength(1);
  });

  it("shows where to watch the movie", async () => {
    streamingOn("Netflix");

    render(ListItemDetailsContent, { props: baseProps });

    expect(await screen.findByRole("img", { name: "Netflix" })).toBeVisible();
    expect(screen.getByText("Where to watch")).toBeVisible();
  });

  it("shows where to watch even when the work has no cached metadata", async () => {
    streamingOn("Netflix");

    render(ListItemDetailsContent, {
      props: { ...baseProps, work: { ...movie, externalData: undefined } },
    });

    expect(await screen.findByRole("img", { name: "Netflix" })).toBeVisible();
    expect(screen.getByText("Where to watch")).toBeVisible();
  });

  it("words the review action for a book club", async () => {
    server.use(http.get("/api/club/:id", () => HttpResponse.json({ ...club, type: "book" })));

    render(ListItemDetailsContent, { props: baseProps });

    expect(await screen.findByRole("button", { name: "Mark as read" })).toBeInTheDocument();
  });

  it("hides the review action when reviewing is not allowed", async () => {
    const rendered = render(ListItemDetailsContent, { props: baseProps });
    await screen.findByRole("button", { name: "Mark as watched" });

    await rendered.rerender({ ...baseProps, canReview: false });

    expect(screen.queryByRole("button", { name: /^Mark as/ })).not.toBeInTheDocument();
  });

  it("emits move-to-list with the chosen list", async () => {
    const rendered = render(ListItemDetailsContent, {
      props: { ...baseProps, otherLists: [{ id: "l2", title: "Someday" }] },
    });

    await rendered.user.click(screen.getByRole("button", { name: "Move to list" }));
    await rendered.user.click(await screen.findByRole("option", { name: "Someday" }));

    expect(rendered.emitted()["move-to-list"]).toStrictEqual([["l2"]]);
  });

  it("emits change-added-by with the chosen member", async () => {
    const alice: Member = { id: "u1", name: "Alice", email: "a@test.com" };
    const bob: Member = { id: "u2", name: "Bob", email: "b@test.com" };
    const rendered = render(ListItemDetailsContent, {
      props: {
        ...baseProps,
        work: { ...movie, addedBy: alice.id },
        members: [alice, bob],
        addedByMember: alice,
      },
    });

    await rendered.user.click(screen.getByRole("button", { name: "Change who added" }));
    expect(
      await screen.findByRole("option", { name: "Alice", selected: true }),
    ).toBeInTheDocument();
    await rendered.user.click(screen.getByRole("option", { name: "Bob" }));

    expect(rendered.emitted()["change-added-by"]).toStrictEqual([["u2"]]);
  });

  it("does not emit change-added-by when the current adder is picked again", async () => {
    const alice: Member = { id: "u1", name: "Alice", email: "a@test.com" };
    const rendered = render(ListItemDetailsContent, {
      props: {
        ...baseProps,
        work: { ...movie, addedBy: alice.id },
        members: [alice],
        addedByMember: alice,
      },
    });

    await rendered.user.click(screen.getByRole("button", { name: "Change who added" }));
    await rendered.user.click(await screen.findByRole("option", { name: "Alice" }));

    expect(rendered.emitted()["change-added-by"]).toBeUndefined();
  });

  it("offers No one only while the adder is a current member", async () => {
    const alice: Member = { id: "u1", name: "Alice", email: "a@test.com" };
    const rendered = render(ListItemDetailsContent, {
      props: { ...baseProps, work: { ...movie, addedBy: "former-member" }, members: [alice] },
    });

    await rendered.user.click(screen.getByRole("button", { name: "Change who added" }));

    expect(await screen.findByRole("option", { name: "Alice" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "No one" })).not.toBeInTheDocument();
  });

  it("hides 'Move to list' when there is no other list", () => {
    render(ListItemDetailsContent, { props: baseProps });

    expect(screen.queryByRole("button", { name: "Move to list" })).not.toBeInTheDocument();
  });

  it("emits delete only after the removal is confirmed", async () => {
    const rendered = render(ListItemDetailsContent, { props: baseProps });

    await rendered.user.click(screen.getByRole("button", { name: "Remove from list" }));
    expect(rendered.emitted().delete).toBeUndefined();

    await rendered.user.click(await screen.findByRole("button", { name: "Remove" }));

    expect(rendered.emitted().delete).toHaveLength(1);
  });

  it("lists a movie's release date, directors and TMDB rating", async () => {
    render(ListItemDetailsContent, {
      props: {
        ...baseProps,
        work: {
          ...movie,
          externalData: {
            kind: "movie",
            majorCastNames: [],
            directors: [{ name: "Joel Coen" }, { name: "Ethan Coen" }],
            genres: [],
            production_companies: [],
            production_countries: [],
            release_date: "1994-09-23",
            vote_average: 8.267,
          },
        },
      },
    });

    await expect(screen.findByText("Sep 23, 1994")).resolves.toBeInTheDocument();
    expect(screen.getByText("Directors")).toBeInTheDocument();
    expect(screen.getByText("Joel Coen, Ethan Coen")).toBeInTheDocument();
    expect(screen.getByText("8.3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reveal TMDB rating" })).not.toBeInTheDocument();
  });

  it("describes a game by its developer, publisher and platforms", async () => {
    server.use(http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>(gameClub)));
    const [balatro] = gameReviews.filter((review) => review.title === "Balatro");
    render(ListItemDetailsContent, { props: { ...baseProps, work: balatro } });

    expect(await screen.findByRole("button", { name: "Mark as played" })).toBeInTheDocument();
    expect(screen.getByText("LocalThunk · Card & Board Game, Strategy, Indie")).toBeInTheDocument();
    expect(screen.getByText("Publisher")).toBeInTheDocument();
    expect(screen.getByText("Playstack")).toBeInTheDocument();
    expect(
      screen.getByText("PC (Microsoft Windows), Nintendo Switch, and iOS"),
    ).toBeInTheDocument();
  });
});
