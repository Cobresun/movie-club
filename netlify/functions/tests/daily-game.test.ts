/**
 * Integration tests for `netlify/functions/daily-game.ts` and the scheduled
 * catalog top-up that feeds it.
 *
 * The pool is the catalog alone, so movies get there through the real
 * scheduled function; only TMDB is faked, with credits chosen so the ranking
 * has a known shape. Finished games are read back through the admin dashboard,
 * the only place they surface.
 */
import { http, HttpResponse } from "msw";

import { SIGNUP_CAMPAIGN_COOKIE, SIGNUP_SOURCE_COOKIE } from "../../../lib/signupSource";
import {
  type ClubDailyGameStandings,
  type DailyGameArchive,
  type DailyGameHistory,
  type DailyGamePuzzle,
  type DailyGameWork,
} from "../../../lib/types/dailyGame";
import { SignupSource, WorkType } from "../../../lib/types/generated/db";
import { type AdminDashboard } from "../../../lib/types/metrics";
import { handler as adminHandler } from "../admin";
import { handler as clubHandler } from "../club";
import { handler } from "../daily-game";
import topUpCatalog from "../scheduled-daily-game-catalog";
import { tmdbMovie, tmdbPage, tmdbTvPage, tmdbTvShow } from "./fixtures/external";
import { FIXTURE_USERS, signIn, signUpNewUser, type TestSession } from "./helpers/auth";
import { addWork, createClub, type SeededClub } from "./helpers/factories";
import { requester } from "./helpers/http";
import { failOnRequest, server, TMDB } from "./setup/externalApis";

const api = requester(handler);

const TODAY = "2026-10-22";

/**
 * Movies come in pairs that share a director and nothing else (TMDB's
 * fixture otherwise gives each movie its own director, cast and studio), so
 * whichever movie is drawn as the answer, its twin is the closest guess.
 */
function tmdbPairs() {
  server.use(
    http.get(`${TMDB}/movie/:movieId`, ({ params }) => {
      const id = Number(params.movieId);
      const pair = Math.floor(id / 2);
      const base = tmdbMovie(id);
      return HttpResponse.json(
        tmdbMovie(id, {
          release_date: `${1950 + pair * 7}-01-01`,
          credits: {
            cast: base.credits?.cast ?? [],
            crew: [
              {
                id: pair,
                name: `Director of pair ${pair}`,
                job: "Director",
                department: "Directing",
                profile_path: null,
              },
            ],
          },
        }),
      );
    }),
  );
}

async function addMovies(club: SeededClub, session: TestSession, ids: number[]) {
  for (const id of ids) {
    await addWork(club, session, { externalId: String(id), title: `Movie ${id}` });
  }
}

/** TMDB's most-rated list: `perPage` movies on each of the first `pages` pages, then nothing. */
function mostRated(pages: number, perPage: number, firstId = 500) {
  server.use(
    http.get(`${TMDB}/discover/movie`, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get("page"));
      const ids = page <= pages ? range(firstId + (page - 1) * perPage, perPage) : [];
      return HttpResponse.json(tmdbPage(ids.map((id) => tmdbMovie(id))));
    }),
  );
}

async function runCatalogTopUp() {
  const response = await topUpCatalog(
    new Request("https://localhost/.netlify/functions/scheduled-daily-game-catalog", {
      method: "POST",
      body: JSON.stringify({ next_run: "2026-10-22T13:00:00Z" }),
    }),
  );
  expect(response.status).toBe(200);
}

/** Fills the catalog with TMDB's `count` most-rated movies, ids from `firstId` up. */
async function seedCatalog(count: number, firstId = 100) {
  mostRated(1, count, firstId);
  await runCatalogTopUp();
}

const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

const answerOf = (movies: DailyGameWork[]) => movies.find((movie) => movie.rank === 1);

