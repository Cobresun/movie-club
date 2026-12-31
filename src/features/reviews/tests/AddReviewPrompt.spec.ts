import { screen, waitFor } from "@testing-library/vue";
import { http, HttpResponse } from "msw";

import { ClubType } from "../../../../lib/types/generated/db";
import { listInsertDtoSchema } from "../../../../lib/types/lists";
import AddReviewPrompt from "../components/AddReviewPrompt.vue";
import ReviewView from "../views/ReviewView.vue";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { render } from "@/tests/utils";

mockIntersectionObserver();

const listItems = [
  {
    id: "item-1",
    title: "The Super Mario Bros. Movie",
    type: "movie",
    createdDate: "2023-06-17T06:00:00.000Z",
    imageUrl: "https://image.tmdb.org/mario.jpg",
    externalId: "502356",
    sourceListId: "1",
    sourceListTitle: "Watch List",
    externalData: {
      kind: "movie",
      castNames: [],
      directors: [],
      genres: [],
      release_date: "2023-04-05",
    },
  },
];

const allItems = (items: unknown[] = listItems) =>
  http.get("/api/club/:id/list/all-items", () => HttpResponse.json(items));

/**
 * A reviews list that keeps what the prompt sends it, whether the work is
 * moved off another list or added straight from a search. Queuing a review is
 * only observable on the reviews page, so the round trip is asserted there
 * rather than on the request the prompt made. `answered` holds the writes'
 * responses back until it resolves.
 */
const reviewsApi = (initial: unknown[] = [], answered: Promise<void> = Promise.resolve()) => {
  let reviews = [...initial];
  const queue = (work: Record<string, unknown>) => {
    reviews = [...reviews, { createdDate: new Date().toISOString(), ...work, scores: {} }];
  };

  return [
    http.get("/api/club/:id/list/reviews", () => HttpResponse.json(reviews)),
    http.post("/api/club/:id/list/:listId/items/:workId/move", async ({ params }) => {
      await answered;
      const moving = listItems.find((item) => item.id === params.workId);
      if (moving) queue(moving);
      return new HttpResponse(null, { status: 200 });
    }),
    http.post("/api/club/:id/list/:listId/items", async ({ request }) => {
      await answered;
      queue(listInsertDtoSchema.parse(await request.json()));
      return new HttpResponse(null, { status: 200 });
    }),
  ];
};

const tmdbSearch = (title: string) =>
  http.get("https://api.themoviedb.org/3/search/movie", () =>
    HttpResponse.json({
      page: 1,
      total_pages: 1,
      total_results: 1,
      results: [{ id: 550, title, release_date: "1999-10-15", poster_path: "/fc.jpg" }],
    }),
  );

describe("AddReviewPrompt", () => {
  it("lists the works already on the club's lists", async () => {
    server.use(allItems());
    render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    await expect(screen.findByText("From your lists")).resolves.toBeInTheDocument();
    expect(screen.getByText("The Super Mario Bros. Movie")).toBeInTheDocument();
  });

  it("shows a search box for finding works that are not on a list", async () => {
    server.use(allItems());
    render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    await expect(
      screen.findByPlaceholderText("Type to filter or search"),
    ).resolves.toBeInTheDocument();
  });

  it("filters the list as the user types", async () => {
    server.use(
      allItems([
        ...listItems,
        { ...listItems[0], id: "item-2", externalId: "438631", title: "Dune" },
      ]),
    );
    const { user } = render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    await screen.findByText("Dune");
    await user.type(screen.getByPlaceholderText("Type to filter or search"), "Mario");

    expect(screen.getByText("The Super Mario Bros. Movie")).toBeInTheDocument();
    expect(screen.queryByText("Dune")).not.toBeInTheDocument();
  });

  it("keeps the search results on screen while a longer search loads", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      allItems([]),
      http.get("https://api.themoviedb.org/3/search/movie", async ({ request }) => {
        const query = new URL(request.url).searchParams.get("query") ?? "";
        if (query !== "Fight") await gate;
        return HttpResponse.json({
          page: 1,
          total_pages: 1,
          total_results: 1,
          results: [{ id: query.length, title: `${query} Result`, release_date: "1999-10-15" }],
        });
      }),
    );
    const { user } = render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    const searchBox = await screen.findByPlaceholderText("Type to filter or search");
    await user.type(searchBox, "Fight");
    expect(await screen.findByText("Fight Result")).toBeInTheDocument();

    await user.type(searchBox, " Club");
    // Past the pause that starts the next search, which is still out.
    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });
    expect(screen.getByText("Fight Result")).toBeInTheDocument();

    release();
    expect(await screen.findByText("Fight Club Result")).toBeInTheDocument();
    expect(screen.queryByText("Fight Result")).not.toBeInTheDocument();
  });

  it("closes once a work has been picked", async () => {
    server.use(allItems(), ...reviewsApi());
    const rendered = render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    await rendered.user.click(await screen.findByText("The Super Mario Bros. Movie"));

    await waitFor(() => {
      expect(rendered.emitted().close).toHaveLength(1);
    });
  });

  it("closes when the user presses Escape", async () => {
    server.use(allItems());
    const rendered = render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    await screen.findByText("From your lists");
    await rendered.user.keyboard("{Escape}");

    expect(rendered.emitted().close).toHaveLength(1);
  });

  it("spins while the club's lists are still loading", () => {
    render(AddReviewPrompt, { props: { clubType: ClubType.MOVIE } });

    expect(screen.queryByText("From your lists")).not.toBeInTheDocument();
  });
});

describe("queuing a review from the prompt", () => {
  it("puts a work from another list onto the reviews page", async () => {
    server.use(allItems(), ...reviewsApi());
    const { user } = render(ReviewView, { props: { clubSlug: "test-club" } });

    await user.click(await screen.findByRole("button", { name: "Add review" }));
    await user.click(await screen.findByText("The Super Mario Bros. Movie"));

    await expect(
      screen.findByRole("heading", { name: "The Super Mario Bros. Movie" }),
    ).resolves.toBeInTheDocument();
  });

  it("puts a work found through search onto the reviews page", async () => {
    // The baseline TMDB handler returns no results, so a searchable movie is
    // supplied here.
    server.use(allItems([]), tmdbSearch("Fight Club"), ...reviewsApi());
    const { user } = render(ReviewView, { props: { clubSlug: "test-club" } });

    await user.click(await screen.findByRole("button", { name: "Add review" }));
    await user.type(await screen.findByPlaceholderText("Type to filter or search"), "Fight Club");
    await user.click(await screen.findByText("Fight Club"));

    await expect(screen.findByRole("heading", { name: "Fight Club" })).resolves.toBeInTheDocument();
  });

  it("shows the work on the reviews page, pending, before the server answers", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(allItems(), ...reviewsApi([], gate));
    const { user } = render(ReviewView, { props: { clubSlug: "test-club" } });

    await user.click(await screen.findByRole("button", { name: "Add review" }));
    await user.click(await screen.findByText("From your lists"));
    await user.click(screen.getByText("The Super Mario Bros. Movie"));

    expect(
      await screen.findByRole("heading", { name: "The Super Mario Bros. Movie" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("From your lists")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    // Nothing to open details for until the server has given it a real id.
    expect(
      screen.queryByRole("button", { name: "The Super Mario Bros. Movie" }),
    ).not.toBeInTheDocument();

    release();

    expect(
      await screen.findByRole("button", { name: "The Super Mario Bros. Movie" }),
    ).toBeInTheDocument();
  });
});
