import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedWorkData,
  type ListInsertDto,
  type WorkDataSummary,
} from "../../../../lib/types/lists";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import { type CastMember } from "../../../../lib/types/tmdb";
import { type VideoGameDataSummary } from "../../../../lib/types/videoGame";
import VideoGameDetailsRepository, {
  type VideoGameData,
  type VideoGameSummaryRow,
} from "../../repositories/VideoGameDetailsRepository";
import { toIsoDate } from "../calendarDays";
import { funFactsPrompt } from "./funFactsPrompt";
import {
  getIgdbGames,
  getIgdbSimilarGames,
  type IgdbGame,
  type IgdbGameSummary,
  toVideoGameSearchResult,
} from "./igdb";
import { type MediaProvider, numOrUndefined, type RefreshResult } from "./types";

const unique = (names: string[]) => [...new Set(names)];

/** The fields of an IGDB game that the cache keeps. */
function toVideoGameData(game: IgdbGame): VideoGameData {
  const companies = game.involved_companies ?? [];
  const companyNames = (role: "developer" | "publisher") =>
    unique(companies.flatMap((c) => (c[role] && isDefined(c.company) ? [c.company.name] : [])));
  return {
    title: game.name,
    summary: game.summary ?? undefined,
    firstReleaseDate: isDefined(game.first_release_date)
      ? new Date(game.first_release_date * 1000)
      : undefined,
    criticRating: game.aggregated_rating ?? undefined,
    genres: unique((game.genres ?? []).map((genre) => genre.name)),
    platforms: unique((game.platforms ?? []).map((platform) => platform.name)),
    developers: companyNames("developer"),
    publishers: companyNames("publisher"),
  };
}

function toVideoGameDataSummary(row: VideoGameSummaryRow): VideoGameDataSummary {
  const criticRating = numOrUndefined(row.critic_rating);
  return {
    kind: "videoGame",
    title: row.title ?? "",
    releaseDate: isDefined(row.first_release_date) ? toIsoDate(row.first_release_date) : undefined,
    genres: row.genres ?? [],
    platforms: row.platforms ?? [],
    developers: row.developers ?? [],
    publishers: row.publishers ?? [],
    criticRating: isDefined(criticRating) ? Math.round(criticRating) : undefined,
  };
}

