import { type SelectQueryBuilder } from "kysely";

import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { improvesOn, mergeFinishes } from "../../../lib/dailyGame.js";
import { type DailyGameFinish } from "../../../lib/types/dailyGame";
import { type DB, type WorkType } from "../../../lib/types/generated/db";
import { db } from "../utils/database";
import { type CatalogCandidate } from "../utils/providers/types";

/** A `YYYY-MM-DD` calendar day as the midnight-UTC instant the date column compares against. */
const asDay = (date: string) => new Date(`${date}T00:00:00Z`);

const selectFinish = <O>(query: SelectQueryBuilder<DB, "daily_game_history", O>) =>
  query
    .select((eb) => eb.cast<string>("puzzle_date", "text").as("date"))
    .select(["solved", "guesses", "hints", "solved_on_the_day"]);

const toFinish = (row: {
  date: string;
  solved: boolean;
  guesses: string;
  hints: string;
  solved_on_the_day: boolean;
}): DailyGameFinish => ({
  date: row.date,
  solved: row.solved,
  guesses: Number(row.guesses),
  hints: Number(row.hints),
  solvedOnTheDay: row.solved_on_the_day,
});

class DailyGameRepository {
  /** Which of `externalIds` the catalog of `type` already holds. */
  async getCatalogued(type: WorkType, externalIds: string[]): Promise<Set<string>> {
    if (externalIds.length === 0) return new Set();
    const rows = await db
      .selectFrom("daily_game_catalog")
      .select("external_id")
      .where("work_type", "=", type)
      .where("external_id", "in", externalIds)
      .execute();
    return new Set(rows.map((row) => row.external_id));
  }

  /** Every work in the catalog of `type`. */
  async getCatalog(type: WorkType): Promise<{ external_id: string; title: string }[]> {
    return db
      .selectFrom("daily_game_catalog")
      .select(["external_id", "title"])
      .where("work_type", "=", type)
      .execute();
  }

  /** When the catalog of `type` last grew, or undefined while it is empty. */
  async getLastCatalogAddition(type: WorkType): Promise<Date | undefined> {
    const row = await db
      .selectFrom("daily_game_catalog")
      .select((eb) => eb.fn.max("created_at").as("latest"))
      .where("work_type", "=", type)
      .executeTakeFirst();
    return row?.latest ?? undefined;
  }

  /** Adds a work whose details are already cached to the catalog of `type`. */
  async addToCatalog(type: WorkType, work: CatalogCandidate): Promise<void> {
    await db
      .insertInto("daily_game_catalog")
      .values({ work_type: type, external_id: work.externalId, title: work.title })
      .onConflict((oc) => oc.columns(["work_type", "external_id"]).doNothing())
      .execute();
  }

  async getAnswer(type: WorkType, date: string): Promise<string | undefined> {
    const row = await db
      .selectFrom("daily_game_puzzle")
      .select("external_id")
      .where("work_type", "=", type)
      .where("puzzle_date", "=", asDay(date))
      .executeTakeFirst();
    return row?.external_id;
  }

  /** Every answer the game of `type` has had, oldest first. */
  async getPastAnswers(type: WorkType): Promise<string[]> {
    const rows = await db
      .selectFrom("daily_game_puzzle")
      .select("external_id")
      .where("work_type", "=", type)
      .orderBy("puzzle_date")
      .execute();
    return rows.map((row) => row.external_id);
  }

  /**
   * Records `externalId` as the answer for `date` unless another request got
   * there first, and returns whichever answer stands.
   */
  async claimAnswer(type: WorkType, date: string, externalId: string): Promise<string> {
    await db
      .insertInto("daily_game_puzzle")
      .values({ work_type: type, puzzle_date: date, external_id: externalId })
      .onConflict((oc) => oc.columns(["work_type", "puzzle_date"]).doNothing())
      .execute();
    return (await this.getAnswer(type, date)) ?? externalId;
  }

