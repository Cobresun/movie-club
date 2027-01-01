import { isDefined } from "../../../lib/checks/checks.js";
import { type ClubDailyGameStandings } from "../../../lib/types/dailyGame";
import DailyGameRepository from "../repositories/DailyGameRepository";
import { providerForClub } from "../utils/providers";
import { requireParam } from "../utils/requireParam";
import { notFound, ok } from "../utils/responses";
import { isRouterResponse, Router } from "../utils/router";
import { secured } from "../utils/session";
import { type ClubRequest } from "../utils/validation";

const router = new Router<ClubRequest>("/api/club/:clubSlug/daily-game");

// Members only: club pages are public to read, but how someone plays is not
// something they put on the club's page.
router.get("/:year<\\d{4}>", secured, async ({ clubId, clubType, params }, res) => {
  const year = requireParam(params, "year", res);
  if (isRouterResponse(year)) return year;

  const provider = providerForClub(clubType);
  if (!isDefined(provider.dailyGame)) return res(notFound("This club type has no daily game"));

  const rows = await DailyGameRepository.getClubYear(provider.type, clubId, year);
  const standings = rows
    .map(({ userId, played, solved, solvedGuesses }) => ({
      memberId: userId,
      played,
      solved,
      averageGuesses: solved > 0 ? solvedGuesses / solved : undefined,
    }))
    .sort((a, b) =>
      a.solved === b.solved
        ? (a.averageGuesses ?? Infinity) - (b.averageGuesses ?? Infinity)
        : b.solved - a.solved,
    );
  return res(ok<ClubDailyGameStandings>({ standings }));
});

export default router;
