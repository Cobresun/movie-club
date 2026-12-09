import { type Kysely, type Transaction } from "kysely";

import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { type GameDataSummary } from "../../../../lib/types/game";
import { type DB, WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedWorkData,
  type ListInsertDto,
  type WorkDataSummary,
} from "../../../../lib/types/lists";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import { type CastMember } from "../../../../lib/types/tmdb";
import { db } from "../database";
import {
  getIgdbGames,
  getIgdbSimilarGames,
  type IgdbGame,
  type IgdbGameSummary,
  toGameSearchResult,
} from "./igdb";
import { type MediaProvider, numOrUndefined, type RefreshResult } from "./types";

type Db = Kysely<DB> | Transaction<DB>;

const unique = (names: string[]) => [...new Set(names)];

/**
 * Cache one game's IGDB details. Upserts the row and replaces its junction
 * rows, so the scheduled refresh shares this path and a genre or platform IGDB
 * drops doesn't linger.
 */
async function saveGameDetails(game: IgdbGame, trx: Db): Promise<void> {
  const externalId = String(game.id);
  const values = {
    title: game.name,
    summary: game.summary ?? null,
    first_release_date: isDefined(game.first_release_date)
      ? new Date(game.first_release_date * 1000)
      : null,
    critic_rating: game.aggregated_rating ?? null,
  };
  await trx
    .insertInto("game_details")
    .values({ external_id: externalId, ...values })
    .onConflict((oc) =>
      oc.column("external_id").doUpdateSet({ ...values, updated_date: new Date() }),
    )
    .execute();

  const companies = game.involved_companies ?? [];
  const genres = unique((game.genres ?? []).map((genre) => genre.name));
  const platforms = unique((game.platforms ?? []).map((platform) => platform.name));
  const developers = unique(companies.filter((c) => c.developer).map((c) => c.company.name));
  const publishers = unique(companies.filter((c) => c.publisher).map((c) => c.company.name));

  await Promise.all([
    trx.deleteFrom("game_genres").where("external_id", "=", externalId).execute(),
    trx.deleteFrom("game_platforms").where("external_id", "=", externalId).execute(),
    trx.deleteFrom("game_developers").where("external_id", "=", externalId).execute(),
    trx.deleteFrom("game_publishers").where("external_id", "=", externalId).execute(),
  ]);

  const inserts: Promise<unknown>[] = [];
  if (hasElements(genres)) {
    inserts.push(
      trx
        .insertInto("game_genres")
        .values(genres.map((genre_name) => ({ external_id: externalId, genre_name })))
        .execute(),
    );
  }
  if (hasElements(platforms)) {
    inserts.push(
      trx
        .insertInto("game_platforms")
        .values(platforms.map((platform_name) => ({ external_id: externalId, platform_name })))
        .execute(),
    );
  }
  if (hasElements(developers)) {
    inserts.push(
      trx
        .insertInto("game_developers")
        .values(developers.map((company_name) => ({ external_id: externalId, company_name })))
        .execute(),
    );
  }
  if (hasElements(publishers)) {
    inserts.push(
      trx
        .insertInto("game_publishers")
        .values(publishers.map((company_name) => ({ external_id: externalId, company_name })))
        .execute(),
    );
  }
  await Promise.all(inserts);
}

/** `game_details` and its junction aggregates, without the long-form summary. */
function summaryQuery(externalIds: string[]) {
  return db
    .with("genres_agg", (qb) =>
      qb
        .selectFrom("game_genres")
        .select([
          "external_id",
          db.fn.agg<string[]>("array_agg", ["genre_name"]).orderBy("genre_name").as("genres"),
        ])
        .groupBy("external_id"),
    )
    .with("platforms_agg", (qb) =>
      qb
        .selectFrom("game_platforms")
        .select([
          "external_id",
          db.fn
            .agg<string[]>("array_agg", ["platform_name"])
            .orderBy("platform_name")
            .as("platforms"),
        ])
        .groupBy("external_id"),
    )
    .with("developers_agg", (qb) =>
      qb
        .selectFrom("game_developers")
        .select([
          "external_id",
          db.fn
            .agg<string[]>("array_agg", ["company_name"])
            .orderBy("company_name")
            .as("developers"),
        ])
        .groupBy("external_id"),
    )
    .with("publishers_agg", (qb) =>
      qb
        .selectFrom("game_publishers")
        .select([
          "external_id",
          db.fn
            .agg<string[]>("array_agg", ["company_name"])
            .orderBy("company_name")
            .as("publishers"),
        ])
        .groupBy("external_id"),
    )
    .selectFrom("game_details")
    .where("game_details.external_id", "in", externalIds)
    .leftJoin("genres_agg", "genres_agg.external_id", "game_details.external_id")
    .leftJoin("platforms_agg", "platforms_agg.external_id", "game_details.external_id")
    .leftJoin("developers_agg", "developers_agg.external_id", "game_details.external_id")
    .leftJoin("publishers_agg", "publishers_agg.external_id", "game_details.external_id")
    .select([
      "game_details.external_id",
      "game_details.title",
      "game_details.first_release_date",
      "game_details.critic_rating",
      "genres_agg.genres",
      "platforms_agg.platforms",
      "developers_agg.developers",
      "publishers_agg.publishers",
    ]);
}

interface GameSummaryRow {
  title: string | null;
  first_release_date: Date | null;
  critic_rating: string | null;
  genres: string[] | null;
  platforms: string[] | null;
  developers: string[] | null;
  publishers: string[] | null;
}

