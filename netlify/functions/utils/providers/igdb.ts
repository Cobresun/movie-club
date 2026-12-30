import axios, { isAxiosError } from "axios";
import { z } from "zod";

import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import {
  type VideoGameBrowsePage,
  type VideoGameBrowseTab,
  type VideoGameSearchResult,
} from "../../../../lib/types/videoGame";

/**
 * IGDB (Twitch's game database), reached only from the server: it sends no
 * CORS headers and every request carries an app access token minted from the
 * client secret. All IGDB HTTP lives in this module.
 */

const IGDB_URL = "https://api.igdb.com/v4";
const TWITCH_TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const COVER_URL = "https://images.igdb.com/igdb/image/upload/t_cover_big";

/** Renewed this long before Twitch says the token expires. */
const TOKEN_EXPIRY_MARGIN_MS = 60 * 60 * 1000;

const tokenSchema = z.object({ access_token: z.string(), expires_in: z.number() });

interface AccessToken {
  value: string;
  expiresAt: number;
}

let cachedToken: AccessToken | undefined;
let pendingToken: Promise<AccessToken> | undefined;

function credentials() {
  const clientId = process.env.IGDB_CLIENT_ID;
  const clientSecret = process.env.IGDB_CLIENT_SECRET;
  if (!hasValue(clientId) || !hasValue(clientSecret)) {
    throw new Error("IGDB_CLIENT_ID and IGDB_CLIENT_SECRET must be set");
  }
  return { clientId, clientSecret };
}

/**
 * An axios error carries the request's config, headers included, and the
 * router logs what a handler throws, so a failed request is rethrown as its
 * endpoint and status alone.
 */
function requestFailure(endpoint: string, error: unknown): Error {
  if (!isAxiosError(error)) return error instanceof Error ? error : new Error(String(error));
  const status = error.response?.status;
  return new Error(`${endpoint} failed${isDefined(status) ? ` with HTTP ${status}` : ""}`);
}

async function requestToken(clientId: string, clientSecret: string): Promise<AccessToken> {
  // In the body, not the query string, so the secret stays out of any logged URL.
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
  });
  const data = await axios
    .post<unknown>(TWITCH_TOKEN_URL, body)
    .then((response) => response.data)
    .catch((error: unknown) => {
      throw requestFailure("Twitch token request", error);
    });
  const token = tokenSchema.parse(data);
  return {
    value: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000 - TOKEN_EXPIRY_MARGIN_MS,
  };
}

/**
 * An app access token lasts about two months, so a warm function container
 * keeps one until shortly before it expires. Concurrent callers share one
 * token request.
 */
