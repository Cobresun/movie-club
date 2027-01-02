/**
 * Tests for netlify/functions/utils/tmdb.ts
 *
 * Real axios against MSW-faked HTTP: `netlify/functions/tests/mocks/handlers.ts`
 * answers `/configuration` and `/movie/:id` with the default fixtures, and a
 * test overrides them with `server.use` when it needs a different body. The
 * fixture is derived from the requested id, so asserting on the returned movie
 * is also what proves the right id was fetched.
 */
import { HttpResponse, http } from "msw";

import { WorkType } from "../../../../lib/types/generated/db";
import { type TMDBMovieData } from "../../../../lib/types/movie";
import { TMDB_IMAGE_BASE_URL, tmdbMovie } from "../../tests/fixtures/external";
import { server } from "../../tests/mocks/server";

const MOVIE_URL = "https://api.themoviedb.org/3/movie/:movieId";
const PERSON_URL = "https://api.themoviedb.org/3/person/:personId";

// tmdb.ts memoizes the /configuration response in a module-scoped promise, so
// each test re-imports the module to get that cache cleared.
async function importTmdb() {
  const mod = await import("../tmdb");
  return mod;
}

/** Serve `/movie/:id` with the default fixture, altered by `overrides`. */
function respondWithMovie(overrides: Partial<TMDBMovieData>) {
  server.use(
    http.get(MOVIE_URL, ({ params }) =>
      HttpResponse.json(tmdbMovie(Number(params.movieId), overrides)),
    ),
  );
}

function movieWork(externalId?: string) {
  return {
    id: `work-${externalId ?? "none"}`,
    type: WorkType.MOVIE,
    title: "Inception",
    createdDate: "2024-01-01",
    ...(externalId === undefined ? {} : { externalId }),
  };
}

beforeEach(() => {
  vi.stubEnv("TMDB_API_KEY", "test-api-key");
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// ---------------------------------------------------------------------------
// getTMDBMovieData
// ---------------------------------------------------------------------------

describe("getTMDBMovieData", () => {
  it("returns the TMDB body for the requested movie", async () => {
    const { getTMDBMovieData } = await importTmdb();

    const result = await getTMDBMovieData(27205);

    expect(result.data).toStrictEqual(tmdbMovie(27205));
  });

  it("propagates TMDB errors", async () => {
    const { getTMDBMovieData } = await importTmdb();
    server.use(
      http.get(MOVIE_URL, () =>
        HttpResponse.json({ status_message: "Not found" }, { status: 404 }),
      ),
    );

    await expect(getTMDBMovieData(27205)).rejects.toThrow("Request failed with status code 404");
  });

  it("propagates transport failures", async () => {
    const { getTMDBMovieData } = await importTmdb();
    server.use(http.get(MOVIE_URL, () => HttpResponse.error()));

    await expect(getTMDBMovieData(27205)).rejects.toThrow("Network error");
  });
});

// ---------------------------------------------------------------------------
// getTMDBMovieCard
// ---------------------------------------------------------------------------

describe("getTMDBMovieCard", () => {
  it("gives the movie's title and poster", async () => {
    const { getTMDBMovieCard } = await importTmdb();
    respondWithMovie({ poster_path: "/poster.jpg" });

    await expect(getTMDBMovieCard(27205)).resolves.toStrictEqual({
      title: "Movie 27205",
      posterUrl: `${TMDB_IMAGE_BASE_URL}w154/poster.jpg`,
    });
  });

  it("asks TMDB about a movie once", async () => {
    const { getTMDBMovieCard } = await importTmdb();
    const first = await getTMDBMovieCard(27205);
    server.use(http.get(MOVIE_URL, () => HttpResponse.error()));

    await expect(getTMDBMovieCard(27205)).resolves.toStrictEqual(first);
  });

  it("asks again after a failure", async () => {
    const { getTMDBMovieCard } = await importTmdb();
    server.use(http.get(MOVIE_URL, () => HttpResponse.error(), { once: true }));

    await expect(getTMDBMovieCard(27205)).rejects.toThrow("Network error");
    await expect(getTMDBMovieCard(27205)).resolves.toMatchObject({ title: "Movie 27205" });
  });
});

// ---------------------------------------------------------------------------
// getTMDBPersonCard
// ---------------------------------------------------------------------------

describe("getTMDBPersonCard", () => {
  it("gives the person's name and profile photo, or an empty string when absent", async () => {
    const { getTMDBPersonCard } = await importTmdb();
    server.use(
      http.get(PERSON_URL, ({ params }) => {
        const id = Number(params.personId);
        return HttpResponse.json({
          id,
          name: `Person ${id}`,
          profile_path: id === 1 ? "/portrait.jpg" : null,
        });
      }),
    );

    await expect(getTMDBPersonCard(1)).resolves.toStrictEqual({
      title: "Person 1",
      posterUrl: `${TMDB_IMAGE_BASE_URL}w185/portrait.jpg`,
    });
    await expect(getTMDBPersonCard(2)).resolves.toStrictEqual({
      title: "Person 2",
      posterUrl: "",
    });
  });

  it("caches a person lookup and retries after a transient failure", async () => {
    const { getTMDBPersonCard } = await importTmdb();
    server.use(
      http.get(PERSON_URL, () => HttpResponse.error(), { once: true }),
      http.get(PERSON_URL, ({ params }) => {
        const id = Number(params.personId);
        return HttpResponse.json({
          id,
          name: `Person ${id}`,
          profile_path: "/p.jpg",
        });
      }),
    );

    await expect(getTMDBPersonCard(9)).rejects.toThrow("Network error");
    const loaded = await getTMDBPersonCard(9);
    expect(loaded.title).toBe("Person 9");

    server.use(http.get(PERSON_URL, () => HttpResponse.error()));
    await expect(getTMDBPersonCard(9)).resolves.toStrictEqual(loaded);
  });
});

// ---------------------------------------------------------------------------
// getDetailedWorks
// ---------------------------------------------------------------------------

describe("getDetailedWorks", () => {
  it("returns an empty array when called with no works", async () => {
    const { getDetailedWorks } = await importTmdb();

    const result = await getDetailedWorks([]);

    expect(result).toStrictEqual([]);
  });

  it("attaches externalData to works that have an externalId", async () => {
    const { getDetailedWorks } = await importTmdb();

    const result = await getDetailedWorks([movieWork("27205")]);

    expect(result).toHaveLength(1);
    expect(result[0]?.externalData).toStrictEqual(tmdbMovie(27205));
  });

  it("leaves works without an externalId unchanged", async () => {
    const { getDetailedWorks } = await importTmdb();
    const work = movieWork();

    const result = await getDetailedWorks([work]);

    expect(result).toStrictEqual([work]);
  });

  it("leaves works with an empty externalId unchanged", async () => {
    const { getDetailedWorks } = await importTmdb();
    const work = movieWork("");

    const result = await getDetailedWorks([work]);

    expect(result).toStrictEqual([work]);
  });

  it("processes multiple works in parallel", async () => {
    const { getDetailedWorks } = await importTmdb();

    const result = await getDetailedWorks([movieWork("27205"), movieWork("550")]);

    expect(result).toHaveLength(2);
    expect(result[0]?.externalData?.title).toBe("Movie 27205");
    expect(result[1]?.externalData?.title).toBe("Movie 550");
  });

  it("propagates TMDB fetch errors", async () => {
    const { getDetailedWorks } = await importTmdb();
    server.use(http.get(MOVIE_URL, () => HttpResponse.error()));

    await expect(getDetailedWorks([movieWork("27205")])).rejects.toThrow("Network error");
  });
});
