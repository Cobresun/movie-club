import { http, HttpResponse } from "msw";

import { isDefined } from "../../lib/checks/checks";
import { dailyGameHistoryBodySchema, mergeFinishes } from "../../lib/dailyGame";
import { type DailyGameFinish, type DailyGameHistory } from "../../lib/types/dailyGame";
import { ClubType } from "../../lib/types/generated/db";
import { dailyGameMovies } from "./data/dailyGame";

const answerId = dailyGameMovies.find((movie) => movie.rank === 1)?.id;

/**
 * A signed-in player's movie-game account, which keeps the days the board
 * saves to it, as the server would: solved when the guesses include the
 * fixture's answer, the better game standing when a day is saved twice. A
 * test reads them back by playing on as if on another device.
 */
export const dailyGameHistoryApi = (initial: DailyGameFinish[] = []) => {
  const byDate = new Map(initial.map((finish) => [finish.date, finish]));
  const history = (): DailyGameHistory => ({
    clubType: ClubType.MOVIE,
    finishes: [...byDate.values()].toSorted((a, b) => a.date.localeCompare(b.date)),
  });

  return [
    http.get("/api/daily-game/movie/history", () => HttpResponse.json<DailyGameHistory>(history())),
    http.put("/api/daily-game/movie/history", async ({ request }) => {
      const { finishes } = dailyGameHistoryBodySchema.parse(await request.json());
      for (const sent of finishes) {
        const solved = sent.guesses.some((id) => id === answerId);
        const finish: DailyGameFinish = {
          date: sent.date,
          solved,
          guesses: sent.guesses.length,
          hints: sent.hints,
          solvedOnTheDay: solved && sent.onTheDay,
        };
        const held = byDate.get(sent.date);
        byDate.set(sent.date, isDefined(held) ? mergeFinishes(held, finish) : finish);
      }
      return HttpResponse.json<DailyGameHistory>(history());
    }),
  ];
};