describe("GET /api/daily-game/:clubType/:date", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    tmdbPairs();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ranks every movie in the catalog against one answer, without an account", async () => {
    await seedCatalog(12);

    const res = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.date).toBe(TODAY);
    expect(res.body.puzzle).toBe(1);
    expect(res.body.works.map((movie) => movie.rank).sort((a, b) => a - b)).toStrictEqual(
      range(1, 12),
    );
    expect(new Set(res.body.works.map((movie) => movie.id))).toStrictEqual(
      new Set(range(100, 12).map(String)),
    );
  });

  it("sends a thumbnail of each movie's poster", async () => {
    await seedCatalog(12);

    const { works: movies } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`))
      .body;

    expect(movies.find((movie) => movie.id === "105")?.imageUrl).toBe(
      "https://image.tmdb.org/t/p/w92/poster-105.jpg",
    );
  });

  it("ranks the answer's closest relative second, and says why", async () => {
    await seedCatalog(12);

    const { works: movies } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`))
      .body;

    const answer = answerOf(movies);
    const twinId = String(Number(answer?.id) ^ 1);
    const twin = movies.find((movie) => movie.id === twinId);
    expect(twin?.rank).toBe(2);
    expect(twin?.clues.map((clue) => clue.text)).toContain(
      `Same director: Director of pair ${Math.floor(Number(twinId) / 2)}`,
    );
    expect(answer?.clues).toStrictEqual([]);
  });

  it("sends the answer's poster to show when the game is over", async () => {
    await seedCatalog(12);

    const puzzle = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

    expect(puzzle.answerImageUrl).toBe(
      `https://image.tmdb.org/t/p/w154/poster-${answerOf(puzzle.works)?.id}.jpg`,
    );
  });

  it("names only major cast as clues, not bit parts every movie happens to share", async () => {
    server.use(
      http.get(`${TMDB}/movie/:movieId`, ({ params }) => {
        const base = tmdbMovie(Number(params.movieId));
        return HttpResponse.json(
          tmdbMovie(Number(params.movieId), {
            credits: {
              crew: base.credits?.crew ?? [],
              cast: [
                ...(base.credits?.cast ?? []),
                {
                  id: 9999,
                  name: "Background Extra",
                  character: "Diner patron",
                  order: 40,
                  profile_path: null,
                  popularity: 0.5,
                },
              ],
            },
          }),
        );
      }),
    );
    await seedCatalog(12);

    const { works } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

    expect(works.flatMap((work) => work.clues.map((clue) => clue.text))).not.toContain(
      "Also stars Background Extra",
    );
  });

  it("notes a shared star who goes uncredited", async () => {
    server.use(
      http.get(`${TMDB}/movie/:movieId`, ({ params }) => {
        const base = tmdbMovie(Number(params.movieId));
        return HttpResponse.json(
          tmdbMovie(Number(params.movieId), {
            credits: {
              crew: base.credits?.crew ?? [],
              cast: [
                ...(base.credits?.cast ?? []),
                {
                  id: 9999,
                  name: "Famous Cameo",
                  character: "Himself (uncredited)",
                  order: 30,
                  profile_path: null,
                  popularity: 20,
                },
              ],
            },
          }),
        );
      }),
    );
    await seedCatalog(12);

    const { works } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

    expect(works.flatMap((work) => work.clues.map((clue) => clue.text))).toContain(
      "Also stars Famous Cameo (uncredited in both)",
    );
  });

  it("leaves out movies clubs have added that aren't in the catalog", async () => {
    await seedCatalog(12);
    const alice = await signIn("alice");
    await addMovies(await createClub(alice), alice, range(200, 4));

    const { works: movies } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`))
      .body;

    expect(movies.map((movie) => movie.id).sort()).toStrictEqual(range(100, 12).map(String));
  });

  it("draws answers only from TMDB's 1000 most-rated movies, though any can be guessed", async () => {
    // Movie 107 is the 1000th most-rated; the other eleven are just past it.
    const page50 = [107];
    const page51 = range(100, 12).filter((id) => id !== 107);
    server.use(
      http.get(`${TMDB}/discover/movie`, ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get("page"));
        const ids = page === 50 ? page50 : page === 51 ? page51 : [];
        return HttpResponse.json(tmdbPage(ids.map((id) => tmdbMovie(id))));
      }),
    );
    await runCatalogTopUp();

    const today = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);
    const tomorrow = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/2026-10-23`);

    expect(today.body.works).toHaveLength(12);
    expect(answerOf(today.body.works)?.id).toBe("107");
    expect(answerOf(tomorrow.body.works)?.id).toBe("107");
  });

  it("keeps the day's answer while the catalog grows", async () => {
    await seedCatalog(12);
    const before = answerOf(
      (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body.works,
    );

    await seedCatalog(20);
    const after = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);

    expect(after.body.works).toHaveLength(20);
    expect(answerOf(after.body.works)?.id).toBe(before?.id);
  });

  it("numbers every calendar day, including days nobody played", async () => {
    await seedCatalog(12);
    const first = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

    vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
    const later = (await api.get<DailyGamePuzzle>("/api/daily-game/movie/2026-10-25")).body;

    expect(first.puzzle).toBe(1);
    expect(later.puzzle).toBe(4);
    expect(answerOf(later.works)?.id).not.toBe(answerOf(first.works)?.id);
  });

  it("serves the dates a player somewhere could be on, and no further ahead", async () => {
    vi.setSystemTime(new Date("2026-10-21T12:00:00Z"));
    await seedCatalog(12);
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));

    expect((await api.get(`/api/daily-game/movie/2026-10-23`)).statusCode).toBe(200);
    expect((await api.get(`/api/daily-game/movie/2026-10-21`)).statusCode).toBe(200);
    expect((await api.get(`/api/daily-game/movie/2026-10-24`)).statusCode).toBe(400);
    expect((await api.get(`/api/daily-game/movie/yesterday`)).statusCode).toBe(400);
  });

  it("has no puzzle for the day before the game began", async () => {
    await seedCatalog(12);

    expect((await api.get(`/api/daily-game/movie/2026-10-21`)).statusCode).toBe(404);
    const today = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);
    expect(today.body.puzzle).toBe(1);
  });

  it("serves a past day's puzzle with the answer it had on the day", async () => {
    await seedCatalog(12);
    const onTheDay = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

    vi.setSystemTime(new Date("2026-10-30T12:00:00Z"));
    const res = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.puzzle).toBe(1);
    expect(answerOf(res.body.works)?.id).toBe(answerOf(onTheDay.works)?.id);
  });

  it("has no puzzle for a past day that never had an answer, and doesn't make one", async () => {
    await seedCatalog(12);
    vi.setSystemTime(new Date("2026-10-30T12:00:00Z"));

    expect((await api.get(`/api/daily-game/movie/2026-10-25`)).statusCode).toBe(404);
    const archive = await api.get<DailyGameArchive>("/api/daily-game/movie/archive");
    expect(archive.body.puzzles.map((entry) => entry.date)).not.toContain("2026-10-25");
  });

  it("refuses a date that isn't on the calendar", async () => {
    vi.setSystemTime(new Date("2026-03-02T12:00:00Z"));
    await seedCatalog(12);

    expect((await api.get(`/api/daily-game/movie/2026-02-31`)).statusCode).toBe(400);
  });

  it("only serves the club types that have a game", async () => {
    await seedCatalog(12);

    expect((await api.get(`/api/daily-game/book/${TODAY}`)).statusCode).toBe(404);
    expect((await api.get(`/api/daily-game/opera/${TODAY}`)).statusCode).toBe(400);
  });

  it("lets the CDN answer repeat requests for the day", async () => {
    await seedCatalog(12);

    const res = await api.get(`/api/daily-game/movie/${TODAY}`);

    expect(res.headers?.["Netlify-CDN-Cache-Control"]).toContain("s-maxage");
  });

  it("waits until the catalog holds enough movies to play", async () => {
    await seedCatalog(3);

    const res = await api.get(`/api/daily-game/movie/${TODAY}`);

    expect(res.statusCode).toBe(404);
  });

  it("is playable before the catalog job has ever run, from one page of TMDB", async () => {
    mostRated(3, 20);

    const first = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);
    failOnRequest("get", `${TMDB}/discover/movie`);
    const again = await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`);

    expect(first.statusCode).toBe(200);
    expect(first.body.puzzle).toBe(1);
    expect(first.body.works).toHaveLength(20);
    expect(answerOf(again.body.works)?.id).toBe(answerOf(first.body.works)?.id);
  });

  describe("GET /api/daily-game/:clubType/archive", () => {
    it("lists every day that had a puzzle, newest first, and never its answer", async () => {
      await seedCatalog(12);
      vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
      await api.get(`/api/daily-game/movie/2026-10-25`);

      const res = await api.get<DailyGameArchive>("/api/daily-game/movie/archive");

      expect(res.statusCode).toBe(200);
      expect(res.body).toStrictEqual({
        clubType: "movie",
        puzzles: [
          { date: "2026-10-25", puzzle: 4 },
          { date: "2026-10-23", puzzle: 2 },
          { date: "2026-10-22", puzzle: 1 },
        ],
      });
    });

    it("lists no day that isn't yet today anywhere", async () => {
      // The catalog job draws today's answer and tomorrow's.
      await seedCatalog(12);
      vi.setSystemTime(new Date("2026-10-21T12:00:00Z"));

      const { body } = await api.get<DailyGameArchive>("/api/daily-game/movie/archive");

      expect(body.puzzles).toStrictEqual([{ date: "2026-10-22", puzzle: 1 }]);
    });

    it("is empty before the first puzzle", async () => {
      const res = await api.get<DailyGameArchive>("/api/daily-game/movie/archive");

      expect(res.statusCode).toBe(200);
      expect(res.body.puzzles).toStrictEqual([]);
    });

    it("only lists the club types that have a game", async () => {
      expect((await api.get("/api/daily-game/book/archive")).statusCode).toBe(404);
      expect((await api.get("/api/daily-game/opera/archive")).statusCode).toBe(400);
    });
  });

  describe("topping up the catalog from TMDB", () => {
    it("fills a large catalog over several runs without fetching a movie twice", async () => {
      mostRated(4, 20);

      await runCatalogTopUp();
      const first = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;
      expect(first.works).toHaveLength(50);

      failOnRequest(
        "get",
        new RegExp(`${TMDB}/movie/(${first.works.map((m) => m.id).join("|")})$`),
      );
      await runCatalogTopUp();
      const second = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;
      expect(second.works).toHaveLength(80);
      expect(answerOf(second.works)?.id).toBe(answerOf(first.works)?.id);
    });

    it("keeps reading TMDB when one of its pages fails", async () => {
      mostRated(2, 10);
      server.use(
        http.get(`${TMDB}/discover/movie`, ({ request }) =>
          new URL(request.url).searchParams.get("page") === "1"
            ? new HttpResponse(null, { status: 500 })
            : undefined,
        ),
      );
      await runCatalogTopUp();

      const { works } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

      expect(works.map((movie) => movie.id).sort()).toStrictEqual(range(510, 10).map(String));
    });

    it("once full, looks for new releases once a day rather than every hour", async () => {
      vi.useRealTimers();
      const filledAt = new Date();
      vi.useFakeTimers({ toFake: ["Date"] });
      mostRated(1, 12);
      await runCatalogTopUp();

      const nextHour = (hours: number) => new Date(filledAt.getTime() + hours * 60 * 60 * 1000);
      let later = nextHour(3);
      if (later.getUTCHours() === 4) later = nextHour(4);
      vi.setSystemTime(later);
      mostRated(1, 13);
      await runCatalogTopUp();
      const today = later.toISOString().slice(0, 10);
      const hourly = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${today}`)).body;
      expect(hourly.works).toHaveLength(12);

      const sweep = new Date(later);
      sweep.setUTCDate(sweep.getUTCDate() + 1);
      sweep.setUTCHours(4, 0, 0, 0);
      vi.setSystemTime(sweep);
      await runCatalogTopUp();
      const nextDay = sweep.toISOString().slice(0, 10);
      const daily = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${nextDay}`)).body;
      expect(daily.works).toHaveLength(13);
    });

    it("skips a movie TMDB fails to return and adds it on a later run", async () => {
      mostRated(1, 12);
      server.use(http.get(`${TMDB}/movie/505`, () => new HttpResponse(null, { status: 500 })));
      await runCatalogTopUp();
      const before = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;
      expect(before.works.map((movie) => movie.id)).not.toContain("505");

      server.resetHandlers();
      tmdbPairs();
      mostRated(1, 12);
      await runCatalogTopUp();
      const after = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;
      expect(after.works.map((movie) => movie.id)).toContain("505");
    });
  });
});

/**
 * Shows come in pairs that share a creator and nothing else the ranking can
 * tell apart (TMDB's fixture otherwise gives each show its own creator and
 * lead), so whichever show is drawn as the answer, its twin is the closest guess.
 */
function tmdbShowPairs() {
  server.use(
    http.get(`${TMDB}/tv/:showId`, ({ params }) => {
      const id = Number(params.showId);
      const pair = Math.floor(id / 2);
      return HttpResponse.json(
        tmdbTvShow(id, {
          first_air_date: `${1950 + pair * 7}-01-01`,
          created_by: [{ id: pair, name: `Creator of pair ${pair}`, profile_path: null }],
        }),
      );
    }),
  );
}

/** TMDB's most-rated shows: `count` of them on the first page, ids from `firstId` up. */
async function seedTvCatalog(count: number, firstId = 100) {
  server.use(
    http.get(`${TMDB}/discover/tv`, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get("page"));
      const ids = page === 1 ? range(firstId, count) : [];
      return HttpResponse.json(tmdbTvPage(ids.map((id) => tmdbTvShow(id))));
    }),
  );
  mostRated(0, 0);
  await runCatalogTopUp();
}

describe("the TV game", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    tmdbShowPairs();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ranks TMDB's most-rated shows against one answer, its co-created twin second", async () => {
    await seedTvCatalog(12);

    const res = await api.get<DailyGamePuzzle>(`/api/daily-game/tv/${TODAY}`);

    expect(res.statusCode).toBe(200);
    expect(new Set(res.body.works.map((show) => show.id))).toStrictEqual(
      new Set(range(100, 12).map(String)),
    );
    const answer = answerOf(res.body.works);
    const twinId = String(Number(answer?.id) ^ 1);
    const twin = res.body.works.find((show) => show.id === twinId);
    expect(twin?.rank).toBe(2);
    expect(twin?.clues.map((clue) => clue.text)).toContain(
      `Same creator: Creator of pair ${Math.floor(Number(twinId) / 2)}`,
    );
  });

  it("sends a thumbnail of each show's poster", async () => {
    await seedTvCatalog(12);

    const { works: shows } = (await api.get<DailyGamePuzzle>(`/api/daily-game/tv/${TODAY}`)).body;

    expect(shows.find((show) => show.id === "105")?.imageUrl).toBe(
      "https://image.tmdb.org/t/p/w92/show-105.jpg",
    );
  });

  it("keeps its shows apart from the movie game's, though TMDB reuses ids across the two", async () => {
    await seedTvCatalog(12);
    await seedCatalog(12);

    const shows = (await api.get<DailyGamePuzzle>(`/api/daily-game/tv/${TODAY}`)).body;
    const movies = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;

    expect(shows.works.map((show) => show.title)).toContain("Show 100");
    expect(shows.works.map((show) => show.title)).not.toContain("Movie 100");
    expect(movies.works.map((movie) => movie.title)).not.toContain("Show 100");
  });
});

// Results are stamped by the database clock, which fake timers cannot move,
// so these tests play the real day.
const today = () => new Date().toISOString().slice(0, 10);

const record = (body: object, date = today(), clubType = "movie", as?: TestSession) =>
  api.post(`/api/daily-game/${clubType}/${date}/result`, { body, as });

const player = () => crypto.randomUUID();

describe("POST /api/daily-game/:clubType/:date/result", () => {
  const admin = requester(adminHandler);

  async function reelatedStats() {
    vi.stubEnv("ADMIN_USER_EMAILS", FIXTURE_USERS.alice.email);
    const res = await admin.get<AdminDashboard>("/api/admin/metrics", {
      as: await signIn("alice"),
    });
    expect(res.statusCode).toBe(200);
    return res.body.dailyGames.find((game) => game.workType === WorkType.MOVIE);
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("counts each player's finished game once, solved only if they guessed the answer", async () => {
    await seedCatalog(12);
    const puzzle = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${today()}`)).body;
    const answer = answerOf(puzzle.works);
    const misses = puzzle.works.filter((movie) => movie.rank > 1).map((movie) => movie.id);
    const solver = player();

    const solved = await record({ playerId: solver, guesses: [misses[0], answer?.id], hints: 1 });
    await record({ playerId: player(), guesses: misses.slice(0, 4), hints: 0 });
    await record({ playerId: solver, guesses: misses.slice(0, 6), hints: 0 });

    expect(solved.statusCode).toBe(200);
    const stats = await reelatedStats();
    expect(stats?.players.current).toBe(2);
    expect(stats?.games.current).toBe(2);
    expect(stats?.solves).toStrictEqual({ numerator: 1, denominator: 2 });
    expect(stats?.hinted).toStrictEqual({ numerator: 1, denominator: 2 });
    expect(stats?.guesses).toStrictEqual([
      { guesses: 2, solved: 1, gaveUp: 0 },
      { guesses: 4, solved: 0, gaveUp: 1 },
    ]);
    expect(stats?.returning).toStrictEqual({ numerator: 0, denominator: 2 });
    expect(stats?.puzzles.find((day) => day.date === today())).toStrictEqual({
      date: today(),
      puzzle: puzzle.puzzle,
      answer: answer?.title,
      players: 2,
      solved: 1,
      medianGuesses: 2,
      hinted: 1,
    });
  });

  it("counts a signed-in player once, whichever browser they finish on", async () => {
    await seedCatalog(12);
    const puzzle = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${today()}`)).body;
    const answer = answerOf(puzzle.works);
    const misses = puzzle.works.filter((movie) => movie.rank > 1).map((movie) => movie.id);
    const bob = await signIn("bob");

    await record({ playerId: player(), guesses: [answer?.id], hints: 0 }, today(), "movie", bob);
    await record(
      { playerId: player(), guesses: misses.slice(0, 3), hints: 0 },
      today(),
      "movie",
      bob,
    );
    await record({ playerId: player(), guesses: misses.slice(0, 2), hints: 0 });

    const stats = await reelatedStats();
    expect(stats?.players.current).toBe(2);
    expect(stats?.games.current).toBe(2);
    expect(stats?.solves).toStrictEqual({ numerator: 1, denominator: 2 });
  });

  it("refuses a result for a day no player could be on", async () => {
    await seedCatalog(12);

    const res = await record({ playerId: player(), guesses: [], hints: 0 }, "2020-01-01");

    expect(res.statusCode).toBe(400);
  });

  it("refuses a result without a player id", async () => {
    await seedCatalog(12);
    await api.get(`/api/daily-game/movie/${today()}`);

    const res = await record({ playerId: "me", guesses: [], hints: 0 });

    expect(res.statusCode).toBe(400);
  });

  it("has nowhere to record a game that doesn't exist", async () => {
    const book = await record({ playerId: player(), guesses: [], hints: 0 }, today(), "book");
    const unplayed = await record({ playerId: player(), guesses: [], hints: 0 });

    expect(book.statusCode).toBe(404);
    expect(unplayed.statusCode).toBe(404);
  });
});

describe("/api/daily-game/:clubType/history", () => {
  const YESTERDAY = "2026-10-21";

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    tmdbPairs();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Yesterday's and today's puzzles, each as a player sees it. */
  async function twoDays() {
    vi.setSystemTime(new Date(`${YESTERDAY}T12:00:00Z`));
    await seedCatalog(12);
    const previous = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${YESTERDAY}`)).body;
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    const current = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${TODAY}`)).body;
    const ids = (puzzle: DailyGamePuzzle) => ({
      answer: answerOf(puzzle.works)?.id ?? "",
      misses: puzzle.works.filter((work) => work.rank > 1).map((work) => work.id),
    });
    return { yesterday: ids(previous), today: ids(current) };
  }

  const save = (as: TestSession, finishes: object[]) =>
    api.put<DailyGameHistory>("/api/daily-game/movie/history", { body: { finishes }, as });

  const history = async (as: TestSession) =>
    (await api.get<DailyGameHistory>("/api/daily-game/movie/history", { as })).body.finishes;

  it("keeps the days a signed-in player finished, archive days included, solved only by the answer", async () => {
    const days = await twoDays();
    const bob = await signIn("bob");

    const res = await save(bob, [
      {
        date: YESTERDAY,
        guesses: [days.yesterday.misses[0], days.yesterday.answer],
        hints: 1,
        onTheDay: false,
      },
      { date: TODAY, guesses: days.today.misses.slice(0, 3), hints: 0, onTheDay: true },
      { date: "2026-10-01", guesses: [days.today.answer], hints: 0, onTheDay: true },
    ]);

    const kept = [
      { date: YESTERDAY, solved: true, guesses: 2, hints: 1, solvedOnTheDay: false },
      { date: TODAY, solved: false, guesses: 3, hints: 0, solvedOnTheDay: false },
    ];
    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual({ clubType: "movie", finishes: kept });
    expect(await history(bob)).toStrictEqual(kept);
    expect(await history(await signIn("alice"))).toStrictEqual([]);
  });

  it("keeps a day's better game, and its streak, however often it is saved", async () => {
    const days = await twoDays();
    const bob = await signIn("bob");
    const game = (guesses: string[], onTheDay: boolean) => ({
      date: TODAY,
      guesses,
      hints: 0,
      onTheDay,
    });

    await save(bob, [game([...days.today.misses.slice(0, 2), days.today.answer], true)]);
    await save(bob, [game([days.today.answer], false)]);
    await save(bob, [game(days.today.misses.slice(0, 1), true)]);

    expect(await history(bob)).toStrictEqual([
      { date: TODAY, solved: true, guesses: 1, hints: 0, solvedOnTheDay: true },
    ]);
  });

  it("counts a hint against a game as much as a guess", async () => {
    const days = await twoDays();
    const bob = await signIn("bob");

    await save(bob, [
      { date: TODAY, guesses: [days.today.misses[0], days.today.answer], hints: 0, onTheDay: true },
    ]);
    await save(bob, [{ date: TODAY, guesses: [days.today.answer], hints: 4, onTheDay: true }]);

    expect(await history(bob)).toStrictEqual([
      { date: TODAY, solved: true, guesses: 2, hints: 0, solvedOnTheDay: true },
    ]);
  });

  it("is only for a signed-in player", async () => {
    const read = await api.get("/api/daily-game/movie/history");
    const write = await api.put("/api/daily-game/movie/history", { body: { finishes: [] } });

    expect(read.statusCode).toBe(401);
    expect(write.statusCode).toBe(401);
  });
});

describe("GET /api/club/:clubSlug/daily-game/:year", () => {
  const clubs = requester(clubHandler);
  const DAYS = ["2026-10-20", "2026-10-21", TODAY];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    tmdbPairs();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Plays each of `DAYS` as `session`: a number solves it in that many guesses, `undefined` doesn't. */
  async function play(session: TestSession, results: (number | undefined)[]) {
    const finishes = [];
    for (const [index, guesses] of results.entries()) {
      const date = DAYS[index];
      vi.setSystemTime(new Date(`${date}T12:00:00Z`));
      const { works } = (await api.get<DailyGamePuzzle>(`/api/daily-game/movie/${date}`)).body;
      const misses = works.filter((work) => work.rank > 1).map((work) => work.id);
      const answer = answerOf(works)?.id ?? "";
      finishes.push({
        date,
        guesses:
          guesses === undefined ? misses.slice(0, 4) : [...misses.slice(0, guesses - 1), answer],
        hints: 0,
        onTheDay: true,
      });
    }
    await api.put("/api/daily-game/movie/history", { body: { finishes }, as: session });
  }

  it("ranks the club's members by puzzles solved that year, then by fewest guesses", async () => {
    vi.setSystemTime(new Date(`${DAYS[0]}T12:00:00Z`));
    await seedCatalog(12);
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const carol = await signIn("carol");
    const club = await createClub(alice, { members: [alice, bob] });
    await play(alice, [3, 1, undefined]);
    await play(bob, [1, 2]);
    await play(carol, [1, 1, 1]);

    const res = await clubs.get<ClubDailyGameStandings>(`/api/club/${club.slug}/daily-game/2026`, {
      as: alice,
    });

    expect(res.body.standings).toStrictEqual([
      { memberId: bob.userId, played: 2, solved: 2, averageGuesses: 1.5 },
      { memberId: alice.userId, played: 3, solved: 2, averageGuesses: 2 },
    ]);
    const before = await clubs.get<ClubDailyGameStandings>(
      `/api/club/${club.slug}/daily-game/2025`,
      { as: alice },
    );
    expect(before.body.standings).toStrictEqual([]);
  });
});

describe("POST /api/daily-game/:clubType/:date/cta-click", () => {
  const admin = requester(adminHandler);

  const finish = (playerId: string, as?: TestSession) =>
    api.post(`/api/daily-game/movie/${today()}/result`, {
      body: { playerId, guesses: [], hints: 0 },
      as,
    });

  const click = (body: object, date = today(), clubType = "movie") =>
    api.post(`/api/daily-game/${clubType}/${date}/cta-click`, { body });

  async function funnel() {
    vi.stubEnv("ADMIN_USER_EMAILS", FIXTURE_USERS.alice.email);
    const res = await admin.get<AdminDashboard>("/api/admin/metrics", {
      as: await signIn("alice"),
    });
    expect(res.statusCode).toBe(200);
    return res.body.dailyGames.find((game) => game.workType === WorkType.MOVIE)?.funnel;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("counts the signed-out players who followed the call to start a club, once each", async () => {
    await seedCatalog(12);
    await api.get(`/api/daily-game/movie/${today()}`);
    const [clicker, browser] = [player(), player()];
    await finish(clicker);
    await finish(browser);
    await finish(player(), await signIn("bob"));

    const res = await click({ playerId: clicker });
    await click({ playerId: clicker });

    expect(res.statusCode).toBe(200);
    expect((await funnel())?.clicked).toStrictEqual({ numerator: 1, denominator: 2 });
  });

  it("credits signups to the game's call to start a club and to its shared results", async () => {
    await seedCatalog(12);
    await api.get(`/api/daily-game/movie/${today()}`);
    const before = await funnel();

    await signUpNewUser("from-reelated@movie.club", "From Reelated", {
      cookie: `${SIGNUP_SOURCE_COOKIE}=${SignupSource.REFERRAL}:reelated; ${SIGNUP_CAMPAIGN_COOKIE}=reelated~start_club`,
    });
    await signUpNewUser("from-a-result@movie.club", "From A Result", {
      cookie: `${SIGNUP_SOURCE_COOKIE}=${SignupSource.SHARE}; ${SIGNUP_CAMPAIGN_COOKIE}=share~reelated`,
    });

    const after = await funnel();
    expect(after?.signedUp.numerator).toBe((before?.signedUp.numerator ?? 0) + 1);
    expect(after?.activated.numerator).toBe(before?.activated.numerator);
    expect(after?.shareSignups).toBe((before?.shareSignups ?? 0) + 1);
  });

  it("refuses a click for a day no player could be on, or without a player id", async () => {
    await seedCatalog(12);
    await api.get(`/api/daily-game/movie/${today()}`);

    const past = await click({ playerId: player() }, "2020-01-01");
    const anonymous = await click({ playerId: "me" });

    expect(past.statusCode).toBe(400);
    expect(anonymous.statusCode).toBe(400);
  });

  it("has nowhere to record a click for a game that doesn't exist", async () => {
    const res = await click({ playerId: player() }, today(), "book");

    expect(res.statusCode).toBe(404);
  });
});
