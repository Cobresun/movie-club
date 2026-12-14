/**
 * Integration tests for `netlify/functions/work-search.ts`: search and browse
 * for media whose source the browser cannot call itself, through the
 * work type's entry in `utils/catalogSearch.ts`.
 */
import { http, HttpResponse } from "msw";

import { WorkType } from "../../../lib/types/generated/db";
import { type BrowsePage, type WorkSearchResult } from "../../../lib/types/search";
import { handler } from "../work-search";
import { deezerAlbumPage, deezerAlbumSummary } from "./fixtures/external";
import { signIn } from "./helpers/auth";
import { requester } from "./helpers/http";
import { DEEZER, DEEZER_CHART_SIZE, server } from "./setup/externalApis";

const api = requester(handler);

describe("GET /api/work-search/:workType", () => {
  it("finds albums, naming the artist and any release that is not a full album", async () => {
    server.use(
      http.get(`${DEEZER}/search/album`, () =>
        HttpResponse.json(
          deezerAlbumPage([
            deezerAlbumSummary(1, { title: "Kid A" }),
            deezerAlbumSummary(2, { title: "Pyramid Song", record_type: "single" }),
          ]),
        ),
      ),
    );

    const alice = await signIn("alice");

    const res = await api.get<WorkSearchResult[]>(`/api/work-search/${WorkType.ALBUM}`, {
      query: { q: "radiohead" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual([
      {
        externalId: "1",
        title: "Kid A",
        subtitle: "Artist 1",
        imageUrl: "https://cdn-images.dzcdn.net/images/cover/1/500x500.jpg",
      },
      {
        externalId: "2",
        title: "Pyramid Song",
        subtitle: "Artist 2 · Single",
        imageUrl: "https://cdn-images.dzcdn.net/images/cover/2/500x500.jpg",
      },
    ]);
  });

  it("rejects a missing query", async () => {
    const alice = await signIn("alice");

    const res = await api.get(`/api/work-search/${WorkType.ALBUM}`, {
      query: { q: "  " },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
  });

  it("answers 404 for a work type the browser searches itself", async () => {
    const alice = await signIn("alice");

    const res = await api.get(`/api/work-search/${WorkType.MOVIE}`, {
      query: { q: "alien" },
      as: alice,
    });

    expect(res.statusCode).toBe(404);
  });

  it("fails rather than answering empty when Deezer reports an error", async () => {
    server.use(
      http.get(`${DEEZER}/search/album`, () =>
        HttpResponse.json({ error: { type: "Exception", message: "Quota limit exceeded" } }),
      ),
    );

    const alice = await signIn("alice");

    const res = await api.get(`/api/work-search/${WorkType.ALBUM}`, {
      query: { q: "radiohead" },
      as: alice,
    });

    expect(res.statusCode).toBe(500);
  });

  it("is only for signed-in members", async () => {
    const res = await api.get(`/api/work-search/${WorkType.ALBUM}`, { query: { q: "radiohead" } });

    expect(res.statusCode).toBe(401);
  });
});

describe("GET /api/work-search/:workType/browse/:tab", () => {
  it("pages through the album charts until the last page", async () => {
    const first = await api.get<BrowsePage>(`/api/work-search/${WorkType.ALBUM}/browse/top`);
    const second = await api.get<BrowsePage>(`/api/work-search/${WorkType.ALBUM}/browse/top`, {
      query: { page: "2" },
    });

    expect(first.body.nextPage).toBe(2);
    expect(first.body.results.at(0)?.title).toBe("Album 1");
    expect(second.body.nextPage).toBeUndefined();
    expect(second.body.results.at(-1)?.title).toBe(`Album ${DEEZER_CHART_SIZE}`);
  });

  it("serves new releases", async () => {
    const res = await api.get<BrowsePage>(`/api/work-search/${WorkType.ALBUM}/browse/new`);

    expect(res.statusCode).toBe(200);
    expect(res.body.results).not.toHaveLength(0);
  });

  it("answers 404 for a tab the source does not have", async () => {
    const res = await api.get(`/api/work-search/${WorkType.ALBUM}/browse/jazz`);

    expect(res.statusCode).toBe(404);
  });
});
