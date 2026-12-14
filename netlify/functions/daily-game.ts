import {
  type Handler,
  type HandlerContext,
  type HandlerEvent,
  type HandlerResponse,
} from "@netlify/functions";
import { z } from "zod";

import { hasElements, isDefined } from "../../lib/checks/checks.js";
import {
  dailyGameCtaClickBodySchema,
  dailyGameHistoryBodySchema,
  dailyGameResultBodySchema,
  isSomebodysToday,
  latestPuzzleDate,
  puzzleDateSchema,
  puzzleNumber,
} from "../../lib/dailyGame.js";
import {
  type DailyGameArchive,
  type DailyGameHistory,
  type DailyGamePuzzle,
} from "../../lib/types/dailyGame";
import { ClubType } from "../../lib/types/generated/db.js";
import DailyGameRepository from "./repositories/DailyGameRepository";
import { addMissingWorks, answerFor, type CatalogError, MIN_POOL_SIZE } from "./utils/dailyGame";
import { parseBody } from "./utils/parseBody";
import { providerForClub } from "./utils/providers";
import { type DailyGame, type DailyGamePool, type MediaProvider } from "./utils/providers/types";
import { badRequest, notFound, ok } from "./utils/responses";
import { isRouterResponse, Router } from "./utils/router";
import { loggedIn, sessionUserId } from "./utils/session";

const router = new Router("/api/daily-game");

/**
 * Ranking every work is the expensive part, and a day's puzzle reads the same
 * for everyone, so the CDN answers repeat requests. Ranks can still shift a
 * little while the pool grows during the day; ten minutes is fresh enough.
 * Past that the CDN still answers at once and fetches the newer ranks behind
 * the response, so only a date's first player waits on the ranking.
 */
const PUZZLE_CACHE_CONTROL = "public, durable, s-maxage=600, stale-while-revalidate=86400";

/** A stale archive would be missing today's puzzle, so it is only kept briefly. */
const ARCHIVE_CACHE_CONTROL = "public, durable, s-maxage=600, stale-while-revalidate=600";

/**
 * Works cached on the spot when the catalog is too small to play. Only a
 * published production deploy runs the scheduled catalog job, so a deploy
 * preview, `netlify dev`, and production before the job's first run would
 * otherwise never have a game. Kept to about one source page, so a visitor
 * cannot make a request fetch more than that.
 */
const STARTER_CATALOG_SIZE = 20;

async function loadPlayablePool(provider: MediaProvider, game: DailyGame): Promise<DailyGamePool> {
  const pool = await game.loadPool();
  if (pool.size >= MIN_POOL_SIZE) return pool;
  const errors: CatalogError[] = [];
  await addMissingWorks(provider, game, STARTER_CATALOG_SIZE, errors);
  errors.forEach((e) => console.log(`Starter catalog: ${e.externalId}: ${e.error}`));
  return game.loadPool();
}

const cdnCached = (response: HandlerResponse, cacheControl: string): HandlerResponse => ({
  ...response,
  headers: { ...response.headers, "Netlify-CDN-Cache-Control": cacheControl },
});

const clubTypeSchema = z.object({ clubType: z.enum(ClubType) });

const paramsSchema = clubTypeSchema.extend({ date: puzzleDateSchema });

// Public, like the puzzles it lists. Dates only: an answer is never sent
// before its puzzle is opened.
router.get("/:clubType/archive", async ({ params }, res) => {
  const parsed = clubTypeSchema.safeParse(params);
  if (!parsed.success) return res(badRequest("Expected a club type"));
  const { clubType } = parsed.data;

  const provider = providerForClub(clubType);
  if (!isDefined(provider.dailyGame)) return res(notFound("This club type has no daily game"));

  const dates = await DailyGameRepository.getPuzzleDates(
    provider.type,
    latestPuzzleDate(new Date()),
  );
  const [firstDate] = dates;
  const puzzles = dates
    .map((date) => ({ date, puzzle: puzzleNumber(firstDate ?? date, date) }))
    .reverse();
  return res(cdnCached(ok<DailyGameArchive>({ clubType, puzzles }), ARCHIVE_CACHE_CONTROL));
});

// The signed-in player's own finishes, so their stats carry from one device
// to another. Never CDN-cached: it differs per account.
router.get("/:clubType/history", loggedIn, async ({ params, userId }, res) => {
  const parsed = clubTypeSchema.safeParse(params);
  if (!parsed.success) return res(badRequest("Expected a club type"));
  const { clubType } = parsed.data;

  const provider = providerForClub(clubType);
  if (!isDefined(provider.dailyGame)) return res(notFound("This club type has no daily game"));

  const finishes = await DailyGameRepository.getFinishes(provider.type, userId);
  return res(ok<DailyGameHistory>({ clubType, finishes }));
});

