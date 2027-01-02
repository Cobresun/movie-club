import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { z } from "zod";

import { isDefined } from "../../../../lib/checks/checks";
import {
  deezerAlbum,
  deezerAlbumPage,
  deezerAlbumSummary,
  geminiJsonResponse,
  googleBooksVolume,
  IGDB_ACCESS_TOKEN,
  igdbGame,
  igdbGameSummary,
  tmdbConfig,
  tmdbMovie,
  tmdbTvPage,
  tmdbTvSeason,
  tmdbTvShow,
  TV_SEASON_EPISODE_COUNTS,
  tmdbPage,
} from "../fixtures/external";

/**
 * The only thing the integration suite fakes: the third-party HTTP APIs.
 *
 * Everything below the network — routers, middleware, repositories, Kysely,
 * BetterAuth — runs for real against a live CockroachDB. Intercepting at the
 * boundary rather than with `vi.mock` means `utils/tmdb.ts`,
 * `providers/googleBooks.ts`, `utils/gemini.ts`, `utils/email.ts` and the
 * Cloudinary SDK all execute their real request-building and response-parsing
 * code, so a test can catch a bug in any of it.
 *
 * `onUnhandledRequest: "error"` (see `integration.ts`) means a handler reaching
 * an unmocked host fails the test instead of hitting the internet.
 */

export const TMDB = "https://api.themoviedb.org/3";
export const GOOGLE_BOOKS = "https://www.googleapis.com/books/v1";
export const IGDB = "https://api.igdb.com/v4";
export const TWITCH_TOKEN = "https://id.twitch.tv/oauth2/token";

/** How many games the fake IGDB pages through for a query that names none. */
export const IGDB_BROWSE_CATALOG_SIZE = 25;

/**
 * Answers an Apicalypse query the way IGDB would for the parts the fake can
 * read: `where id = (…)` returns those games, `search "…"` one game of that
 * name, and anything else a page (`limit`, `offset`) of a fixed catalog.
 */
function igdbGamesAnswer(query: string) {
  const ids = /where id = \((?<ids>[0-9,]+)\)/u.exec(query)?.groups?.ids;
  if (isDefined(ids)) return ids.split(",").map((id) => igdbGame(Number(id)));

  const search = /search "(?<text>[^"]*)"/u.exec(query)?.groups?.text;
  if (isDefined(search)) return [igdbGameSummary(1, { name: search })];

  const limit = Number(/limit (?<n>[0-9]+)/u.exec(query)?.groups?.n ?? 10);
  const offset = Number(/offset (?<n>[0-9]+)/u.exec(query)?.groups?.n ?? 0);
  return Array.from({ length: IGDB_BROWSE_CATALOG_SIZE }, (_, index) =>
    igdbGameSummary(index + 1),
  ).slice(offset, offset + limit);
}
export const DEEZER = "https://api.deezer.com";
/** How many albums the fake Deezer charts list, so the last page is reachable. */
export const DEEZER_CHART_SIZE = 30;
export const DEEZER_SELECTION_SIZE = 10;
// The Gemini path ends in `models/<model>:generateContent`; the colon would be
// read as a path parameter by MSW's matcher, so match the host instead.
const GEMINI = /generativelanguage\.googleapis\.com/u;

const CLOUDINARY = "https://api.cloudinary.com/v1_1/:cloud";
export const CLOUDINARY_UPLOAD = `${CLOUDINARY}/image/upload`;
export const CLOUDINARY_DESTROY = `${CLOUDINARY}/image/destroy`;

export interface SentEmail {
  to: string;
  subject: string;
  html: string;
}

/**
 * Emails BetterAuth handed to Resend during the current test. Cleared before
 * each test.
 *
 * This is the test suite's inbox: `helpers/auth.ts` confirms a new account by
 * following the link out of the verification email, exactly as a user would,
 * rather than flipping `emailVerified` in the database.
 */
export const sentEmails: SentEmail[] = [];

const resendPayloadSchema = z.object({
  to: z.union([z.string(), z.array(z.string())]),
  subject: z.string(),
  html: z.string(),
});