async function accessToken(clientId: string, clientSecret: string): Promise<string> {
  if (isDefined(cachedToken) && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  pendingToken ??= requestToken(clientId, clientSecret).finally(() => {
    pendingToken = undefined;
  });
  cachedToken = await pendingToken;
  return cachedToken.value;
}

async function postGamesQuery(query: string, clientId: string, token: string): Promise<unknown> {
  const response = await axios.post<unknown>(`${IGDB_URL}/games`, query, {
    headers: {
      "Client-ID": clientId,
      Authorization: `Bearer ${token}`,
      "Content-Type": "text/plain",
    },
  });
  return response.data;
}

/**
 * POST an Apicalypse query to IGDB's games endpoint and parse the rows it
 * returns. Twitch can revoke a token before it expires, so a 401 drops the
 * cached token and the query is tried once more with a new one.
 */
async function queryGames<T>(query: string, schema: z.ZodType<T>): Promise<T[]> {
  const { clientId, clientSecret } = credentials();
  const token = await accessToken(clientId, clientSecret);
  const data = await postGamesQuery(query, clientId, token)
    .catch(async (error: unknown) => {
      if (!isAxiosError(error) || error.response?.status !== 401) throw error;
      // A concurrent caller may already have replaced it.
      if (cachedToken?.value === token) cachedToken = undefined;
      return postGamesQuery(query, clientId, await accessToken(clientId, clientSecret));
    })
    .catch((error: unknown) => {
      throw requestFailure("IGDB /games query", error);
    });
  return z.array(schema).parse(data);
}

const namedSchema = z.object({ name: z.string() });
const coverSchema = z.object({ image_id: z.string() });
const platformSchema = z.object({ name: z.string(), abbreviation: z.string().optional() });

const gameSummarySchema = z.object({
  id: z.number(),
  name: z.string(),
  first_release_date: z.number().optional(),
  cover: coverSchema.optional(),
  platforms: z.array(platformSchema).optional(),
  total_rating_count: z.number().optional(),
});
export type IgdbGameSummary = z.infer<typeof gameSummarySchema>;

const SUMMARY_FIELDS = [
  "name",
  "first_release_date",
  "cover.image_id",
  "platforms.name",
  "platforms.abbreviation",
  "total_rating_count",
];

const gameDetailsSchema = z.object({
  id: z.number(),
  name: z.string(),
  summary: z.string().optional(),
  first_release_date: z.number().optional(),
  aggregated_rating: z.number().optional(),
  genres: z.array(namedSchema).optional(),
  platforms: z.array(platformSchema).optional(),
  involved_companies: z
    .array(
      // IGDB omits a false flag, and a company it can't expand comes back
      // without one, which must not fail the rest of a refresh batch.
      z.object({
        company: namedSchema.optional(),
        developer: z.boolean().default(false),
        publisher: z.boolean().default(false),
      }),
    )
    .optional(),
});
export type IgdbGame = z.infer<typeof gameDetailsSchema>;

const DETAIL_FIELDS = [
  "name",
  "summary",
  "first_release_date",
  "aggregated_rating",
  "genres.name",
  "platforms.name",
  "involved_companies.company.name",
  "involved_companies.developer",
  "involved_companies.publisher",
];

const similarGamesSchema = z.object({
  id: z.number(),
  similar_games: z.array(gameSummarySchema).optional(),
});

/**
 * Game types a club would review: main games, expansions, standalone
 * expansions, remakes, remasters and expanded editions. Leaves out DLC, mods,
 * bundles, episodes, seasons, ports, forks, packs and updates, and
 * `version_parent` drops the deluxe and collector's editions of a game.
 */
const CATALOG_FILTER = "game_type = (0,2,4,8,9,10) & version_parent = null";

/** IGDB ids are numeric; anything else can't name a game and must not reach a query. */
const IGDB_ID_PATTERN = /^[0-9]+$/u;

function idList(ids: readonly string[]): string {
  return `(${ids.join(",")})`;
}

/**
 * Whole details for each game id IGDB knows. Ids it doesn't are left out.
 * Callers pass a refresh batch or a handful of seeds, well under IGDB's
 * 500-row `limit`, so one query covers them.
 */
export async function getIgdbGames(externalIds: readonly string[]): Promise<IgdbGame[]> {
  const ids = externalIds.filter((id) => IGDB_ID_PATTERN.test(id));
  if (!hasElements(ids)) return [];
  return queryGames(
    `fields ${DETAIL_FIELDS.join(",")}; where id = ${idList(ids)}; limit ${ids.length};`,
    gameDetailsSchema,
  );
}

/** The games IGDB lists as similar to each of `externalIds`, keyed by that id. */
export async function getIgdbSimilarGames(
  externalIds: readonly string[],
): Promise<Map<string, IgdbGameSummary[]>> {
  const ids = externalIds.filter((id) => IGDB_ID_PATTERN.test(id));
  if (!hasElements(ids)) return new Map();
  const fields = SUMMARY_FIELDS.map((field) => `similar_games.${field}`).join(",");
  const games = await queryGames(
    `fields ${fields}; where id = ${idList(ids)}; limit ${ids.length};`,
    similarGamesSchema,
  );
  return new Map(games.map((game) => [String(game.id), game.similar_games ?? []]));
}

function igdbCoverUrl(imageId: string): string {
  return `${COVER_URL}/${imageId}.jpg`;
}

function releaseYear(firstReleaseDate: number | undefined): number | undefined {
  return isDefined(firstReleaseDate)
    ? new Date(firstReleaseDate * 1000).getUTCFullYear()
    : undefined;
}

const SUBTITLE_PLATFORMS = 3;

function platformsLabel(platforms: IgdbGameSummary["platforms"]): string | undefined {
  if (!isDefined(platforms) || !hasElements(platforms)) return undefined;
  const names = platforms.map((platform) => platform.abbreviation ?? platform.name);
  const shown = names.slice(0, SUBTITLE_PLATFORMS).join(", ");
  const hidden = names.length - SUBTITLE_PLATFORMS;
  return hidden > 0 ? `${shown} +${hidden}` : shown;
}

export function toVideoGameSearchResult(game: IgdbGameSummary): VideoGameSearchResult {
  const subtitle = [releaseYear(game.first_release_date), platformsLabel(game.platforms)]
    .filter(isDefined)
    .join(" · ");
  return {
    externalId: String(game.id),
    title: game.name,
    ...(hasValue(subtitle) ? { subtitle } : {}),
    ...(isDefined(game.cover) ? { coverUrl: igdbCoverUrl(game.cover.image_id) } : {}),
  };
}

/** Games a search asks IGDB for, before {@link rankSearchResults} keeps the best. */
const SEARCH_CANDIDATES = 50;
const SEARCH_RESULTS = 20;

/**
 * IGDB's search ranks by text relevance alone, so the game everyone means by
 * "zelda" can sit below a dozen obscure namesakes. A title equal to the query
 * comes first, then one starting with it, then the rest; within each, the
 * most-rated game first.
 */
function rankSearchResults(query: string, games: readonly IgdbGameSummary[]): IgdbGameSummary[] {
  const needle = query.trim().toLowerCase();
  const tier = (game: IgdbGameSummary) => {
    const title = game.name.toLowerCase();
    if (title === needle) return 0;
    return title.startsWith(needle) ? 1 : 2;
  };
  return games
    .map((game, index) => ({ game, index, tier: tier(game) }))
    .toSorted((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      const ratings = (b.game.total_rating_count ?? 0) - (a.game.total_rating_count ?? 0);
      return ratings === 0 ? a.index - b.index : ratings;
    })
    .slice(0, SEARCH_RESULTS)
    .map(({ game }) => game);
}

/** A quote, backslash or line break would end, escape or break the quoted search text, so they go. */
function searchText(query: string): string {
  return query.replaceAll(/["\\\r\n]/gu, " ").trim();
}

export async function searchIgdbGames(query: string): Promise<VideoGameSearchResult[]> {
  const text = searchText(query);
  if (!hasValue(text)) return [];
  const games = await queryGames(
    `search "${text}"; fields ${SUMMARY_FIELDS.join(",")}; where ${CATALOG_FILTER}; limit ${SEARCH_CANDIDATES};`,
    gameSummarySchema,
  );
  return rankSearchResults(text, games).map(toVideoGameSearchResult);
}

const DAY_SECONDS = 24 * 60 * 60;
/** How far back "recent" reaches. */
const RECENT_DAYS = 120;
/**
 * Followers before release. Games below it are mostly shovelware and
 * placeholders nobody is waiting for.
 */
const MIN_HYPES = 10;
/** Ratings that mark a recent release as one people played. */
const MIN_RECENT_RATINGS = 5;

/** The filter and order of each browse tab, as of `now` (unix seconds). */
const BROWSE_QUERIES: Record<VideoGameBrowseTab, (now: number) => { where: string; sort: string }> =
  {
    popular: () => ({ where: "total_rating_count != null", sort: "total_rating_count desc" }),
    recent: (now) => ({
      where: `first_release_date >= ${now - RECENT_DAYS * DAY_SECONDS} & first_release_date <= ${now} & (total_rating_count >= ${MIN_RECENT_RATINGS} | hypes >= ${MIN_HYPES})`,
      sort: "first_release_date desc",
    }),
    upcoming: (now) => ({
      where: `first_release_date > ${now} & hypes >= ${MIN_HYPES}`,
      sort: "first_release_date asc",
    }),
  };

const BROWSE_PAGE_SIZE = 20;

/**
 * The last browse page served. Each page is its own CDN entry, so an uncapped
 * page number would let any caller miss the cache on every request and spend
 * the app's IGDB rate limit.
 */
export const MAX_BROWSE_PAGE = 25;

/**
 * One page of a browse tab (pages count from 1 to {@link MAX_BROWSE_PAGE}).
 * One game past the page is asked for, so its presence says whether there is a
 * next page.
 */
export async function browseIgdbGames(
  tab: VideoGameBrowseTab,
  page: number,
): Promise<VideoGameBrowsePage> {
  const { where, sort } = BROWSE_QUERIES[tab](Math.floor(Date.now() / 1000));
  const games = await queryGames(
    `fields ${SUMMARY_FIELDS.join(",")}; where ${CATALOG_FILTER} & ${where}; sort ${sort}; limit ${BROWSE_PAGE_SIZE + 1}; offset ${(page - 1) * BROWSE_PAGE_SIZE};`,
    gameSummarySchema,
  );
  return {
    results: games.slice(0, BROWSE_PAGE_SIZE).map(toVideoGameSearchResult),
    ...(games.length > BROWSE_PAGE_SIZE && page < MAX_BROWSE_PAGE ? { nextPage: page + 1 } : {}),
  };
}