  /**
   * Records how a player's game of `date` went. Their first finish stands —
   * per browser, and per account when signed in — so replaying the request,
   * or finishing again on another device, leaves the result as it was.
   */
  async recordResult(
    type: WorkType,
    date: string,
    result: {
      playerId: string;
      userId: string | undefined;
      solved: boolean;
      guesses: number;
      hints: number;
    },
  ): Promise<void> {
    await db
      .insertInto("daily_game_result")
      .values({
        work_type: type,
        puzzle_date: date,
        player_id: result.playerId,
        user_id: result.userId ?? null,
        solved: result.solved,
        guesses: result.guesses,
        hints: result.hints,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  /** Records that a player followed the call to start a club on `date`; a repeat click changes nothing. */
  async recordCtaClick(type: WorkType, date: string, playerId: string): Promise<void> {
    await db
      .insertInto("daily_game_cta_click")
      .values({ work_type: type, puzzle_date: date, player_id: playerId })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  /** The answer for each of `dates` that had a puzzle, by `YYYY-MM-DD` date. */
  async getAnswers(type: WorkType, dates: string[]): Promise<Map<string, string>> {
    if (!hasElements(dates)) return new Map();
    const rows = await db
      .selectFrom("daily_game_puzzle")
      .select((eb) => [eb.cast<string>("puzzle_date", "text").as("date"), "external_id"])
      .where("work_type", "=", type)
      .where("puzzle_date", "in", dates.map(asDay))
      .execute();
    return new Map(rows.map((row) => [row.date, row.external_id]));
  }

  /** Every day of `type` the account finished, oldest first, each as its best game. */
  async getFinishes(type: WorkType, userId: string): Promise<DailyGameFinish[]> {
    const rows = await db
      .selectFrom("daily_game_history")
      .$call(selectFinish)
      .where("work_type", "=", type)
      .where("user_id", "=", userId)
      .orderBy("puzzle_date")
      .execute();
    return rows.map(toFinish);
  }

  /** What each current member of the club finished of `type` in `year`; members who finished nothing are left out. */
  async getClubYear(
    type: WorkType,
    clubId: string,
    /** Four digits. */
    year: string,
  ): Promise<{ userId: string; played: number; solved: number; solvedGuesses: number }[]> {
    const rows = await db
      .selectFrom("daily_game_history")
      .innerJoin("club_member", "club_member.user_id", "daily_game_history.user_id")
      .select((eb) => [
        "daily_game_history.user_id",
        eb.fn.countAll().as("played"),
        eb.fn.countAll().filterWhere("solved", "=", true).as("solved"),
        eb.fn.sum("guesses").filterWhere("solved", "=", true).as("solved_guesses"),
      ])
      .where("club_member.club_id", "=", clubId)
      .where("work_type", "=", type)
      .where("puzzle_date", ">=", asDay(`${year}-01-01`))
      .where("puzzle_date", "<=", asDay(`${year}-12-31`))
      .groupBy("daily_game_history.user_id")
      .execute();
    return rows.map((row) => ({
      userId: row.user_id,
      played: Number(row.played),
      solved: Number(row.solved),
      solvedGuesses: Number(row.solved_guesses ?? 0),
    }));
  }

  /**
   * Adds days of `type` to the account's history. A day played more than once
   * keeps the better game (`mergeFinishes`).
   */
  async saveFinishes(type: WorkType, userId: string, finishes: DailyGameFinish[]): Promise<void> {
    if (!hasElements(finishes)) return;
    await db.transaction().execute(async (trx) => {
      const held = new Map(
        (
          await trx
            .selectFrom("daily_game_history")
            .$call(selectFinish)
            .where("work_type", "=", type)
            .where("user_id", "=", userId)
            .where(
              "puzzle_date",
              "in",
              finishes.map((finish) => asDay(finish.date)),
            )
            .forUpdate()
            .execute()
        ).map((row) => [row.date, toFinish(row)]),
      );
      const merged = new Map(held);
      for (const finish of finishes) {
        const prior = merged.get(finish.date);
        merged.set(finish.date, isDefined(prior) ? mergeFinishes(prior, finish) : finish);
      }
      const changed = [...merged.values()].filter((finish) =>
        improvesOn(finish, held.get(finish.date)),
      );
      if (!hasElements(changed)) return;
      await trx
        .insertInto("daily_game_history")
        .values(
          changed.map((finish) => ({
            user_id: userId,
            work_type: type,
            puzzle_date: finish.date,
            solved: finish.solved,
            guesses: finish.guesses,
            hints: finish.hints,
            solved_on_the_day: finish.solvedOnTheDay,
          })),
        )
        .onConflict((oc) =>
          oc.columns(["user_id", "work_type", "puzzle_date"]).doUpdateSet((eb) => ({
            solved: eb.ref("excluded.solved"),
            guesses: eb.ref("excluded.guesses"),
            hints: eb.ref("excluded.hints"),
            solved_on_the_day: eb.ref("excluded.solved_on_the_day"),
          })),
        )
        .execute();
    });
  }

  /** Every day the game of `type` has an answer for, up to `through`, oldest first, as `YYYY-MM-DD`. */
  async getPuzzleDates(type: WorkType, through: string): Promise<string[]> {
    const rows = await db
      .selectFrom("daily_game_puzzle")
      .select((eb) => eb.cast<string>("puzzle_date", "text").as("date"))
      .where("work_type", "=", type)
      .where("puzzle_date", "<=", asDay(through))
      .orderBy("puzzle_date")
      .execute();
    return rows.map((row) => row.date);
  }

  /** The date of the first puzzle the game of `type` has had, as `YYYY-MM-DD`. */
  async getFirstPuzzleDate(type: WorkType): Promise<string | undefined> {
    const row = await db
      .selectFrom("daily_game_puzzle")
      .select((eb) => eb.cast<string>("puzzle_date", "text").as("date"))
      .where("work_type", "=", type)
      .orderBy("puzzle_date")
      .limit(1)
      .executeTakeFirst();
    return row?.date;
  }
}

export default new DailyGameRepository();
