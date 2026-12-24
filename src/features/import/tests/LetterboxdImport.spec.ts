import { screen, within } from "@testing-library/vue";
import { strToU8, zipSync } from "fflate";
import { http, HttpResponse } from "msw";

import ClubView from "@/features/clubs/views/ClubView.vue";
import ReviewView from "@/features/reviews/views/ReviewView.vue";
import { diaryApi } from "@/mocks/diary";
import { mockIntersectionObserver } from "@/mocks/IntersectionObserver";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

mockIntersectionObserver();

/** What a Letterboxd export holds for someone who has logged four films and a TV special. */
const EXPORT = {
  "watched.csv": [
    "Date,Name,Year,Letterboxd URI",
    "2024-01-20,Heat,1995,https://boxd.it/a",
    "2024-03-05,Alien,1979,https://boxd.it/b",
    "2024-04-01,Arrival,2016,https://boxd.it/c",
    "2024-04-02,A Film Nobody Made,2003,https://boxd.it/d",
    "2024-04-03,Middleditch & Schwartz,2020,https://boxd.it/h",
  ].join("\n"),
  "ratings.csv": [
    "Date,Name,Year,Letterboxd URI,Rating",
    "2024-02-01,Heat,1995,https://boxd.it/a,4.5",
    "2024-03-05,Alien,1979,https://boxd.it/b,3",
  ].join("\n"),
  "diary.csv": [
    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
    "2024-01-21,Heat,1995,https://boxd.it/e,4.5,,,2024-01-20",
  ].join("\n"),
  "reviews.csv": [
    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date",
    '2024-01-21,Heat,1995,https://boxd.it/e,4.5,,"The <i>shootout</i>, though.",,2024-01-20',
  ].join("\n"),
  "watchlist.csv": [
    "Date,Name,Year,Letterboxd URI",
    "2024-05-01,Dune,2021,https://boxd.it/f",
    "2024-05-02,Heat,1995,https://boxd.it/a",
  ].join("\n"),
  "likes/films.csv": "Date,Name,Year,Letterboxd URI\n2024-01-01,Jaws,1975,https://boxd.it/g",
};

const exportZip = () =>
  new File(
    [
      zipSync(
        Object.fromEntries(Object.entries(EXPORT).map(([name, csv]) => [name, strToU8(csv)])),
      ),
    ],
    "letterboxd-dev-2024-06-01-utc.zip",
  );

/** TMDB knows every film in the export but one. */
const TMDB_FILMS = [
  { id: 949, title: "Heat", release_date: "1995-12-15" },
  { id: 348, title: "Alien", release_date: "1979-05-25" },
  { id: 329865, title: "Arrival", release_date: "2016-11-10" },
  { id: 438631, title: "Dune", release_date: "2021-09-15" },
];

const tmdbResults = (films: typeof TMDB_FILMS) => {
  const results = films.map((film) => ({
    ...film,
    original_title: film.title,
    poster_path: `/${film.id}.jpg`,
    adult: false,
  }));
  return HttpResponse.json({ page: 1, results, total_pages: 1, total_results: results.length });
};

/** TMDB has the special only as a TV show. */
const TMDB_SHOWS = [{ id: 98567, name: "Middleditch & Schwartz", first_air_date: "2020-04-21" }];

const tmdbSearch = [
  http.get("https://api.themoviedb.org/3/search/movie", ({ request }) => {
    const query = new URL(request.url).searchParams.get("query");
    return tmdbResults(TMDB_FILMS.filter((film) => film.title === query));
  }),
  http.get("https://api.themoviedb.org/3/search/tv", ({ request }) => {
    const query = new URL(request.url).searchParams.get("query");
    const results = TMDB_SHOWS.filter((show) => show.name === query).map((show) => ({
      ...show,
      poster_path: `/${show.id}.jpg`,
    }));
    return HttpResponse.json({ page: 1, results, total_pages: 1, total_results: results.length });
  }),
];

const openImport = async () => {
  const rendered = render(ReviewView, { props: { clubSlug: "test-club" } });
  logIn(rendered.pinia);
  await rendered.user.click(await screen.findByRole("button", { name: /Import from Letterboxd/ }));
  return rendered;
};

const chooseExport = async (user: Awaited<ReturnType<typeof openImport>>["user"], file: File) => {
  await user.upload(screen.getByLabelText("Choose your export"), file);
};