export const server = setupServer(
  http.get(`${TMDB}/configuration`, () => HttpResponse.json(tmdbConfig())),

  http.get(`${TMDB}/movie/:movieId`, ({ params }) =>
    HttpResponse.json(tmdbMovie(Number(params.movieId))),
  ),

  http.get(`${TMDB}/person/:personId`, ({ params }) => {
    const id = Number(params.personId);
    return HttpResponse.json({ id, name: `Person ${id}`, profile_path: `/person-${id}.jpg` });
  }),

  // TMDB 404s a season the show does not have, rather than listing it empty.
  http.get(`${TMDB}/tv/:showId/season/:seasonNumber`, ({ params }) => {
    const seasonNumber = Number(params.seasonNumber);
    if (!(seasonNumber in TV_SEASON_EPISODE_COUNTS)) {
      return HttpResponse.json({ status_code: 34 }, { status: 404 });
    }
    return HttpResponse.json(tmdbTvSeason(Number(params.showId), seasonNumber));
  }),

  http.get(`${TMDB}/tv/:showId`, ({ params }) =>
    HttpResponse.json(tmdbTvShow(Number(params.showId))),
  ),
  http.get(`${TMDB}/movie/:movieId/recommendations`, () => HttpResponse.json(tmdbPage([]))),
  // The daily game catalog reads both games' lists on every run; a test about
  // one game leaves the other's list empty.
  http.get(`${TMDB}/discover/tv`, () => HttpResponse.json(tmdbTvPage([]))),

  http.get(`${GOOGLE_BOOKS}/volumes/:volumeId`, ({ params }) =>
    HttpResponse.json(googleBooksVolume(String(params.volumeId))),
  ),

  http.get(`${GOOGLE_BOOKS}/volumes`, ({ request }) => {
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return HttpResponse.json({ totalItems: 1, items: [googleBooksVolume(`vol-${query}`)] });
  }),

  // Twitch mints IGDB's app access token from the client id and secret,
  // posted as a form body.
  http.post(TWITCH_TOKEN, async ({ request }) => {
    const params = new URLSearchParams(await request.text());
    if (
      params.get("client_id") !== process.env.IGDB_CLIENT_ID ||
      params.get("client_secret") !== process.env.IGDB_CLIENT_SECRET
    ) {
      return HttpResponse.json({ status: 403, message: "invalid client secret" }, { status: 403 });
    }
    return HttpResponse.json({
      access_token: IGDB_ACCESS_TOKEN,
      expires_in: 5_000_000,
      token_type: "bearer",
    });
  }),

  http.post(`${IGDB}/games`, async ({ request }) => {
    if (
      request.headers.get("Client-ID") !== process.env.IGDB_CLIENT_ID ||
      request.headers.get("Authorization") !== `Bearer ${IGDB_ACCESS_TOKEN}`
    ) {
      return HttpResponse.json({ message: "Authorization Failure" }, { status: 401 });
    }
    const query = await request.text();
    // Apicalypse can't parse a quoted string broken across lines.
    if (/"[^"]*[\r\n][^"]*"/u.test(query)) {
      return HttpResponse.json([{ title: "Syntax Error", status: 400 }], { status: 400 });
    }
    return HttpResponse.json(igdbGamesAnswer(query));
  }),
  http.get(`${DEEZER}/album/:albumId`, ({ params }) =>
    HttpResponse.json(deezerAlbum(Number(params.albumId))),
  ),

  http.get(`${DEEZER}/search/album`, ({ request }) => {
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return HttpResponse.json(deezerAlbumPage([deezerAlbumSummary(7, { title: `Album ${query}` })]));
  }),

  // The chart pages by `index` and `limit` but, like Deezer's, never says
  // whether another page follows.
  http.get(`${DEEZER}/chart/0/albums`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    const index = Number(params.get("index") ?? 0);
    const limit = Number(params.get("limit") ?? 25);
    const end = Math.min(index + limit, DEEZER_CHART_SIZE);
    const albums = Array.from({ length: Math.max(end - index, 0) }, (_, i) =>
      deezerAlbumSummary(index + i + 1),
    );
    return HttpResponse.json(deezerAlbumPage(albums));
  }),

  // The editorial selection is one short list, whatever `index` asks for.
  http.get(`${DEEZER}/editorial/0/selection`, () =>
    HttpResponse.json(
      deezerAlbumPage(
        Array.from({ length: DEEZER_SELECTION_SIZE }, (_, i) => deezerAlbumSummary(900 + i)),
      ),
    ),
  ),

  http.post(GEMINI, () =>
    HttpResponse.json(
      geminiJsonResponse({
        questions: ["What did you make of the ending?", "Who was the villain?"],
      }),
    ),
  ),

  // Resend, reached through the SDK by BetterAuth's verification and
  // password-reset emails. The payload is kept so tests (and the sign-up
  // fixture) can read what was actually sent.
  http.post("https://api.resend.com/emails", async ({ request }) => {
    const payload = resendPayloadSchema.parse(await request.json());
    sentEmails.push({
      to: Array.isArray(payload.to) ? payload.to[0] : payload.to,
      subject: payload.subject,
      html: payload.html,
    });
    return HttpResponse.json({ id: "test-email-id" });
  }),

  // Cloudinary avatar upload / delete.
  http.post(CLOUDINARY_UPLOAD, () =>
    HttpResponse.json({
      secure_url: "https://res.cloudinary.com/test-cloud/image/upload/avatar.jpg",
      public_id: "avatar-public-id",
    }),
  ),
  http.post(CLOUDINARY_DESTROY, () => HttpResponse.json({ result: "ok" })),
);

/**
 * Makes any matching request blow up for the rest of the current test.
 *
 * This is how the suite says "this endpoint must not be reached" — for a cache
 * that should spare a second fetch, or a cleanup that has nothing to clean up.
 * Asserting on a log of intercepted requests would instead couple the test to
 * the calls a handler happens to make, which is the thing the integration
 * suite is trying not to care about.
 */
export function failOnRequest(method: "get" | "post" | "delete", path: string | RegExp) {
  server.use(
    http[method](path, ({ request }) => {
      throw new Error(`Unexpected request to ${request.method} ${request.url}`);
    }),
  );
}

/** The most recent email sent to `address`, or undefined if there is none. */
export function lastEmailTo(address: string): SentEmail | undefined {
  return sentEmails.filter((email) => email.to === address).at(-1);
}
