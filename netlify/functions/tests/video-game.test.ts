/**
 * Integration tests for `netlify/functions/video-game.ts`, the game search and
 * browse the add modal reads. IGDB and Twitch's token endpoint are faked at the
 * network boundary, so the real token caching, query building and response
 * parsing run.
 */
import { http, HttpResponse } from "msw";

import { type VideoGameBrowsePage, type VideoGameSearchResult } from "../../../lib/types/videoGame";
import { handler } from "../video-game";
import { igdbGameSummary } from "./fixtures/external";
import { signIn } from "./helpers/auth";
import { requester } from "./helpers/http";
import {
  failOnRequest,
  IGDB,
  IGDB_BROWSE_CATALOG_SIZE,
  server,
  TWITCH_TOKEN,
} from "./setup/externalApis";

const api = requester(handler);

const COVER_URL = "https://images.igdb.com/igdb/image/upload/t_cover_big";

describe("GET /api/video-game/search", () => {
  it("returns matching games with their year, platforms and cover", async () => {
    const alice = await signIn("alice");

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: "Breath of the Wild" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual([
      {
        externalId: "1",
        title: "Breath of the Wild",
        subtitle: "2017 · Switch, WiiU",
        coverUrl: `${COVER_URL}/cover1.jpg`,
      },
    ]);
  });

  it("puts the exact title first, then titles starting with the query, most rated first", async () => {
    const alice = await signIn("alice");
    server.use(
      http.post(`${IGDB}/games`, () =>
        HttpResponse.json([
          igdbGameSummary(1, {
            name: "The Legend of Zelda: Breath of the Wild",
            total_rating_count: 5000,
          }),
          igdbGameSummary(2, { name: "Zelda's Adventure", total_rating_count: 10 }),
          igdbGameSummary(3, { name: "Zelda", total_rating_count: 50 }),
          igdbGameSummary(4, { name: "Zelda II", total_rating_count: 900 }),
        ]),
      ),
    );

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: "zelda" },
      as: alice,
    });

    expect(res.body.map((game) => game.title)).toStrictEqual([
      "Zelda",
      "Zelda II",
      "Zelda's Adventure",
      "The Legend of Zelda: Breath of the Wild",
    ]);
  });

  it("shortens a long platform list and leaves out what IGDB doesn't have", async () => {
    const alice = await signIn("alice");
    server.use(
      http.post(`${IGDB}/games`, () =>
        HttpResponse.json([
          igdbGameSummary(1, {
            name: "Everywhere",
            platforms: ["PC", "PS5", "XSX", "Switch", "Mac"].map((abbreviation) => ({
              name: `Platform ${abbreviation}`,
              abbreviation,
            })),
          }),
          { id: 2, name: "Unknown" },
        ]),
      ),
    );

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: "game" },
      as: alice,
    });

    expect(res.body).toStrictEqual([
      {
        externalId: "1",
        title: "Everywhere",
        subtitle: "2017 · PC, PS5, XSX +2",
        coverUrl: `${COVER_URL}/cover1.jpg`,
      },
      { externalId: "2", title: "Unknown" },
    ]);
  });

  it("searches for the text of a query with quotes in it", async () => {
    const alice = await signIn("alice");

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: '"Portal"' },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.map((game) => game.title)).toStrictEqual(["Portal"]);
  });

  it("searches for the text of a query pasted across lines", async () => {
    const alice = await signIn("alice");

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: "Portal\r\n2" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.map((game) => game.title)).toStrictEqual(["Portal  2"]);
  });

  it("mints a new access token when IGDB stops accepting the cached one", async () => {
    const alice = await signIn("alice");
    await api.get("/api/video-game/search", { query: { q: "first" }, as: alice });
    server.use(
      http.post(
        `${IGDB}/games`,
        () => HttpResponse.json({ message: "Unauthorized" }, { status: 401 }),
        {
          once: true,
        },
      ),
    );

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: "second" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.map((game) => game.title)).toStrictEqual(["second"]);
  });

  it("reuses IGDB's access token rather than minting one per search", async () => {
    const alice = await signIn("alice");
    await api.get("/api/video-game/search", { query: { q: "first" }, as: alice });
    failOnRequest("post", TWITCH_TOKEN);

    const res = await api.get<VideoGameSearchResult[]>("/api/video-game/search", {
      query: { q: "second" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.map((game) => game.title)).toStrictEqual(["second"]);
  });

  it("returns 400 without a query", async () => {
    const alice = await signIn("alice");

    const res = await api.get("/api/video-game/search", { query: { q: "  " }, as: alice });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 when signed out", async () => {
    const res = await api.get("/api/video-game/search", { query: { q: "zelda" } });

    expect(res.statusCode).toBe(401);
  });
});

describe("GET /api/video-game/browse/:tab/:page", () => {
  it("serves a full page with the next page's number, to anyone, from the CDN", async () => {
    const res = await api.get<VideoGameBrowsePage>("/api/video-game/browse/popular/1");

    expect(res.statusCode).toBe(200);
    expect(res.body.results).toHaveLength(20);
    expect(res.body.results[0]).toStrictEqual({
      externalId: "1",
      title: "Game 1",
      subtitle: "2017 · Switch, WiiU",
      coverUrl: `${COVER_URL}/cover1.jpg`,
    });
    expect(res.body.nextPage).toBe(2);
    expect(res.headers["Netlify-CDN-Cache-Control"]).toContain("s-maxage");
  });

  it("leaves out the next page on the last one", async () => {
    const res = await api.get<VideoGameBrowsePage>("/api/video-game/browse/upcoming/2");

    expect(res.statusCode).toBe(200);
    expect(res.body.results.map((game) => game.title)).toStrictEqual(
      Array.from({ length: IGDB_BROWSE_CATALOG_SIZE - 20 }, (_, index) => `Game ${index + 21}`),
    );
    expect(res.body.nextPage).toBeUndefined();
  });

  it("returns 400 for a tab it doesn't serve", async () => {
    const res = await api.get("/api/video-game/browse/trending/1");

    expect(res.statusCode).toBe(400);
  });

  it.each(["0", "-1", "1.5", "first", "26"])("returns 400 for page %s", async (page) => {
    const res = await api.get(`/api/video-game/browse/recent/${page}`);

    expect(res.statusCode).toBe(400);
  });
});