describe("Importing a Letterboxd export into a diary", () => {
  beforeEach(() => {
    server.use(...diaryApi(), ...tmdbSearch);
  });

  it("offers the import where an empty diary starts", async () => {
    render(ReviewView, { props: { clubSlug: "test-club" } });

    expect(await screen.findByText("Your movie diary is empty")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Log the first movie you've watched, or bring your history in from Letterboxd.",
      ),
    ).toBeInTheDocument();
  });

  it("shows what it found before adding anything", async () => {
    const { user } = await openImport();

    await chooseExport(user, exportZip());

    expect(await screen.findByText("2 movies you rated")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "1 movie you watched without rating" }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "1 movie you saved for later, onto Watch List" }),
    ).toBeChecked();
    expect(
      screen.getByText("Your reviews come along as notes on the movies they're about."),
    ).toBeInTheDocument();

    await user.click(screen.getByText("1 movie we couldn't find"));
    expect(screen.getByText("A Film Nobody Made (2003)")).toBeVisible();
    expect(screen.queryByText("Middleditch & Schwartz (2020)")).not.toBeVisible();
    await user.click(screen.getByText("1 TV show, which a movie diary doesn't hold"));
    expect(screen.getByText("Middleditch & Schwartz (2020)")).toBeVisible();
    expect(screen.getByText("Your movie diary is empty")).toBeInTheDocument();
  });

  it("adds the chosen movies with their ratings, then shows them in the diary", async () => {
    const { user } = await openImport();
    await chooseExport(user, exportZip());

    await user.click(await screen.findByRole("button", { name: "Import 4 movies" }));

    expect(await screen.findByText("Added 4 movies to your movie diary.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "See your movie diary" }));

    expect(await screen.findByRole("img", { name: "Heat" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Alien" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Arrival" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Dune" })).not.toBeInTheDocument();
    // Letterboxd's 4½ and 3 stars, on this app's ten-point scale.
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("6")).toBeInTheDocument();
  });

  it("leaves out what the member unticks", async () => {
    const { user } = await openImport();
    await chooseExport(user, exportZip());

    await user.click(
      await screen.findByRole("checkbox", { name: "1 movie you watched without rating" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "1 movie you saved for later, onto Watch List" }),
    );

    expect(screen.getByRole("button", { name: "Import 2 movies" })).toBeInTheDocument();
  });

  it("leaves what is already in the diary as it was when the import runs again", async () => {
    const { pinia, user } = render(ClubView);
    logIn(pinia);
    const importAgain = async () => {
      await user.click(await screen.findByRole("button", { name: /Import from Letterboxd/ }));
      await chooseExport(user, exportZip());
      await user.click(await screen.findByRole("button", { name: "Import 4 movies" }));
    };

    await importAgain();
    await user.click(await screen.findByRole("button", { name: "See your movie diary" }));
    await importAgain();

    expect(
      await screen.findByText(
        "Your movie diary already had everything you chose, so nothing changed.",
      ),
    ).toBeInTheDocument();
  });

  it("finds a film Letterboxd dates by its festival screening, two years before TMDB's", async () => {
    const beavers = { id: 1019939, title: "Hundreds of Beavers", release_date: "2024-01-26" };
    server.use(
      // TMDB's primary release year is the wide release; `year` matches any release date.
      http.get("https://api.themoviedb.org/3/search/movie", ({ request }) => {
        const params = new URL(request.url).searchParams;
        const primaryYear = params.get("primary_release_year") ?? "2024";
        const anyYear = params.get("year") ?? "2024";
        const found =
          params.get("query") === beavers.title &&
          primaryYear === "2024" &&
          ["2022", "2024"].includes(anyYear);
        return tmdbResults(found ? [beavers] : []);
      }),
    );
    const { user } = await openImport();
    await chooseExport(
      user,
      new File(
        ["Date,Name,Year,Letterboxd URI\n2024-06-01,Hundreds of Beavers,2022,https://boxd.it/h"],
        "watched.csv",
      ),
    );

    await user.click(await screen.findByRole("button", { name: "Import 1 movie" }));
    await user.click(await screen.findByRole("button", { name: "See your movie diary" }));

    expect(await screen.findByRole("img", { name: "Hundreds of Beavers" })).toBeInTheDocument();
  });

  it("explains a file that holds no films", async () => {
    const { user } = await openImport();

    await chooseExport(user, new File(["Date,Name\n"], "comments.csv"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "There are no films in that. Choose the .zip Letterboxd emails you, or the CSV files inside it.",
    );
  });

  it("offers to pick up where a failed import stopped", async () => {
    server.use(
      http.post("/api/club/:id/list/:listId/import", () =>
        HttpResponse.json({ error: "down" }, { status: 500 }),
      ),
    );
    const { user } = await openImport();
    await chooseExport(user, exportZip());

    await user.click(await screen.findByRole("button", { name: "Import 4 movies" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The import didn't go through. Try again to bring in the rest: what's already in your movie diary is skipped.",
    );
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("carries on from the batch that failed, counting what it had already added", async () => {
    // The watched films arrive in the first batch and the watchlist in the second.
    let batches = 0;
    server.use(
      http.post("/api/club/:id/list/:listId/import", () => {
        batches += 1;
        return batches === 2 ? HttpResponse.json({ error: "down" }, { status: 500 }) : undefined;
      }),
    );
    const { user } = await openImport();
    await chooseExport(user, exportZip());
    await user.click(await screen.findByRole("button", { name: "Import 4 movies" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The import stopped after 3 movies.",
    );

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Added 4 movies to your movie diary.")).toBeInTheDocument();
    expect(screen.queryByText(/already there/)).not.toBeInTheDocument();
  });
});
