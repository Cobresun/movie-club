/**
 * Integration tests for `netlify/functions/scheduled-work-refresh.ts` — the
 * daily sweep that re-fetches the oldest cached metadata for every media
 * provider.
 *
 * The job exists to rewrite cached rows, so it is only meaningful against a
 * real database. What it wrote is read back off the list endpoint, which is
 * where the refreshed metadata actually reaches a client.
 */
import { http, HttpResponse } from "msw";

import { ClubType, WorkType } from "../../../lib/types/generated/db";
import { type DetailedWorkListItem } from "../../../lib/types/lists";
import { handler as clubHandler } from "../club/index";
import refreshHandler from "../scheduled-work-refresh";
import { googleBooksVolume, igdbGame, tmdbMovie } from "./fixtures/external";
import { signIn } from "./helpers/auth";
import { addWork, createClub, type SeededClub } from "./helpers/factories";
import { requester } from "./helpers/http";
import { failOnRequest, GOOGLE_BOOKS, IGDB, server } from "./setup/externalApis";

const api = requester(clubHandler);

function scheduledRequest(body: unknown) {
  return new Request("https://localhost/.netlify/functions/scheduled-work-refresh", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function run() {
  return refreshHandler(scheduledRequest({ next_run: "2026-01-01T00:00:00Z" }));
}

// `JSON.parse` typed to what the caller expects — mirrors helpers/http.ts.
const parseJson: <T>(input: string) => T = JSON.parse;

type RefreshBody = {
  next_run: string;
  processed: number;
  updated: number;
  skipped: number;
  success: boolean;
  errors: { type: string; externalId: string; error: string }[];
};

const metadataOf = async (club: SeededClub) => {
  const items = await api.get<DetailedWorkListItem[]>(`/api/club/${club.slug}/list/${club.listId}`);
  return items.body.map((item) => item.externalData);
};

describe("scheduled work refresh", () => {
  it("rewrites cached movie details from TMDB", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await addWork(club, alice, { title: "Stale", externalId: "42" });
    await expect(metadataOf(club)).resolves.toMatchObject([{ runtime: 142, status: "Released" }]);

    server.use(
      http.get("https://api.themoviedb.org/3/movie/42", () =>
        HttpResponse.json(tmdbMovie(42, { runtime: 95, status: "Post Production" })),
      ),
    );

    const response = await run();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      processed: 1,
      updated: 1,
    });
    await expect(metadataOf(club)).resolves.toMatchObject([
      { runtime: 95, status: "Post Production" },
    ]);
  });

  it("caches the movie's collection and drops it once TMDB does", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const collection = { id: 10, name: "Star Wars Collection" };
    server.use(
      http.get("https://api.themoviedb.org/3/movie/42", () =>
        HttpResponse.json(tmdbMovie(42, { belongs_to_collection: collection })),
      ),
    );
    await addWork(club, alice, { externalId: "42" });
    await expect(metadataOf(club)).resolves.toMatchObject([{ collection }]);

    server.use(
      http.get("https://api.themoviedb.org/3/movie/42", () =>
        HttpResponse.json(tmdbMovie(42, { runtime: 95 })),
      ),
    );
    await run();

    const [metadata] = await metadataOf(club);
    expect(metadata).toMatchObject({ runtime: 95 });
    expect(metadata).not.toHaveProperty("collection");
  });

  it("replaces the cast rather than appending to it", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await addWork(club, alice, { externalId: "42" });

    server.use(
      http.get("https://api.themoviedb.org/3/movie/42", () =>
        HttpResponse.json(
          tmdbMovie(42, {
            credits: {
              cast: [
                {
                  id: 1,
                  name: "Only Actor",
                  character: "Only Role",
                  order: 0,
                  profile_path: null,
                  popularity: 3,
                },
              ],
              crew: [],
            },
          }),
        ),
      ),
    );

    await run();

    const [metadata] = await metadataOf(club);
    expect(metadata).toMatchObject({ kind: "movie", majorCastNames: ["Only Actor"] });
  });

  it("refreshes book details and their authors", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { type: ClubType.BOOK });
    await addWork(club, alice, { type: WorkType.BOOK, externalId: "bookvolume" });

    server.use(
      http.get("https://www.googleapis.com/books/v1/volumes/bookvolume", () =>
        HttpResponse.json(
          googleBooksVolume("bookvolume", { title: "Fresh Book", authors: ["Fresh Author"] }),
        ),
      ),
    );

    const response = await run();

    await expect(response.json()).resolves.toMatchObject({
      success: true,
      processed: 1,
      updated: 1,
    });
    await expect(metadataOf(club)).resolves.toMatchObject([
      { kind: "book", title: "Fresh Book", authors: ["Fresh Author"] },
    ]);
  });

  it("refreshes game details and replaces their genres", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { type: ClubType.GAME });
    await addWork(club, alice, { type: WorkType.GAME, externalId: "7346" });

    server.use(
      http.post(`${IGDB}/games`, () =>
        HttpResponse.json([igdbGame(7346, { name: "Fresh Game", genres: [{ name: "Puzzle" }] })]),
      ),
    );

    const response = await run();

    await expect(response.json()).resolves.toMatchObject({
      success: true,
      processed: 1,
      updated: 1,
    });
    await expect(metadataOf(club)).resolves.toMatchObject([
      { kind: "game", title: "Fresh Game", genres: ["Puzzle"] },
    ]);
  });

  it("reports a game IGDB no longer lists", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { type: ClubType.GAME });
    await addWork(club, alice, { type: WorkType.GAME, externalId: "7346" });
    server.use(http.post(`${IGDB}/games`, () => HttpResponse.json([])));

    const response = await run();
    const body = parseJson<RefreshBody>(await response.text());

    expect(body).toMatchObject({ processed: 1, updated: 0, skipped: 1 });
    expect(body.errors).toStrictEqual([
      { type: "game", externalId: "7346", error: "IGDB no longer lists this game" },
    ]);
    await expect(metadataOf(club)).resolves.toMatchObject([{ kind: "game", title: "Game 7346" }]);
  });

  it("skips legacy OpenLibrary ids that Google Books cannot resolve", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { type: ClubType.BOOK });
    server.use(
      http.get("https://www.googleapis.com/books/v1/volumes/OL45804W", () =>
        HttpResponse.json(googleBooksVolume("OL45804W")),
      ),
    );
    await addWork(club, alice, { type: WorkType.BOOK, externalId: "OL45804W" });

    // The id is unresolvable, so the sweep must leave it alone rather than
    // spend a Google Books call on it.
    failOnRequest("get", `${GOOGLE_BOOKS}/volumes/:volumeId`);
    failOnRequest("get", `${GOOGLE_BOOKS}/volumes`);

    const response = await run();

    await expect(response.json()).resolves.toMatchObject({ processed: 0 });
  });

  it("keeps going and reports the failure when one work's fetch errors", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await addWork(club, alice, { externalId: "42" });
    await addWork(club, alice, { externalId: "43" });

    server.use(
      http.get(
        "https://api.themoviedb.org/3/movie/42",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    const response = await run();
    const body = parseJson<RefreshBody>(await response.text());

    expect(body).toMatchObject({ success: true, processed: 2, updated: 1, skipped: 1 });
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0]).toMatchObject({ type: "movie", externalId: "42" });
  });

  it("reports success with nothing to do when no metadata is cached", async () => {
    const response = await run();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ processed: 0, updated: 0, skipped: 0 });
  });

  it("returns 500 when the scheduled payload is not the expected shape", async () => {
    const response = await refreshHandler(scheduledRequest({ wrong: "shape" }));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ success: false });
  });
});