// Saves days the signed-in player finished on this device, archive days
// and ones played before signing in included. A day the account already
// holds keeps the better game. Whether a day was solved is worked out here,
// as for a result; a day with no puzzle is left out.
router.put("/:clubType/history", loggedIn, async ({ params, event, userId }, res) => {
  const parsed = clubTypeSchema.safeParse(params);
  if (!parsed.success) return res(badRequest("Expected a club type"));
  const { clubType } = parsed.data;

  const body = parseBody(event, dailyGameHistoryBodySchema, res);
  if (isRouterResponse(body)) return body;

  const provider = providerForClub(clubType);
  if (!isDefined(provider.dailyGame)) return res(notFound("This club type has no daily game"));

  const answers = await DailyGameRepository.getAnswers(
    provider.type,
    body.finishes.map((finish) => finish.date),
  );
  const finishes = body.finishes.flatMap((finish) => {
    const answerId = answers.get(finish.date);
    if (!isDefined(answerId)) return [];
    const guesses = new Set(finish.guesses);
    const solved = guesses.has(answerId);
    return [
      {
        date: finish.date,
        solved,
        guesses: guesses.size,
        hints: finish.hints,
        solvedOnTheDay: solved && finish.onTheDay,
      },
    ];
  });
  await DailyGameRepository.saveFinishes(provider.type, userId, finishes);

  const saved = await DailyGameRepository.getFinishes(provider.type, userId);
  return res(ok<DailyGameHistory>({ clubType, finishes: saved }));
});

// Public: the game is for anyone who lands on it, signed in or not. The
// pool is the catalog of well-known works, so nothing in it comes from a club.
router.get("/:clubType/:date", async ({ params }, res) => {
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) return res(badRequest("Expected a club type and a date like 2026-10-22"));
  const { clubType, date } = parsed.data;
  const now = new Date();
  if (date > latestPuzzleDate(now)) return res(badRequest("That puzzle isn't out yet"));

  const provider = providerForClub(clubType);
  const game = provider.dailyGame;
  if (!isDefined(game)) return res(notFound("This club type has no daily game"));

  // A day before the first puzzle would become puzzle #1 and renumber every
  // day after it, so the game's history starts where it started.
  const firstDate = await DailyGameRepository.getFirstPuzzleDate(provider.type);
  if (isDefined(firstDate) && date < firstDate) {
    return res(notFound("The game hadn't started yet on that day"));
  }

  // A day that is over everywhere plays from the archive with the answer it
  // had. One without an answer was never a puzzle, and drawing one now would
  // hand the archive a day nobody could have played.
  const live = isSomebodysToday(date, now);
  const archived = live ? undefined : await DailyGameRepository.getAnswer(provider.type, date);
  if (!live && !isDefined(archived)) return res(notFound("There was no puzzle that day"));

  const pool = await loadPlayablePool(provider, game);
  const notEnough = notFound("Not enough works have been added to play yet");
  if (pool.size < MIN_POOL_SIZE) return res(notEnough);

  const answerId = archived ?? (await answerFor(provider, date, pool));
  if (!isDefined(answerId)) return res(notEnough);

  // Empty only when the day's answer has since left the pool.
  const works = pool.rank(answerId);
  if (!hasElements(works)) return res(notFound("Today's answer is no longer available"));

  return res(
    cdnCached(
      ok<DailyGamePuzzle>({
        clubType,
        date,
        puzzle: puzzleNumber(firstDate ?? date, date),
        works,
        answerImageUrl: await pool.imageUrl(answerId),
      }),
      PUZZLE_CACHE_CONTROL,
    ),
  );
});

// Public like the puzzle itself. Only the guesses are taken from the player:
// whether they solved it is checked against the day's answer here, and a
// signed-in player's account comes from their session, never the body.
router.post("/:clubType/:date/result", async ({ params, event }, res) => {
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) return res(badRequest("Expected a club type and a date like 2026-10-22"));
  const { clubType, date } = parsed.data;
  if (!isSomebodysToday(date, new Date())) {
    return res(badRequest("Only today's puzzle can be played"));
  }

  const body = parseBody(event, dailyGameResultBodySchema, res);
  if (isRouterResponse(body)) return body;

  const provider = providerForClub(clubType);
  if (!isDefined(provider.dailyGame)) return res(notFound("This club type has no daily game"));
  const answerId = await DailyGameRepository.getAnswer(provider.type, date);
  if (!isDefined(answerId)) return res(notFound("There is no puzzle for that day"));

  const guesses = new Set(body.guesses);
  await DailyGameRepository.recordResult(provider.type, date, {
    playerId: body.playerId,
    userId: await sessionUserId(event),
    solved: guesses.has(answerId),
    guesses: guesses.size,
    hints: body.hints,
  });
  return res(ok());
});

// Public like the result it follows. Only today's puzzles count, as with
// results, so the dashboard's clicks and players cover the same days.
router.post("/:clubType/:date/cta-click", async ({ params, event }, res) => {
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) return res(badRequest("Expected a club type and a date like 2026-10-22"));
  const { clubType, date } = parsed.data;
  if (!isSomebodysToday(date, new Date())) {
    return res(badRequest("Only today's puzzle can be played"));
  }

  const body = parseBody(event, dailyGameCtaClickBodySchema, res);
  if (isRouterResponse(body)) return body;

  const provider = providerForClub(clubType);
  if (!isDefined(provider.dailyGame)) return res(notFound("This club type has no daily game"));

  await DailyGameRepository.recordCtaClick(provider.type, date, body.playerId);
  return res(ok());
});

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) =>
  router.route({ event, context, params: {} });

export { handler, router };
