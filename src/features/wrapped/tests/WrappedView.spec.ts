import { screen, within } from "@testing-library/vue";
import { config } from "@vue/test-utils";
import { domToCanvas } from "modern-screenshot";
import { http, HttpResponse } from "msw";
import { useRouter } from "vue-router";

import { type ClubPreview } from "../../../../lib/types/club";
import { type ClubDailyGameStandings } from "../../../../lib/types/dailyGame";
import { ClubType, WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import { type CastMember } from "../../../../lib/types/tmdb";
import WrappedView from "../views/WrappedView.vue";
import { mockCanvas } from "@/mocks/canvas";
import members from "@/mocks/data/members.json";
import { gameClub, gameReviews } from "@/mocks/data/videoGames";
import { mockDownloads } from "@/mocks/downloads";
import { server } from "@/mocks/server";
import { logIn, render } from "@/tests/utils";

vi.mock("modern-screenshot", async () => import("@/mocks/modernScreenshot"));

// vue-toastification renders inside a <transition-group>, whose default VTU
// stub drops the toast text; un-stub it so the save toasts can be read.
config.global.stubs = { transition: false, "transition-group": false };

function tvEpisodeReview(episodeNumber: number): DetailedReviewListItem {
  const date = `2025-03-0${episodeNumber}T00:00:00.000Z`;
  const title = `Episode ${episodeNumber}`;
  return {
    id: `e${episodeNumber}`,
    parentId: "show-1",
    title,
    type: WorkType.TV,
    createdDate: date,
    externalId: `95396:1:${episodeNumber}`,
    scores: {
      "1": { id: `e${episodeNumber}-1`, created_date: date, score: 7 },
      average: { id: "average", created_date: date, score: 7 },
    },
    externalData: {
      kind: "tv",
      level: "episode",
      showId: "95396",
      showTitle: "Severance",
      seasonNumber: 1,
      episodeNumber,
      title,
      genres: ["Drama"],
      creators: [],
      networks: [],
      castNames: [],
    },
  };
}

// Members from `src/mocks/data/members.json`: 1 "dev", 2 "user", 3 "cole".
function movieReview(
  id: string,
  title: string,
  date: string,
  scores: Record<string, number>,
  {
    director = "Someone Else",
    runtime = 100,
    leads = [],
  }: { director?: string; runtime?: number; leads?: string[] } = {},
) {
  const values = Object.values(scores);
  const created = `${date}T20:00:00.000Z`;
  return {
    id,
    title,
    type: "movie",
    createdDate: created,
    imageUrl: `https://image.tmdb.org/${id}.jpg`,
    externalId: id,
    scores: {
      ...Object.fromEntries(
        Object.entries(scores).map(([member, score]) => [
          member,
          { id: `${id}-${member}`, created_date: created, score },
        ]),
      ),
      average: {
        id: `${id}-avg`,
        created_date: created,
        score: values.reduce((sum, score) => sum + score, 0) / values.length,
      },
    },
    externalData: {
      kind: "movie",
      castNames: [],
      majorCastNames: leads,
      directors: [{ name: director, profilePath: null }],
      genres: [],
      production_companies: [],
      production_countries: [],
      release_date: "2020-01-01",
      runtime,
      vote_average: 7,
    },
  };
}

const MOVIE_REVIEWS = [
  movieReview(
    "1",
    "Dune",
    "2025-01-10",
    { 1: 9, 2: 9, 3: 8 },
    { director: "Denis Villeneuve", runtime: 166 },
  ),
  movieReview(
    "2",
    "Arrival",
    "2025-03-10",
    { 1: 9, 2: 8, 3: 9 },
    { director: "Denis Villeneuve", runtime: 116 },
  ),
  movieReview("3", "Morbius", "2025-05-10", { 1: 1, 2: 2, 3: 8 }, { runtime: 104 }),
  movieReview("4", "Cats", "2025-07-10", { 1: 2, 2: 3, 3: 2 }, { runtime: 110 }),
  movieReview("5", "Barbie", "2024-08-01", { 1: 7, 2: 8 }, { runtime: 114 }),
];

const reviews = (body: unknown[]) =>
  http.get("/api/club/:id/list/reviews", () => HttpResponse.json(body));

const renderWrapped = (year?: string) => render(WrappedView, { props: { year } });

const slide = () => screen.findByRole("group", { name: /of \d+:/ });

describe("WrappedView", () => {
  it("opens on the club's latest year and offers every year it reviewed in", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    renderWrapped();

    expect(await slide()).toHaveAccessibleName("1 of 11: Club Wrapped");
    const years = screen.getByRole("navigation", { name: "Wrapped years" });
    expect(within(years).getByRole("link", { name: "2025" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(years).getByRole("link", { name: "2024" })).toBeInTheDocument();
    expect(await slide()).toHaveTextContent(/movies watched\s*4/);
  });

  it("can be closed back to the statistics page", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    renderWrapped();

    await slide();
    expect(screen.getByRole("link", { name: "Close Wrapped" })).toBeInTheDocument();
  });

  it("goes back to an earlier year", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    renderWrapped("2024");

    const card = await slide();
    expect(within(card).getByText("2024")).toBeInTheDocument();
    expect(within(card).getByText("Wrapped 2024")).toBeInTheDocument();
  });

  it("adds up the year's watch time", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: "Card 2: Time together" }));

    const card = await screen.findByRole("group", { name: "2 of 11: Time together" });
    expect(within(card).getByText("8")).toBeInTheDocument();
    expect(within(card).getByText("hours watched")).toBeInTheDocument();
    expect(within(card).getByText("Across 4 movies.")).toBeInTheDocument();
  });

  it("counts a year of one movie in the singular", async () => {
    server.use(reviews([movieReview("1", "Dune", "2025-01-10", { 1: 9 }, { runtime: 75 })]));
    const { user } = renderWrapped();

    expect(within(await slide()).getByText("movie watched")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Time together/ }));
    const card = await screen.findByRole("group", { name: /Time together/ });
    expect(within(card).getByText("hour watched")).toBeInTheDocument();
    expect(within(card).getByText("Across 1 movie.")).toBeInTheDocument();
  });

  it("ranks the year's top and bottom picks", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: "Card 10: Top picks" }));
    const top = await screen.findByRole("group", { name: "10 of 11: Top picks" });
    expect(
      within(top)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual([expect.stringContaining("Arrival"), expect.stringContaining("Dune")]);

    await user.click(screen.getByRole("button", { name: "Previous card" }));
    const bottom = await screen.findByRole("group", { name: "9 of 11: Bottom picks" });
    expect(
      within(bottom)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual([expect.stringContaining("Cats"), expect.stringContaining("Morbius")]);
  });

  it("names the most divisive movie with everyone's score", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: "Card 5: Most divisive" }));

    const card = await screen.findByRole("group", { name: "5 of 11: Most divisive" });
    expect(within(card).getByRole("img", { name: "Morbius" })).toBeInTheDocument();
    expect(
      within(card)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual(["cole8", "user2", "dev1"]);
  });

  it("names the most-watched director", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: "Card 3: Most-watched director" }));

    const card = await screen.findByRole("group", { name: "3 of 11: Most-watched director" });
    expect(within(card).getByText("Denis Villeneuve")).toBeInTheDocument();
    expect(within(card).getByText("2 movies · 8.7 avg")).toBeInTheDocument();
  });

  it("bills the most-watched actor, and who else kept turning up", async () => {
    const cast = (...names: string[]): CastMember[] =>
      names.map((name) => ({ name, character: null, profilePath: null }));
    const starring = (id: string, title: string, leads: string[]) =>
      movieReview(id, title, `2025-0${id}-10`, { 1: 8 }, { leads });
    server.use(
      reviews([
        starring("1", "Heat", ["Al Pacino", "Val Kilmer"]),
        starring("2", "The Insider", ["Al Pacino"]),
        starring("3", "Serpico", ["Al Pacino"]),
        starring("4", "Top Gun", ["Val Kilmer"]),
      ]),
      http.get("/api/club/:id/reviews/cast", () =>
        HttpResponse.json<Record<string, CastMember[]>>({
          1: cast("Al Pacino", "Val Kilmer", "A Waiter"),
          2: cast("Al Pacino", "A Waiter"),
          3: cast("Al Pacino", "A Waiter"),
          4: cast("Val Kilmer", "A Waiter"),
        }),
      ),
    );
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: /Most-watched actor/ }));

    const card = await screen.findByRole("group", { name: /Most-watched actor/ });
    expect(within(card).getByText("3 movies · 8.0 avg")).toBeInTheDocument();
    const films = within(card).getByRole("list", { name: "With Al Pacino" });
    expect(
      within(films)
        .getAllByRole<HTMLImageElement>("img")
        .map(({ alt }) => alt),
    ).toStrictEqual(["Heat", "The Insider", "Serpico"]);
    const costars = within(card).getByRole("region", { name: "Also starring" });
    expect(within(costars).getAllByRole("listitem")).toHaveLength(1);
    expect(costars).toHaveTextContent(/Val Kilmer\s*2 movies/);
  });

  it("gives each member their biggest gap from the club", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: "Card 6: Hot takes" }));

    const card = await screen.findByRole("group", { name: "6 of 11: Hot takes" });
    const takes = within(card).getAllByRole("listitem");
    expect(takes).toHaveLength(3);
    expect(takes[0]).toHaveTextContent(/cole loved\s*Morbius/);
    expect(takes[0]).toHaveTextContent("Gave it 8 · others 1.5");
    expect(takes[0]).toHaveTextContent("+6.5");
    expect(takes[1]).toHaveTextContent(/dev panned\s*Morbius/);
    expect(takes[2]).toHaveTextContent(/user panned\s*Morbius/);
  });

  it("shows who agreed with whom", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: "Card 7: Who agreed with whom" }));
    const pairs = await screen.findByRole("group", { name: "7 of 11: Who agreed with whom" });
    expect(within(pairs).getByRole("region", { name: "Voting bloc" })).toHaveTextContent(
      "dev & user",
    );
    expect(within(pairs).getByRole("region", { name: "Across the aisle" })).toHaveTextContent(
      "user & cole",
    );

    await user.click(screen.getByRole("button", { name: "Next card" }));
    const matches = await screen.findByRole("group", { name: "8 of 11: Closest matches" });
    expect(
      within(matches)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual([expect.stringContaining("cole is closest to dev")]);
  });

  it("lists a pair who are each other's closest match once", async () => {
    const wes = { id: "4", email: "wes@test.com", name: "wes" };
    server.use(
      http.get("/api/club/:id/members", () => HttpResponse.json([...members, wes])),
      reviews(
        ["Dune", "Arrival", "Morbius", "Cats"].map((title, index) =>
          movieReview(String(index + 1), title, `2025-0${index + 1}-10`, {
            1: 9,
            2: 9,
            3: 4,
            4: 5,
          }),
        ),
      ),
    );
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: /Closest matches/ }));
    const matches = await screen.findByRole("group", { name: /Closest matches/ });
    expect(
      within(matches)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual([expect.stringContaining("cole and wes are each other's closest")]);
  });

  describe("a full year", () => {
    const picked = (by: string, ...args: Parameters<typeof movieReview>) => ({
      ...movieReview(...args),
      addedBy: by,
    });
    const released = (review: ReturnType<typeof movieReview>, date: string) => ({
      ...review,
      externalData: { ...review.externalData, release_date: date },
    });
    const FULL_YEAR = [
      released(picked("1", "1", "Alien", "2025-01-10", { 1: 9, 2: 8, 3: 7 }), "1979-05-25"),
      picked("1", "2", "Heat", "2025-03-02", { 1: 9, 2: 8, 3: 7 }),
      picked("2", "3", "Cats", "2025-10-03", { 1: 4, 2: 3, 3: 1 }),
      picked("2", "4", "Morbius", "2025-10-10", { 1: 8, 2: 4, 3: 2 }),
      picked("1", "5", "Arrival", "2025-10-17", { 1: 9, 2: 8, 3: 7 }),
      picked("2", "6", "Dune", "2025-10-31", { 1: 8, 2: 8, 3: 6 }),
    ];

    const openCard = async (label: RegExp) => {
      server.use(reviews(FULL_YEAR));
      const { user } = renderWrapped();
      await user.click(await screen.findByRole("button", { name: label }));
      return screen.findByRole("group", { name: label });
    };

    it("names the busiest month", async () => {
      const card = await openCard(/Busiest month/);
      expect(within(card).getByText("October")).toBeInTheDocument();
      expect(within(card).getByText("4 of 6 movies")).toBeInTheDocument();
    });

    it("puts every work on one wall", async () => {
      const card = await openCard(/The whole year/);
      expect(within(card).getByText("6 movies")).toBeInTheDocument();
    });

    it("finds the oldest work and counts the decades", async () => {
      const card = await openCard(/Decades/);
      expect(card).toHaveTextContent(/Oldest\s*Alien\s*1979/);
      expect(
        within(card)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toStrictEqual(["2020s5", "1970s1"]);
    });

    it("spreads out every score given", async () => {
      const card = await openCard(/How you scored/);
      expect(within(card).getByText("6.4")).toBeInTheDocument();
      expect(within(card).getByRole("listitem", { name: "8: 6 scores" })).toBeInTheDocument();
      expect(within(card).getByRole("listitem", { name: "10: 0 scores" })).toBeInTheDocument();
    });

    it("sets the softest scorer against the toughest", async () => {
      const card = await openCard(/toughest scorers/);
      expect(within(card).getByRole("region", { name: "Softest scorer" })).toHaveTextContent(
        /dev\s*7\.8/,
      );
      expect(within(card).getByRole("region", { name: "Toughest scorer" })).toHaveTextContent(
        /cole\s*5\.0/,
      );
    });

    it("crowns the member whose picks scored best", async () => {
      const card = await openCard(/Best picker/);
      expect(within(card).getByText("dev")).toBeInTheDocument();
      expect(within(card).getByText("3 picks, averaging 8.00")).toBeInTheDocument();
      expect(
        within(within(card).getByRole("list", { name: "Runners-up" })).getByRole("listitem"),
      ).toHaveTextContent(/user\s*4\.89/);
    });

    it("puts the club's daily game players on a podium for a signed-in member", async () => {
      server.use(
        reviews(FULL_YEAR),
        http.get("/api/club/:id/daily-game/2025", () =>
          HttpResponse.json<ClubDailyGameStandings>({
            standings: [
              { memberId: "2", played: 40, solved: 31, averageGuesses: 8.25 },
              { memberId: "1", played: 12, solved: 9, averageGuesses: 11 },
              { memberId: "3", played: 2, solved: 0 },
            ],
          }),
        ),
      );
      const { user, pinia } = renderWrapped();
      logIn(pinia);

      await user.click(await screen.findByRole("button", { name: /Reelated/ }));

      const card = await screen.findByRole("group", { name: /Reelated/ });
      const players = within(card).getAllByRole("listitem");
      expect(players).toHaveLength(2);
      expect(players[0]).toHaveTextContent(/user\s*31\s*of 40 solved\s*8\.3 guesses/);
      expect(players[1]).toHaveTextContent(/dev\s*9\s*of 12 solved/);
    });

    it("ends on a recap of the year and the people in it", async () => {
      const card = await openCard(/The recap/);
      expect(card).toHaveTextContent(/movies\s*6/);
      expect(card).toHaveTextContent(/hours\s*10/);
      expect(card).toHaveTextContent(/average score\s*6\.4/);
      const starring = within(card).getByRole("list", { name: "Starring" });
      expect(within(starring).getAllByRole("listitem")).toHaveLength(3);
    });
  });

  describe("playing by itself", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("moves on to the next card after a while", async () => {
      server.use(reviews(MOVIE_REVIEWS));
      renderWrapped();
      await slide();

      await vi.advanceTimersByTimeAsync(9000);

      expect(screen.getByRole("group", { name: /^2 of 11/ })).toBeInTheDocument();
    });

    it("waits while paused, and carries on when played", async () => {
      server.use(reviews(MOVIE_REVIEWS));
      const { user } = renderWrapped();
      await slide();

      await user.click(screen.getByRole("button", { name: "Pause" }));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(screen.getByRole("group", { name: /^1 of 11/ })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Play" }));
      await vi.advanceTimersByTimeAsync(9000);
      expect(screen.getByRole("group", { name: /^2 of 11/ })).toBeInTheDocument();
    });

    it("stops on the last card, which can start the story over", async () => {
      server.use(reviews(MOVIE_REVIEWS));
      const { user } = renderWrapped();
      await user.click(await screen.findByRole("button", { name: /The recap/ }));

      await vi.advanceTimersByTimeAsync(30_000);
      expect(screen.getByRole("group", { name: /^11 of 11/ })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Watch again" }));
      expect(screen.getByRole("group", { name: /^1 of 11/ })).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(9000);
      expect(screen.getByRole("group", { name: /^2 of 11/ })).toBeInTheDocument();
    });
  });

  it("steps through the cards with the arrow keys", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();
    await slide();

    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(
      await screen.findByRole("group", { name: "3 of 11: Most-watched director" }),
    ).toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");
    expect(
      await screen.findByRole("group", { name: "2 of 11: Time together" }),
    ).toBeInTheDocument();
  });

  it("swipes between cards", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();
    const card = await slide();

    await user.pointer([
      { keys: "[MouseLeft>]", target: card, coords: { clientX: 300, clientY: 300 } },
      { target: card, coords: { clientX: 200, clientY: 305 } },
      { target: card, coords: { clientX: 100, clientY: 310 } },
      { keys: "[/MouseLeft]", target: card, coords: { clientX: 100, clientY: 310 } },
    ]);

    expect(
      await screen.findByRole("group", { name: "2 of 11: Time together" }),
    ).toBeInTheDocument();
  });

  it("stops at the ends of the story", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    const { user } = renderWrapped();
    await slide();

    expect(screen.getByRole("button", { name: "Previous card" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Card 11: The recap" }));
    await screen.findByRole("group", { name: "11 of 11: The recap" });
    expect(screen.getByRole("button", { name: "Next card" })).toBeDisabled();
  });

  it("leaves out cards a short year has no data for", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    renderWrapped("2024");

    await slide();
    const cards = screen.getAllByRole("button", { name: /^Card \d+:/ });
    expect(cards.map((card) => card.getAttribute("aria-label"))).toStrictEqual([
      "Card 1: Club Wrapped",
      "Card 2: Time together",
      "Card 3: Hot takes",
    ]);
  });

  it("switches to pages and authors for a book club", async () => {
    const book = (id: string, title: string, scores: Record<string, number>) => ({
      ...movieReview(id, title, "2025-02-01", scores),
      type: "book",
      externalData: {
        kind: "book",
        title,
        authors: ["Ursula K. Le Guin"],
        subjects: [],
        numberOfPages: 300,
      },
    });
    server.use(
      http.get("/api/club/:id", () =>
        HttpResponse.json({ clubId: 1, clubName: "Test club", type: "book" }),
      ),
      reviews([
        book("1", "The Dispossessed", { 1: 9, 2: 8 }),
        book("2", "A Wizard of Earthsea", { 1: 7, 2: 6 }),
      ]),
    );
    const { user } = renderWrapped();

    expect(within(await slide()).getByText("books read")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Card \d+: Time together/ }));
    const pages = await screen.findByRole("group", { name: /Time together/ });
    expect(within(pages).getByText("600")).toBeInTheDocument();
    expect(within(pages).getByText("pages read")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Most-read author/ }));
    const author = await screen.findByRole("group", { name: /Most-read author/ });
    expect(within(author).getByText("Ursula K. Le Guin")).toBeInTheDocument();
    expect(within(author).getByText("2 books · 7.5 avg")).toBeInTheDocument();
  });

  it("names the most-played developer for a video game club", async () => {
    server.use(
      http.get("/api/club/:id", () => HttpResponse.json<ClubPreview>(gameClub)),
      reviews(gameReviews),
    );
    const { user } = renderWrapped("2024");

    expect(within(await slide()).getByText("games played")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Most-played developer/ }));
    const developer = await screen.findByRole("group", { name: /Most-played developer/ });
    expect(within(developer).getByText("FromSoftware")).toBeInTheDocument();
    expect(within(developer).getByText("2 games · 8.5 avg")).toBeInTheDocument();
  });

  it("names a TV club's own daily game on its podium card", async () => {
    server.use(
      http.get("/api/club/:id", () =>
        HttpResponse.json<ClubPreview>({ ...gameClub, type: ClubType.TV }),
      ),
      reviews([1, 2].map(tvEpisodeReview)),
      http.get("/api/club/:id/daily-game/2025", () =>
        HttpResponse.json<ClubDailyGameStandings>({
          standings: [{ memberId: "2", played: 3, solved: 2, averageGuesses: 5 }],
        }),
      ),
    );
    const { user, pinia } = renderWrapped("2025");
    logIn(pinia);

    await user.click(await screen.findByRole("button", { name: /Reelated TV/ }));

    const card = await screen.findByRole("group", { name: /Reelated TV/ });
    expect(within(card).getByRole("heading", { name: "Reelated TV" })).toBeInTheDocument();
  });

  it("says so when the requested year has nothing in it", async () => {
    server.use(reviews(MOVIE_REVIEWS));
    renderWrapped("2019");

    expect(await screen.findByText("Nothing to wrap for 2019")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2025" })).toBeInTheDocument();
  });

  describe("the current year", () => {
    const thisYear = [
      movieReview("6", "Sinners", "2026-04-10", { 1: 9, 2: 8 }),
      movieReview("7", "Weapons", "2026-08-10", { 1: 7, 2: 6 }),
    ];

    afterEach(() => {
      vi.useRealTimers();
    });

    it("stays hidden until January 1, even by its link", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00.000Z") });
      server.use(reviews([...MOVIE_REVIEWS, ...thisYear]));
      renderWrapped("2026");

      expect(await screen.findByText("2026 Wrapped isn't out yet")).toBeInTheDocument();
      expect(
        screen.getByText("Your club's 2026 Wrapped arrives on January 1, 2027."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "2026" })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "2025" })).toBeInTheDocument();
    });

    it("opens on it once the new year comes", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T00:00:00.000Z") });
      server.use(reviews([...MOVIE_REVIEWS, ...thisYear]));
      renderWrapped();

      expect(within(await slide()).getByText("wrapped")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "2026" })).toHaveAttribute("aria-current", "page");
    });

    it("tells a club in its first year when its Wrapped arrives", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00.000Z") });
      server.use(reviews(thisYear));
      renderWrapped();

      expect(await screen.findByText("2026 Wrapped isn't out yet")).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Wrapped years" })).not.toBeInTheDocument();
    });
  });

  it("sends a club with no reviews to the reviews page", async () => {
    server.use(reviews([]));
    const { user } = renderWrapped();

    await user.click(await screen.findByRole("button", { name: /Go to Reviews/ }));

    expect(vi.mocked(useRouter()).push.mock.calls).toContainEqual([{ name: "Reviews" }]);
  });

  describe("sharing a card", () => {
    beforeEach(() => {
      mockCanvas();
      mockDownloads();
      server.use(reviews(MOVIE_REVIEWS));
    });

    it("previews the image before saving it, and holds the story meanwhile", async () => {
      const { user } = renderWrapped();
      await slide();
      await user.click(screen.getByRole("button", { name: "Share card" }));

      const preview = await screen.findByRole("dialog", { name: "Share this card" });
      expect(await within(preview).findByRole("img", { name: /Wrapped 2025/ })).toBeInTheDocument();
      // jsdom's desktop user agent has no share sheet to offer.
      expect(within(preview).queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
      expect(within(preview).getByRole("link", { name: "Save image" })).toHaveAttribute(
        "download",
        "test-club-wrapped-2025-intro.png",
      );

      await user.keyboard("{ArrowRight}");
      await user.click(within(preview).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(await slide()).toHaveAccessibleName("1 of 11: Club Wrapped");
    });

    it("offers the whole year on the last card", async () => {
      const { user } = renderWrapped();
      await user.click(await screen.findByRole("button", { name: /The recap/ }));
      await user.click(await screen.findByRole("button", { name: "Share your year" }));

      const preview = await screen.findByRole("dialog", { name: "Share this card" });
      expect(await within(preview).findByRole("link", { name: "Save image" })).toHaveAttribute(
        "download",
        "test-club-wrapped-2025-recap.png",
      );
    });

    it("tells the member when a card can't be turned into an image", async () => {
      vi.spyOn(console, "error").mockReturnValue(undefined);
      vi.mocked(domToCanvas).mockRejectedValueOnce(new Error("Tainted canvas"));
      const { user } = renderWrapped();
      await slide();
      await user.click(screen.getByRole("button", { name: "Share card" }));

      expect(await screen.findAllByText("Couldn't turn this card into an image")).not.toHaveLength(
        0,
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