/** The quoted title with its developers and release year. */
function promptLabel(title: string, game: VideoGameDataSummary | undefined): string {
  const developers = game?.developers ?? [];
  const byline = hasElements(developers) ? ` by ${developers.join(" and ")}` : "";
  const releaseYear = game?.releaseDate?.slice(0, 4);
  const yearSuffix = hasValue(releaseYear) ? ` (${releaseYear})` : "";
  return `"${title}"${byline}${yearSuffix}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

class VideoGameProvider implements MediaProvider {
  readonly type = WorkType.VIDEO_GAME;
  readonly dailyGame = undefined;
  readonly defaultListTitle = "Backlog";

  async fetchAndCacheDetails(externalId: string): Promise<void> {
    // The scheduled refresh keeps cached details fresh.
    if (await VideoGameDetailsRepository.exists(externalId)) return;

    const [game] = await getIgdbGames([externalId]);
    if (!isDefined(game)) throw new Error(`IGDB has no game ${externalId}`);
    await VideoGameDetailsRepository.save(externalId, toVideoGameData(game));
  }

  async getExternalData(externalIds: string[]): Promise<Map<string, DetailedWorkData>> {
    const map = new Map<string, DetailedWorkData>();
    const rows = await VideoGameDetailsRepository.getDetails(externalIds);
    for (const row of rows) {
      map.set(row.external_id, {
        ...toVideoGameDataSummary(row),
        summary: row.summary ?? undefined,
      });
    }
    return map;
  }

  async getExternalDataSummary(externalIds: string[]): Promise<Map<string, WorkDataSummary>> {
    return this.summaries(externalIds);
  }

  private async summaries(externalIds: string[]): Promise<Map<string, VideoGameDataSummary>> {
    const rows = await VideoGameDetailsRepository.getSummaries(externalIds);
    return new Map(rows.map((row) => [row.external_id, toVideoGameDataSummary(row)]));
  }

  getCast(): Promise<Map<string, CastMember[]>> {
    return Promise.resolve(new Map<string, CastMember[]>());
  }

  resolveChild(): Promise<ListInsertDto | undefined> {
    return Promise.resolve(undefined);
  }

  async getDiscussionPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    const game = await this.promptSummary(work.externalId);
    const genres = game?.genres ?? [];
    const genreLine = hasElements(genres) ? ` It is a ${genres.join(" / ")} game.` : "";

    return `Generate 3 to 5 discussion prompts for a video game club that just played ${promptLabel(work.title, game)}.${genreLine} Every prompt must be specific to THIS game — naming its actual characters, story beats, levels, mechanics, or design choices — never a generic question that could apply to any game.

Order the prompts by depth: the first should be casual and easy to answer — a low-stakes entry point. Each subsequent prompt should be more thought-provoking than the last, with the final one being substantial — a real game-club-worthy question.

Whenever the game supports it, frame prompts as debates: questions with defensible answers on more than one side, designed to spark disagreement among friends rather than consensus. Keep each prompt succinct — one clear, concise question with no preamble.

If you do not recognize this game or cannot confirm it is a real game, return 0 questions.`;
  }

  async getFunFactsPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    return funFactsPrompt({
      label: promptLabel(work.title, await this.promptSummary(work.externalId)),
      unit: "game",
      club: "video game club",
      finished: "played",
      spoilers: "Spoilers for this game are fine: everyone has played it.",
      trivia:
        "how the game was made and received — its development, cut content, voice cast and music, engine and technical tricks, hidden secrets, sales, speedruns and awards.",
      revealed:
        "what the developers have disclosed since about its story, characters and design — what an ending meant, a character's backstory, why a mechanic or level changed, or an ambiguity they settled.",
    });
  }

  private async promptSummary(
    externalId: string | null,
  ): Promise<VideoGameDataSummary | undefined> {
    if (!hasValue(externalId)) return undefined;
    return (await this.summaries([externalId])).get(externalId);
  }

  /**
   * IGDB's similar games, most-rated first: IGDB lists them in no particular
   * order, and the recommendations weigh a candidate by its place in the list.
   */
  async getSimilarWorks(
    externalIds: string[],
    excludedIds: ReadonlySet<string>,
  ): Promise<Map<string, SimilarWork[]>> {
    const map = new Map<string, SimilarWork[]>();
    if (!hasElements(externalIds)) return map;

    const similarById = await getIgdbSimilarGames(externalIds).catch((error: unknown) => {
      console.error(`Failed to fetch games similar to ${externalIds.join(", ")}: ${String(error)}`);
      return new Map<string, IgdbGameSummary[]>();
    });

    for (const [externalId, games] of similarById) {
      const similar = games
        // A coverless card reads as broken in the add grid.
        .filter((game) => isDefined(game.cover) && !excludedIds.has(String(game.id)))
        .toSorted((a, b) => (b.total_rating_count ?? 0) - (a.total_rating_count ?? 0))
        .map((game) => {
          const { coverUrl, ...result } = toVideoGameSearchResult(game);
          return { ...result, imageUrl: coverUrl };
        });
      map.set(externalId, similar);
    }
    return map;
  }

  async refreshStaleDetails(limit: number): Promise<RefreshResult> {
    const stale = await VideoGameDetailsRepository.getStalest(limit);

    const result: RefreshResult = { processed: stale.length, updated: 0, errors: [] };
    if (!hasElements(stale)) return result;

    let games: Map<string, IgdbGame>;
    try {
      const fetched = await getIgdbGames(stale);
      games = new Map(fetched.map((game) => [String(game.id), game]));
    } catch (error) {
      result.errors = stale.map((external_id) => ({
        externalId: external_id,
        error: errorMessage(error),
      }));
      return result;
    }

    const unlisted: string[] = [];
    for (const external_id of stale) {
      const game = games.get(external_id);
      if (!isDefined(game)) {
        unlisted.push(external_id);
        result.errors.push({ externalId: external_id, error: "IGDB no longer lists this game" });
        continue;
      }
      try {
        await VideoGameDetailsRepository.save(external_id, toVideoGameData(game));
        result.updated++;
      } catch (error) {
        result.errors.push({ externalId: external_id, error: errorMessage(error) });
      }
    }

    // Kept, since reviews still show it, but moved to the back of the queue so
    // it can't hold the oldest slots of every batch.
    await VideoGameDetailsRepository.markRefreshed(unlisted);
    return result;
  }
}

export default new VideoGameProvider();