function toGameDataSummary(row: GameSummaryRow): GameDataSummary {
  const criticRating = numOrUndefined(row.critic_rating);
  return {
    kind: "game",
    title: row.title ?? "",
    releaseDate: row.first_release_date?.toISOString().slice(0, 10),
    genres: row.genres ?? [],
    platforms: row.platforms ?? [],
    developers: row.developers ?? [],
    publishers: row.publishers ?? [],
    criticRating: isDefined(criticRating) ? Math.round(criticRating) : undefined,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

class GameProvider implements MediaProvider {
  readonly type = WorkType.GAME;
  readonly dailyGame = undefined;
  readonly defaultListTitle = "Backlog";

  async fetchAndCacheDetails(externalId: string): Promise<void> {
    // The scheduled refresh keeps cached details fresh.
    const cached = await db
      .selectFrom("game_details")
      .select("external_id")
      .where("external_id", "=", externalId)
      .executeTakeFirst();
    if (isDefined(cached)) return;

    const [game] = await getIgdbGames([externalId]);
    if (!isDefined(game)) throw new Error(`IGDB has no game ${externalId}`);
    await db.transaction().execute((trx) => saveGameDetails(game, trx));
  }

  async getExternalData(externalIds: string[]): Promise<Map<string, DetailedWorkData>> {
    const map = new Map<string, DetailedWorkData>();
    if (!hasElements(externalIds)) return map;

    const rows = await summaryQuery(externalIds).select("game_details.summary").execute();
    for (const row of rows) {
      map.set(row.external_id, {
        ...toGameDataSummary(row),
        summary: row.summary ?? undefined,
      });
    }
    return map;
  }

  async getExternalDataSummary(externalIds: string[]): Promise<Map<string, WorkDataSummary>> {
    return this.summaries(externalIds);
  }

  private async summaries(externalIds: string[]): Promise<Map<string, GameDataSummary>> {
    if (!hasElements(externalIds)) return new Map();
    const rows = await summaryQuery(externalIds).execute();
    return new Map(rows.map((row) => [row.external_id, toGameDataSummary(row)]));
  }

  getCast(): Promise<Map<string, CastMember[]>> {
    return Promise.resolve(new Map<string, CastMember[]>());
  }

  resolveChild(): Promise<ListInsertDto | undefined> {
    return Promise.resolve(undefined);
  }

  async getDiscussionPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    const game = hasValue(work.externalId)
      ? (await this.summaries([work.externalId])).get(work.externalId)
      : undefined;
    const developers = game?.developers ?? [];
    const byline = hasElements(developers) ? ` by ${developers.join(" and ")}` : "";
    const releaseYear = game?.releaseDate?.slice(0, 4);
    const yearSuffix = hasValue(releaseYear) ? ` (${releaseYear})` : "";
    const genres = game?.genres ?? [];
    const genreLine = hasElements(genres) ? ` It is a ${genres.join(" / ")} game.` : "";

    return `Generate 3 to 5 discussion prompts for a video game club that just played "${work.title}"${byline}${yearSuffix}.${genreLine} Every prompt must be specific to THIS game — naming its actual characters, story beats, levels, mechanics, or design choices — never a generic question that could apply to any game.

Order the prompts by depth: the first should be casual and easy to answer — a low-stakes entry point. Each subsequent prompt should be more thought-provoking than the last, with the final one being substantial — a real game-club-worthy question.

Whenever the game supports it, frame prompts as debates: questions with defensible answers on more than one side, designed to spark disagreement among friends rather than consensus. Keep each prompt succinct — one clear, concise question with no preamble.

If you do not recognize this game or cannot confirm it is a real game, return 0 questions.`;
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
          const { coverUrl, ...result } = toGameSearchResult(game);
          return { ...result, imageUrl: coverUrl };
        });
      map.set(externalId, similar);
    }
    return map;
  }

  async refreshStaleDetails(limit: number): Promise<RefreshResult> {
    const stale = await db
      .selectFrom("game_details")
      .select("external_id")
      .orderBy("updated_date", "asc")
      .limit(limit)
      .execute();

    const result: RefreshResult = { processed: stale.length, updated: 0, errors: [] };
    if (!hasElements(stale)) return result;

    let games: Map<string, IgdbGame>;
    try {
      const fetched = await getIgdbGames(stale.map((row) => row.external_id));
      games = new Map(fetched.map((game) => [String(game.id), game]));
    } catch (error) {
      result.errors = stale.map(({ external_id }) => ({
        externalId: external_id,
        error: errorMessage(error),
      }));
      return result;
    }

    const unlisted: string[] = [];
    for (const { external_id } of stale) {
      const game = games.get(external_id);
      if (!isDefined(game)) {
        unlisted.push(external_id);
        result.errors.push({ externalId: external_id, error: "IGDB no longer lists this game" });
        continue;
      }
      try {
        await db.transaction().execute((trx) => saveGameDetails(game, trx));
        result.updated++;
      } catch (error) {
        result.errors.push({ externalId: external_id, error: errorMessage(error) });
      }
    }

    // Kept, since reviews still show it, but moved to the back of the queue so
    // it can't hold the oldest slots of every batch.
    if (hasElements(unlisted)) {
      await db
        .updateTable("game_details")
        .set({ updated_date: new Date() })
        .where("external_id", "in", unlisted)
        .execute();
    }
    return result;
  }
}

export default new GameProvider();
